import assert from 'node:assert/strict';
import {test} from 'node:test';
import {diverseYouTubeMixPool,collectYouTubeMixes,verifiedYouTubeMix,youtubeMixQueries,targetedMixChannels,referenceMixIds} from '../scripts/youtube-mixes.mjs';
import {isFreshMusicMix} from '../scripts/recommendation-policy.mjs';
import {rollCandidates} from '../scripts/automation-policy.mjs';
import {observationReport} from '../scripts/observation-report.mjs';

const channelId='UC'+'A'.repeat(22);
const channel=(subs=56000)=>({id:channelId,statistics:{subscriberCount:String(subs)}});
const video=(id='3C01eaL5_Xw',title='All-vinyl 70s soul & funk DJ mix | DJ Sample',
 date='2026-11-20',duration='PT1H10M',views=150000)=>({
 id,snippet:{title,channelId,channelTitle:'DJ Sample Vinyl Club',
   publishedAt:date+'T14:00:00Z',liveBroadcastContent:'none',
   thumbnails:{high:{url:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'}},tags:['soul','funk']},
 status:{privacyStatus:'public',embeddable:true},contentDetails:{duration},
 statistics:{viewCount:String(views),likeCount:'520'},
});
test('verified credible vinyl mix embeds inside Bonnes Ondes with YouTube player',()=>{
 const item=verifiedYouTubeMix(video(),'2026-11-23','2026-11-22',channel());
 assert.equal(item.mixKind,'curated-mix');
 assert.equal(item.audienceVerified,true);
 assert.equal(item.viewCount,150000);
 assert.equal(item.mixStyle,'soul');
 assert.equal(item.mixStyleVerified,true);
 assert.equal(item.subscriberCount,56000);
 assert.equal(item.embed.provider,'youtube');
 assert.equal(item.url,'https://www.youtube.com/watch?v=3C01eaL5_Xw');
 assert.equal(item.artwork,'https://i.ytimg.com/vi/3C01eaL5_Xw/hqdefault.jpg');
 assert.equal(isFreshMusicMix(item,'2026-11-23','2026-11-22'),true);
});
test('100,000 actual video views are mandatory, regardless of channel subscriber count',()=>{
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw',undefined,undefined,undefined,99999),
  '2026-11-23','2026-11-22',channel(250000)),undefined);
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw',undefined,undefined,undefined,100000),
  '2026-11-23','2026-11-22',channel(56000))?.viewCount,100000);
});
test('R&B, soul, blues, pop and mellow soulful house are preferred; techno and electro are forbidden',()=>{
 const names=[
  ['R&B soul DJ mix','rnb'],['Blues guitar vinyl DJ set','blues'],
  ['Indie pop DJ mix','pop'],['Soulful house mellow DJ set','light-house'],
  ['Soft house and chill grooves DJ set','light-house'],
 ];
 for(const [title,expected] of names){
   const item=verifiedYouTubeMix(video('3C01eaL5_Xw',title),'2026-11-23','2026-11-22',channel());
   assert.equal(item?.mixStyle,expected,'Expected genre '+expected+' for '+title);
 }
 for(const title of ['Electro DJ mix soul','Techno vinyl R&B set','EDM soul playlist DJ mix',
   'Hard house DJ set R&B','Tech house DJ mix soulful']){
   assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw',title),
     '2026-11-23','2026-11-22',channel()),undefined,title);
 }
 const noStyle=video('3C01eaL5_Xw','DJ set without genre evidence');
 noStyle.snippet.tags=[];
 assert.equal(verifiedYouTubeMix(noStyle,'2026-11-23','2026-11-22',channel()),undefined);
});
test('actual video audience matters, not subscriber counts',()=>{
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw',undefined,undefined,undefined,9),'2026-11-23','2026-11-22',channel(2)),undefined);
 assert.equal(verifiedYouTubeMix(video(),'2026-11-23','2026-11-22')?.viewCount,150000);
 assert.equal(verifiedYouTubeMix(video(),'2026-11-23','2026-11-22',channel(2))?.viewCount,150000);
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw',undefined,undefined,undefined,9),'2026-11-23','2026-11-22',channel(56000)),undefined);
});
test('reject older uploads, short tracks, jazz, interviews and disabled embeds',()=>{
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw',undefined,'2025-11-20'),'2026-11-23','2026-11-22',channel()),undefined);
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw',undefined,'2026-11-20','PT3M'),'2026-11-23','2026-11-22',channel()),undefined);
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw','Jazz vinyl playlist'),'2026-11-23','2026-11-22',channel()),undefined);
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw','DJ interview about playlist'),'2026-11-23','2026-11-22',channel()),undefined);
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw','Best Vintage Funk Mix 2026'),'2026-11-23','2026-11-22',channel()),undefined);
 assert.equal(verifiedYouTubeMix({...video(),status:{privacyStatus:'public',embeddable:false}},'2026-11-23','2026-11-22',channel()),undefined);
 assert.equal(verifiedYouTubeMix({...video(),snippet:{...video().snippet,tags:['jazz']}},'2026-11-23','2026-11-22',channel()),undefined);
});
test('search verifies view counts and subscriber counts through two different official APIs',async()=>{
 let searches=0,videos=0,channels=0,uploads=0;const valid=video();const requestedChannels=[];const searchOrders=new Set();
 const fetcher=async(url,args)=>{
  const target=new URL(url);
  assert.equal(args.headers['x-goog-api-key'],'fixture-api-key');
  assert.equal(target.searchParams.has('key'),false);
  if(target.pathname.endsWith('/search')){
    searches++;
    if(target.searchParams.has('channelId'))requestedChannels.push(target.searchParams.get('channelId'));
    assert.ok(['2025-11-23T00:00:00Z','2026-11-09T00:00:00Z'].includes(target.searchParams.get('publishedAfter')));
    const order=target.searchParams.get('order');
    assert.ok(['date','relevance','viewCount'].includes(order));searchOrders.add(order);
    return Response.json({items:[{id:{videoId:valid.id}},{id:{videoId:valid.id}}]});
  }
  if(target.pathname.endsWith('/videos')){
    videos++;
    assert.match(target.searchParams.get('part'),/statistics/);
    if(target.searchParams.get('id')===referenceMixIds.join(','))return Response.json({items:[]});
    return Response.json({items:[valid]});
  }
  if(target.pathname.endsWith('/playlistItems')){
    uploads++;
    assert.ok(target.searchParams.get('playlistId').startsWith('fixture-uploads-'));
    assert.equal(target.searchParams.get('maxResults'),target.searchParams.get('playlistId')==='fixture-uploads-'+channelId?'12':'50');
    return Response.json({items:[{contentDetails:{videoId:valid.id,videoPublishedAt:valid.snippet.publishedAt}}]});
  }
  if(target.pathname.endsWith('/channels')){
    if(target.searchParams.get('part')==='contentDetails,snippet')return Response.json({items:[...targetedMixChannels,{channelId}].map(x=>({id:x.channelId,snippet:{title:'Fixture selector'},contentDetails:{relatedPlaylists:{uploads:'fixture-uploads-'+x.channelId}}}))});
    channels++;
    assert.equal(target.searchParams.get('id'),channelId);
    return Response.json({items:[channel()]});
  }
  throw new Error('Unexpected YouTube endpoint');
 };
 const r=await collectYouTubeMixes({startsOn:'2026-11-23',today:'2026-11-22',profile:{explore:['Soul']},key:'fixture-api-key',fetcher,watchChannelIds:[channelId]});
 assert.ok(searches<=9);
 assert.deepEqual([...searchOrders].sort(),['date','relevance','viewCount']);
 assert.deepEqual(requestedChannels,[]);
 assert.equal(uploads,targetedMixChannels.length+1);
 assert.equal(r.curatorCoverage.length,targetedMixChannels.length+1);
 assert.ok(r.curatorCoverage.some(x=>x.discovered===true));
 assert.deepEqual(r.watchChannelIds,[]); // One episode without a tracklist does not establish a source.
 assert.equal(videos,2);assert.equal(channels,1);
 assert.equal(r.recentEligible,1);assert.equal(r.references.length,3);
 assert.equal(r.items.length,1);
 assert.equal(r.items[0].title,valid.snippet.title);
 assert.equal(r.status,'ok');
});
test('without YouTube API key no scraping or fabricated statistics is allowed',async()=>{
 const r=await collectYouTubeMixes({startsOn:'2026-11-23',today:'2026-11-22',
   fetcher:()=>{throw new Error('network access should not occur');}});
 assert.deepEqual(r.items,[]);
 assert.equal(r.status,'not-configured');
});
test('the real video must be timestamped before it enters the candidate rollup',()=>{
 const sample=verifiedYouTubeMix(video(),'2026-11-23','2026-11-22',channel());
 const now=new Date('2026-11-22T18:00:00Z');
 assert.equal(rollCandidates([],[sample],now).length,0);
 const saved=rollCandidates([],[{...sample,collectedAt:now.toISOString()}],now);
 assert.equal(saved.length,1);
 assert.equal(saved[0].audienceVerified,true);
 assert.equal(saved[0].mixStyle,'soul');
});

