# DriveCast Audio

Native-packaged Android driving audio player (`com.drivecast.audio`) built with React, Vite, and Capacitor, paired with a self-hosted Node/Express backend (`server.ts`). Features offline IndexedDB audio storage with quota management, background `<audio>` playback with Android Media Session lock-screen and Bluetooth steering-wheel controls, Podcast RSS importing, YouTube voice search & audio streaming, Spotify playlist browsing, and a high-contrast Drive Mode inspired by Spotify and Waze.

---

## 1. Prerequisites

Install these tools on your build machine (macOS, Linux, or Windows):

- **Node.js 24+** and **npm** (Capacitor 9 CLI requires Node 24; the server itself runs on Node 22.18+)
- **Java Development Kit (JDK) 21** (`JAVA_HOME` configured)
- **Android Studio** (latest release) with:
  - **Android SDK Platform 35** (or 34 minimum for Google Play compliance)
  - **Android SDK Build-Tools** and **Android SDK Platform-Tools** (`adb`)
  - `ANDROID_HOME` configured in your shell environment

---

## 2. Standalone Android APK vs Optional Web Server

- **Android APK (No Server Needed):** When packaged with Capacitor, Podcast RSS feeds, YouTube search/resolution, offline audio downloads, and Spotify OAuth PKCE all run directly on-device via Capacitor native HTTP/Browser plugins. No backend server is required to install or run the APK. Just set `VITE_SPOTIFY_CLIENT_ID` at build time if you want Spotify login enabled, and add `com.drivecast.audio://spotify-callback` to your Spotify Dashboard Redirect URIs.
- **Web App (`server.ts`):** When running in a desktop/mobile browser, the lightweight Express server (`server.ts`) proxies Podcast RSS/audio, YouTube search, and confidential Spotify OAuth token exchange cleanly.

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a `.env` file in the project root (based on `.env.example`):
   ```env
   # Optional for standalone Android APK Spotify PKCE login (no server needed):
   VITE_SPOTIFY_CLIENT_ID="your_spotify_client_id"

   # Required only when running the web app server:
   APP_URL="https://audio.yourdomain.com"
   PORT=3000
   NODE_ENV="production"
   SPOTIFY_CLIENT_ID="your_spotify_client_id"
   SPOTIFY_CLIENT_SECRET="your_spotify_client_secret"
   ```
   *(For local web testing, set `APP_URL="http://localhost:3000"`.)*

3. Start local web dev or build for production:
   ```bash
   npm run build
   npm start
   ```

---

## 3. Spotify OAuth Setup

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and select or create your app (enable **Web API**).
2. Go to **Settings → Redirect URIs** and add:
   - **Standalone Android APK (no server needed):** `com.drivecast.audio://spotify-callback`
   - **Self-hosted Web App (optional):** `https://audio.yourdomain.com/auth/callback` (or `http://localhost:3000/auth/callback` for local testing)
3. Click **Add**, then scroll down and click **Save**.
4. Under **User Management**, add the Spotify account email addresses that will sign in while your app is in Development Mode (request Quota Extension in the dashboard before public Play Store launch).

---

## 4. Set Up the Capacitor Android Project

This repository includes `capacitor.config.json` pre-configured for `com.drivecast.audio` (`DriveCast Audio`, `#070911` obsidian navy backdrop, CSS edge-to-edge safe areas).

### Generate the `android/` Gradle Project

1. Build the frontend bundle:
   ```bash
   VITE_SPOTIFY_CLIENT_ID="your_spotify_client_id" npm run build
   ```
2. Generate and patch the native Android project (`patch-android.mjs` injects the `com.drivecast.audio://spotify-callback` deep-link intent filter into `AndroidManifest.xml`):
   ```bash
   npm ci
   npx cap add android
   npx cap sync android
   node scripts/patch-android.mjs
   ```

### Configure Android Permissions & Launcher Icon

