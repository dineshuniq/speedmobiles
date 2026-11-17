# Speed Mobiles Staff (Android + iOS)

Expo SDK 58 · expo-router · React Query. One app; the experience is chosen by the signed-in role.

| Role | Home | Dock |
| --- | --- | --- |
| Specialist | **Bench**: own jobs sorted overdue → due today → soonest, one-tap “next stage” with Undo | Bench · **Scan** · Tagged |
| Front desk | **Counter**: search-or-scan, ready-for-pickup with Call / WhatsApp / Hand over | Counter · **New job** · Jobs |
| Admin | **Pulse**: exceptions first (overdue, unassigned, approval), branch health, month totals | Pulse · Team · Branches |

Shared: ticket screen adapts to server-sent permissions (`caps`), passcode behind Face ID / fingerprint, auto-hides after 20 s and every reveal is logged; scan opens a job from the device-tag barcode or the job-sheet QR.

## Run it on your phone

```bash
cd mobile
npm install
npx expo start          # scan the QR with Expo Go (Android) or the Camera app (iOS)
```

The app talks to `https://speedmobiles.vercel.app` by default. To use a local server, create `mobile/.env.local`:

```
EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:3000
```

Test logins: see the root README (all use `Speed@123` on test data).

> In Expo Go on iOS, Face ID isn’t available, so the passcode reveal skips the biometric prompt there. Use a development or store build to get the full Face ID gate.

## Checks

```bash
npx tsc --noEmit && npx expo lint && npx expo-doctor
```

## Ship to stores (EAS)

```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform all     # bundle id / package: in.speedmobileservice.staff
npx eas-cli@latest submit --platform all
```

Backend: `src/server/mobile/api.ts` in the web app (`/api/m/*`, bearer-token auth).
