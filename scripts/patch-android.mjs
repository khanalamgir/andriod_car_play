// Run after `npx cap add android` / `npx cap sync android`.
// Adds the intent filter that returns Spotify sign-in to the app
// (com.drivecast.audio://spotify-callback). Safe to run repeatedly.
import { readFileSync, writeFileSync } from 'node:fs';

const path = 'android/app/src/main/AndroidManifest.xml';
let xml = readFileSync(path, 'utf8');
const marker = 'android:host="spotify-callback"';

if (!xml.includes(marker)) {
  const filter = `
            <intent-filter android:autoVerify="false">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.drivecast.audio" ${marker} />
            </intent-filter>
`;
  const activityEnd = xml.indexOf('</activity>');
  if (activityEnd === -1) throw new Error('MainActivity not found in AndroidManifest.xml');
  xml = xml.slice(0, activityEnd) + filter + '        ' + xml.slice(activityEnd);
  writeFileSync(path, xml);
  console.log('Added Spotify sign-in intent filter.');
} else {
  console.log('Spotify sign-in intent filter already present.');
}
