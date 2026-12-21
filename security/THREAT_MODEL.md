# SevaSetu Threat Model (STRIDE)

## 1. System Architecture & Trust Boundaries

SevaSetu is a municipal grievance and fleet management platform built on Next.js 16 (App Router), PostgreSQL via Prisma, Groq/Gemini AI APIs, Nodemailer SMTP, and a Capacitor Android WebView client.

### Trust Boundaries
1. **TB-1: Untrusted Client (Browser / Capacitor WebView) ↔ Next.js Edge Middleware & API Routes**
   - `/api/*` routes are excluded from `src/middleware.ts` and must enforce authentication, verification, and RBAC independently.
   - Next.js `"use server"` Server Actions are public HTTP POST endpoints and must not rely on outer Server Component render checks.
2. **TB-2: Next.js Application ↔ PostgreSQL Database**
   - Parameterized via Prisma ORM (`DATABASE_URL` / `DIRECT_URL`).
3. **TB-3: Next.js Application ↔ External AI & SMTP Services**
   - Untrusted user prompts and uploaded images cross to Groq, Google Gemini, and SMTP servers.
4. **TB-4: Privilege Tiers (`CITIZEN` ↔ `OFFICER` ↔ `DEPT_HEAD` ↔ `ADMIN` ↔ `SUPER_ADMIN`)**
   - Cross-tenant / cross-department / cross-user grievance and PII isolation.

---

## 2. STRIDE Analysis

| Component | Category | Threat | Impact | Mitigation Implemented |
| :--- | :--- | :--- | :--- | :--- |
| **JWT Auth (`auth.ts`, `middleware.ts`)** | **Spoofing / EoP** | Forged JWTs using hardcoded `"insecure-dev-secret"` fallback; missing `Secure` cookie flag outside Vercel | Full auth & `SUPER_ADMIN` bypass; session hijacking over HTTP | Fail-closed `getJwtSecret()` in production; `HS256` algorithm pinning; `Secure` cookie in all production envs |
| **2FA OTP (`login`, `2fa/verify`)** | **Spoofing** | Brute-force of 6-digit OTP without expiry, lockout, or rate limit; weak `Math.random()` | Account takeover | `crypto.randomInt`, SHA-256 hashed OTP, 10-min TTL, 5-attempt lockout, rate limiting |
| **Server Actions (`"use server"`)** | **Elevation of Privilege / Tampering** | Direct `Next-Action` POST bypassing page-level checks; tampering hidden `grievanceId` | Unauthorized admin actions & cross-department IDOR | `requireRole` + re-auth inside every Server Action; route-param `id` enforcement |
| **AI Chat (`/api/chat`)** | **Info Disclosure / Tampering / DoS** | Unauthenticated access, grievance IDOR, `currentPath` prompt injection, unbounded tokens | Private grievance leakage, quota exhaustion | Auth required, RBAC/ownership check, path regex sanitization, `max_tokens: 512`, rate limit |
| **File Upload (`/api/upload`)** | **Tampering / Stored XSS / DoS** | Uploading `.svg`/`.html` served same-origin from `public/uploads/`; unbounded file size | Stored XSS, disk/memory exhaustion | 5 MB cap, MIME allowlist + magic-byte verification (`jpg`/`png`/`webp`), verified-user check |
| **WebRTC Signaling (`/api/chat/video`)** | **Info Disclosure / Spoofing** | `CITIZEN` sending `JOIN`/`SIGNAL`; broadcasting `SIGNAL` to all staff | Metadata leakage, signaling injection | `CITIZEN` blocked (403); `SIGNAL` requires `targetId` and is unicast |
| **SLA Enforcer (`sla-enforcer.ts`)** | **Tampering / Race Condition** | Non-atomic `LAST_SLA_RUN` read-then-upsert | Duplicate escalations & notifications | Atomic `updateMany` conditional lock |
| **Docker / Nginx / K8s** | **Info Disclosure / DoS** | Hardcoded DB creds, exposed port 5432, missing security headers, `--accept-data-loss` on boot | DB compromise, clickjacking, data loss | Parameterized env vars, internal DB network, security headers, safe `start.sh` |
