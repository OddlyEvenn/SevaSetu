# Security Baseline

- **Authentication:** `HS256` JWT in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookie `sevasetu_token`; 7-day expiry; fail-closed `JWT_SECRET` (min 16 chars) in production.
- **Password Hashing:** `bcryptjs` with 12 salt rounds; minimum 8 characters, maximum 128 characters.
- **2FA:** 6-digit `crypto.randomInt` OTP stored as SHA-256 hash with 10-minute TTL and 5-attempt lockout.
- **Authorization:** Deny-by-default RBAC (`CITIZEN`, `OFFICER`, `DEPT_HEAD`, `ADMIN`, `SUPER_ADMIN`) enforced in `middleware.ts`, API routes, and inside every `"use server"` Server Action.
- **File Uploads:** Authenticated & verified users only; 5 MB limit; strict JPEG/PNG/WEBP MIME and magic-byte validation.
- **HTTP Headers:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Content-Security-Policy` (`frame-ancestors 'self'; object-src 'none'`), `HSTS` in production.
- **CI/CD Gates:** `npm ci`, `npm audit --omit=dev --audit-level=critical`, `tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`.
