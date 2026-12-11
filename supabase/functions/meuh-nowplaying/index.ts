// Fixed public Radio Meuh stream. Read bounded ICY metadata, never relay audio.
const upstream='https://radiomeuh.ice.infomaniak.ch/radiomeuh-128.mp3';
const origin='https://haniadaher21-ops.github.io';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'apikey, authorization, content-type','Vary':'Origin'};
type Track={artist:string;title:string;observedAt:number};
let cached:{at:number,data:Track|null}|null=null;
let pending:Promise<Track|null>|null=null;
function authorized(req:Request){
 const key=req.headers.get('apikey');if(!key)return false;
 const legacy=Deno.env.get('SUPABASE_ANON_KEY');if(legacy&&key===legacy)return true;
 try{return key.startsWith('sb_publishable_')&&Object.values(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')??'{}')).some(x=>x===key);}catch{return false;}
}
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});}
async function sample():Promise<Track|null>{
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),8000);
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 try{
  const response=await fetch(upstream,{headers:{'Icy-MetaData':'1'},signal:controller.signal});
  if(!response.ok||!response.body)return null;
  reader=response.body.getReader();
  const interval=Number(response.headers.get('icy-metaint'));
  if(!Number.isInteger(interval)||interval<1||interval>128000)return null;
  let chunk=new Uint8Array(0),offset=0,total=0;
  async function take(n:number):Promise<Uint8Array>{
    const result=new Uint8Array(n);let written=0;
    while(written<n){
      if(offset===chunk.length){
        const next=await reader!.read();if(next.done)throw new Error('Stream ended');
        chunk=next.value;offset=0;total+=chunk.length;
        if(total>512000)throw new Error('Sample limit');
      }
      const count=Math.min(n-written,chunk.length-offset);
      result.set(chunk.subarray(offset,offset+count),written);offset+=count;written+=count;
    }
    return result;
  }
  for(let i=0;i<3;i++){
    await take(interval);
    const length=(await take(1))[0]*16;
    if(!length)continue;
    const bytes=await take(length);
    let value:string;try{value=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{value=new TextDecoder('windows-1252').decode(bytes);}
    const match=value.match(/StreamTitle='([\s\S]*?)';/);
    const raw=match?.[1]?.trim()??'';
    const split=raw.indexOf(' - ');
    if(split<1)continue;
    const artist=raw.slice(0,split).trim(),title=raw.slice(split+3).trim();
    if(!artist||!title||artist.length>180||title.length>180||/^(radio\s*meuh|unknown|pub|publicit[ée]|advertisement|jingle)$/i.test(artist)||/^(radio\s*meuh|unknown|pub|publicit[ée]|advertisement|jingle)$/i.test(title))continue;
    return {artist,title,observedAt:Date.now()};
  }
  return null;
 }catch{return null;}finally{clearTimeout(timeout);controller.abort();try{await reader?.cancel();}catch{}}
}
async function load(){
 if(cached&&Date.now()-cached.at<15000)return cached.data;
 if(pending)return pending;
 pending=sample().then(data=>{cached={at:Date.now(),data};return data;}).finally(()=>{pending=null;});
 return pending;
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='GET')return json({error:'Method not allowed'},405);
 if(!authorized(req))return json({error:'Invalid public API key'},401);
 if(new URL(req.url).search)return json({error:'No query parameters supported'},400);
 return json({track:await load()});
});
