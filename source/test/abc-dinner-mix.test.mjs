import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dinnerMixLinks,dinnerMixEpisode,collectDinnerMix} from '../scripts/abc-dinner-mix.mjs';
import {isDinnerMix,isEditorialRadioMix} from '../editorial/radio-curation.mjs';
import {isFreshMusicMix} from '../scripts/recommendation-policy.mjs';
const url='https://www.abc.net.au/listen/programs/the-dinner-mix/the-dinner-mix-test/106479296';
const html='<meta property="og:title" content="The Dinner Mix: Example - ABC listen"><meta property="article:published_time" content="2026-04-02T18:00:00+10:00"><meta property="og:description" content="A soulful mix of indie pop and folk"><h1>The Dinner Mix: Example</h1><button>Play</button><h2>TRACKLIST</h2>';
test('ABC episode URLs and official editorial metadata must match',()=>{
 assert.deepEqual(dinnerMixLinks('<a href="'+url+'">Episode</a><a href="https://example.com/listen/programs/the-dinner-mix/fake/123">Fake</a>'),[url]);
 const item=dinnerMixEpisode(html,url);
 assert.ok(isDinnerMix(item));assert.ok(isEditorialRadioMix(item));assert.ok(item.tags.includes('indie pop'));assert.equal(item.date,'2026-04-02');
 assert.equal(dinnerMixEpisode(html.replace('2026-04-02','bad-date'),url),undefined);
 assert.ok(isFreshMusicMix(item,'2026-12-07','2026-12-06'));
});
test('collector follows only official programme pages',async()=>{
 const rows=await collectDinnerMix({request:async u=>new Response(u===url?html:'<a href="'+url+'">Episode</a>')});
 assert.equal(rows.length,1);assert.equal(rows[0].url,url);
});
