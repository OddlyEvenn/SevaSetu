# Dependency & Supply Chain Audit

## 1. Baseline (`npm audit` before remediation)
- **Total:** 33 vulnerabilities (5 critical, 19 high, 8 moderate, 1 low)
- **Key Critical/High Packages:** `next@16.1.6` (critical), `@capacitor/android` (critical), `tar` (critical), `cross-spawn` (critical), `vite` (critical), `nodemailer` (high), `zod` (high), `prisma` (high), `sharp` (high), `postcss` (high).

## 2. Remediations Applied
1. Executed `npm audit fix` (compatible non-breaking updates).
2. Upgraded `next` from `16.1.6` to `16.5.3` (resolving critical HTTP request smuggling and DoS advisories).
3. Generated CycloneDX 1.5 SBOM (`security/sbom.json`, 832 components).

## 3. Post-Remediation Status
- **Production Dependencies (`npm audit --omit=dev`):** **0 critical**, 6 high, 2 moderate (8 total).
  - `nodemailer <=10.1.3` (high — upgrade to `10.6.10` is a breaking major change; deferred to avoid SMTP regression without live SMTP testing).
  - `prisma` / `@prisma/config` / `deepmerge-ts` / `effect` / `tar` / `glob` / `minimatch` (transitive CLI/build advisories).
- **Full Tree (`npm audit`):** 0 critical, 7 high, 8 moderate (15 total).
