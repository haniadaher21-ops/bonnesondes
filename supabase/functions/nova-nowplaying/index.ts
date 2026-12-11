// Fixed, public, read-only broadcaster metadata. No database or credentials
// are used here. Validate the public project API key explicitly, because
// publishable keys are not JWTs.
const upstream='https://www.nova.fr/assets/data/now-playing.json';
const stations=['nova','nouvo-nova','nova-lanuit','nova-soul','nova-classics'] as const;
const origin='https://haniadaher21-ops.github.io';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'apikey, authorization, content-type','Vary':'Origin'};
let cached:{at:number,data:Record<string,unknown>}|null=null;
let pending:Promise<Record<string,unknown>>|null=null;
let failedUntil=0;
function json(data:unknown,status=200){
 return new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
}
async function load():Promise<Record<string,unknown>>{
 const now=Date.now();
 if(cached&&now-cached.at<5000)return cached.data;
 if(now<failedUntil)throw new Error('Upstream temporarily unavailable');
 if(pending)return pending;
 pending=(async()=>{
   try{
     const r=await fetch(upstream,{headers:{Accept:'application/json','Cache-Control':'no-cache','Pragma':'no-cache'},redirect:'error',signal:AbortSignal.timeout(8000)});
     if(!r.ok)throw new Error('Upstream unavailable');
     const text=await r.text();
     if(text.length>100000)throw new Error('Invalid upstream response');
     const data=JSON.parse(text);
     const result:Record<string,unknown>={};
     for(const slug of stations){
       const x=data?.[slug];
       if(!x||x.radio!==slug||typeof x.title!=='string'||typeof x.artist!=='string'||!Number.isFinite(x.played_at_epoch)||!Number.isFinite(x.duration))continue;
       if(x.title.length>180||x.artist.length>180||!x.title.trim()||!x.artist.trim())continue;
       let cover_url:string|undefined;
       try{const u=new URL(x.cover_url);if(u.protocol==='https:'&&u.hostname==='medias.nova.fr'&&!u.username&&!u.password&&!u.port)cover_url=u.href;}catch{}
       result[slug]={radio:slug,title:x.title,artist:x.artist,played_at_epoch:x.played_at_epoch,duration:x.duration,cover_url};
     }
     if(!Object.keys(result).length)throw new Error('No station metadata');
     cached={at:Date.now(),data:result};return result;
   }catch(e){failedUntil=Date.now()+30000;throw e;}finally{pending=null;}
 })();
 return pending;
}
function authorized(req:Request){
 const key=req.headers.get('apikey');
 if(!key)return false;
 const legacy=Deno.env.get('SUPABASE_ANON_KEY');
 if(legacy&&key===legacy)return true;
 try{
   const keys=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')??'{}');
   return key.startsWith('sb_publishable_')&&Object.values(keys).some(x=>x===key);
 }catch{return false;}
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='GET')return json({error:'Method not allowed'},405);
 if(!authorized(req))return json({error:'Invalid public API key'},401);
 // This relay has no configurable URL, station, or arbitrary request headers.
 if(new URL(req.url).search)return json({error:'No query parameters supported'},400);
 try{return json(await load());}catch{return json({error:'Nova metadata unavailable'},503);}
});
