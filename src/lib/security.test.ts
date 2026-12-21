import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import {
  getJwtSecret,
  generateOtp,
  encodeOtpRecord,
  verifyOtpRecord,
  MAX_OTP_ATTEMPTS,
} from "./auth";
import { checkRateLimit } from "./rate-limit";

const mockGrievanceFindUnique = vi.fn();
const mockUserFindUnique = vi.fn();

vi.mock("next/headers", () => ({
  cookies: vi.fn(() => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  })),
}));

vi.mock("./prisma", () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => mockUserFindUnique(...args),
    },
    grievance: {
      findUnique: (...args: unknown[]) => mockGrievanceFindUnique(...args),
    },
  },
}));

describe("Security Regression Suite", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("JWT Secret Fail-Closed Policy", () => {
    it("throws in production when JWT_SECRET is missing", () => {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.JWT_SECRET;
      expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
    });

    it("rejects tokens signed with legacy hardcoded insecure-dev-secret", async () => {
      process.env.JWT_SECRET = "a-strong-test-secret-of-at-least-32-bytes";
      const forgedToken = await new SignJWT({ sub: "admin-1", role: "SUPER_ADMIN" })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode("insecure-dev-secret"));

      const { jwtVerify } = await import("jose");
      await expect(jwtVerify(forgedToken, getJwtSecret())).rejects.toThrow();
    });
  });

  describe("2FA OTP Hashing, Expiration & Lockout", () => {
    it("hashes OTP and does not store plaintext", () => {
      const otp = generateOtp();
      expect(otp).toMatch(/^\d{6}$/);
      const record = encodeOtpRecord(otp);
      expect(record).not.toContain(otp);
    });

    it("verifies valid OTP and locks out after MAX_OTP_ATTEMPTS", () => {
      const otp = "123456";
      let record: string | null = encodeOtpRecord(otp);

      for (let i = 0; i < MAX_OTP_ATTEMPTS; i++) {
        const res = verifyOtpRecord(record, "000000");
        expect(res.valid).toBe(false);
        expect(res.reason).toBe("MISMATCH");
        record = res.updatedRecord ?? record;
      }

      const lockedRes = verifyOtpRecord(record, otp);
      expect(lockedRes.valid).toBe(false);
      expect(lockedRes.reason).toBe("LOCKED");
    });

    it("rejects expired OTP records", () => {
      const record = JSON.stringify({
        hash: "00".repeat(32),
        expiresAt: Date.now() - 1000,
        attempts: 0,
      });
      const res = verifyOtpRecord(record, "123456");
      expect(res.valid).toBe(false);
      expect(res.reason).toBe("EXPIRED");
    });
  });

  describe("Rate Limiter", () => {
    it("blocks requests exceeding the configured window limit", () => {
      const key = `test-rl-${Date.now()}`;
      expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
      expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
      expect(checkRateLimit(key, 2, 60_000).allowed).toBe(false);
    });
  });

  describe("API Endpoint Authorization & Validation", () => {
    it("POST /api/chat rejects unauthenticated callers with 401", async () => {
      const authMod = await import("./auth");
      vi.spyOn(authMod, "getCurrentUser").mockResolvedValueOnce(null);

      const { POST } = await import("../app/api/chat/route");
      const req = new NextRequest("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "status of abcdefghijk123" }),
        headers: { "content-type": "application/json" },
      });

      const res = await POST(req);
      expect(res.status).toBe(401);
    });

    it("POST /api/chat prevents IDOR grievance lookup across citizens", async () => {
      process.env.GROQ_API_KEY = "test-groq-key";
      const authMod = await import("./auth");
      vi.spyOn(authMod, "getCurrentUser").mockResolvedValueOnce({
        id: "citizen-A",
        role: "CITIZEN",
        departmentId: null,
      } as never);

      mockGrievanceFindUnique.mockResolvedValueOnce({
        title: "Confidential Grievance",
        status: "SUBMITTED",
        priority: "HIGH",
        citizenId: "citizen-B",
        assignedToId: null,
        departmentId: "dept-1",
      });

      const { POST } = await import("../app/api/chat/route");
      const req = new NextRequest("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: "status of grievance12345" }),
        headers: { "content-type": "application/json" },
      });

      const res = await POST(req);
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.response).not.toContain("Confidential Grievance");
    });

    it("POST /api/chat/video blocks CITIZEN role with 403", async () => {
      const authMod = await import("./auth");
      vi.spyOn(authMod, "getCurrentUser").mockResolvedValueOnce({
        id: "citizen-1",
        name: "Citizen",
        role: "CITIZEN",
      } as never);

      const { POST } = await import("../app/api/chat/video/route");
      const req = new Request("http://localhost/api/chat/video", {
        method: "POST",
        body: JSON.stringify({ type: "SIGNAL", signalData: { sdp: "test" } }),
        headers: { "content-type": "application/json" },
      });

      const res = await POST(req);
      expect(res.status).toBe(403);
    });

    it("POST /api/upload rejects SVG/HTML uploads and spoofed magic bytes", async () => {
      const authMod = await import("./auth");
      vi.spyOn(authMod, "getCurrentUser").mockResolvedValue({
        id: "user-1",
        role: "CITIZEN",
        isVerified: true,
      } as never);

      const { POST } = await import("../app/api/upload/route");

      // 1. Reject SVG MIME
      const svgForm = new FormData();
      svgForm.append("file", new File(["<svg onload=alert(1)>"], "xss.svg", { type: "image/svg+xml" }));
      const svgRes = await POST(new Request("http://localhost/api/upload", { method: "POST", body: svgForm }));
      expect(svgRes.status).toBe(400);

      // 2. Reject spoofed image/png MIME with HTML bytes
      const spoofForm = new FormData();
      spoofForm.append("file", new File(["<html><body>xss</body></html>"], "fake.png", { type: "image/png" }));
      const spoofRes = await POST(new Request("http://localhost/api/upload", { method: "POST", body: spoofForm }));
      expect(spoofRes.status).toBe(400);
    });

    it("GET /api/auth/me?full=true never leaks passwordHash or twoFactorSecret", async () => {
      const authMod = await import("./auth");
      vi.spyOn(authMod, "getCurrentUser").mockResolvedValueOnce({
        id: "user-1",
        name: "Test User",
        email: "test@example.com",
        role: "CITIZEN",
        isVerified: true,
        twoFactorEnabled: true,
        passwordHash: "$2a$10$secret",
        twoFactorSecret: "secret-otp",
      } as never);

      mockUserFindUnique.mockImplementationOnce((args: { select?: Record<string, unknown> }) => {
        // Ensure select explicitly excludes sensitive fields
        expect(args.select).toBeDefined();
        expect(args.select?.passwordHash).toBeUndefined();
        expect(args.select?.twoFactorSecret).toBeUndefined();
        return Promise.resolve({
          id: "user-1",
          name: "Test User",
          email: "test@example.com",
          role: "CITIZEN",
          isVerified: true,
          twoFactorEnabled: true,
        });
      });

      const { GET } = await import("../app/api/auth/me/route");
      const res = await GET(new Request("http://localhost/api/auth/me?full=true"));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.passwordHash).toBeUndefined();
      expect(json.twoFactorSecret).toBeUndefined();
    });
  });
});
