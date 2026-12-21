import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const updateUserSchema = z.object({
    role: z.enum(["CITIZEN", "OFFICER", "DEPT_HEAD", "ADMIN", "SUPER_ADMIN"]).optional(),
    departmentId: z.string().nullable().optional(),
    regionId: z.string().nullable().optional(),
    isVerified: z.boolean().optional(),
});

export async function PATCH(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    try {
        const actor = await getCurrentUser();

        if (!actor || (actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN")) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await req.json();
        const parsed = updateUserSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Invalid data", details: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const { role, departmentId, regionId, isVerified } = parsed.data;

        // Prevent privilege escalation: only SUPER_ADMIN can assign SUPER_ADMIN
        if (role === "SUPER_ADMIN" && actor.role !== "SUPER_ADMIN") {
            return NextResponse.json({ error: "Forbidden: Only SUPER_ADMIN can assign SUPER_ADMIN role" }, { status: 403 });
        }

        const updatedUser = await prisma.$transaction(async (tx) => {
            const target = await tx.user.update({
                where: { id },
                data: {
                    role,
                    departmentId,
                    regionId,
                    isVerified,
                },
                select: {
                    id: true,
                    email: true,
                    name: true,
                    role: true,
                    departmentId: true,
                    regionId: true,
                    isVerified: true,
                    updatedAt: true,
                },
            });

            if (role === "DEPT_HEAD" && departmentId) {
                await tx.department.updateMany({
                    where: { headId: id, NOT: { id: departmentId } },
                    data: { headId: null },
                });

                await tx.department.update({
                    where: { id: departmentId },
                    data: { headId: id },
                });
            } else if (role !== undefined && role !== "DEPT_HEAD") {
                await tx.department.updateMany({
                    where: { headId: id },
                    data: { headId: null },
                });
            }

            return target;
        });

        return NextResponse.json(updatedUser);
    } catch (error) {
        console.error("Error updating user:", error);
        return NextResponse.json(
            { error: "Failed to update user" },
            { status: 500 }
        );
    }
}
