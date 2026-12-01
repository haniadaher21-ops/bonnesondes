import test from 'node:test';
import assert from 'node:assert/strict';
import {albumSoundsLike,enrichAlbumSoundsLike} from './album-sounds-like.mjs';
const date=new Date('2026-12-01T10:00:00Z'),at=date.toISOString();
const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const album={format:'Album',creator:'Seed',tags:['soul']};
const cache=new Map([['seed',{status:'verified',mbid:id(1),checkedAt:at,tags:['soul'],neighbors:[{artist:'Seed',mbid:id(1)},{artist:'A',mbid:id(2)},{artist:'B',mbid:id(3)},{artist:'C',mbid:id(4)},{artist:'D',mbid:id(5)},{artist:'E',mbid:id(6)}]}],['genre:'+id(2),{status:'genre',tags:['soul'],checkedAt:at}],['genre:'+id(3),{status:'genre',tags:['funk'],checkedAt:at}],['genre:'+id(4),{status:'genre',tags:['metal'],checkedAt:at}],['genre:'+id(6),{status:'genre',tags:['soul'],checkedAt:at}]]);
test('sounds like requires a real relationship and compatible styles; removes self and unrelated or unknown neighbors',()=>{
 const rows=albumSoundsLike(album,cache,date);
 assert.deepEqual(rows.map(x=>x.name),['A','E','B']);
 assert.equal(rows[0].url,'https://musicbrainz.org/artist/'+id(2));
 assert.deepEqual(Object.keys(rows[0]).sort(),['name','url']);
});
test('missing or stale metadata does not invent similar artists',()=>{
 assert.deepEqual(albumSoundsLike(album,new Map(),date),[]);
 assert.deepEqual(albumSoundsLike(album,cache,new Date('2027-05-01')),[]);
 const copy={...album};enrichAlbumSoundsLike([copy],new Map(),date);assert.equal(copy.soundsLike,undefined);
});
