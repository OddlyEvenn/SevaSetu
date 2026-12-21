import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { streamManager } from "@/lib/stream-manager";
import { z } from "zod";

const videoCallSchema = z.object({
    type: z.enum(["START", "STOP", "JOIN", "SIGNAL"]),
    roomId: z.string().optional(),
    targetId: z.string().optional(),
    signalData: z.any().optional(),
});

export async function POST(req: Request) {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        if (user.role === "CITIZEN") {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const body = await req.json();
        const parsed = videoCallSchema.safeParse(body);

        if (!parsed.success) {
            return NextResponse.json({ error: "Invalid action" }, { status: 400 });
        }

        const { type, roomId, targetId, signalData } = parsed.data;

        if ((type === "START" || type === "STOP") && user.role !== "SUPER_ADMIN") {
            return NextResponse.json({ error: "Unauthorized. Level 5 clearance required." }, { status: 403 });
        }

        const eventData = {
            type,
            callerId: user.id,
            callerName: user.name,
            roomId: roomId || `room-${Date.now()}`,
            targetId,
            signalData,
            timestamp: new Date().toISOString(),
        };

        // Scope SIGNAL events to targetId (required for SIGNAL) instead of broadcasting to all staff
        if (type === "SIGNAL") {
            if (!targetId) {
                return NextResponse.json({ error: "targetId is required for SIGNAL" }, { status: 400 });
            }
            await streamManager.broadcast({ sseType: "video-call", ...eventData }, targetId);
        } else {
            await streamManager.broadcast({ sseType: "video-call", ...eventData });
        }

        return NextResponse.json({ success: true, ...eventData });
    } catch (error) {
        console.error("Video call error:", error);
        return NextResponse.json({ error: "Failed to process video call action" }, { status: 500 });
    }
}
