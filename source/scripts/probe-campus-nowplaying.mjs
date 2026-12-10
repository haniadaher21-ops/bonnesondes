// Bounded public-source audit. No private profile, authentication or archive collection.
import {parseSpinitronReader,parseKcrwNowPlaying,parseWxycReader} from '../app/campus-nowplaying.mjs';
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
  if(kind==='json'){try{const p=JSON.parse(body);const rows=Array.isArray(p)?p:p.entries??[];sample={count:rows.length,keys:Object.keys(rows[0]??{}),rows:rows.slice(0,3).map(x=>Object.fromEntries(Object.entries(x).filter(([k])=>/title|artist|date|time|^id$|^entry_type$|^program_id$|^show_id$/.test(k))))};parsed=station==='KCRW'?parseKcrwNowPlaying(p):parseWxycReader('Markdown Content: '+body);}catch{}}
  else if(kind==='reader')parsed=parseWxycReader(body);
  else sample={title:body.match(/<title[^>]*>([^<]*)/i)?.[1],links:[...body.matchAll(/href=["']([^"']*(?:recent-playlists\/|playlists\/shows\/)[^"']*)["']/gi)].slice(0,3).map(x=>x[1]),scriptPaths:[...body.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].slice(0,5).map(x=>x[1]),snippet:kind==='html'?body.slice(0,400):undefined};
  console.log('CAMPUS_AUDIT',JSON.stringify({station,status:r.status,cors:r.headers.get('access-control-allow-origin'),frame:r.headers.get('x-frame-options'),csp:r.headers.get('content-security-policy')?.match(/frame-ancestors[^;]*/)?.[0],sample,parsed}));
 }catch(e){console.log('CAMPUS_AUDIT',JSON.stringify({station,error:String(e)}))}
}));
