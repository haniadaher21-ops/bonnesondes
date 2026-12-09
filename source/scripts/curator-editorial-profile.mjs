// Public evidence only. A score measures documented editorial proposition,
// not listening quality, popularity, a curator's identity or personal taste.
const clamp=n=>Math.max(0,Math.min(1,n));
const clean=s=>String(s??'').normalize('NFKC').replace(/\s+/g,' ').trim();
const titleFormat=/\b(?:listening (?:session|room|bar)|record (?:selection|shop|store|collection)|vinyl (?:set|mix|selection|session)|all[- ]vinyl|turntable session|radio show|in focus|guide to|mixtape|guest mix|guest selection|presents|live (?:at|from))\b/i;
const episodeFormat=/\b(?:series|sessions?|radio|(?:vol(?:ume)?|episode|ep|part)\s*\.?\s*\d+)\b|#\s*\d+\b/i;
const intent=/\b(?:handpicked|hand-picked|carefully (?:curated|selected)|curat(?:ed|ing) (?:selection|mixes|music)|discography|retrospective|tribute to|in focus|guide to|a journey through|explor(?:e|ing|ation of)|dedicated to|influences|from .{2,35} to |record collection|deep cuts|rare records|record digging|selector|curated by)\b/i;
const culture=/\b(?:music community|independent music|guest artists?|guest djs?|record (?:shop|store|label)|listening (?:bar|room)|community radio|independent radio|music collective|guest selector|guest mix|guest dj|in collaboration with|hosted by|selected by|filmed at|recorded at|live (?:at|from))\b/i;
const ambientSeo=/\b(?:music for (?:studying|study|sleep|work|relaxing)|study music|songs for study|background music|background playlist|sleep sounds|white noise|24\/7|viral hits|top hits|best \d+ (?:songs|hits)|nonstop hits)\b/i;
const party=/\b(?:party mix|club mix|club throwback|live party session|party playlist|club music|gym mix|workout music|party hits|ultimate party|nonstop party)\b/i;
const moodPlaylist=/\b(?:indie playlist|dream pop playlist|chill playlist|night drive playlist|sad playlist|aesthetic playlist)\b/i;
const contextWords=/\b(?:record|selection|selected|music|artist|sound|scene|influence|culture|release|label|collection|archive)\b/gi;
const stripLinks=s=>String(s??'').replace(/https?:\/\/\S+|(?:^|\s)#[\w-]+/g,' ');
// Capture a bounded public metadata signal. A generic numbered DJ mix alone
// cannot establish a recurring artistic concept.
export function episodeEditorialEvidence(item,{description='',tags=[],channelDescription=''}={}){
  const title=clean(item?.title), desc=stripLinks(description).slice(0,1500);
  const titleText=title.split(/\s*\|\s*|\s+·\s+/)[0];
  const text=title+' '+desc;
  const about=stripLinks(channelDescription).slice(0,2000);
  const channelFormat=titleFormat.test(about)||/\b(?:dj (?:set|session)|radio (?:station|broadcast)|music (?:curation|selection))\b/i.test(about);
  const channelIntent=intent.test(about);
  const channelCulture=culture.test(about);
  const channelContext=about.split(/\s+/).filter(Boolean).length>=30&&(about.match(contextWords)??[]).length>=4;
  const brand=clean(item?.creator).toLowerCase();
  const segments=title.toLowerCase().split(/\s*\|\s*|\s+·\s+|\s+[-–—]\s+/);
  const branded=brand.length>=5&&segments.some(s=>s===brand||s.startsWith(brand+' #')||s.startsWith(brand+' vol')||s.startsWith(brand+' episode')||s.startsWith(brand+' radio'));
  const format=titleFormat.test(title)||titleFormat.test(desc)||(branded&&episodeFormat.test(title));
  const series=episodeFormat.test(title)||/\b(?:weekly|monthly|series|episode)\b/i.test(desc);
  const theme=intent.test(text);
  const cultural=culture.test(text);
  const context=desc.split(/\s+/).filter(Boolean).length>=45&&(desc.match(contextWords)??[]).length>=4;
  const tracks=item?.tracklist?.status==='available'?(item.tracklist.tracks??[]):[];
  const trackCount=tracks.length, artistCount=new Set(tracks.map(t=>clean(t.artist).toLowerCase()).filter(Boolean)).size;
  const tagText=Array.isArray(tags)?tags.join(' '):'';
  const generic=ambientSeo.test(title+' '+tagText)||party.test(title+' '+tagText)
    ||(moodPlaylist.test(title)&&!format&&!theme&&!cultural);
  const seoList=title.split('|').some(x=>(x.match(/,/g)??[]).length>=4);
  return {version:1,format,series,theme,cultural,context,channelFormat,channelIntent,channelCulture,channelContext,branded,trackCount:Math.min(100,trackCount),artistCount:Math.min(100,artistCount),generic,seoList,
    seriesKey:branded?brand:series?clean(titleText.replace(/(?:\b(?:vol(?:ume)?|episode|ep|part)\s*\.?\s*|#)\s*\d+.*$/i,'').replace(/\b\d+\s*$/,'')).toLowerCase().slice(0,100):''};
}
export function curatorEditorialProfile(items){
  const unique=new Map();
  for(const item of items??[]){
    if(item?.verificationStatus!=='source-verified'||!item.id||unique.has(item.id)||item.editorialEvidence?.version!==1)continue;
    unique.set(item.id,item);
  }
  const sample=[...unique.values()].sort((a,b)=>String(b.date??'').localeCompare(String(a.date??''))||a.id.localeCompare(b.id)).slice(0,12);
  if(!sample.length)return null;
  const n=sample.length, rows=sample.map(x=>x.editorialEvidence);
  const rate=fn=>rows.filter(fn).length/n;
  const seriesCounts=new Map();
  for(const row of rows)if(row.seriesKey)seriesCounts.set(row.seriesKey,(seriesCounts.get(row.seriesKey)??0)+1);
  const recurring=[...seriesCounts].some(([key,n])=>n>=2&&key.length>=5)||rows.filter(x=>x.series&&x.format&&x.cultural).length>=2;
  const identity=clamp(.65*Math.max(rate(x=>x.format),.65*rate(x=>x.channelFormat),recurring?.7:0)+.35*Number(recurring));
  const intention=Math.max(rate(x=>x.theme),.65*rate(x=>x.channelIntent));
  const selection=rows.reduce((s,x)=>s+Math.min(1,(x.artistCount??0)/8)*Math.min(1,(x.trackCount??0)/8),0)/n;
  const culture=Math.max(rate(x=>x.cultural),.65*rate(x=>x.channelCulture));
  const presentation=Math.max(rate(x=>x.context),.65*rate(x=>x.channelContext));
  const genericRate=rate(x=>x.generic),seoRate=rate(x=>x.seoList);
  const raw=.30*identity+.25*intention+.20*selection+.15*culture+.10*presentation;
  // Generic signals cannot be cancelled by sheer popularity or many uploads.
  const penalty=.35*genericRate+.08*seoRate;
  const score=Math.round(Math.min(n===1?.65:1,clamp(raw-penalty))*100)/100;
  return {version:1,sampleSize:n,score,identity,intention,selection,culture,presentation,genericRate,seoRate,
    sampleIds:sample.map(x=>x.id)};
}
export function episodeEditorialFit(evidence){
  if(evidence?.version!==1)return null;
  const track=Math.min(1,(evidence.artistCount??0)/8)*Math.min(1,(evidence.trackCount??0)/8);
  return clamp(.30*Math.max(Number(evidence.format),evidence.channelFormat?.5:0)+.25*Math.max(Number(evidence.theme),evidence.channelIntent?.5:0)+.20*track
    +.15*Math.max(Number(evidence.cultural),evidence.channelCulture?.5:0)+.10*Math.max(Number(evidence.context),evidence.channelContext?.5:0)-.35*Number(evidence.generic)-.08*Number(evidence.seoList));
}
export function profiledEditorialFit(item){
  const episode=episodeEditorialFit(item?.editorialEvidence);
  if(episode===null)return null;
  const p=item.curatorEditorialProfile;
  if(p?.version!==1||!Number.isFinite(p.score)||p.sourceKey!==editorialCuratorKey(item)||!Array.isArray(p.sampleIds))return episode;
  return clamp(.55*episode+.45*p.score);
}
export function editorialCuratorKey(item){
  if(item?.provider==='NTS'||item?.source==='NTS Radio'){
    try{const u=new URL(item.url);const slug=u.hostname==='www.nts.live'&&u.pathname.match(/^\/shows\/([a-z0-9-]+)\/episodes\//)?.[1];if(slug)return 'nts-show-'+slug;}catch{}
  }
  return item?.sourceId;
}
export function attachCuratorEditorialProfiles(items,key=editorialCuratorKey){
  const grouped=new Map();
  for(const item of items){
    const id=key(item);if(!id)continue;
    const rows=grouped.get(id)??[];rows.push(item);grouped.set(id,rows);
  }
  const profiles=new Map([...grouped].map(([id,rows])=>{const p=curatorEditorialProfile(rows);return [id,p?{...p,sourceKey:id}:null];}));
  return items.map(item=>{
    const p=profiles.get(key(item));
    return p&&item.editorialEvidence?.version===1?{...item,curatorEditorialProfile:p}:item;
  });
}
