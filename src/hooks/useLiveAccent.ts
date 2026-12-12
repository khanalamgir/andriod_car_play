import { useEffect } from 'react';
import type { SourceType } from '../types/media';

// Colour of each source when the artwork can't be sampled.
const SOURCE_ACCENT: Record<string, string> = {
  podcast: '#b46cff',
  spotify: '#1ed760',
  youtube: '#ff4b4b',
  upload: '#ffb443',
};
const DEFAULT_ACCENT = '#ff5c8a';

const cache = new Map<string, string>();

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  return [h, s, l];
}

/** Picks the most vivid colour of an image and lifts it so it reads on the dark UI. */
function sampleAccent(img: HTMLImageElement): string | null {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size); // throws if the image is cross-origin
  // Hue histogram weighted by saturation, so one vivid region beats grey mush.
  const bins = new Array<number>(24).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (l < 0.12 || l > 0.92 || s < 0.2) continue;
    bins[Math.floor(h * 24) % 24] += s * (1 - Math.abs(l - 0.5));
  }
  const best = bins.indexOf(Math.max(...bins));
  if (bins[best] < 0.6) return null; // almost no colour in the artwork
  const hue = Math.round((best + 0.5) * 15);
  return `hsl(${hue} 88% 64%)`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Sets --dyn-accent from the playing track's artwork, falling back to its source colour. */
export function useLiveAccent(artworkUrl: string | null | undefined, sourceType: SourceType | undefined) {
  useEffect(() => {
    const root = document.documentElement;
    const fallback = (sourceType && SOURCE_ACCENT[sourceType]) || DEFAULT_ACCENT;
    if (!artworkUrl) {
      root.style.setProperty('--dyn-accent', fallback);
      return;
    }
    const cached = cache.get(artworkUrl);
    if (cached) {
      root.style.setProperty('--dyn-accent', cached);
      return;
    }
    let cancelled = false;
    loadImage(artworkUrl)
      .then((img) => {
        let colour: string | null = null;
        try {
          colour = sampleAccent(img);
        } catch {
          colour = null; // cross-origin artwork can't be read
        }
        const value = colour || fallback;
        cache.set(artworkUrl, value);
        if (!cancelled) root.style.setProperty('--dyn-accent', value);
      })
      .catch(() => {
        if (!cancelled) root.style.setProperty('--dyn-accent', fallback);
      });
    return () => {
      cancelled = true;
    };
  }, [artworkUrl, sourceType]);
}