1. The plugins merge their own permissions (`RECORD_AUDIO`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`) into the final manifest.
2. Check `android/variables.gradle` and ensure `compileSdkVersion` and `targetSdkVersion` are **`34` or `35`** (required by Google Play Store).
3. Set your launcher icon in Android Studio: open `android/` in Android Studio → right-click **`app` → New → Image Asset**, select `public/pwa-512x512.png` as the foreground/source image with background color `#070911`, and generate adaptive `ic_launcher` icons.

---

## 5. Compile APK (Testing) & Signed AAB (Google Play Store)

### Option A — GitHub Actions (no local Android SDK needed)

`.github/workflows/android-apk.yml` builds the standalone APK on every push to `main` / `optimized`, on `v*` tags, or manually (**Actions → Android APK → Run workflow**). Download it from the run's **Artifacts** (`drivecast-audio-apk`).

- Set repository **variable** `VITE_SPOTIFY_CLIENT_ID` for standalone on-device Spotify sign-in (no backend URL needed).
- Optional signed release APK: add secrets `ANDROID_KEYSTORE_BASE64` (`base64 -w0 upload-keystore.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

### Option B — locally

### Build a Debug APK for Device / USB Testing

```bash
npx cap sync android
cd android
./gradlew assembleDebug
```
*(On Windows PowerShell/CMD, use `gradlew.bat assembleDebug`.)*

Output APK:
```text
android/app/build/outputs/apk/debug/app-debug.apk
```
Install directly over USB Debugging:
```bash
adb install android/app/build/outputs/apk/debug/app-debug.apk
```

### Generate an Upload Keystore (First Time Only)

```bash
keytool -genkeypair -v \
  -keystore drivecast-upload.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias drivecast-upload
```
Keep `drivecast-upload.jks` and its passwords backed up securely—never commit them to Git.

### Configure Release Signing (`android/app/build.gradle`)

Add a `signingConfigs` block inside `android { ... }` in `android/app/build.gradle`:
```gradle
signingConfigs {
    release {
        storeFile file("../../drivecast-upload.jks")
        storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
        keyAlias "drivecast-upload"
        keyPassword System.getenv("ANDROID_KEY_PASSWORD")
    }
}
buildTypes {
    release {
        signingConfig signingConfigs.release
        minifyEnabled true
        shrinkResources true
        proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
    }
}
```
Before each Play Store release, increment `versionCode` (integer) and `versionName` (e.g., `"1.0.1"`) inside `defaultConfig` in `android/app/build.gradle`.

### Build the Play Store `.aab` (Android App Bundle) & Release `.apk`

```bash
npm run build
npx cap sync android
cd android
ANDROID_KEYSTORE_PASSWORD="your_store_password" \
ANDROID_KEY_PASSWORD="your_key_password" \
./gradlew bundleRelease
```

- **Google Play Store bundle (`.aab`):**
  `android/app/build/outputs/bundle/release/app-release.aab`
- **Direct release `.apk` (optional, run `./gradlew assembleRelease`):**
  `android/app/build/outputs/apk/release/app-release.apk`

*(Alternatively, open `android/` in **Android Studio → Build → Generate Signed Bundle / APK**, choose **Android App Bundle**, pick `drivecast-upload.jks`, and export the release `.aab`.)*

---

## 6. Google Play Console Publishing Checklist

1. **Create App:** In [Google Play Console](https://play.google.com/console), create **DriveCast Audio** (`com.drivecast.audio`) and enroll in **Play App Signing** (recommended default).
2. **Upload `.aab`:** Start an **Internal Testing** or **Closed Testing** track first, upload `app-release.aab`, and verify Spotify OAuth, Voice Search, offline Vault downloads, and lock-screen controls on a real Android phone.
3. **Target API & Permissions:** Ensure `targetSdkVersion` matches current Play requirements (API 34/35) and explain `RECORD_AUDIO` (hands-free voice search) and media playback controls if prompted.
4. **Data Safety & Privacy Policy:** Host a Privacy Policy URL covering:
   - Microphone audio used locally for speech-to-text search (not stored on your server).
   - Spotify OAuth profile/playlist access (only when the user links Spotify).
   - Local on-device IndexedDB audio storage.
5. **Store Listing Assets:** Upload app icon (`512×512`), feature graphic (`1024×500`), and phone screenshots showcasing Library, Sources, Spotify, and Drive Mode.
6. **Production Rollout:** Once testing passes and Spotify Quota Extension (if needed for public users) is approved, promote the release to **Production**.
