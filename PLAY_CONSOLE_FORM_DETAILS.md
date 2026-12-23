# Google Play Console Form Details — Mr.iFix

Generated from the source code and configuration of `mobile/` (`in.speedmobileservice.staff`).
Verified values are cited from source files; recommended copy is marked **Suggested**; missing or external business details are marked **NEEDS MANUAL CONFIRMATION**.

---

## 1. App Details

| Field | Value | Source / Status |
| --- | --- | --- |
| **App name** | `Mr.iFix` | **Verified** (`mobile/app.json` → `expo.name`) |
| **Default language** | `English (United States)` or `English (India)` | **NEEDS MANUAL CONFIRMATION** (app UI copy is in English; `en-IN` date/INR formatting used in `mobile/src/lib/format.ts`) |
| **App category** | `Business` | **Suggested** (internal service-center operations app) |
| **App type** | `App` | **Verified** (not a game) |

### Short description (within 80 characters) — Suggested
> `Repair job-sheet, QA, inventory & counter app for Speed Mobiles staff.`
*(70 characters)*

### Full description (within 4,000 characters) — Suggested
> Mr.iFix is the official internal operations app for Speed Mobiles (`speedmobileservice.in`) service center teams. Built for Technicians/Specialists, Front Desk staff, Managers, and Administrators, the app adapts to your signed-in role and branch permissions.
>
> **For Technicians / Specialists**
> - View your assigned bench sorted by urgency (overdue, due today, soonest)
> - Pick up unassigned jobs in your branch
> - Move jobs through repair stages and send completed repairs to QA
> - Fit spare parts from branch stock and scan barcodes or QR codes
> - Reveal customer device passcodes behind biometric verification (Fingerprint / Face ID) with automatic hiding and audit logging
>
> **For Front Desk**
> - Create new repair job sheets with customer lookup, device catalog, intake checklist, security pattern/passcode, and delivery target
> - Search jobs or scan job-sheet QR codes and device-tag barcodes
> - Manage ready-for-pickup devices with one-tap Call, WhatsApp, payment recording (cash / UPI reference), and handover
> - Look up part and job warranty coverage
>
> **For Managers & Administrators**
> - Monitor branch health, overdue jobs, unassigned jobs, and pending approvals
> - Approve or return jobs at the QA desk
> - Manage inventory, receive stock with batch and product codes, trace parts, and import CSV stock lists
> - Review analytics, staff action logs, staff accounts, and branch settings
>
> *Note: An authorized Speed Mobiles staff account is required to sign in.*

*(1,528 characters)*

---

## 2. Store Listing Assets

| Asset | Play Console Requirement | Current Repo Status | Source |
| --- | --- | --- | --- |
| **App icon** | `512 × 512` PNG (32-bit, max 1024 KB) | `mobile/assets/images/icon.png` is **1024 × 1024** PNG (needs resize/export to `512 × 512` for Play Console upload; adaptive icon foreground/background are also `1024 × 1024`) | **Verified** (`mobile/assets/images/icon.png`) |
| **Feature graphic** | `1024 × 500` PNG or JPEG | **Missing** (`speed-logo.png` is `1580 × 706`, wrong aspect ratio for Play Console `1024 × 500`) | **Missing asset** |
| **Phone screenshots** | Minimum 2 screenshots (16:9 or 9:16, min 320 px, max 3840 px) | **Missing** (no store screenshots in repo) | **Missing asset** |
| **Tablet screenshots** | Optional unless targeting tablets; 7-inch and 10-inch screenshots recommended (`16:9` or `9:16`) | **Missing** (no tablet screenshots in repo; `app.json` only sets `ios.supportsTablet: true`) | **Missing asset** |

### Suggested Screenshot Captions
1. **Bench & Counter**: *"Track overdue, in-repair, and ready-for-pickup jobs at a glance."*
2. **Fast Job Intake**: *"Create repair job sheets in seconds with QR & barcode scanning."*
3. **One-Tap Stage Updates**: *"Move repairs from diagnosis to QA and customer handover."*
4. **Stock & Batch Traceability**: *"Receive parts with product codes and monitor low-stock alerts."*
5. **Multi-Branch Pulse**: *"Monitor branch workload, QA approvals, and revenue in real time."*

### Missing Assets Summary
- `512 × 512` PNG Play Store icon (resize from `mobile/assets/images/icon.png`)
- `1024 × 500` Feature graphic
- Minimum 2 Phone screenshots (and Tablet screenshots if publishing for tablets)

---

## 3. App Content

