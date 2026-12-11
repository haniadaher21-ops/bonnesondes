import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseMeuhNowPlaying} from '../app/meuh-nowplaying.mjs';
test('Meuh returns only a fresh confirmed artist and title',()=>{
 const now=100000;
 const row={track:{artist:' Eloah ',title:'Logun Ede',observedAt:now-1000}};
 assert.deepEqual(parseMeuhNowPlaying(row,now),{artist:'Eloah',title:'Logun Ede',kind:'current-track'});
 assert.equal(parseMeuhNowPlaying(row,now+60000),null);
 assert.equal(parseMeuhNowPlaying({track:null},now),null);
 assert.equal(parseMeuhNowPlaying({track:{...row.track,artist:''}},now),null);
 assert.equal(parseMeuhNowPlaying({track:{...row.track,observedAt:now+6000}},now),null);
});
