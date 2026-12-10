// Generates warm, ambient 16-bit PCM WAV blobs locally so built-in tracks work 100% offline.

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function synthesizeAmbientTrackWav(
  chordRootsHz: number[],
  durationSeconds: number,
  pulseHz: number
): Blob {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const chordCount = chordRootsHz.length;
  const chordLen = durationSeconds / chordCount;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chordCount - 1, Math.floor(t / chordLen));
    const localT = t - chordIdx * chordLen;
    const root = chordRootsHz[chordIdx];

    // Warm triad + fifth pad with gentle low-frequency envelope
    const envFadeIn = Math.min(1, localT / 0.6);
    const envFadeOut = Math.min(1, (chordLen - localT) / 0.6);
    const globalFade = Math.min(1, t / 1.2) * Math.min(1, (durationSeconds - t) / 1.5);
    const pulse = 0.65 + 0.35 * Math.sin(2 * Math.PI * pulseHz * t);

    const f1 = Math.sin(2 * Math.PI * root * t) * 0.42;
    const f2 = Math.sin(2 * Math.PI * (root * 1.25) * t) * 0.25; // Major 3rd
    const f3 = Math.sin(2 * Math.PI * (root * 1.5) * t) * 0.22; // 5th
    const sub = Math.sin(2 * Math.PI * (root * 0.5) * t) * 0.18; // Warm sub octave

    const sample = (f1 + f2 + f3 + sub) * envFadeIn * envFadeOut * globalFade * pulse * 0.32;
    const clamped = Math.max(-0.98, Math.min(0.98, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export interface StarterSeedDefinition {
  id: string;
  title: string;
  creator: string;
  collection: string;
  durationSeconds: number;
  artworkUrl: string;
  description: string;
  chords: number[];
  pulseHz: number;
}

export const STARTER_TRACK_SEEDS: StarterSeedDefinition[] = [
  {
    id: 'starter-coastal-drive',
    title: 'Coastal Night Drive (Ambient Mix)',
    creator: 'DriveCast Studio',
    collection: 'Commute Soundscapes',
    durationSeconds: 32,
    artworkUrl: '/src/assets/images/cover_ev_commute_1796897489186.jpg',
    description: 'Built-in offline ambient highway mix ready for background and lock-screen playback.',
    chords: [146.83, 174.61, 130.81, 164.81],
    pulseHz: 0.45,
  },
  {
    id: 'starter-ev-acoustics',
    title: 'EV Cabin Soundscape & Focus Pulse',
    creator: 'Horizon Audio Lab',
    collection: 'Highway Acoustic Series',
    durationSeconds: 28,
    artworkUrl: '/src/assets/images/cover_synth_horizon_1796897489714.jpg',
    description: 'Warm low-frequency harmonic drone tuned for quiet electric vehicle cabins.',
    chords: [110.0, 130.81, 146.83, 123.47],
    pulseHz: 0.65,
  },
  {
    id: 'starter-studio-brief',
    title: 'Midnight Studio Tone Check',
    creator: 'Studio 24 Broadcast',
    collection: 'Audio Reference Vault',
    durationSeconds: 24,
    artworkUrl: '/src/assets/images/cover_night_podcast_1796897489668.jpg',
    description: 'Offline reference tone track for verifying Bluetooth AVRCP and steering-wheel controls.',
    chords: [196.0, 164.81, 146.83, 130.81],
    pulseHz: 0.35,
  },
];