| Declaration / Section | Value / Answer | Evidence / Notes |
| --- | --- | --- |
| **Privacy Policy URL** | **NEEDS MANUAL CONFIRMATION** | No privacy policy URL is present in `mobile/app.json`, `README.md`, or `src/`. You must host your Privacy Policy on a public HTTPS URL (e.g., on `speedmobileservice.in`) and paste it here. |
| **App access** | **All or some functionality is restricted** (login required) | **Verified**: `mobile/src/app/_layout.tsx` gates the entire app behind `<Stack.Protected guard={signedIn}>`; unauthenticated users only see `sign-in.tsx`. |
| **Instructions for accessing restricted features** | **NEEDS MANUAL CONFIRMATION** | Provide Google Play reviewers with a dedicated demo/review email and password (do not use production customer data) and state the role (e.g. Admin or Technician) so they can inspect all screens. |
| **Ads declaration** | **No, my app does not contain ads** | **Verified**: No ad SDKs (AdMob, Meta Audience Network, Unity Ads, etc.) in `mobile/package.json` or `mobile/src/`. |
| **Content rating questionnaire** | Business / Productivity utility; no violence, sexual content, profanity, gambling, or user-generated public social content | **Verified** from app screens; complete the IARC questionnaire in Play Console accordingly. |
| **Target audience and age group** | **18 and over** (adult workplace/staff tool) | **Suggested / Verified**: Internal staff operations app (`mobile/app.json` & `mobile/README.md`). |
| **Government app declaration** | **No** | **Verified**: Private business app for Speed Mobiles (`speedmobileservice.in`). |
| **Financial features declaration** | **NEEDS MANUAL CONFIRMATION** (Likely **No** — records counter cash/UPI payment references only; does **not** process payments, banking, lending, crypto, or money transfers in-app) | **Verified** in `mobile/src/components/workflow.tsx` (`PaymentBlock`): records amount, cash/UPI mode, and UPI reference text internally. |
| **Health features declaration** | **No** | **Verified**: Mobile device repair management app. |
| **News app declaration** | **No** | **Verified**: Not a news publisher or aggregator. |

---

## 4. Data Safety Form

> **General Note:** Data is sent over HTTPS (`https://speedmobiles.vercel.app`) via `mobile/src/lib/api.ts`. No third-party analytics, crash-reporting, or advertising SDKs exist in `mobile/package.json`.

