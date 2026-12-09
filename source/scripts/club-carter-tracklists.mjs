import {readPublicPage} from './album-catalogues.mjs';
import {normalizeTracks,tracklistEvidence} from './mix-tracklists.mjs';
import {canonicalUrl} from '../editorial/edition.mjs';
const ROOT='https://clubcarterradio.com';
const text=value=>String(value??'').replace(/<[^>]*>/g,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&nbsp;|&#160;/gi,' ').replace(/&mdash;|&#8212;/gi,'—').replace(/&ndash;|&#8211;/gi,'–').replace(/\s+/g,' ').trim();
const episodeNumber=title=>String(title??'').match(/\b(?:club carter radio|CCR|show)\s*#(\d{1,3})\b/i)?.[1];
export function officialCarterTracks(html,item){
 if(item?.creator!=='Club Carter Radio'||item.sourceId!=='youtube-mix-UCAXMTH-2JBq2C96-WKlgdmw')return [];
 const source=String(html??'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'');
 const header=[...source.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)];
 const start=header.find(h=>/^(?:◉\s*)?TRACKLIST$/i.test(text(h[1])));
 if(!start)return [];
 const stop=header.find(h=>h.index>start.index&&/^(?:◉\s*)?LISTEN$/i.test(text(h[1])));
 if(!stop)return [];
 // The website can return the latest episode even for an older episode URL.
 // Require its own Listen section to point to the exact selected YouTube ID.
 const next=header.find(h=>h.index>stop.index);
 const links=source.slice(stop.index+stop[0].length,Math.min(next?.index??source.length,stop.index+12000));
 const same=[...links.matchAll(/href=["']([^"']+)["']/gi)].some(m=>{try{return canonicalUrl(new URL(text(m[1]),ROOT).href)===canonicalUrl(item.url);}catch{return false;}});
 if(!same)return [];
 const section=source.slice(start.index+start[0].length,stop.index);
 const rows=[];
 for(const m of section.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)){
   const row=text(m[1].replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi,'').replace(/<button\b[^>]*>[\s\S]*?<\/button>/gi,'')).replace(/^\s*(?:\d{1,2}:)?\d{1,3}:\d{2}\s*/,'').replace(/\s+(?:TIP\s*·.*|NEW|☎️?)$/u,'');
   const pair=row.match(/^(.+?)\s+[—–]\s+(.+)$/);
   if(!pair||/\b(?:interview|voicemail|appje)\b/i.test(pair[2]))continue;
   rows.push({artist:pair[1],title:pair[2]});
 }
 return normalizeTracks(rows);
}
export async function enrichCarterTracklists(items,{fetcher=fetch,now=new Date(),limit=12}={}){
 const candidates=items.filter(x=>x.creator==='Club Carter Radio'&&x.tracklist?.status!=='available'&&episodeNumber(x.title)).sort((a,b)=>String(b.date??'').localeCompare(String(a.date??''))).slice(0,limit);
 const replacements=new Map();
 let attempted=0,available=0;
 for(const item of candidates){
   const number=episodeNumber(item.title);
   const url=ROOT+'/episode/episode-'+number.padStart(3,'0');
   attempted++;
   try{
    const rows=officialCarterTracks(await readPublicPage(url,fetcher),item);
    const evidence=tracklistEvidence(rows,url,'club-carter-official',now);
    if(evidence){available++;replacements.set(item.id,{...item,tracklist:{...evidence,verifiedVideoUrl:item.url}});}
   }catch{/* Unavailable or mismatched episode: keep original evidence. */}
 }
 return {items:items.map(x=>replacements.get(x.id)??x),attempted,available};
}
