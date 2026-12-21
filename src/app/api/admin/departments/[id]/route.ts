import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const updateDepartmentSchema = z.object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    headId: z.string().nullable().optional(),
});

export async function PATCH(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    try {
        const user = await getCurrentUser();

        if (!user || (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN")) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await req.json();
        const parsed = updateDepartmentSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { error: "Invalid data", details: parsed.error.flatten() },
                { status: 400 }
            );
        }

        const { name, description, headId } = parsed.data;

        const updatedDept = await prisma.$transaction(async (tx) => {
            const dept = await tx.department.update({
                where: { id },
                data: {
                    name,
                    description,
                    headId: headId === undefined ? undefined : headId || null,
                },
            });

            if (headId) {
                await tx.user.update({
                    where: { id: headId },
                    data: {
                        role: "DEPT_HEAD",
                        departmentId: id,
                    },
                });
            }

            return dept;
        });

        return NextResponse.json(updatedDept);
    } catch (error) {
        console.error("Error updating department:", error);
        return NextResponse.json(
            { error: "Failed to update department" },
            { status: 500 }
        );
    }
}
