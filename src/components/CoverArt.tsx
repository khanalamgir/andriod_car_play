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
        ? 'text-emerald-600 dark:text-[#1ED760]'
        : sourceType === 'youtube'
          ? 'text-sky-600 dark:text-[#33CCFF]'
          : 'text-slate-500 dark:text-zinc-300';

    return (
      <div
        className={`flex items-center justify-center bg-slate-100 dark:bg-gradient-to-br dark:from-[#232830] dark:via-[#171A1F] dark:to-[#101216] ${iconTint} border border-slate-200 dark:border-white/[0.06] ${className}`}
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
      className={`object-cover bg-slate-100 dark:bg-[#181B20] ${className}`}
    />
  );
};
