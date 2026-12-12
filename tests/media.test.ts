import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractYouTubeHits, extractYouTubeVideoId, parseYouTubeSearchHtml } from '../shared/media.ts';
import { parsePodcastRss } from '../shared/rss.ts';
import { parseSpotifyPlaylistItems } from '../shared/spotify.ts';

test('parses YouTube search results from ytInitialData', () => {
  const data = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'dQw4w9WgXcQ',
                        title: { runs: [{ text: 'Audio <b>book</b>' }] },
                        ownerText: { runs: [{ text: 'Narrator' }] },
                        lengthText: { simpleText: '1:02:03' },
                      },
                    },
                    { videoRenderer: { videoId: 'dQw4w9WgXcQ', title: { runs: [{ text: 'dup' }] } } },
                    { videoRenderer: { videoId: 'bad id!', title: { runs: [{ text: 'x' }] } } },
                    { adSlotRenderer: {} },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };
  const html = `<html><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`;
  const hits = parseYouTubeSearchHtml(html);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].title, 'Audio book');
  assert.equal(hits[0].author, 'Narrator');
  assert.equal(hits[0].durationSeconds, 3723);
  assert.deepEqual(parseYouTubeSearchHtml('<html>consent page</html>'), []);
});

test('parses mobile (m.youtube.com) escaped ytInitialData', () => {
  const data = {
    contents: {
      sectionListRenderer: {
        contents: [
          {
            itemSectionRenderer: {
              contents: [
                {
                  videoWithContextRenderer: {
                    videoId: 'abcdefghijk',
                    headline: { runs: [{ text: 'Lo-fi "beats" \\ mix' }] },
                    shortBylineText: { runs: [{ text: 'Chill Ch' }] },
                    lengthText: { simpleText: '3:05' },
                  },
                },
              ],
            },
          },
        ],
      },
    },
  };
  const escaped = JSON.stringify(data).replace(
    /[^a-zA-Z0-9 ]/g,
    (c) => '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0')
  );
  const html = `<script>var ytInitialData = '${escaped}';</script>`;
  const hits = parseYouTubeSearchHtml(html);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].videoId, 'abcdefghijk');
  assert.equal(hits[0].title, 'Lo-fi "beats" \\ mix');
  assert.equal(hits[0].author, 'Chill Ch');
  assert.equal(hits[0].durationSeconds, 185);
});

test('extracts hits from the youtubei search API JSON', () => {
  const api = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'AAAAAAAAAAA',
                        title: { runs: [{ text: 'First' }] },
                        ownerText: { runs: [{ text: 'A' }] },
                      },
                    },
                    { videoRenderer: { videoId: 'BBBBBBBBBBB', title: { runs: [{ text: 'Second' }] } } },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };
  const hits = extractYouTubeHits(api, 12);
  assert.deepEqual(
    hits.map((h) => h.title),
    ['First', 'Second']
  );
  assert.equal(extractYouTubeHits(api, 1).length, 1);
});

test('extracts video ids only from YouTube hosts', () => {
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=3'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://evil.example/watch?v=dQw4w9WgXcQ'), null);
});

test('parses a podcast feed and rejects entity declarations', () => {
  const rss = `<?xml version="1.0"?><rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
    <title>Road Show</title><itunes:author>Host</itunes:author><itunes:image href="https://img.example/show.jpg"/>
    <item><title>Ep 1</title><enclosure url="https://cdn.example/ep1.mp3" length="1000" type="audio/mpeg"/><itunes:duration>12:30</itunes:duration><guid>g1</guid></item>
    <item><title>No audio</title></item>
    <item><title>Bad link</title><enclosure url="javascript:alert(1)"/></item>
  </channel></rss>`;
  const feed = parsePodcastRss(rss);
  assert.equal(feed.showTitle, 'Road Show');
  assert.equal(feed.episodes.length, 1);
  assert.equal(feed.episodes[0].durationSeconds, 750);
  assert.equal(feed.episodes[0].artworkUrl, 'https://img.example/show.jpg');
  assert.match(feed.episodes[0].id, /^rss-[a-z0-9]+$/);
  assert.throws(() => parsePodcastRss('<!DOCTYPE x [<!ENTITY a "b">]><rss/>'), /entity/);
});

test('parses Spotify playlist items in the 2026 (item) and old (track) shapes', () => {
  const tracks = parseSpotifyPlaylistItems({
    items: [
      {
        item: {
          id: 'abc123',
          type: 'track',
          name: 'New <i>Shape</i>',
          duration_ms: 61000,
          artists: [{ name: 'A' }, { name: 'B' }],
          album: { name: 'Alb', images: [{ url: 'https://i.scdn.co/x.jpg' }] },
          external_urls: { spotify: 'https://open.spotify.com/track/abc123' },
        },
      },
      { track: { id: 'old456', name: 'Old Shape' } },
      { item: { id: 'ep789', type: 'episode', name: 'Podcast ep' } },
      { item: null },
      null,
    ],
  });
  assert.deepEqual(
    tracks.map((t) => t.id),
    ['abc123', 'old456']
  );
  assert.equal(tracks[0].title, 'New Shape');
  assert.equal(tracks[0].artist, 'A, B');
  assert.equal(tracks[0].durationSeconds, 61);
  assert.equal(tracks[0].artworkUrl, 'https://i.scdn.co/x.jpg');
});
