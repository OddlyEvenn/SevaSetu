import bcrypt from "bcryptjs";
import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "./prisma";
import type { Role } from "@prisma/client";

const JWT_COOKIE_NAME = "sevasetu_token";

const globalForJwt = globalThis as unknown as {
  __sevasetuDevJwtSecret?: Uint8Array;
};

/**
 * Resolves the JWT signing secret.
 * Fails closed in production if JWT_SECRET is missing.
 * In non-production, generates an ephemeral per-process secret if unset.
 */
export function getJwtSecret(): Uint8Array {
  const envSecret = process.env.JWT_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return new TextEncoder().encode(envSecret);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("FATAL: JWT_SECRET environment variable must be configured (min 16 chars) in production.");
  }

  if (!globalForJwt.__sevasetuDevJwtSecret) {
    console.warn("[SECURITY] JWT_SECRET not set; using ephemeral per-process development secret.");
    globalForJwt.__sevasetuDevJwtSecret = crypto.randomBytes(32);
  }
  return globalForJwt.__sevasetuDevJwtSecret;
}

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: Role;
  isVerified: boolean;
  [key: string]: unknown;
}

export async function hashPassword(password: string) {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function createAuthToken(payload: AuthTokenPayload) {
  const jwt = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
  return jwt;
}

export async function setAuthCookie(token: string) {
  const isProd = process.env.NODE_ENV === "production";
  (await cookies()).set(JWT_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd && process.env.COOKIE_SECURE !== "false",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearAuthCookie() {
  (await cookies()).delete(JWT_COOKIE_NAME);
}

export async function getAuthToken(): Promise<AuthTokenPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(JWT_COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      algorithms: ["HS256"],
    });
    return payload as unknown as AuthTokenPayload;
  } catch {
    return null;
  }
}

export async function getCurrentUser() {
  const token = await getAuthToken();
  if (!token) return null;

  const user = await prisma.user.findUnique({
    where: { id: token.sub },
  });
  return user;
}

/**
 * Centralized deny-by-default authorization helper for Server Actions and API routes.
 */
export async function requireRole(allowedRoles: Role[]) {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  if (!allowedRoles.includes(user.role)) {
    throw new Error("FORBIDDEN");
  }
  return user;
}

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_OTP_ATTEMPTS = 5;

export function generateOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashOtp(otp: string): string {
  return crypto.createHash("sha256").update(otp).digest("hex");
}

export function encodeOtpRecord(otp: string): string {
  return JSON.stringify({
    hash: hashOtp(otp),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });
}

export interface OtpVerifyResult {
  valid: boolean;
  reason?: "MISSING" | "EXPIRED" | "LOCKED" | "MISMATCH";
  updatedRecord?: string;
}

export function verifyOtpRecord(stored: string | null, candidateOtp: string): OtpVerifyResult {
  if (!stored) return { valid: false, reason: "MISSING" };

  try {
    const parsed = JSON.parse(stored) as {
      hash: string;
      expiresAt: number;
      attempts: number;
    };

    if (Date.now() > parsed.expiresAt) {
      return { valid: false, reason: "EXPIRED" };
    }

    if (parsed.attempts >= MAX_OTP_ATTEMPTS) {
      return { valid: false, reason: "LOCKED" };
    }

    const candidateHash = hashOtp(candidateOtp);
    const a = Buffer.from(parsed.hash, "hex");
    const b = Buffer.from(candidateHash, "hex");
    const match = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!match) {
      return {
        valid: false,
        reason: "MISMATCH",
        updatedRecord: JSON.stringify({
          ...parsed,
          attempts: parsed.attempts + 1,
        }),
      };
    }

    return { valid: true };
  } catch {
    return { valid: false, reason: "MISSING" };
  }
}
