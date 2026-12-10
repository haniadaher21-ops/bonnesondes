import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {parseNovaNowPlaying,fetchNovaSnapshot} from '../app/nova-nowplaying.mjs';
const at=new Date('2026-12-10T10:05:00Z');
const start=+at/1000-60;
const row=(radio,extra={})=>({radio,title:'Track',artist:'Artist',played_at_epoch:start,duration:180,cover_url:'https://medias.nova.fr/uploads/covers/track.jpg',...extra});
const data={nova:row('nova'),'nouvo-nova':row('nouvo-nova',{title:'Other track'}),'nova-lanuit':row('nova-lanuit',{title:'Night track'})};
test('Nova JSON maps exact stations, current interval, official artwork and Paris time',()=>{
 assert.deepEqual(parseNovaNowPlaying(data,'nova',at),{title:'Track',artist:'Artist',playedAt:'11:04',kind:'current-track',artwork:'https://medias.nova.fr/uploads/covers/track.jpg'});
 assert.equal(parseNovaNowPlaying(data,'nouvo-nova',at)?.title,'Other track');
 assert.equal(parseNovaNowPlaying(data,'nova-lanuit',at)?.title,'Night track');
 assert.equal(parseNovaNowPlaying(data,'nova',new Date(+at+120000))?.kind,'last-confirmed');
 assert.equal(parseNovaNowPlaying(data,'nova',new Date(+at+4*3600000)),null);
 assert.equal(parseNovaNowPlaying(data,'nova',new Date(+at-61000)),null);
 assert.equal(parseNovaNowPlaying({nova:row('nouvo-nova')},'nova',at),null);
 assert.equal(parseNovaNowPlaying({nova:row('nova',{duration:0})},'nova',at),null);
 assert.equal(parseNovaNowPlaying({nova:row('nova',{artist:''})},'nova',at),null);
 assert.equal(parseNovaNowPlaying({nova:row('nova',{cover_url:'https://evil.example/cover.jpg'})},'nova',at)?.artwork,undefined);
 assert.equal(parseNovaNowPlaying({nova:row('nova',{cover_url:'https://medias.nova.fr/nova-default.png'})},'nova',at)?.artwork,undefined);
});
test('Nova uses a shared bounded request rather than polling every card independently',async()=>{
 let calls=0;
 const fake=async()=>{calls++;return new Response(JSON.stringify(data));};
 const [a,b]=await Promise.all([fetchNovaSnapshot('https://example.test/relay','public',fake),fetchNovaSnapshot('https://example.test/relay','public',fake)]);
 assert.deepEqual(a,b);assert.equal(calls,1);
 await fetchNovaSnapshot('https://example.test/relay','public',fake);assert.equal(calls,1);
});
test('FIP stations keep official endpoints and all three Nova stations use the relay',()=>{
 const src=readFileSync(new URL('../app/content.ts',import.meta.url),'utf8');
 assert.match(src,/livemeta\/pull\/' \+ station/);
 for(const id of [64,65,66,74])assert.match(src,new RegExp("fip\\('FIP [^']+', "+id+","));
 for(const slug of ['nova','nova-lanuit','nouvo-nova'])assert.ok(src.includes("station: '"+slug+"'"));
 assert.equal((src.match(/provider: 'nova-json', endpoint:/g)||[]).length,3);
 assert.doesNotMatch(src,/r\.jina\.ai\/https:\/\/www\.nova\.fr/);
 const player=readFileSync(new URL('../app/radio-track.tsx',import.meta.url),'utf8');
 assert.match(player,/saveTrack\(trackForSave\)/);
 assert.match(player,/parseNovaNowPlaying/);
});
