# Speed Mobiles — Service Center Platform

Multi-branch repair job-sheet system for Speed Mobiles (speedmobileservice.in).

- **Public site** — services homepage + "Know your Service status" (QR link or job sheet no. + last 4 digits of mobile).
- **Front Desk** (`/desk`) — dashboard (ready for pickup, recently checked by customers), job sheet intake & printing, customers.
- **Technician** (`/tech`) — my queue, pick up unassigned jobs, status updates, remarks, tag / hand off to colleagues.
- **Admin** (`/admin`) — branches (numbering, invoice prefix, printed T&C) and staff accounts.

**Staff mobile app** (Android + iOS, Expo) lives in [`mobile/`](mobile/README.md) and uses the `/api/m` JSON API.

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
| Job sheet numbers `PREFIX/SEQ` (e.g. `S1800002026/1783`), allocated atomically per branch | `createTicket` in `src/server/actions/tickets.ts` |
| Who can do what on a ticket | `ticketCaps` in `src/server/access.ts` |
| Internal stage → customer-facing status | `STAGE_TO_PUBLIC` in `src/lib/job-sheet.ts` |
| Device password / pattern: AES-256-GCM, reveal is audited, erased 5 days after close | `src/lib/crypto-core.ts`, `src/server/purge.ts` |
| Default printed T&C (overridable per branch) | `src/lib/terms.ts` |

`DEVICE_SECRET_KEY` encrypts stored passcodes — back it up with the database; losing it makes stored passcodes unreadable.

The purge runs daily via Vercel Cron (`vercel.json`, needs `CRON_SECRET`) and also opportunistically when the Front Desk dashboard loads.

## Production notes

- Set `APP_URL` to the public domain — it is encoded in every printed QR code.
- The homepage is prerendered at build time, so `DATABASE_URL` must be available during the build.
- The lookup rate limiter is in-memory per instance; move to Redis/Upstash if you scale out.
