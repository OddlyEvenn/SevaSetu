import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { logSecurityEvent } from "@/lib/security-log";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
};

function detectImageType(buf: Buffer): { mime: string; ext: string } | null {
    if (buf.length < 12) return null;

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return { mime: "image/jpeg", ext: "jpg" };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
    ) {
        return { mime: "image/png", ext: "png" };
    }
    // WEBP: RIFF....WEBP
    if (
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
        return { mime: "image/webp", ext: "webp" };
    }

    return null;
}

export async function POST(req: Request) {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        if (user.role === "CITIZEN" && !user.isVerified) {
            return NextResponse.json({ error: "Account verification required" }, { status: 403 });
        }

        const limit = checkRateLimit(`upload:${user.id}`, 20, 15 * 60 * 1000);
        if (!limit.allowed) {
            return NextResponse.json({ error: "Too many uploads. Please try again later." }, { status: 429 });
        }

        const formData = await req.formData();
        const file = formData.get("file") as File | null;

        if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
            return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
        }

        if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
            return NextResponse.json(
                { error: "File size must be between 1 byte and 5 MB" },
                { status: 400 }
            );
        }

        if (!ALLOWED_IMAGE_TYPES[file.type]) {
            logSecurityEvent({
                event: "UPLOAD_REJECTED_MIME",
                severity: "WARN",
                actorId: user.id,
                path: "/api/upload",
                details: { mime: file.type },
            });
            return NextResponse.json(
                { error: "Only JPEG, PNG, and WEBP images are allowed" },
                { status: 400 }
            );
        }

        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);

        if (buffer.length > MAX_UPLOAD_BYTES) {
            return NextResponse.json({ error: "File exceeds 5 MB limit" }, { status: 400 });
        }

        const detected = detectImageType(buffer);
        if (!detected) {
            logSecurityEvent({
                event: "UPLOAD_REJECTED_MAGIC_BYTES",
                severity: "WARN",
                actorId: user.id,
                path: "/api/upload",
            });
            return NextResponse.json(
                { error: "Invalid or corrupted image file" },
                { status: 400 }
            );
        }

        let imageUrl: string;
        try {
            const uploadDir = join(process.cwd(), "public", "uploads");
            await mkdir(uploadDir, { recursive: true });

            const uniqueId = crypto.randomUUID();
            const filename = `${uniqueId}.${detected.ext}`;
            const filePath = join(uploadDir, filename);

            await writeFile(filePath, buffer);
            imageUrl = `/uploads/${filename}`;
        } catch (writeErr) {
            console.warn("Local file write failed, falling back to base64 Data URL:", writeErr);
            const base64Data = buffer.toString("base64");
            imageUrl = `data:${detected.mime};base64,${base64Data}`;
        }

        return NextResponse.json({ imageUrl });
    } catch (error) {
        console.error("Upload error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
