import React, { useState } from 'react';
import { Disc3, Radio, Video, FileAudio, Music } from 'lucide-react';
import type { SourceType } from '../types/media';
import { isSafeMediaUrl } from '../services/vaultDb';

interface CoverArtProps {
  src?: string | null;
  alt: string;
  sourceType: SourceType;
  className?: string;
}

export const CoverArt: React.FC<CoverArtProps> = ({ src, alt, sourceType, className = '' }) => {
  const [failed, setFailed] = useState(false);
  const validUrl = src && isSafeMediaUrl(src) ? src : null;

  if (!validUrl || failed) {
    const Icon =
      sourceType === 'podcast'
        ? Radio
        : sourceType === 'youtube'
          ? Video
          : sourceType === 'spotify'
            ? Music
            : sourceType === 'upload'
              ? FileAudio
              : Disc3;

    const iconTint =
      sourceType === 'spotify'
        ? 'text-emerald-600 dark:text-src-spotify'
        : sourceType === 'youtube'
          ? 'text-rose-600 dark:text-src-youtube'
          : sourceType === 'podcast'
            ? 'text-violet-600 dark:text-src-podcast'
            : sourceType === 'upload'
              ? 'text-amber-600 dark:text-src-upload'
              : 'text-slate-600 dark:text-accent';

    return (
      <div
        className={`flex items-center justify-center bg-slate-100 dark:bg-gradient-to-br dark:from-[#1B213C] dark:via-[#121628] dark:to-[#0C0F1B] ${iconTint} border border-slate-200 dark:border-white/[0.08] ${className}`}
        aria-label={alt}
      >
        <Icon className="w-1/3 h-1/3 stroke-[1.75]" />
      </div>
    );
  }

  return (
    <img
      src={validUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-slate-100 dark:bg-[#121628] ${className}`}
    />
  );
};
