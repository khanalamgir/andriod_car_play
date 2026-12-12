export type SourceType = 'starter' | 'upload' | 'podcast' | 'youtube' | 'spotify';

export type OfflineStatus = 'none' | 'downloading' | 'cached' | 'online-only' | 'error';

export type AppView = 'home' | 'queue' | 'library' | 'car' | 'auto-sim';

export type SourceTab = 'podcasts' | 'spotify' | 'youtube' | 'files';

export type ThemePreference = 'auto' | 'light' | 'dark' | 'dim';

export interface MediaTrack {
  id: string;
  sourceType: SourceType;
  title: string;
  creator: string;
  collection: string;
  durationSeconds: number;
  artworkUrl: string;
  remoteAudioUrl?: string;
  youtubeVideoId?: string;
  spotifyTrackId?: string;
  spotifyUrl?: string;
  offlineStatus: OfflineStatus;
  downloadProgress?: number;
  byteSize: number;
  pinned: boolean;
  addedAt: number;
  resumeAtSeconds: number;
  hasLocalAudioBlob: boolean;
  description?: string;
}

export interface QuotaSettings {
  maxBytes: number;
  autoEvictUnpinned: boolean;
  offlineOnlyMode: boolean;
}

export interface StorageSummary {
  vaultUsedBytes: number;
  cachedTrackCount: number;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
}

export interface PodcastEpisodeDraft {
  id: string;
  title: string;
  author: string;
  showTitle: string;
  description: string;
  audioUrl: string;
  artworkUrl: string | null;
  durationSeconds: number;
  publishedAt: string;
  byteLengthEstimate: number;
}

export interface PodcastFeedResponse {
  showTitle: string;
  showAuthor: string;
  artworkUrl: string | null;
  episodes: PodcastEpisodeDraft[];
}

export interface MediaSessionEventEntry {
  id: string;
  action: string;
  source: 'hardware' | 'simulator' | 'player';
  detail: string;
  timestamp: number;
}

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  author: string;
  durationSeconds: number;
  thumbnailUrl: string;
  publishedText: string;
}

export interface SpotifyProfile {
  displayName: string;
  avatarUrl: string | null;
  product: string | null;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description: string;
  ownerName: string;
  trackCount: number;
  imageUrl: string | null;
  externalUrl: string | null;
}

export interface SpotifyPlaylistTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  artworkUrl: string | null;
  previewUrl: string | null;
  spotifyUrl: string | null;
}

