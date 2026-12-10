# Speed Mobiles — Service Center Platform

Multi-branch repair job-sheet system for Speed Mobiles (speedmobileservice.in).

- **Public site**: a services homepage plus "Know your Service status" (QR link, or Job ID + last 4 digits of the mobile).
- **Front Desk** (`/desk`): the dashboard, job intake (device catalogue, mandatory delivery date and time), the QA desk for jobs they booked, payments (UPI reference / cash counter), warranty search, customers, and TSC label printing.
- **Technician** (`/tech`): their queue and picking up unassigned jobs. Every move is an **Action & Proof** log entry (no free stage picker). Parts are fitted from stock through the log. **Send to QA** locks the job.
- **Manager** (`/manage`): team workload, escalations (overdue / QA returns / unassigned / stuck), the QA desk, an action log per person, analytics, inventory and label templates for their branches.
- **Admin** (`/admin`): everything a manager has across all branches, plus branches (Location ID, numbering, T&C), staff (roles + multiple branches) and finance.

**Staff mobile app** (Android + iOS, Expo) lives in [`mobile/`](mobile/README.md) and uses the `/api/m` JSON API. It covers the same roles, including the manager's Team/QA/Stock tabs, the work log, QA decisions, payments, warranty, notifications, analytics and stock (receive with batch + product codes, trace, CSV import).

Stack: Next.js 16 (App Router, Cache Components) · Postgres 17 · Drizzle ORM · Better Auth (admin plugin) · Tailwind v4.

## Local setup

```bash
cp .env.example .env          # then fill in the secrets (see comments in the file)
npm install
npm run db:up                 # Postgres in Docker on :5433
npm run db:migrate
npm run db:seed               # branches + bootstrap admin (SEED_ADMIN_* in .env)
npm run db:seed:demo          # optional: demo staff + 8 job sheets (SEED_STAFF_PASSWORD)
npm run dev
```

## Test logins (test data only)

All accounts use the password **`Speed@123`** (local and the Supabase test database).

| Role | Email | Branch |
| --- | --- | --- |
| Admin | `admin@speedmobiles.local` | All |
| Front Desk | `desk.tambaram@speedmobiles.local` | Tambaram |
| Front Desk | `desk.pallavaram@speedmobiles.local` | Pallavaram |
| Technician | `arun@speedmobiles.local` | Tambaram |
| Technician | `vignesh@speedmobiles.local` | Tambaram |
| Technician | `suresh@speedmobiles.local` | Pallavaram |

Customer status check: `/status` → job sheet `S1800002026/1783`, last 4 digits `2345`.

To reset every login to one password: `TEST_PASSWORD=... npx tsx scripts/reset-test-passwords.ts`.
**Before real customer data goes in, change all of these** (Admin → Staff → Reset password).

## Key rules

| Topic | Where |
| --- | --- |
| Job ID `[LOC]-[MM]-[YYYY]-[SEQ]` (e.g. `TBM-12-2026-0007`), allocated atomically per branch; the sequence resets monthly / yearly / never per branch. Branches without a Location ID keep the legacy `PREFIX/SEQ` | `allocateJobNumber` in `src/server/services/tickets.ts` |
| Who can do what on a ticket (role + branch scope; staff may work at several branches) | `ticketCaps` / `scopeOf` in `src/server/access.ts`, `src/lib/permissions.ts` |
| Technician moves, QA lock / approve / reject, payments | `src/server/services/workflow.ts`; transitions in `TECH_TRANSITIONS` (`src/lib/job-sheet.ts`) |
| Stock: Category → Device, batch + unique product code per unit, deduction in the same transaction as the work log, append-only audit (DB trigger) | `src/server/services/inventory.ts`, `drizzle/0005_manager_qc_labels.sql` |
| TSC TTP-450 labels: per-branch templates, field checklist, auto-fit text, print angle, test print, multiple labels per job; browser print (`/print/label/[id]`) or raw TSPL (`.prn`) | `src/lib/labels.ts`, `/manage/labels` |
| Internal stage → customer-facing status | `STAGE_TO_PUBLIC` in `src/lib/job-sheet.ts` |
| Device password / pattern: AES-256-GCM, reveal is audited, erased 5 days after close | `src/lib/crypto-core.ts`, `src/server/purge.ts` |
| Default printed T&C (overridable per branch) | `src/lib/terms.ts` |

`DEVICE_SECRET_KEY` encrypts stored passcodes — back it up with the database; losing it makes stored passcodes unreadable.

The purge runs daily via Vercel Cron (`vercel.json`, needs `CRON_SECRET`) and also opportunistically when the Front Desk dashboard loads.

## Production notes

- Set `APP_URL` to the public domain — it is encoded in every printed QR code.
- The homepage is prerendered at build time, so `DATABASE_URL` must be available during the build.
- The lookup rate limiter is in-memory per instance; move to Redis/Upstash if you scale out.