test('public preview preserves the verified YouTube audience evidence and embeddable player',()=>{
 const candidate=verifiedYouTubeMix(video(),'2026-11-23','2026-11-22',channel());
 const report=observationReport({
  generatedAt:'2026-11-22T19:00:00Z',draft:{startsOn:'2026-11-23'},complete:true,
  personalized:false,gaps:{},errors:[],selected:{youtube:[{
    item:candidate,score:100,signals:[],publicReason:'Vrai DJ set reconnu',
  }]},
 },{
  profileRevision:1,profileUpdatedAt:'2026-11-22T19:00:00Z',
  profileSignalCounts:{},comparison:{},incremental:{},albumEvidence:[],
  catalogues:[],sources:[],liveStatus:{},
 });
 assert.equal(report.selected.youtube[0].audienceVerified,true);
 assert.equal(report.selected.youtube[0].embed.provider,'youtube');
 assert.equal(report.selected.youtube[0].viewCount,150000);
 assert.equal(report.selected.youtube[0].subscriberCount,56000);
});

test('official targeted mix channel does not bypass views or genre',()=>{
 const source=targetedMixChannels.find(x=>x.name==='My Analog Journal');
 const v=video('3C01eaL5_Xw','Brazilian soul with guest selector');
 v.snippet.channelId=source.channelId;v.snippet.channelTitle='MAJ';
 const c={...channel(),id:source.channelId};
 assert.equal(verifiedYouTubeMix(v,'2026-11-23','2026-11-22',c)?.creator,'My Analog Journal');
 v.statistics.viewCount='99999';
 assert.equal(verifiedYouTubeMix(v,'2026-11-23','2026-11-22',c)?.viewCount,99999);
 v.statistics.viewCount='19999';
 assert.equal(verifiedYouTubeMix(v,'2026-11-23','2026-11-22',c),undefined);
 v.statistics.viewCount='150000';v.snippet.title='Techno DJ set';
 assert.equal(verifiedYouTubeMix(v,'2026-11-23','2026-11-22',c),undefined);
});

