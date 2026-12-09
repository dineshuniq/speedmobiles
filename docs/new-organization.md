# Setting up a new, separate organization

Each organization runs as its own deployment with its own database. The new one
shares the code but no data, logins or keys with Speed Mobiles. Nothing on the
existing Vercel project or Supabase database changes.

Allow about 20 minutes.

## 1. Create the new database (Supabase)

1. Go to <https://supabase.com/dashboard> → **New project**. Pick region
   **Mumbai (ap-south-1)** and save the database password in your password manager.
2. When it is ready, click **Connect** and copy two connection strings, with your
   database password filled in:
   - **Transaction pooler** (port `6543`): the app uses this.
   - **Session pooler** (port `5432`): migrations and the setup script use this.

## 2. Create the super-admin (run once, on your laptop)

In the project folder, in PowerShell:

```powershell
$env:ORG_DATABASE_URL = "<Session pooler string from step 1>"
npm run org:create
Remove-Item Env:ORG_DATABASE_URL
```

It asks for the business name, first branch, branch code (used in Job IDs, for
example `ANN` → `ANN-12-2026-0001`), and the super-admin's name, email and password.
The password is typed hidden and never shown or saved anywhere except as a hash.
Before it changes anything, it asks you to type the database host back.

The script reads **only** `ORG_DATABASE_URL`, never `.env`. It refuses any database
that already has staff, customers or job sheets, so it cannot touch Speed Mobiles' data.

## 3. Create the new site (Vercel)

1. <https://vercel.com/new> → import the same GitHub repository → give the project
   a new name (for example `acme-repairs`). Leave the build settings as they are.
2. Under **Environment Variables**, add these. **Generate new secrets; never copy
   them from the Speed Mobiles project.**

| Name | Value |
|---|---|
| `DATABASE_URL` | Transaction pooler string (port 6543) |
| `DATABASE_URL_UNPOOLED` | Session pooler string (port 5432) |
| `BETTER_AUTH_SECRET` | new random string (command below) |
| `DEVICE_SECRET_KEY` | new random key (command below) |
| `LOOKUP_HASH_SALT` | new random string |
| `CRON_SECRET` | new random string |
| `BETTER_AUTH_URL` | `https://<new-project>.vercel.app` (or its own domain) |
| `APP_URL` | same as `BETTER_AUTH_URL` |

Generate each random value with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

3. Click **Deploy**. Each deploy applies any new database migrations before
   building, so the new database stays in step with the code automatically.

## 4. Sign in

Open the new site → **Staff sign in** with the super-admin email and password
from step 2. Then:

- **Settings → Branches**: check the first branch's address and phone (printed
  on job sheets), and add any other branches.
- **Settings → Staff & access**: add managers, front desk and technicians.
- **Settings → Device models** and **Label printing**: set up as needed.

## Good to know

- **Updates:** both sites deploy from the same `main` branch, so every change
  pushed reaches both. Each site migrates its own database.
- **Branding:** the logo and the name "Speed Mobiles" are still built into the
  code (public pages, sign-in, page titles). Job sheets use each branch's own name.
  Making the brand configurable per deployment is a separate change.
- **Keep the keys apart:** `DEVICE_SECRET_KEY` encrypts customers' device passcodes.
  Each organization must have its own, and losing it makes stored passcodes unreadable.
