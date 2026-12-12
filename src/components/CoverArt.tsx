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
        ? 'text-accent'
        : sourceType === 'youtube'
          ? 'text-accent-2'
          : 'text-zinc-300';

    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#1B213C] via-[#111527] to-[#0C0F1B] ${iconTint} border border-white/[0.06] ${className}`}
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
      className={`object-cover bg-[#121628] ${className}`}
    />
  );
};
