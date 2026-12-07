import {test} from 'node:test';
import assert from 'node:assert/strict';
import {officialCarterTracks,enrichCarterTracklists} from '../scripts/club-carter-tracklists.mjs';
import {verifiedTracklistArtists} from '../scripts/tracklist-affinity.mjs';
import {mixUniverse} from '../editorial/mix-diversity.mjs';
const item={id:'youtube-abcdefghijk',creator:'Club Carter Radio',sourceId:'youtube-mix-UCAXMTH-2JBq2C96-WKlgdmw',title:'Club Carter Radio #87',format:'Radio show',mixKind:'curated-mix',url:'https://www.youtube.com/watch?v=abcdefghijk',tracklist:{status:'ambiguous'}};
const html='<h2>◉ TRACKLIST</h2><ol><li><button>00:00</button> Artist A — Song One <a href="https://example.com">Bandcamp</a></li><li><button>03:00</button> Artist B — Song Two NEW</li><li><button>07:00</button> Artist C — Interview</li><li><button>08:00</button> Artist D — Song Four</li></ol><h2>◉ LISTEN</h2><a href="'+item.url+'">YouTube</a><h2>Archive</h2>';
test('the official Carter tracklist must be scoped to the exact linked episode',async()=>{
 assert.deepEqual(officialCarterTracks(html,item),[{artist:'Artist A',title:'Song One'},{artist:'Artist B',title:'Song Two'},{artist:'Artist D',title:'Song Four'}]);
 assert.deepEqual(officialCarterTracks(html.replace('abcdefghijk','zzzzzzzzzzz'),item),[]);
 const result=await enrichCarterTracklists([item],{fetcher:async()=>new Response(html),now:new Date('2026-12-07')});
 assert.equal(result.available,1);assert.deepEqual(verifiedTracklistArtists(result.items[0],new Date('2026-12-07T12:00Z')),['Artist A','Artist B','Artist D']);
});
test('unclassified curated episodes only gain a universe from documented artist genres',()=>{
 assert.equal(mixUniverse(item,[['indie rock'],['dream pop'],['hip hop']]),'alternative');
 assert.equal(mixUniverse(item,[['indie rock'],['hip hop'],['soul']]),'eclectic');
 assert.equal(mixUniverse(item,[['indie rock']]),'');
});
