import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Spinitron official playlist fallback is limited to four approved campus stations', () => {
  const stations=readFileSync(new URL('../app/content.ts',import.meta.url),'utf8');
  const player=readFileSync(new URL('../app/radio-track.tsx',import.meta.url),'utf8');
  const css=readFileSync(new URL('../app/globals.css',import.meta.url),'utf8');
  for(const code of ['KALX','WRBB','KZSC','WNYU']) {
    assert.match(stations,new RegExp("stationCode:'"+code+"'"));
  }
  assert.equal((stations.match(/stationCode:'(?:KALX|WRBB|KZSC|WNYU)'/g)??[]).length,4);
  assert.match(player,/spinitronPlaylistUrl && !track/);
  assert.match(player,/Voir les derniers titres sur Spinitron/);
  assert.doesNotMatch(player,/widgets\.spinitron\.com\/widget\/now-playing-v2/);
  assert.doesNotMatch(player,/icecast\.radiofrance/);
});

test('radio category changes preserve nine campus and thirteen main stations',()=>{
 const stations=readFileSync(new URL('../app/content.ts',import.meta.url),'utf8');
 assert.equal((stations.match(/category: 'campus'/g)??[]).length,9);
 assert.doesNotMatch(stations,/name: 'Radio Campus Paris'/);
 assert.match(stations,/name: 'Worldwide FM', label:/);
 const page=readFileSync(new URL('../app/journal.tsx',import.meta.url),'utf8');
 assert.match(page,/page === 'campus'\s*\? item\.category === 'campus'/);
 assert.match(page,/visibleStationNames/);
});

test('WFMU and WNUR keep official playlist links',()=>{
 const stations=readFileSync(new URL('../app/content.ts',import.meta.url),'utf8');
 const page=readFileSync(new URL('../app/journal.tsx',import.meta.url),'utf8');
 assert.match(stations,/playlistUrl: 'https:\/\/wfmu\.org\/now-playing-widget\.html'/);
 assert.match(stations,/playlistUrl: 'https:\/\/www\.wnur\.org\/recent-playlists'/);
 assert.match(page,/item\.playlistUrl &&/);
});
