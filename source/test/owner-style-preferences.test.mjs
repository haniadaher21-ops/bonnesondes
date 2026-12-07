import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lessPreferredGenre,ownerStylePenalty} from '../editorial/owner-style-preferences.mjs';
test('funk and house dominant mixes lose priority while eclectic mixes remain eligible',()=>{
 assert.equal(lessPreferredGenre({format:'Radio show',title:'Swedish Rare Groove',mixStyle:'funk'}),'dominant');
 assert.equal(lessPreferredGenre({format:'Radio show',title:'Soulful House DJ Set',mixStyle:'light-house',tags:['soul','house']}),'dominant');
 assert.equal(lessPreferredGenre({format:'Radio show',title:'R&B, Soul and Funk Selection',mixStyle:'rnb'}),'mixed');
 assert.equal(lessPreferredGenre({format:'Radio show',title:'Dreamy alternative R&B',tags:['rnb','funk']}),'mixed');
 assert.equal(ownerStylePenalty({format:'Radio show',title:'House DJ Set'}),35);
 assert.equal(ownerStylePenalty({format:'Album',title:'Album title',genre:'funk'}),22);
 assert.equal(ownerStylePenalty({format:'Playlist',title:'R&B and funk'}),5);
 assert.equal(ownerStylePenalty({format:'Radio show',title:'Dream Pop Selections',creator:'Funk House Radio'}),0);
});
