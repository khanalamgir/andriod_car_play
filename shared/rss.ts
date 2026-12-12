// Podcast RSS parsing (kept separate so the app loads the XML parser only
// when a feed is opened).
import { XMLParser } from 'fast-xml-parser';
import { parseDurationToSeconds, sanitizeSafeHttpUrl, stripHtml } from './media.ts';

export interface PodcastEpisode {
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

export interface PodcastFeed {
  showTitle: string;
  showAuthor: string;
  artworkUrl: string | null;
  episodes: PodcastEpisode[];
}

/** Stable short id from a string (FNV-1a, base36); works in Node and browsers. */
function shortHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

/** Parses podcast RSS XML. Throws an Error with a user-facing message. */
export function parsePodcastRss(xmlText: string): PodcastFeed {
  // Block DOCTYPE / ENTITY declarations to prevent XML entity bombs.
  if (/<!DOCTYPE|<!ENTITY/i.test(xmlText.slice(0, 4096))) {
    throw new Error('Feed contains unsupported XML entity declarations.');
  }
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    processEntities: false,
    trimValues: true,
  });
  const doc = parser.parse(xmlText);
  const channel = doc?.rss?.channel;
  if (!channel) throw new Error('Could not locate an RSS podcast channel in this feed.');

  const showTitle = stripHtml(channel.title) || 'Untitled Podcast';
  const showAuthor = stripHtml(channel['itunes:author'] || channel.author || showTitle);
  const showImage =
    sanitizeSafeHttpUrl(channel['itunes:image']?.['@_href']) || sanitizeSafeHttpUrl(channel.image?.url) || null;

  const rawItems: Record<string, unknown>[] = Array.isArray(channel.item)
    ? channel.item
    : channel.item
      ? [channel.item]
      : [];
  const episodes = rawItems
    .slice(0, 30)
    .map((item, idx): PodcastEpisode | null => {
      const enclosure = item.enclosure as Record<string, unknown> | undefined;
      const audioUrl = sanitizeSafeHttpUrl(enclosure?.['@_url']);
      if (!audioUrl) return null;
      const itemImage =
        sanitizeSafeHttpUrl((item['itunes:image'] as Record<string, unknown> | undefined)?.['@_href']) || showImage;
      const guidRaw =
        typeof item.guid === 'string' ? item.guid : (item.guid as Record<string, unknown> | undefined)?.['#text'];
      return {
        id: `rss-${shortHash(`${guidRaw || audioUrl}-${idx}`)}`,
        title: stripHtml(item.title) || `Episode ${idx + 1}`,
        author: stripHtml(item['itunes:author']) || showAuthor,
        showTitle,
        description: stripHtml(item.description || item['itunes:summary']).slice(0, 240),
        audioUrl,
        artworkUrl: itemImage,
        durationSeconds: parseDurationToSeconds(item['itunes:duration']),
        publishedAt: stripHtml(item.pubDate).slice(0, 32),
        byteLengthEstimate: Number.parseInt(String(enclosure?.['@_length'] || '0'), 10) || 0,
      };
    })
    .filter((e): e is PodcastEpisode => e !== null);

  return { showTitle, showAuthor, artworkUrl: showImage, episodes };
}
