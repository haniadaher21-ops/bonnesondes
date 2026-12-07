import {test} from 'node:test';
import assert from 'node:assert/strict';
import editions from '../editorial/editions.json' with {type:'json'};
import {albumDescriptionFallback} from '../scripts/album-review-quotes.mjs';
import {excludedPlaylistCurator} from '../scripts/playlist-discovery.mjs';
import {validateEdition} from '../editorial/edition.mjs';
import {legacyEdition,legacyItems} from '../scripts/editorial-files.mjs';
test('album descriptions remain available independently of review fetching',()=>{
 assert.match(albumDescriptionFallback({format:'Album',tags:['r&b/soul','indie folk']}),/R&B.*soul.*folk/);
 assert.equal(albumDescriptionFallback({format:'Album',tags:['New York','2026']}),undefined);
});
test('owner-declined playlist source cannot return through aliases',()=>{
 assert.ok(excludedPlaylistCurator({creator:'Dominic Valvona'}));
 assert.ok(excludedPlaylistCurator({sourceUrl:'https://monolithcocktail.com/other'}));
 assert.ok(!excludedPlaylistCurator({creator:'The Line of Best Fit'}));
});
test('edition 004 preserves all three review excerpts and two editorial playlists',()=>{
 const issue=editions.find(x=>x.number==='004');
 assert.ok(issue.albums.every(x=>x.note&&x.editorialQuote&&x.editorialQuoteUrl));
 assert.deepEqual(issue.playlists.map(x=>x.creator),['Radio Nova','The Line of Best Fit']);
 assert.deepEqual(validateEdition(issue,[legacyEdition,...editions.filter(x=>x.number<'004')],legacyItems),[]);
});
