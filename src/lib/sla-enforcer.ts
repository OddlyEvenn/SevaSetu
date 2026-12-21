import { prisma } from "./prisma";

/**
 * Globally checks for overdue grievances and escalates them.
 * Uses an atomic conditional update on LAST_SLA_RUN to prevent concurrent duplicate escalations.
 */
export async function enforceSla() {
    try {
        const now = new Date();
        const COOLDOWN_MS = 5 * 60 * 1000; // 5 Minutes

        const lastRun = await prisma.systemSetting.findUnique({
            where: { key: "LAST_SLA_RUN" }
        });

        if (lastRun && (now.getTime() - new Date(lastRun.value).getTime() < COOLDOWN_MS)) {
            return;
        }

        // Atomic lock acquisition: only one concurrent caller succeeds
        if (lastRun) {
            const acquired = await prisma.systemSetting.updateMany({
                where: { key: "LAST_SLA_RUN", value: lastRun.value },
                data: { value: now.toISOString() },
            });
            if (acquired.count === 0) return;
        } else {
            try {
                await prisma.systemSetting.create({
                    data: { key: "LAST_SLA_RUN", value: now.toISOString(), type: "STRING" },
                });
            } catch {
                // Another concurrent request created the lock row first
                return;
            }
        }

        const overdueGrievances = await prisma.grievance.findMany({
            where: {
                slaDueAt: { lt: now },
                status: { notIn: ["ESCALATED", "RESOLVED", "CLOSED"] },
                OR: [
                    { priority: { not: "URGENT" } },
                    { status: { not: "ESCALATED" } }
                ]
            },
            select: {
                id: true,
                departmentId: true,
                title: true,
                status: true,
                priority: true
            }
        });

        if (overdueGrievances.length === 0) return;

        for (const g of overdueGrievances) {
            await prisma.grievance.update({
                where: { id: g.id },
                data: {
                    status: "ESCALATED",
                    priority: "URGENT"
                }
            });

            await prisma.grievanceStatusHistory.create({
                data: {
                    grievanceId: g.id,
                    fromStatus: g.status,
                    toStatus: "ESCALATED",
                    changedById: null,
                    note: "Automatically escalated due to SLA breach."
                }
            });

            if (g.departmentId) {
                const recipients = await prisma.user.findMany({
                    where: {
                        OR: [
                            { departmentId: g.departmentId, role: "DEPT_HEAD" },
                            { role: { in: ["ADMIN", "SUPER_ADMIN"] } }
                        ]
                    },
                    select: { id: true }
                });

                for (const recipient of recipients) {
                    await prisma.notification.create({
                        data: {
                            userId: recipient.id,
                            title: "🚨 SLA BREACH ALERT!",
                            message: `Grievance #${g.id.substring(0, 8)} ("${g.title}") has breached its SLA and is now ESCALATED.`,
                            type: "URGENT",
                            grievanceId: g.id
                        }
                    });
                }
            }

            await prisma.auditLog.create({
                data: {
                    action: "UPDATE_GRIEVANCE_STATUS",
                    grievanceId: g.id,
                    entity: "Grievance",
                    entityId: g.id,
                    metadata: JSON.stringify({ reason: "SLA_BREACH", oldStatus: g.status, newStatus: "ESCALATED" }),
                    actorId: null
                }
            });
        }
    } catch (error) {
        console.error("SLA Enforcement Error:", error);
    }
}