| Data Type | Collected | Shared | Purpose | Required or Optional | Supporting Source-Code Evidence |
| --- | --- | --- | --- | --- | --- |
| **Personal info — Name** | **Yes** | **No** | App functionality, Account management | Required (staff name & customer name on job sheets) | `mobile/src/app/staff/new.tsx` (`name`), `mobile/src/app/new-job.tsx` (`customerName`), `mobile/src/app/profile.tsx` (`me.name`) |
| **Personal info — Email addresses** | **Yes** | **No** | App functionality, Account management | Required for staff sign-in & account creation | `mobile/src/app/sign-in.tsx` (`email`), `mobile/src/app/staff/new.tsx` (`email`) |
| **Personal info — Phone numbers** | **Yes** | **No** | App functionality, Account management | Required for customer intake; Optional for staff accounts | `mobile/src/app/new-job.tsx` (`mobile`), `mobile/src/app/staff/new.tsx` (`phone`, optional), `mobile/src/app/branch/[id].tsx` (`phone`, `altPhone`) |
| **Location (Approximate / Precise)** | **No** | **No** | — | — | No location permissions in `mobile/app.json` or `AndroidManifest.xml`; no location libraries in `mobile/package.json`. (`location` in code refers only to inventory shelf/bin or branch code.) |
| **Photos and files** | **No** *(Camera used for QR/barcode scanning only; CSV text pasted in-app)* | **No** | App functionality (QR/barcode scanning) | Optional (camera permission only when scanning) | `mobile/app.json` (`expo-camera`, `CAMERA` permission for scanning barcodes/QR codes; no image upload/file picker in `mobile/src/`). |
| **Financial info (User payment info / Purchase history)** | **Yes** *(Counter payment records entered by staff)* | **No** | App functionality | Optional / workflow-dependent | `mobile/src/components/workflow.tsx` (`PaymentBlock` records repair fee, advance, cash/UPI mode, and UPI reference); no card numbers or in-app payment gateway. |
| **App activity (In-app actions / User-generated content)** | **Yes** | **No** | App functionality, Fraud prevention / Security / Compliance (audit logs) | Required for workflow actions | `mobile/src/components/workflow.tsx` (`WorkLogSheet`), `mobile/src/components/ticket-parts.tsx` (`Passcode` reveal audit log), `mobile/src/app/action-log.tsx` |
| **Device or other IDs** | **No** *(Customer device IMEI/serial is entered manually as repair asset metadata, not the staff user's device ID)* | **No** | App functionality (identifying repaired customer devices) | Optional (`serialNumber` / IMEI) | `mobile/src/app/new-job.tsx` (`serialNumber`); no advertising ID (`AD_ID`) or device fingerprinting SDK in `mobile/package.json`. |
| **Analytics data** | **No** | **No** | — | — | No analytics SDK in `mobile/package.json`. |
| **Crash logs / Diagnostics** | **No** | **No** | — | — | No crash reporting SDK (e.g., Sentry/Crashlytics) in `mobile/package.json`. |
| **Data shared with third parties** | **No** *(Confirm backend hosting/DB vendors in Privacy Policy)* | **No** | — | — | **NEEDS MANUAL CONFIRMATION** for backend infrastructure disclosures (e.g., Vercel / PostgreSQL host). In the mobile app itself, all requests go only to `EXPO_PUBLIC_API_URL` (`https://speedmobiles.vercel.app`). |
| **Data encryption in transit** | **Yes** | N/A | — | — | **Verified**: `mobile/src/lib/api.ts` defaults to `https://speedmobiles.vercel.app` (HTTPS). |
| **Account deletion functionality** | **No (in-app self-delete)** | N/A | — | — | **Verified**: Staff accounts can be deactivated by an Admin (`mobile/src/app/staff/[id].tsx`), and there is no self-service account deletion button in `mobile/src/app/profile.tsx`. **NEEDS MANUAL CONFIRMATION**: Play Console requires a web URL + in-app or documented deletion request process if users can create/have accounts. |
| **Data deletion policy** | **Partial (device passcodes auto-purged after 5 days)** | N/A | — | — | **Verified**: `README.md` notes customer device passcodes are erased 5 days after ticket close (`src/server/purge.ts`). Full account/data deletion policy **NEEDS MANUAL CONFIRMATION**. |

---

## 5. App Release Information

| Field | Value | Source |
| --- | --- | --- |
| **Package name** | `in.speedmobileservice.staff` | **Verified** (`mobile/app.json` & `mobile/android/app/build.gradle`) |
| **Version name** | `1.3.0` | **Verified** (`mobile/app.json` & `mobile/android/app/build.gradle`) |
| **Version code** | `10` | **Verified** (`mobile/app.json` & `mobile/android/app/build.gradle`) |
| **Minimum SDK** | `24` (Android 7.0) | **Verified** (Gradle build output for `mobile/android`) |
| **Target SDK** | `36` (Android 16) | **Verified** (Gradle build output for `mobile/android`) |

### Release notes (Suggested for v1.3.0)
> - New name and logo
> - Front desk can see stock, add it and move units between branches
> - Managers can edit an item's price and shelf, with every change kept in the history
> - Buttons are always active, and anything left blank is saved as "No information"

### Android App Bundle (`.aab`) Generation Command
Local Gradle build:
```bash
cd mobile/android
ANDROID_HOME=/Users/mac/Library/Android/sdk EXPO_PUBLIC_API_URL=https://speedmobiles.vercel.app ./gradlew bundleRelease --no-daemon
```
*(Or via EAS: `cd mobile && npx eas-cli@latest build --platform android --profile production`)*

### App Signing Information
- **Local `mobile/android/app/build.gradle`**: Currently configured with `signingConfig signingConfigs.debug` (`debug.keystore`) for `release` builds.
- **Play Store requirement**: Google Play Console **rejects** AABs signed with a debug keystore. Before uploading to Play Console, configure a **release upload keystore** (or build with `eas build --platform android --profile production`, which manages Play App Signing / upload keys). **NEEDS MANUAL CONFIRMATION** on whether you will use EAS-managed signing or a local release `.jks` keystore.

---

## 6. Contact Details

| Field | Value | Source / Status |
| --- | --- | --- |
| **Developer contact email** | **NEEDS MANUAL CONFIRMATION** | Not found in source code |
| **Website** | `https://speedmobileservice.in` | **Verified** (`README.md` mentions `speedmobileservice.in`; `mobile/src/lib/api.ts` uses `https://speedmobiles.vercel.app`) |
| **Support URL** | **NEEDS MANUAL CONFIRMATION** | Not found in source code |
| **Privacy policy URL** | **NEEDS MANUAL CONFIRMATION** | Not found in source code |

---

## 7. Final Play Console Checklist

Complete every item below before submitting **Mr.iFix** (`in.speedmobileservice.staff`) for Google Play review:

- [ ] **Store Listing — Text**: Fill App name (`Mr.iFix`), Default language, Category (`Business`), Short description, and Full description.
- [ ] **Store Listing — Graphics**: Upload `512 × 512` App Icon, `1024 × 500` Feature Graphic, and at least 2 Phone screenshots.
- [ ] **Contact Details**: Enter Developer email, Website (`https://speedmobileservice.in`), and Support URL.
- [ ] **Privacy Policy**: Publish your Privacy Policy on a public HTTPS URL and add it in Play Console **App content → Privacy policy**.
- [ ] **App Access**: Declare restricted access and provide non-production reviewer demo login credentials (email + password) with instructions.
- [ ] **Ads**: Declare **No** ads.
- [ ] **Content Rating**: Complete the IARC Content Rating questionnaire.
- [ ] **Target Audience & Content**: Select **18 and over**.
- [ ] **Government / Financial / Health / News Declarations**: Complete all declarations (No for Government, Health, News; confirm Financial features = No).
- [ ] **Data Safety Form**: Fill collected/shared data types (Name, Email, Phone, In-app activity, Payment records), encryption in transit (**Yes**), and Account/Data deletion URL & instructions.
- [ ] **Release Signing & AAB**: Generate a release-signed `.aab` (using a release upload keystore or `eas build --platform android --profile production` — **not** `debug.keystore`), upload it, and add release notes.
- [ ] **Submit for Review**: Review all green checkmarks in Play Console Dashboard and submit to Production (or Internal/Closed Testing first).
