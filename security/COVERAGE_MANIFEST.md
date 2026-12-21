# Codebase Coverage Manifest

All repository areas were inventoried via `git ls-files` and inspected across four specialized audit agents plus independent verification:

- **Backend API Routes (`src/app/api/**`):** 24/24 route files inspected (100%).
- **Core Libraries & Middleware (`src/lib/**`, `src/middleware.ts`):** 8/8 files inspected (100%).
- **Database Schema & Seed (`prisma/schema.prisma`, `prisma/seed.ts`):** 2/2 files inspected (100%).
- **Frontend Pages & Layouts (`src/app/**/page.tsx`, `layout.tsx`):** 36/36 files inspected (100%), including all 6 `"use server"` Server Action files.
- **UI Components (`src/components/**`):** 16/16 files inspected (100%).
- **Infrastructure, CI/CD & Scripts (`Dockerfile`, `docker-compose.yml`, `nginx.conf`, `k8s/*`, `.github/workflows/*`, `scripts/*`, `vercel.json`, `next.config.ts`, `capacitor.config.ts`):** 13/13 files inspected (100%).
- **Android Native Config (`AndroidManifest.xml`, `build.gradle`, `file_paths.xml`):** 3/3 security-relevant files inspected (100%).
- **Git History:** Inspected last 30 commits and searched full history for `.env*`, key files, and secret patterns.

**Limitation:** Parallel specialized subagents were executed via `research` subagents; dynamic testing was performed via Vitest unit/route regression tests rather than a live PostgreSQL + Docker runtime.