test('qualified less viewed pop and blues mixes survive a popularity-heavy pool',()=>{
 const soul=Array.from({length:50},(_,i)=>({id:'s'+i,mixStyle:'soul',date:'2026-11-25',viewCount:1000000+i,curatorEstablished:true}));
 const pop={id:'pop',mixStyle:'pop',date:'2026-11-24',viewCount:100001,tracklist:{status:'available'}};
 const blues={id:'blues',mixStyle:'blues',date:'2026-11-23',viewCount:100000};
 const selected=diverseYouTubeMixPool([...soul,pop,blues],35);
 assert.equal(selected.length,35);assert.ok(selected.includes(pop));assert.ok(selected.includes(blues));
});

test('owner reference format is recognized without inventing a genre; 20k only for verified reference channel',()=>{
 const v=video('Gjkdb8Ap3gU','do your thing, while I play you some songs | Club Carter Radio #69','2026-11-20','PT42M',40136);
 v.snippet.channelTitle='Club Carter Radio';v.snippet.tags=[];
 const refs=new Map([[channelId,'Gjkdb8Ap3gU']]);
 const item=verifiedYouTubeMix(v,'2026-11-23','2026-11-22',channel(),refs);
 assert.equal(item?.mixStyle,'curated');assert.equal(item.mixStyleVerified,false);assert.equal(item.curatorFormatVerified,true);
 assert.equal(verifiedYouTubeMix(v,'2026-11-23','2026-11-22',channel()),undefined);
 v.statistics.viewCount='19999';assert.equal(verifiedYouTubeMix(v,'2026-11-23','2026-11-22',channel(),refs),undefined);
 v.statistics.viewCount='40136';v.contentDetails.duration='PT3M';assert.equal(verifiedYouTubeMix(v,'2026-11-23','2026-11-22',channel(),refs),undefined);
});
test('commercial club compilations are not editorial alternatives',()=>{
 assert.equal(verifiedYouTubeMix(video('3C01eaL5_Xw','DJ MIX 2026 - Remixes & Mashups of Popular Songs | Club Music Disco'),'2026-11-23','2026-11-22',channel()),undefined);
});

test('Club Carter episode scope removes channel boilerplate, parses ranges and still rejects an explicit jazz episode',()=>{
 const v=video('Z'.repeat(11),'I curated some songs for you | Club Carter Radio #88','2026-11-20','PT1H',40000);
 v.snippet.channelId='UCAXMTH-2JBq2C96-WKlgdmw';v.snippet.channelTitle='Club Carter Radio';v.snippet.tags=[];
 v.snippet.description='Recorded from Amsterdam, Club Carter Radio offers a handpicked selection of indie, electronic, alternative, rock, hip-hop, soul, jazz, and everything in between.\nTRACKLIST\n00:00 - 03:00 Artist A - Track One\n03:00 - 07:00 Artist B - Track Two\n07:00 - 10:00 Artist C - Track Three\nRecorded yesterday';
 const item=verifiedYouTubeMix(v,'2026-11-23','2026-11-22');
 assert.equal(item?.mixStyle,'curated');assert.equal(item.tracklist.tracks.length,3);assert.equal(item.tracklist.tracks[0].artist,'Artist A');
 v.snippet.title='Jazz DJ set | Club Carter Radio #88';
 assert.equal(verifiedYouTubeMix(v,'2026-11-23','2026-11-22'),undefined);
});
