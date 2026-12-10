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
    <div className="space-y-3.5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={isListening && transcript ? transcript : query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isListening ? 'Listening... speak title' : 'Search audiobooks, podcasts, talks...'
            }
            aria-label="Search YouTube for audio streaming"
            disabled={!isOnline}
            className={`w-full rounded-xl border border-slate-800 bg-[#0B111C] pl-10 pr-3.5 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 disabled:opacity-50 ${
              drivingSize ? 'min-h-[54px] text-base' : 'min-h-[44px] text-sm'
            }`}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={!isOnline}
            className={`flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap ${
              drivingSize ? 'min-h-[54px] px-5 text-sm' : 'min-h-[44px] px-4 text-xs'
            } ${
              isListening
                ? 'bg-rose-500 text-white'
                : 'bg-[#182336] text-cyan-300 hover:bg-[#1E2C42]'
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
            className={`flex items-center justify-center gap-2 rounded-xl bg-cyan-500 font-semibold text-slate-950 hover:bg-cyan-400 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap ${
              drivingSize ? 'min-h-[54px] px-5 text-sm' : 'min-h-[44px] px-4 text-xs'
            }`}
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Search</span>}
          </button>
        </div>
      </form>

      {!hasSearched && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span>Try:</span>
          {QUICK_PROMPTS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={!isOnline || loading}
              onClick={() => void runSearch(preset)}
              className="hover:text-cyan-300 underline underline-offset-4 cursor-pointer disabled:opacity-40"
            >
              {preset}
            </button>
          ))}
        </div>
      )}

      {(voiceError || error) && (
        <p className="text-xs text-amber-300 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{voiceError || error}</span>
        </p>
      )}

      {loading && (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
          <span>Searching YouTube...</span>
        </div>
      )}

      {!loading && hasSearched && results.length === 0 && !error && (
        <p className="py-4 text-center text-xs text-slate-400">
          No matching results found.
        </p>
      )}

      {!loading && results.length > 0 && (
        <div className="divide-y divide-slate-800/60 max-h-[340px] overflow-y-auto">
          {results.map((item) => (
            <div
              key={item.videoId}
              className={`flex items-center justify-between gap-3 py-3 ${
                drivingSize ? 'min-h-[72px]' : 'min-h-[60px]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectResult(item, true)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                <CoverArt
                  src={item.thumbnailUrl}
                  alt={item.title}
                  sourceType="youtube"
                  className="w-11 h-11 rounded-xl shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white truncate">{item.title}</p>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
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
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70 transition-colors cursor-pointer"
                    title="Add to queue"
                    aria-label={`Add ${item.title} to queue`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectResult(item, true)}
                  className={`flex items-center gap-1.5 rounded-lg bg-cyan-500 font-semibold text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap ${
                    drivingSize ? 'min-h-[46px] px-4 text-xs' : 'min-h-[38px] px-3 text-xs'
                  }`}
                >
                  <Play className="w-3.5 h-3.5 fill-slate-950" />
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
