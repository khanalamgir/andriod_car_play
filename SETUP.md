# DriveCast Audio — Setup, Spotify & APK Build Guide

## 1. Environment Variables
If hosting yourself or running locally, copy `.env.example` to `.env` (in AI Studio, set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` under **Settings → Secrets**):

- `APP_URL` — Public base URL where the app runs (no trailing slash), e.g. `http://localhost:3000` locally or your Cloud Run / domain URL.
- `SPOTIFY_CLIENT_ID` — From your Spotify Developer Dashboard app.
- `SPOTIFY_CLIENT_SECRET` — From your Spotify Developer Dashboard app.
- `NODE_ENV` — Set to `production` when running the compiled app (`npm run build && npm start`).

---

## 2. Connect Spotify Playlists
1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and select or create an app (select **Web API** when creating a new app).
2. Open **Settings** on your Spotify app and add **Redirect URIs** (exact match, no trailing `/`):
   - **AI Studio Preview:** `https://ais-dev-g2ughxjaw5k7nnhtsmmlcw-780789167770.europe-west2.run.app/auth/callback`
   - **AI Studio Published App:** `https://ais-pre-g2ughxjaw5k7nnhtsmmlcw-780789167770.europe-west2.run.app/auth/callback`
   - **Local Dev (if running on your PC):** `http://localhost:3000/auth/callback`
   - **Self-Hosted Server:** `https://your-domain.com/auth/callback`
3. Click **Add** next to each Redirect URI, then scroll down and click **Save**.
4. In **User Management** on your Spotify app (required while the Spotify app is in Development Mode), add the Spotify account email(s) allowed to sign in.
5. Copy your **Client ID** and **Client Secret** into AI Studio **Settings → Secrets** (or your local `.env`), then open **Add → Spotify** in the app and tap **Connect Spotify** (allow popups if prompted).

---

## 3. App & Android Phone Settings
- **Offline Storage Cap (`Vault` tab):** Configure the storage limit (`250 MB` to `2 GB`) and toggle **Auto-evict unpinned** or **Offline-only mode** before driving.
- **Voice Search Microphone:** Allow microphone access when prompted so hands-free YouTube audiobook voice search works in **Library**, **Add**, and **Car Mode**.
- **Android Battery & Background Play:** On Android, open **App Info → Battery** for DriveCast (or Chrome) and set it to **Unrestricted** so background audio and lock-screen/steering-wheel controls keep running when the screen turns off.
- **Popups for Spotify Login:** Allow popups for the app origin so the Spotify sign-in popup opens cleanly.

---

## 4. Run Locally or Compile an Android APK

### Run Locally (Node.js 20+)
```bash
npm install
npm run build
NODE_ENV=production npm start
```

### Build an APK (Option A — Bubblewrap TWA wrapping the published URL)
Requires **Node.js**, **JDK 17**, and **Android SDK**:
```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=https://ais-pre-g2ughxjaw5k7nnhtsmmlcw-780789167770.europe-west2.run.app/manifest.webmanifest
bubblewrap build
```
Output: `app-release-signed.apk`

### Build an APK (Option B — Capacitor from source code)
Requires **Node.js**, **JDK 17**, and **Android Studio / Android SDK**:
```bash
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "DriveCast Audio" "com.drivecast.audio" --web-dir dist
npx cap add android
npx cap sync android
cd android && ./gradlew assembleDebug
```
Output: `android/app/build/outputs/apk/debug/app-debug.apk`

*(If using Capacitor and you want YouTube search, Podcast RSS, and Spotify OAuth inside the APK, set `server.url` in `capacitor.config.ts` to your live published backend URL.)*
