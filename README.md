# DriveCast Audio

Installable Android PWA and car audio companion featuring offline IndexedDB storage with quota management, background `<audio>` playback with W3C Media Session lock-screen and steering-wheel controls, Podcast RSS importing, YouTube audio-only voice search/streaming, Spotify playlist integration, Car Mode, and an Android Auto simulator.

---

## 1. Prerequisites

Before compiling the app or building an Android APK locally, install:

- **Node.js 22+** and **npm** (or **Node.js 20+** using `npx tsx server.ts`)
- **Java Development Kit (JDK) 17** (`JAVA_HOME` configured)
- **Android Studio** (with **Android SDK**, **Android SDK Platform-Tools**, and **Command-Line Tools** installed and `ANDROID_HOME` configured)

---

## 2. Environment & Server Setup (Self-Hosted)

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a `.env` file in the project root (based on `.env.example`):
   ```env
   # Public URL where your server is hosted (HTTPS required for production PWA & mobile OAuth)
   APP_URL="https://audio.yourdomain.com"

   # Server port & mode
   PORT=3000
   NODE_ENV="production"

   # Spotify Developer App credentials
   SPOTIFY_CLIENT_ID="your_spotify_client_id"
   SPOTIFY_CLIENT_SECRET="your_spotify_client_secret"
   ```
   *(For local PC testing without a domain, set `APP_URL="http://localhost:3000"`.)*

3. Build and start the full-stack server:
   ```bash
   npm run build
   npm start
   ```
   If using Nginx, Caddy, or Cloudflare in front of port `3000`, preserve `X-Forwarded-Proto` and `Host` headers so secure cookies and OAuth callbacks work over HTTPS.

---

## 3. Spotify OAuth Configuration

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create or open your app (enable **Web API**).
2. Open **Settings → Redirect URIs** and add your server callback URL (exact match, no trailing `/`):
   - Production: `https://audio.yourdomain.com/auth/callback`
   - Local testing: `http://localhost:3000/auth/callback`
3. Click **Add**, then scroll down and click **Save**.
4. Open **User Management** and add the Spotify account email address(es) allowed to log in while the app is in Development Mode.
5. Add `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` to `.env` and restart the server.

---

## 4. Build & Compile the Android APK

Choose either **Option A (Bubblewrap TWA)** or **Option B (Capacitor)**. Both produce an installable `.apk` file.

### Option A: Bubblewrap APK (Trusted Web Activity)

Best when your server is deployed at an HTTPS domain (`https://audio.yourdomain.com`). It wraps the live PWA cleanly with full Spotify OAuth, YouTube search, and Podcast RSS support.

1. Install Bubblewrap globally:
   ```bash
   npm install -g @bubblewrap/cli
   ```
2. Initialize the Android project from your live web manifest:
   ```bash
   bubblewrap init --manifest=https://audio.yourdomain.com/manifest.webmanifest
   ```
   Follow the prompts (set package ID e.g. `com.drivecast.audio`, app name `DriveCast Audio`, and create or point to an Android signing keystore).
3. Build the APK:
   ```bash
   bubblewrap build
   ```
4. Install the generated **`app-release-signed.apk`** onto your Android phone (or via `adb install app-release-signed.apk`).

---

### Option B: Capacitor APK (Compiled from Source)

Best if you want an Android Studio Gradle project directly inside this repo.

1. Build the frontend bundle:
   ```bash
   npm install
   npm run build
   ```
2. Install Capacitor and initialize Android:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap init "DriveCast Audio" "com.drivecast.audio" --web-dir dist
   npx cap add android
   ```
3. *(Recommended)* Point Capacitor to your self-hosted backend (`server.ts`) so Spotify OAuth, YouTube search, and Podcast RSS work inside the APK. Open `capacitor.config.ts` and add:
   ```ts
   const config = {
     appId: 'com.drivecast.audio',
     appName: 'DriveCast Audio',
     webDir: 'dist',
     server: {
       url: 'https://audio.yourdomain.com',
       cleartext: false,
     },
   };
   ```
4. Sync web assets & config into the Android project:
   ```bash
   npx cap sync android
   ```
5. Compile a **Debug APK** (ready to test immediately on your phone):
   ```bash
   cd android
   ./gradlew assembleDebug
   ```
   *(On Windows Command Prompt/PowerShell, run `gradlew.bat assembleDebug`.)*

   Your compiled APK is located at:
   ```
   android/app/build/outputs/apk/debug/app-debug.apk
   ```

6. *(Optional)* Compile a **Signed Release APK** for distribution:
   - Generate a keystore once (if you do not have one):
     ```bash
     keytool -genkey -v -keystore drivecast-release.keystore -alias drivecast -keyalg RSA -keysize 2048 -validity 10000
     ```
   - Or open the `android/` folder in **Android Studio** → **Build → Generate Signed Bundle / APK → APK**, select your keystore, and build **`release`**.
   - Signed output path:
     ```
     android/app/build/outputs/apk/release/app-release.apk
     ```

---

## 5. Install on Your Android Phone & Recommended Settings

- **Sideload APK:** Copy `app-debug.apk` or `app-release.apk` to your phone and open it (enable *Install unknown apps* if prompted), or connect via USB with USB Debugging enabled and run:
  ```bash
  adb install android/app/build/outputs/apk/debug/app-debug.apk
  ```
- **Background Playback (Battery):** In Android **Settings → Apps → DriveCast Audio → Battery**, select **Unrestricted** so playback and lock-screen/steering-wheel controls continue cleanly with the screen turned off.
- **Voice Search:** Grant **Microphone** permission when prompted for hands-free YouTube audiobook voice search.
- **Offline Storage Quota:** Configure your storage cap (`250 MB`–`2 GB`) and **Auto-evict unpinned** preferences inside the app's **Vault** tab.
