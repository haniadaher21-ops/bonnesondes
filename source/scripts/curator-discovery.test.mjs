import test from 'node:test';
import assert from 'node:assert/strict';
import {discoveredMixChannels,MAX_DISCOVERED_CHANNELS,linkedCuratorChannels} from './youtube-mixes.mjs';
import {episodeEditorialEvidence,attachCuratorEditorialProfiles,profiledEditorialFit} from './curator-editorial-profile.mjs';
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
  assert.deepEqual(discoveredMixChannels(items,[],[channel(8)],{useEditorial:false}),[channel(3),channel(2)]);
  assert.equal(minimumMixViews(mix(3,4)),100000);
});
test('watch list is bounded, revalidated and resilient to partial provider failures',()=>{
  const items=Array.from({length:20},(_,i)=>mix(i+1,i+1,{tracklist:{status:'available'}}));
  const previous=Array.from({length:12},(_,i)=>channel(i+1));
  const watched=discoveredMixChannels(items,previous,[],{useEditorial:false});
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

test('editorial follow requires a documented proposition, not repeated generic playlists or views',()=>{
  const make=(n,v,title,description='',tags=[])=>{
    const item=mix(n,v,{id:'youtube-'+String(v).padStart(11,'0'),title,date:'2026-12-01',
      tracklist:{status:'available',tracks:Array.from({length:10},(_,i)=>({artist:'Artist '+i,title:'Track '+i}))}});
    return {...item,editorialEvidence:episodeEditorialEvidence(item,{description,tags})};
  };
  const good=[make(1,1,'Listening Room Vol. 1 | Record digging','Guest selector from an independent radio. A journey through rare records.'),
    make(1,2,'Listening Room Vol. 2 | Deep cuts','Guest selector from a record shop. Selected by the music collective.')];
  const generic=[make(2,3,'Chill playlist | music for studying','',['background music']),
    make(2,4,'90s hip hop club throwback mix','',['party mix'])];
  const rows=attachCuratorEditorialProfiles([...good,...generic]);
  assert.ok(profiledEditorialFit(rows[0])>profiledEditorialFit(rows[2]));
  assert.deepEqual(discoveredMixChannels(rows),[channel(1)]);
  assert.deepEqual(new Set(discoveredMixChannels(rows,[],[],{useEditorial:false})),new Set([channel(1),channel(2)]));
  const identical=attachCuratorEditorialProfiles([{...good[0],viewCount:10000000},{...good[1],viewCount:10000000}]);
  assert.equal(identical[0].curatorEditorialProfile.score,rows[0].curatorEditorialProfile.score);
});
test('NTS editorial profiles separate different shows found on the same discovery page',()=>{
  const items=['in-focus','another-show'].map((slug,i)=>({id:'nts-'+i,title:i?'Generic playlist':'In Focus: An artist',sourceId:'nts-editorial-picks',provider:'NTS',url:'https://www.nts.live/shows/'+slug+'/episodes/episode',verificationStatus:'source-verified'}));
  const rows=attachCuratorEditorialProfiles(items.map(x=>({...x,editorialEvidence:episodeEditorialEvidence(x)})));
  assert.equal(rows[0].curatorEditorialProfile.sampleSize,1);
  assert.notEqual(rows[0].curatorEditorialProfile.sourceKey,rows[1].curatorEditorialProfile.sourceKey);
  assert.ok(profiledEditorialFit(rows[0])>profiledEditorialFit(rows[1]));
});

test('verified recurring branded series and channel context count without a privileged name',()=>{
  const make=(v,creator,title,about)=>{const item=mix(1,v,{id:'youtube-'+v,title,creator,date:'2026-12-01'});return {...item,editorialEvidence:episodeEditorialEvidence(item,{channelDescription:about})};};
  const about='We are an independent radio and music community. A handpicked selection of records and music, exploring different scenes and artist influences, recorded with guest DJs and selected by a record shop.';
  const rows=attachCuratorEditorialProfiles([make(1,'Example Radio','Example Radio #46',about),make(2,'Example Radio','Example Radio #47',about)]);
  const renamed=attachCuratorEditorialProfiles([make(1,'Another Radio','Another Radio #46',about),make(2,'Another Radio','Another Radio #47',about)]);
  assert.equal(rows[0].curatorEditorialProfile.identity,1);
  assert.equal(rows[0].curatorEditorialProfile.score,renamed[0].curatorEditorialProfile.score);
  assert.ok(rows[0].curatorEditorialProfile.score>=.4);
  assert.deepEqual(discoveredMixChannels(rows),[channel(1)]);
});

test('a single mix with a large tracklist and promotional channel description is not sufficient for following',()=>{
  const item=mix(1,1,{id:'youtube-'+String(1).padStart(11,'0'),creator:'Sample Radio',title:'Sample Radio Vol. 12 | 90s hip hop classics',date:'2026-12-01',
    tracklist:{status:'available',tracks:Array.from({length:15},(_,i)=>({artist:'Artist '+i,title:'Track '+i}))}});
  const evidence=episodeEditorialEvidence(item,{channelDescription:'A handpicked selection of music and vinyl sessions from a record shop.'});
  const rows=attachCuratorEditorialProfiles([{...item,editorialEvidence:evidence}]);
  assert.ok(rows[0].curatorEditorialProfile.score>=.4);
  assert.deepEqual(discoveredMixChannels(rows),[]);
  assert.deepEqual(discoveredMixChannels(rows,[],[],{useEditorial:false}),[channel(1)]);
});
