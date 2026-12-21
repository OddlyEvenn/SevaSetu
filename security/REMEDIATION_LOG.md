# Remediation Log

| File | Summary of Security Changes |
| :--- | :--- |
| `src/lib/rate-limit.ts` | Added bounded in-memory rate limiter (`checkRateLimit`, `getClientIp`). |
| `src/lib/security-log.ts` | Added structured security event logger (`logSecurityEvent`). |
| `src/lib/auth.ts` | Removed `"insecure-dev-secret"` fallback (fail-closed in prod); fixed `Secure` cookie flag; added `requireRole()`, `generateOtp()` (`crypto.randomInt`), `encodeOtpRecord()` (SHA-256), `verifyOtpRecord()` (10m TTL, 5-attempt lockout, `timingSafeEqual`). |
| `src/middleware.ts` | Removed `"insecure-dev-secret"` fallback; enforced `HS256`; added security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`, `HSTS`). |
| `next.config.ts` | Added `headers()` configuration with clickjacking and MIME-sniffing protections. |
| `src/app/admin/settings/page.tsx` | Added `requireRole(["ADMIN", "SUPER_ADMIN"])` to `updateSettings`, `createSlaRule`, `toggleSetting`; allowlisted setting keys. |
| `src/app/admin/vehicles/page.tsx` | Added `requireRole(["ADMIN", "SUPER_ADMIN"])` to `createVehicle` and `deleteVehicle`. |
| `src/app/admin/departments/new/page.tsx` | Added `requireRole(["ADMIN", "SUPER_ADMIN"])` to `createDepartment`. |
| `src/app/admin/grievances/[id]/page.tsx` | Added `ADMIN`/`SUPER_ADMIN` role check, route-param `id` binding, and status validation in `adminUpdateGrievance` & `adminDeleteGrievance`. |
| `src/app/dept-head/grievances/[id]/page.tsx` | Re-authenticated `DEPT_HEAD`, bound route `id`, verified grievance & officer department membership. |
| `src/app/officer/grievances/[id]/page.tsx` | Re-authenticated `OFFICER`, bound route `id`, verified `assignedToId === actor.id`. |
| `src/app/api/auth/login/route.ts` | Added IP & email rate limiting; switched to `generateOtp()` + `encodeOtpRecord()`. |
| `src/app/api/auth/2fa/verify/route.ts` | Added IP & userId rate limiting; enforced OTP expiry, attempt lockout, and hashed comparison. |
| `src/app/api/auth/2fa/toggle/route.ts` | Added Zod validation and optional `currentPassword` verification when disabling 2FA. |
| `src/app/api/auth/me/route.ts` | Added explicit Prisma `select` on `full=true` to exclude `passwordHash` and `twoFactorSecret`. |
| `src/app/api/auth/verify/route.ts` | Added rate limiting, safe `Date` parsing, and uniform error messages to prevent Aadhar/DOB enumeration. |
| `src/app/api/auth/register/route.ts` | Added IP rate limiting, password length bounds (`8..128`), and generic duplicate-email response. |
| `src/app/api/auth/change-password/route.ts` | Added rate limiting and `min(8).max(128)` password policy. |
| `src/app/api/admin/users/[id]/route.ts` | Added Zod validation, `select` excluding sensitive fields, and restricted `SUPER_ADMIN` assignment to `SUPER_ADMIN`. |
| `src/app/api/admin/departments/[id]/route.ts` | Added Zod validation for `name`, `description`, `headId`. |
| `src/app/api/upload/route.ts` | Enforced `isVerified`, rate limiting, 5 MB limit, MIME allowlist, and magic-byte detection (`jpg`/`png`/`webp`). |
| `src/app/api/analyze-image/route.ts` | Enforced `isVerified`, rate limiting, 5 MB limit, MIME allowlist, and sanitized 500 error output. |
| `src/app/api/chat/route.ts` | Required authentication, rate limiting, RBAC/ownership check on grievance lookup, `currentPath` regex sanitization, `max_tokens: 512`. |
| `src/app/api/chat/video/route.ts` | Blocked `CITIZEN` (403); required `targetId` for `SIGNAL` and unicast via `streamManager.broadcast`. |
| `src/lib/sla-enforcer.ts` | Replaced non-atomic lock with conditional `updateMany` to prevent concurrent duplicate escalations. |
| `nginx.conf` | Added `server_tokens off`, `client_max_body_size 10m`, rate limiting, security headers, `$remote_addr` forwarding; removed `X-Handled-By`. |
| `docker-compose.yml` | Removed hardcoded credentials and port `5432` exposure; added resource limits. |
| `k8s/deployment.yaml`, `k8s/services.yaml` | Added `securityContext`, pinned image tag `1.0.0`, fixed `apiVersion: apps/v1` in HPA. |
| `.dockerignore`, `scripts/start.sh` | Fixed `docker-compose.yml` casing, excluded `.env*`/`*.db`/`uploads`/`security`; removed unconditional `--accept-data-loss` & `db seed`. |
| `android/app/src/main/AndroidManifest.xml` | Set `android:allowBackup="false"` and `android:usesCleartextTraffic="false"`. |
| `.github/workflows/ci.yml`, `verify.yml` | Added `npm ci`, `npm audit --omit=dev --audit-level=critical`, and `npm test` gates. |
| `package.json`, `package-lock.json` | Ran `npm audit fix` and upgraded `next` to `16.5.3`. |
