import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
    verifyPassword,
    createAuthToken,
    setAuthCookie,
    generateOtp,
    encodeOtpRecord,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { logSecurityEvent } from "@/lib/security-log";
import { z } from "zod";
import { sendOTP } from "@/lib/email";

const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
});

export async function POST(req: Request) {
    try {
        const ip = getClientIp(req);
        const ipLimit = checkRateLimit(`login:ip:${ip}`, 20, 15 * 60 * 1000);
        if (!ipLimit.allowed) {
            logSecurityEvent({ event: "LOGIN_RATE_LIMIT", severity: "WARN", ip, path: "/api/auth/login" });
            return NextResponse.json(
                { error: "Too many login attempts. Please try again later." },
                { status: 429 }
            );
        }

        const body = await req.json();
        const parsed = loginSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Invalid data", details: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const { email, password } = parsed.data;
        const emailLimit = checkRateLimit(`login:email:${email.toLowerCase()}`, 10, 15 * 60 * 1000);
        if (!emailLimit.allowed) {
            logSecurityEvent({ event: "LOGIN_EMAIL_RATE_LIMIT", severity: "WARN", ip, path: "/api/auth/login" });
            return NextResponse.json(
                { error: "Too many login attempts. Please try again later." },
                { status: 429 }
            );
        }

        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) {
            return NextResponse.json(
                { error: "Invalid email or password" },
                { status: 401 }
            );
        }

        const isValid = await verifyPassword(password, user.passwordHash);
        if (!isValid) {
            logSecurityEvent({
                event: "LOGIN_FAILED",
                severity: "WARN",
                actorId: user.id,
                ip,
                path: "/api/auth/login",
            });
            return NextResponse.json(
                { error: "Invalid email or password" },
                { status: 401 }
            );
        }

        // Check for 2FA
        if (user.twoFactorEnabled) {
            const otp = generateOtp();
            const otpRecord = encodeOtpRecord(otp);

            await prisma.user.update({
                where: { id: user.id },
                data: { twoFactorSecret: otpRecord },
            });

            await sendOTP(user.email, otp);

            return NextResponse.json({
                requires2FA: true,
                userId: user.id,
                email: user.email,
            });
        }

        const token = await createAuthToken({
            sub: user.id,
            email: user.email,
            role: user.role,
            isVerified: user.isVerified,
        });
        await setAuthCookie(token);

        await prisma.auditLog.create({
            data: {
                actorId: user.id,
                action: "LOGIN",
                entity: "User",
                entityId: user.id,
                ipAddress: ip,
            },
        });

        return NextResponse.json({
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                isVerified: user.isVerified,
            },
        });
    } catch (error) {
        console.error("Login error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
