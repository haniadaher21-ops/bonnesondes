import {campusEvents,mergeCampusHistory,campusWeeklyRanking} from '../app/campus-history.mjs';
// Bounded public-source audit. No private profile, authentication or archive collection.
import {parseSpinitronReader,parseKcrwNowPlaying,parseWxycReader} from '../app/campus-nowplaying.mjs';
const observed=[];
const sampledAt=new Date();
const sources=[
 ['KCRW','https://tracklist-api.kcrw.com/Music/all/1','json'],
 ['WXYC','https://api.wxyc.org/flowsheet?limit=30','json'],
 ['WXYC reader','https://r.jina.ai/https://api.wxyc.org/flowsheet?limit=30','reader'],
 ['KALX','https://widgets.spinitron.com/widget/now-playing-v2?station=KALX&num=5&cover=1&player=0','widget'],
 ['WRBB','https://widgets.spinitron.com/widget/now-playing-v2?station=WRBB&num=5&cover=1&player=0','widget'],
 ['KZSC','https://widgets.spinitron.com/widget/now-playing-v2?station=KZSC&num=5&cover=1&player=0','widget'],
 ['WNUR','https://www.wnur.org/recent-playlists','html'],
 ['WFMU','https://wfmu.org/now-playing-widget.html','html'],
];
await Promise.all(sources.map(async([station,url,kind])=>{
 try{
  const r=await fetch(url,{headers:{Origin:'https://haniadaher21-ops.github.io',...(kind==='reader'?{'X-Respond-With':'markdown','X-Cache-Tolerance':'0'}:{})},signal:AbortSignal.timeout(12000)});
  const body=(await r.text()).slice(0,2000000);
  let sample,parsed;
  if(kind==='json'){try{const p=JSON.parse(body);const rows=Array.isArray(p)?p:p.entries??[];sample={count:rows.length,keys:Object.keys(rows[0]??{}),rows:rows.slice(0,3).map(x=>Object.fromEntries(Object.entries(x).filter(([k])=>['title','artist','artist_name','track_title','datetime','add_time','id','play_id','entry_type','program_id','show_id','time'].includes(k))))};parsed=station==='KCRW'?parseKcrwNowPlaying(p):parseWxycReader('Markdown Content: '+body);if(r.ok)observed.push(...campusEvents(station==='KCRW'?'KCRW Eclectic24':'WXYC 89.3',p,sampledAt));}catch{}}
  else if(kind==='reader')parsed=parseWxycReader(body);
  else sample={title:body.match(/<title[^>]*>([^<]*)/i)?.[1],links:[...body.matchAll(/href=["']([^"']*(?:recent-playlists\/|playlists\/shows\/)[^"']*)["']/gi)].slice(0,3).map(x=>x[1]),scriptPaths:[...body.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].slice(0,5).map(x=>x[1]),snippet:kind==='html'?body.slice(0,200):kind==='widget'&&!r.ok?body.slice(0,300):undefined};
  console.log('CAMPUS_AUDIT',JSON.stringify({station,status:r.status,cors:r.headers.get('access-control-allow-origin'),frame:r.headers.get('x-frame-options'),csp:r.headers.get('content-security-policy')?.match(/frame-ancestors[^;]*/)?.[0],sample,parsed}));
 }catch(e){console.log('CAMPUS_AUDIT',JSON.stringify({station,error:String(e)}))}
}));

for(const code of ['kalx','wrbb','kzsc']){
 const url='https://widgets.spinitron.com/widget/now-playing-v2?station='+code+'&num=1&cover=1&player=0&sharing=0&merch=0';
 try{
 const r=await fetch(url,{headers:{Referer:'https://haniadaher21-ops.github.io/bonnesondes/'},signal:AbortSignal.timeout(10000)});
 const body=await r.text();
 console.log('WIDGET_RECHECK',code,r.status,r.headers.get('x-frame-options'),r.ok?body.length:body.slice(0,240));
 }catch(e){console.log('WIDGET_RECHECK',code,String(e))}
}
try{
 const r=await fetch('https://wfmu.org/now-playing-widget.html',{signal:AbortSignal.timeout(10000)});
 const b=await r.text();
 console.log('WFMU_WIDGET',JSON.stringify({status:r.status,scripts:[...b.matchAll(/(?:fetch\(|ajax\(|url:|src=|href=)[\s]*["']([^"'\s]+)["']/gi)].map(m=>m[1]).filter(x=>/playlist|\.js|json|xml|playing/i.test(x)).slice(0,20)}));
}catch{}

const history=mergeCampusHistory([],observed,sampledAt);
const repeated=mergeCampusHistory(history,observed,sampledAt);
if(history.length!==repeated.length)throw Error('Duplicate events after replay');
console.log('CAMPUS_HISTORY_PILOT',JSON.stringify({asOf:sampledAt.toISOString(),events:history.length,stations:[...new Set(history.map(x=>x.station))].map(station=>({station,events:history.filter(x=>x.station===station).length,earliest:history.filter(x=>x.station===station).at(-1)?.playedAt,latest:history.find(x=>x.station===station)?.playedAt})),top:campusWeeklyRanking(history,sampledAt).slice(0,5).map(({title,artist,plays,stations})=>({title,artist,plays,stations})),replayEvents:repeated.length}));
if(!history.length)throw Error('No valid history events');


await Promise.all([
 ['WNYU audio','https://www.wnyu-ice-cast-relay.com/wnyu.mp3','audio'],
 ['WKNC audio','https://streaming.live365.com/a45877','audio'],
 ['WKNC reader','https://r.jina.ai/https://playlist.wknc.org/listen/playlist/1','reader'],
 ['WNYU reader','https://r.jina.ai/https://wnyu.org/home','reader'],
 ['WFMU feed','https://wfmu.org/currentliveshows_aggregator.php?ch=1,4,6,8','json'],
].map(async([name,url,kind])=>{
 try{
 const r=await fetch(url,{headers:{Origin:'https://haniadaher21-ops.github.io',...(kind==='reader'?{'X-Respond-With':'markdown','X-Cache-Tolerance':'0'}:{})},signal:AbortSignal.timeout(10000)});
 const type=r.headers.get('content-type')??'';
 if(kind==='audio'){
 const reader=r.body?.getReader();const first=await reader?.read();await reader?.cancel();
 console.log('CAMPUS_NEW',JSON.stringify({name,status:r.status,type,bytes:first?.value?.byteLength??0,icy:r.headers.get('icy-name')}));return;
 }
 const body=await r.text();
 const i=body.indexOf('NOW PLAYING:');
 console.log('CAMPUS_NEW',JSON.stringify({name,status:r.status,type,cors:r.headers.get('access-control-allow-origin'),sample:kind==='json'?body.slice(0,3500):i>=0?body.slice(Math.max(0,i-80),i+1200):body.slice(0,3000)}));
 }catch(e){console.log('CAMPUS_NEW',JSON.stringify({name,error:String(e)}))}
}));
