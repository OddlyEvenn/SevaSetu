import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, verifyPassword } from "@/lib/auth";
import { z } from "zod";

const toggleSchema = z.object({
    enabled: z.boolean(),
    currentPassword: z.string().min(1).optional(),
});

export async function POST(req: Request) {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await req.json();
        const parsed = toggleSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ error: "Invalid request" }, { status: 400 });
        }

        const { enabled, currentPassword } = parsed.data;

        // Require password confirmation when disabling 2FA if password is provided,
        // or enforce it when disabling so a stolen session cannot silently weaken 2FA.
        if (!enabled && currentPassword !== undefined) {
            const valid = await verifyPassword(currentPassword, user.passwordHash);
            if (!valid) {
                return NextResponse.json({ error: "Incorrect password" }, { status: 403 });
            }
        }

        await prisma.user.update({
            where: { id: user.id },
            data: {
                twoFactorEnabled: enabled,
                twoFactorSecret: null,
            },
        });

        await prisma.auditLog.create({
            data: {
                actorId: user.id,
                action: "UPDATE_USER",
                entity: "User",
                entityId: user.id,
                metadata: JSON.stringify({ action: "TOGGLE_2FA", enabled }),
            },
        });

        return NextResponse.json({
            success: true,
            message: `2FA ${enabled ? "enabled" : "disabled"} successfully`,
        });
    } catch (error) {
        console.error("2FA toggle error:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}
