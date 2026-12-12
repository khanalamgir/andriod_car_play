import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractYouTubeVideoId, parseYouTubeSearchHtml } from '../shared/media.ts';
import { parsePodcastRss } from '../shared/rss.ts';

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
                    { videoRenderer: { videoId: 'dQw4w9WgXcQ', title: { runs: [{ text: 'Audio <b>book</b>' }] }, ownerText: { runs: [{ text: 'Narrator' }] }, lengthText: { simpleText: '1:02:03' } } },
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
