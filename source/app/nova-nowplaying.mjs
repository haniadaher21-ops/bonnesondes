// Official Nova JSON snapshots: verify station identity and actual broadcast
// interval. The station's clock may differ slightly from the buffered audio.
import {radioArtworkUrl} from './radio-artwork.mjs';
const stations=new Set(['nova','nouvo-nova','nova-lanuit','nova-soul','nova-classics']);
const time=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function parseNovaNowPlaying(data,station,at=new Date()){
  if(!stations.has(station)||!data||typeof data!=='object'||Array.isArray(data))return null;
  const row=data[station];
  if(!row||row.radio!==station||typeof row.title!=='string'||typeof row.artist!=='string')return null;
  const title=row.title.trim(),artist=row.artist.trim();
  if(!title||!artist||title.length>180||artist.length>180)return null;
  const start=row.played_at_epoch,duration=row.duration,now=+at/1000;
  if(!Number.isFinite(now)||!Number.isFinite(start)||!Number.isFinite(duration)||duration<=0||duration>7200)return null;
  if(start>now||now-start>180*60)return null;
  const cover=radioArtworkUrl(row.cover_url);
  const artwork=cover&&new URL(cover).hostname==='medias.nova.fr'&&!/nova-default|placeholder/i.test(new URL(cover).pathname)?cover:undefined;
  return {title,artist,playedAt:time.format(new Date(start*1000)),kind:now<start+duration?'current-track':'last-confirmed',...(artwork?{artwork}:{})};
}
// Every Nova card and the header use a single shared request. No private
// profile, user auth session, or audio data is sent to the relay.
export const NOVA_REFRESH_MS=5000;
export const NOVA_CACHE_MS=4000;
const snapshots=new Map(),requests=new Map();
export async function fetchNovaSnapshot(endpoint,key,fetcher=fetch,cacheMs=NOVA_CACHE_MS){
  const now=Date.now();
  const snapshot=snapshots.get(endpoint);
  if(snapshot&&now-snapshot.at<cacheMs)return snapshot.data;
  if(requests.has(endpoint))return requests.get(endpoint);
  const promise=(async()=>{
    const r=await fetcher(endpoint,{headers:{apikey:key},cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw new Error('Nova metadata unavailable');
    const data=await r.json();
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Invalid Nova metadata');
    snapshots.set(endpoint,{at:Date.now(),data});return data;
  })();
  requests.set(endpoint,promise);
  try{return await promise;}finally{if(requests.get(endpoint)===promise)requests.delete(endpoint);}
}
