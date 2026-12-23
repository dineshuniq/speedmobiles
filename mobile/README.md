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

The app talks to `https://speedmobiles.vercel.app` by default. To use a local server, create `mobile/.env.development.local` (not `.env.local`, which would also end up in release builds):

```
EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:3000
```

Test logins: see the root README (all use `Speed@123` on test data).

> In Expo Go on iOS, Face ID isn’t available, so the passcode reveal skips the biometric prompt there. Use a development or store build to get the full Face ID gate.

## Checks

```bash
npx tsc --noEmit && npx expo lint && npx expo-doctor
```

## Build the Android app

No Expo account or cloud build is needed. `mobile/android` is an ordinary Android project.

**You need:** Node 22 or newer, and Android Studio with its SDK. In Android Studio open **SDK Manager > SDK Tools** and install the **NDK** and **CMake 3.31.6**.

1. Install the packages. Android Studio can't open the project without them.

   ```bash
   cd mobile
   npm ci
   ```

2. Create `mobile/android/local.properties` with your own SDK path, using forward slashes:

   ```
   sdk.dir=C:/Users/<you>/AppData/Local/Android/Sdk
   cmake.dir=C:/Users/<you>/AppData/Local/Android/Sdk/cmake/3.31.6
   ```

3. Build from a terminal. Use the Java that comes with Android Studio.

   ```powershell
   $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
   cd android
   .\gradlew assembleRelease "-PreactNativeArchitectures=arm64-v8a,armeabi-v7a"
   ```

   On Mac or Linux, set `JAVA_HOME` to Android Studio's `jbr` folder and run `./gradlew` with the same options.

The APK is `android/app/build/outputs/apk/release/app-release.apk`. The first build takes about 20 minutes. You can also open `mobile/android` in Android Studio and build from there.

The app uses `https://speedmobiles.vercel.app` unless `EXPO_PUBLIC_API_URL` is set when you build.

### If the build fails

| What you see | Fix |
| --- | --- |
| `Filename longer than 260 characters`, or ninja errors on Windows | Keep the project in a short folder such as `C:\dev\speedmobiles`, turn on Windows long paths, and check that `cmake.dir` points to 3.31.6. Delete `android/app/.cxx` and any `node_modules/**/android/.cxx` folders, then build again. |
| `SDK location not found` | `android/local.properties` is missing or has the wrong path. |
| Java or JVM version errors | Set `JAVA_HOME` as in step 3. |
| `Cannot find module` or a missing `node_modules` path | Run `npm ci` inside `mobile`. |

### New version

Raise `versionCode` and `versionName` in `android/app/build.gradle`, and keep `mobile/app.json` the same. Change permissions and other Android settings directly in `mobile/android`. Don't run `expo prebuild` for Android: it replaces that folder.

### Signing

Release builds use the private key described in `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`). That file and the `.jks` key stay out of git. Without it, the build falls back to the shared debug key, which the Play Store rejects. Updates to the published app need the same upload key as before. Phones with a debug-signed app must uninstall it once before they can take the store version.

For the Play Store, build a bundle: `./gradlew bundleRelease --no-daemon`.

## Build the iPhone app

This needs a Mac with Xcode and CocoaPods, plus an Apple developer account to install on phones. It has not been built yet. On the Mac, run `npx expo prebuild -p ios` inside `mobile` (it runs locally, with no Expo account), then open the `.xcworkspace` file in `mobile/ios`.

Backend: `src/server/mobile/api.ts` in the web app (`/api/m/*`, bearer-token auth).
