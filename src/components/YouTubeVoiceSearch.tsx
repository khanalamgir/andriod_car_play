import React, { useState } from 'react';
import { Mic, MicOff, Search, Play, Plus, Loader2, AlertCircle } from 'lucide-react';
import type { YouTubeSearchResult } from '../types/media';
import { useVoiceSearch } from '../hooks/useVoiceSearch';
import { formatDuration } from '../utils/format';
import { CoverArt } from './CoverArt';

interface YouTubeVoiceSearchProps {
  isOnline: boolean;
  drivingSize?: boolean;
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
}

const QUICK_PROMPTS = [
  'Sherlock Holmes full audiobook',
  'Meditations audiobook',
];

export const YouTubeVoiceSearch: React.FC<YouTubeVoiceSearchProps> = ({
  isOnline,
  drivingSize = false,
  onSearchYouTube,
  onSelectResult,
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const runSearch = async (searchTerm: string) => {
    const clean = searchTerm.trim();
    if (!clean) return;
    if (!isOnline) {
      setError('YouTube search requires an internet connection.');
      return;
    }

    setQuery(clean);
    setLoading(true);
    setError(null);
    setHasSearched(true);

    const res = await onSearchYouTube(clean);
    if (res.error) {
      setError(res.error);
      setResults([]);
    } else {
      setResults(res.results);
    }
    setLoading(false);
  };

  const {
    supported: voiceSupported,
    isListening,
    transcript,
    error: voiceError,
    startListening,
    stopListening,
    clearError,
  } = useVoiceSearch((spokenText) => {
    void runSearch(spokenText);
  });

  const handleMicToggle = () => {
    clearError();
    if (isListening) stopListening();
    else startListening();
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={isListening && transcript ? transcript : query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isListening ? 'Listening... speak title' : 'Search YouTube audiobooks, podcasts, talks...'
            }
            aria-label="Search YouTube for audio streaming"
            disabled={!isOnline}
            className={`w-full rounded-full border border-slate-300 dark:border-white/[0.08] bg-slate-50 dark:bg-[#1C2026] pl-11 pr-4 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-400 focus:outline-none focus:border-sky-500 dark:focus:border-[#33CCFF] disabled:opacity-50 ${
              drivingSize ? 'min-h-[56px] text-base' : 'min-h-[44px] text-sm'
            }`}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={!isOnline}
            className={`flex items-center justify-center gap-2 rounded-full font-semibold transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap ${
              drivingSize ? 'min-h-[56px] px-6 text-sm' : 'min-h-[44px] px-5 text-xs'
            } ${
              isListening
                ? 'bg-rose-500 text-white'
                : 'bg-[#33CCFF] text-[#090B0E] hover:bg-[#5CD6FF]'
            }`}
            aria-label={isListening ? 'Stop voice listening' : 'Voice search YouTube'}
            title={voiceSupported ? 'Speak search query' : 'Voice search'}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{isListening ? 'Listening' : 'Voice'}</span>
          </button>

          <button
            type="submit"
            disabled={loading || !query.trim() || !isOnline}
            className={`flex items-center justify-center gap-2 rounded-full bg-slate-900 dark:bg-white font-semibold text-white dark:text-[#090B0E] hover:bg-slate-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-45 cursor-pointer whitespace-nowrap ${
              drivingSize ? 'min-h-[56px] px-6 text-sm' : 'min-h-[44px] px-5 text-xs'
            }`}
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Search</span>}
          </button>
        </div>
      </form>

      {!hasSearched && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-zinc-400 pl-1">
          <span>Try:</span>
          {QUICK_PROMPTS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={!isOnline || loading}
              onClick={() => void runSearch(preset)}
              className="text-slate-700 dark:text-zinc-300 hover:text-sky-600 dark:hover:text-[#33CCFF] underline underline-offset-4 cursor-pointer disabled:opacity-40"
            >
              {preset}
            </button>
          ))}
        </div>
      )}

      {(voiceError || error) && (
        <p className="text-xs text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{voiceError || error}</span>
        </p>
      )}

      {loading && (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-sky-500 dark:text-[#33CCFF]" />
          <span>Searching YouTube...</span>
        </div>
      )}

      {!loading && hasSearched && results.length === 0 && !error && (
        <p className="py-4 text-center text-xs text-slate-500 dark:text-zinc-400">
          No matching results found.
        </p>
      )}

      {!loading && results.length > 0 && (
        <div className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-[340px] overflow-y-auto">
          {results.map((item) => (
            <div
              key={item.videoId}
              className={`flex items-center justify-between gap-3 py-3 px-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#1C2026]/80 transition-colors ${
                drivingSize ? 'min-h-[72px]' : 'min-h-[60px]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectResult(item, true)}
                className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                <CoverArt
                  src={item.thumbnailUrl}
                  alt={item.title}
                  sourceType="youtube"
                  className="w-12 h-12 rounded-lg shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{item.title}</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                    {item.author}
                    {item.durationSeconds > 0 && ` · ${formatDuration(item.durationSeconds)}`}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {!drivingSize && (
                  <button
                    type="button"
                    onClick={() => onSelectResult(item, false)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    title="Add to queue"
                    aria-label={`Add ${item.title} to queue`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectResult(item, true)}
                  className={`flex items-center gap-1.5 rounded-full bg-[#1ED760] font-semibold text-[#090B0E] hover:bg-[#3BE477] transition-colors cursor-pointer whitespace-nowrap ${
                    drivingSize ? 'min-h-[48px] px-5 text-xs' : 'min-h-[38px] px-4 text-xs'
                  }`}
                >
                  <Play className="w-3.5 h-3.5 fill-[#090B0E]" />
                  <span>Listen</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
