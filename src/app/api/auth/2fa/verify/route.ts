import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createAuthToken, setAuthCookie, verifyOtpRecord } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { logSecurityEvent } from "@/lib/security-log";
import { z } from "zod";

const verifySchema = z.object({
    userId: z.string().min(1),
    otp: z.string().regex(/^\d{6}$/, "OTP must be 6 digits"),
});

export async function POST(req: Request) {
    try {
        const ip = getClientIp(req);
        const ipLimit = checkRateLimit(`2fa:ip:${ip}`, 15, 15 * 60 * 1000);
        if (!ipLimit.allowed) {
            logSecurityEvent({ event: "2FA_RATE_LIMIT", severity: "HIGH", ip, path: "/api/auth/2fa/verify" });
            return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
        }

        const body = await req.json();
        const parsed = verifySchema.safeParse(body);

        if (!parsed.success) {
            return NextResponse.json({ error: "Invalid data" }, { status: 400 });
        }

        const { userId, otp } = parsed.data;

        const userLimit = checkRateLimit(`2fa:user:${userId}`, 10, 15 * 60 * 1000);
        if (!userLimit.allowed) {
            return NextResponse.json({ error: "Too many attempts. Please log in again." }, { status: 429 });
        }

        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user || !user.twoFactorEnabled) {
            return NextResponse.json({ error: "Invalid request" }, { status: 400 });
        }

        const verification = verifyOtpRecord(user.twoFactorSecret, otp);
        if (!verification.valid) {
            if (verification.reason === "EXPIRED" || verification.reason === "LOCKED") {
                await prisma.user.update({
                    where: { id: userId },
                    data: { twoFactorSecret: null },
                });
                logSecurityEvent({
                    event: `2FA_${verification.reason}`,
                    severity: "WARN",
                    actorId: userId,
                    ip,
                    path: "/api/auth/2fa/verify",
                });
                return NextResponse.json(
                    { error: verification.reason === "LOCKED" ? "Too many invalid attempts. Please log in again." : "Verification code expired. Please log in again." },
                    { status: verification.reason === "LOCKED" ? 429 : 400 }
                );
            }

            if (verification.updatedRecord) {
                await prisma.user.update({
                    where: { id: userId },
                    data: { twoFactorSecret: verification.updatedRecord },
                });
            }

            return NextResponse.json({ error: "Invalid verification code" }, { status: 400 });
        }

        // Clear the OTP
        await prisma.user.update({
            where: { id: userId },
            data: { twoFactorSecret: null },
        });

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
                metadata: JSON.stringify({ method: "2FA" }),
            },
        });

        return NextResponse.json({
            success: true,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                isVerified: user.isVerified,
            },
        });
    } catch (error) {
        console.error("2FA verify error:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
