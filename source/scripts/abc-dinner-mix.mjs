import {ABC_DINNER_URL,isDinnerMixUrl} from '../editorial/radio-curation.mjs';
import {isoDate} from '../editorial/edition.mjs';
import {documentedMixStyles} from './mix-style-evidence.mjs';
const clean=x=>String(x??'').replace(/<[^>]*>/g,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g,' ').trim();
const attr=(tag,k)=>tag.match(new RegExp('\\b'+k+'\\s*=\\s*["\\\']([^"\\\']*)["\\\']','i'))?.[1];
export function dinnerMixLinks(html){
  return [...new Set([...String(html).matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)].flatMap(m=>{
    try{const u=new URL(m[1],ABC_DINNER_URL);return isDinnerMixUrl(u.href)?[u.origin+u.pathname.replace(/\/$/,'')]:[];}catch{return [];}
  }))].slice(0,12);
}
export function dinnerMixEpisode(html,url){
  if(!isDinnerMixUrl(url))return;
  const raw=String(html);
  const metas=[...raw.matchAll(/<meta\b[^>]*>/gi)].map(m=>m[0]);
  const meta=(key)=>metas.find(t=>attr(t,'property')===key||attr(t,'name')===key);
  const content=(key)=>attr(meta(key)??'','content');
  const h1=clean(raw.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]).replace(/^Program:\s*/i,'');
  const title=clean(content('og:title')??h1).replace(/\s*[-–|]\s*ABC(?:\s+listen)?\s*$/i,'');
  const dateCandidates=[content('article:published_time'),content('datePublished'),content('DC.date.issued'),...([...raw.matchAll(/<time\b[^>]*datetime=["']([^"']+)["']/gi)].map(m=>m[1]))];
  const jsonld=[];
  for(const s of raw.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{const data=JSON.parse(s[1]);jsonld.push(...(Array.isArray(data)?data:data['@graph']??[data]));}catch{}}
  const own=jsonld.find(x=>['PodcastEpisode','RadioEpisode','AudioObject','Article'].includes(x?.['@type'])&&clean(x.name??x.headline).includes(title));
  if(own)dateCandidates.unshift(own.datePublished??own.uploadDate);
  const date=dateCandidates.map(x=>typeof x==='string'?x.slice(0,10):'').find(isoDate);
  const plain=clean(raw.replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,''));
  if(!title||!date||!/(?:dinner mix)/i.test(title)||!/\b(?:play|listen)\b/i.test(plain)||!/\b(?:tracklist|track list|handpick(?:ed)?|curat(?:ed|es|or))\b/i.test(plain))return;
  const description=clean(content('og:description')??content('description')??own?.description??'');
  const tags=documentedMixStyles({title,description:'Selection: '+description});
  const image=content('og:image');
  const id=new URL(url).pathname.split('/').filter(Boolean).at(-1);
  return {id:'abc-dinner-'+id,title,format:'Radio show',source:'Double J · The Dinner Mix',provider:'Double J',sourceId:'abc-dinner-mix',sourceUrl:ABC_DINNER_URL,url,date,dateKind:'published',mixKind:'editorial-mixtape',officialEpisode:true,tags,...(image?.startsWith('https://')&&{artwork:image}),verificationStatus:'source-verified'};
}
export async function collectDinnerMix({request,url=ABC_DINNER_URL}){
  if(url!==ABC_DINNER_URL)throw Error('Source ABC non autorisée.');
  const page=await request(url);
  if(page.url&&!page.url.startsWith(ABC_DINNER_URL))throw Error('Source ABC redirigée.');
  const links=dinnerMixLinks(await page.text());
  const rows=[];
  for(const link of links){
    try{const res=await request(link);if(res.url&&!isDinnerMixUrl(res.url))continue;const item=dinnerMixEpisode(await res.text(),link);if(item)rows.push(item);}catch{/* Never publish an unverified episode. */}
  }
  return rows;
}
