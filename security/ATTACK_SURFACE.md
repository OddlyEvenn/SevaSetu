# SevaSetu Attack Surface Inventory

## 1. Public & Unauthenticated Entry Points
- `GET /`, `/login`, `/register`, `/maintenance`
- `POST /api/auth/login` (rate-limited: 20/15m IP, 10/15m email)
- `POST /api/auth/register` (rate-limited: 10/1h IP)
- `POST /api/auth/2fa/verify` (rate-limited: 15/15m IP, 10/15m userId)
- `GET /api/system/maintenance` (read-only status)
- `GET /api/departments` (public department list)

## 2. Authenticated Citizen Entry Points
- `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password`, `POST /api/auth/2fa/toggle`
- `POST /api/auth/verify` (Aadhar verification against `VerificationDataset`)
- `GET / POST /api/grievances` (citizen grievance listing & submission)
- `POST /api/upload` (verified users; 5 MB JPEG/PNG/WEBP only)
- `POST /api/analyze-image` (verified users; 5 MB JPEG/PNG/WEBP AI vision)
- `POST /api/chat` (authenticated; RBAC-scoped grievance lookup + Groq AI)
- `GET / PATCH /api/notifications`

## 3. Staff & Admin Entry Points
- `GET /api/chat/messages`, `POST /api/chat/send`, `POST /api/chat/seen`, `GET /api/chat/unread`, `GET /api/chat/stream` (Staff only; `CITIZEN` blocked)
- `POST /api/chat/video` (Staff only; `START`/`STOP` restricted to `SUPER_ADMIN`; `SIGNAL` unicast to `targetId`)
- `GET / POST /api/admin/users`, `PATCH /api/admin/users/[id]` (`ADMIN` / `SUPER_ADMIN`; `SUPER_ADMIN` assignment restricted to `SUPER_ADMIN`)
- `PATCH /api/admin/departments/[id]` (`ADMIN` / `SUPER_ADMIN`)

## 4. Next.js Server Actions (`"use server"`)
- `/admin/settings`: `updateSettings`, `createSlaRule`, `toggleSetting` (`ADMIN` / `SUPER_ADMIN`)
- `/admin/vehicles`: `createVehicle`, `deleteVehicle` (`ADMIN` / `SUPER_ADMIN`)
- `/admin/departments/new`: `createDepartment` (`ADMIN` / `SUPER_ADMIN`)
- `/admin/grievances/[id]`: `adminUpdateGrievance`, `adminDeleteGrievance` (`ADMIN` / `SUPER_ADMIN`)
- `/dept-head/grievances/[id]`: `assignOfficer`, `updateStatus` (`DEPT_HEAD` + department ownership)
- `/officer/grievances/[id]`: `updateStatus` (`OFFICER` + assignment ownership)

## 5. Infrastructure & Mobile Surfaces
- `nginx.conf`: Port 80 reverse proxy (`client_max_body_size 10m`, rate limiting, security headers)
- `docker-compose.yml`: `app`, `db` (internal `sevasetu_net` only), `nginx`
- `k8s/deployment.yaml`, `k8s/services.yaml`: K8s LoadBalancer + HPA
- `android/app/src/main/AndroidManifest.xml`: Capacitor WebView pointing to `https://seva-setu-azure.vercel.app/`
