import {parseWkncHtml,parseWfmuHtml,parseWxycJson} from './campus-relay.mjs';
const sources=[
 ['wknc','https://playlist.wknc.org/listen/playlist/1',parseWkncHtml,false],
 ['wfmu','https://wfmu.org/currentliveshows_aggregator.php?ch=1,4,6,8',parseWfmuHtml,false],
 ['wxyc','https://api.wxyc.org/flowsheet?limit=30',parseWxycJson,true],
] as const;
const cors={'Access-Control-Allow-Origin':'https://haniadaher21-ops.github.io','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'apikey,content-type','Vary':'Origin'};
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8','Cache-Control':status===200?'public, max-age=30':'no-store'}});}
function authorized(req:Request){const key=req.headers.get('apikey');if(!key)return false;const legacy=Deno.env.get('SUPABASE_ANON_KEY');if(legacy&&key===legacy)return true;try{return key.startsWith('sb_publishable_')&&Object.values(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')??'{}')).some(x=>x===key);}catch{return false;}}
let cache:{at:number,data:Record<string,unknown>}|null=null,pending:Promise<Record<string,unknown>>|null=null;
async function load(){if(cache&&Date.now()-cache.at<45000)return cache.data;if(pending)return pending;
 pending=(async()=>{try{const data:Record<string,unknown>={};await Promise.all(sources.map(async([station,url,parser,isJson])=>{try{
 const r=await fetch(url,{headers:{Accept:isJson?'application/json':'text/html'},signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)return;const body=await r.text();if(body.length>2000000)return;
 const checkedAt=Date.now();const row=parser(isJson?JSON.parse(body):body,new Date(checkedAt));if(row)data[station]={...row,checkedAt};
 }catch{}}));cache={at:Date.now(),data};return data;}finally{pending=null;}})();return pending;
}
Deno.serve(async req=>{if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method!=='GET')return json({error:'Method not allowed'},405);if(!authorized(req))return json({error:'Invalid public API key'},401);if(new URL(req.url).search)return json({error:'No query parameters supported'},400);return json(await load());});
