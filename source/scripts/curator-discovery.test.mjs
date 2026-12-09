import test from 'node:test';
import assert from 'node:assert/strict';
import {discoveredMixChannels,MAX_DISCOVERED_CHANNELS,linkedCuratorChannels} from './youtube-mixes.mjs';
import {minimumMixViews} from '../editorial/youtube-curation.mjs';

const channel=n=>'UC'+String(n).padStart(22,'0');
const mix=(n,v,extra={})=>({
  sourceId:'youtube-mix-'+channel(n),sourceUrl:'https://www.youtube.com/channel/'+channel(n),
  creator:'Independent selector '+n,verificationStatus:'source-verified',
  curatorFormatVerified:true,mixStyleVerified:true,officialVideo:true,audienceVerified:true,
  viewCount:100000,embed:{id:String(v).padStart(11,'0')},
  tracklist:{status:'unavailable'},...extra
});
test('new mix channels require two distinct verified episodes or one documented tracklist',()=>{
  const items=[mix(1,1),mix(1,1),mix(2,2),mix(2,3),
    mix(3,4,{tracklist:{status:'available'}}),mix(4,5,{tracklist:{status:'available'},viewCount:99999}),
    mix(5,6,{tracklist:{status:'available'},creator:'Squirrel Radio'}),
    mix(6,7,{tracklist:{status:'available'},curatorFormatVerified:false}),
    mix(7,8,{tracklist:{status:'available'},mixStyleVerified:false}),
    mix(8,9,{tracklist:{status:'available'}})];
  assert.deepEqual(discoveredMixChannels(items,[],[channel(8)]),[channel(3),channel(2)]);
  assert.equal(minimumMixViews(mix(3,4)),100000);
});
test('watch list is bounded, revalidated and resilient to partial provider failures',()=>{
  const items=Array.from({length:20},(_,i)=>mix(i+1,i+1,{tracklist:{status:'available'}}));
  const previous=Array.from({length:12},(_,i)=>channel(i+1));
  const watched=discoveredMixChannels(items,previous);
  assert.equal(watched.length,MAX_DISCOVERED_CHANNELS);
  assert.ok(watched.includes(channel(13)));
  assert.ok(watched.includes(channel(1)));
  assert.deepEqual(discoveredMixChannels([],previous,[],{partial:true}),previous);
  assert.deepEqual(discoveredMixChannels([],previous),[]);
});

test('linked channels are bounded public leads, not arbitrary mentions or spoofed hosts',()=>{
  const text='Guest: https://www.youtube.com/@GuestSelector\n'
    +'Channel: https://youtube.com/channel/'+channel(42)+'?sub_confirmation=1\n'
    +'Duplicate https://www.youtube.com/@guestselector\n'
    +'@not-a-url https://youtube.com.evil.test/@Bad https://youtube.com/watch?v=abc https://youtu.be/abc';
  assert.deepEqual(linkedCuratorChannels([text]),[{handle:'@GuestSelector'},{id:channel(42)}]);
  assert.equal(linkedCuratorChannels([Array.from({length:40},(_,i)=>'https://youtube.com/@guest'+i).join(' ')]).length,30);
});
