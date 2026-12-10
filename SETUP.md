# DriveCast Audio — Self-Hosting, Spotify & APK Build Guide

You do **not** need AI Studio URLs to run DriveCast Audio. You can host the full app on your own VPS, cloud host (Render, Railway, Fly.io, DigitalOcean), or local machine.

---

## 1. Configure `.env` on Your Own Server
In the project root, create a `.env` file (copied from `.env.example`):

```env
# Your own public domain (HTTPS recommended; no trailing slash)
APP_URL="https://audio.yourdomain.com"

# Server port (defaults to 3000 if omitted)
PORT=3000

# Production mode (serves built dist/ frontend + API routes)
NODE_ENV=production

# Spotify Developer credentials
SPOTIFY_CLIENT_ID="your_spotify_client_id"
SPOTIFY_CLIENT_SECRET="your_spotify_client_secret"
```

> **Note:** For local testing on your own PC without a domain, set `APP_URL="http://localhost:3000"`. For real Android phone installation (PWA or Spotify OAuth on mobile), host behind **HTTPS** (e.g. Cloudflare, Caddy, Nginx + Let's Encrypt, Railway, or Render).

---

## 2. Build & Run on Your Server
Requires **Node.js 22+** (or Node 20 with `npx tsx server.ts`):

```bash
npm install
npm run build
npm start
```

If using a reverse proxy (Nginx / Caddy / Cloudflare), forward all traffic to `http://127.0.0.1:3000` and preserve `X-Forwarded-Proto` and `Host` headers.

---

## 3. Configure Spotify for Your Own Server
1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and select your app (or create one with **Web API** enabled).
2. Go to **Settings → Redirect URIs** and add your own domain callback URL (exact match, no trailing `/`):
   - Production server: `https://audio.yourdomain.com/auth/callback`
   - Local testing (optional): `http://localhost:3000/auth/callback`
3. Click **Add**, then scroll down and click **Save**.
4. Under **User Management** (while your Spotify app is in Development Mode), add the Spotify account email(s) allowed to log in.
5. Put the **Client ID** and **Client Secret** in your server's `.env` file and restart the server.

---

## 4. App & Android Phone Settings
- **Offline Storage Cap (`Vault` tab):** Configure max storage (`250 MB`–`2 GB`) and toggle **Auto-evict unpinned** or **Offline-only mode**.
- **Microphone Permission:** Allow microphone access for hands-free YouTube voice search.
- **Android Battery Setting:** In Android **App Info → Battery**, set the app (or Chrome) to **Unrestricted** so background playback and lock-screen / steering-wheel controls stay active when the screen locks.
- **Popups:** Allow popups on your domain so the Spotify sign-in popup opens cleanly.

---

## 5. Build an Android APK Pointing to Your Own Server

### Option A: Bubblewrap APK (TWA — cleanest for PWA + Spotify + YouTube + RSS)
Requires **Node.js**, **JDK 17**, and **Android SDK**:
```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=https://audio.yourdomain.com/manifest.webmanifest
bubblewrap build
```
Output: `app-release-signed.apk`

### Option B: Capacitor APK (From source code)
Requires **Node.js**, **JDK 17**, and **Android Studio / Android SDK**:
```bash
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "DriveCast Audio" "com.drivecast.audio" --web-dir dist
npx cap add android
```
If you want the Capacitor APK to use your self-hosted backend (`server.ts`) for Spotify OAuth, YouTube search, and Podcast RSS, add your server URL to `capacitor.config.ts`:
```ts
server: {
  url: 'https://audio.yourdomain.com',
  cleartext: false
}
```
Then sync and build:
```bash
npx cap sync android
cd android && ./gradlew assembleDebug
```
Output: `android/app/build/outputs/apk/debug/app-debug.apk`
