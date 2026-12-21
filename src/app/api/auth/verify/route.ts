import { NextResponse } from "next/server";
import { getCurrentUser, createAuthToken, setAuthCookie } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const verifySchema = z.object({
    nationalId: z.string().min(12, "Aadhar number must be at least 12 digits").max(14),
    dob: z.string().min(1),
});

export async function POST(req: Request) {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const ip = getClientIp(req);
        const limit = checkRateLimit(`verify:${user.id}:${ip}`, 10, 15 * 60 * 1000);
        if (!limit.allowed) {
            return NextResponse.json(
                { error: "Too many verification attempts. Please try again later." },
                { status: 429 }
            );
        }

        if (user.isVerified) {
            return NextResponse.json({ error: "Already verified" }, { status: 400 });
        }

        const body = await req.json();
        const parsed = verifySchema.safeParse(body);

        if (!parsed.success) {
            return NextResponse.json(
                { error: "Invalid data", details: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const { nationalId, dob } = parsed.data;
        const parsedDob = new Date(dob);
        if (Number.isNaN(parsedDob.getTime())) {
            return NextResponse.json(
                { error: "Invalid date of birth format." },
                { status: 400 }
            );
        }

        const validRecord = await prisma.verificationDataset.findUnique({
            where: { nationalId },
        });

        const inputDob = parsedDob.toISOString().split("T")[0];
        const recordDob = validRecord ? new Date(validRecord.dob).toISOString().split("T")[0] : null;

        if (!validRecord || inputDob !== recordDob) {
            return NextResponse.json(
                { error: "Identity details could not be verified against records." },
                { status: 400 }
            );
        }

        const existingUser = await prisma.user.findUnique({
            where: { nationalId },
        });

        if (existingUser && existingUser.id !== user.id) {
            return NextResponse.json(
                { error: "Identity details could not be verified against records." },
                { status: 400 }
            );
        }

        const updatedUser = await prisma.user.update({
            where: { id: user.id },
            data: {
                isVerified: true,
                nationalId,
            },
        });

        const token = await createAuthToken({
            sub: updatedUser.id,
            email: updatedUser.email,
            role: updatedUser.role,
            isVerified: true,
        });

        await setAuthCookie(token);

        await prisma.auditLog.create({
            data: {
                actorId: user.id,
                action: "VERIFY_IDENTITY",
                entity: "User",
                entityId: user.id,
                ipAddress: ip,
                metadata: JSON.stringify({ verified: true }),
            },
        });

        return NextResponse.json({
            success: true,
            message: "Identity verified successfully",
        });
    } catch (error) {
        console.error("Verification error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
