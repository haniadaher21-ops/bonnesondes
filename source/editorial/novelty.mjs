// Public editorial history only; never use private preference data here.
export const ROTATION_DAYS=28;
const norm=x=>String(x??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const link=x=>{try{return new URL(x?.url??'')}catch{return undefined}};
const radio=x=>x?.format==='Radio show';
const youtube=x=>['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(link(x)?.hostname);
const nts=x=>['nts.live','www.nts.live'].includes(link(x)?.hostname);
const fip=x=>x?.sourceId==='fip-tape'||/\/fip\/podcasts\/fip-tape\//.test(link(x)?.pathname??'');
const ytId=x=>{const u=link(x);if(!youtube(x))return '';return u.hostname==='youtu.be'?u.pathname.slice(1):u.searchParams.get('v')??u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1]??''};
const urlKey=x=>{const u=link(x);if(!u)return '';if(ytId(x))return 'youtube:'+ytId(x);if(u.hostname==='open.spotify.com')return 'spotify:'+u.pathname.replace(/^\/intl-[a-z]+\//,'/').replace(/\/$/,'');if(fip(x)){const id=u.pathname.match(/-(\d+)\/?$/)?.[1];if(id)return 'fip:'+id;}return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'');};
const artist=x=>norm(x?.creator);
const title=x=>norm(x?.title);
const youtubeSeries=x=>norm(String(x?.title??'').split(/[|｜]/)[0].replace(/\b(?:vol(?:ume)?|part|episode|ep)\.?\s*\d+\b/gi,'').replace(/\s+#\d+\s*$/,''));
const work=x=>{if(!x?.title)return '';if(['Album','Playlist','Live session'].includes(x.format))return artist(x)?x.format+':'+artist(x)+':'+title(x):'';if(radio(x)&&fip(x))return 'fip-title:'+title(x);if(radio(x)&&youtube(x))return 'youtube-title:'+artist(x)+':'+title(x);if(radio(x)&&!nts(x)&&artist(x))return 'mix-title:'+artist(x)+':'+title(x);return '';};
const rotation=x=>{if(x?.format==='Live session')return artist(x)?'live-artist:'+artist(x):'';if(x?.format==='Playlist')return artist(x)?'playlist-curator:'+artist(x):'';if(radio(x)&&nts(x)){const s=link(x)?.pathname.match(/^\/shows\/([^/]+)\/episodes\//)?.[1];return s?'nts-series:'+s:'';}if(radio(x)&&youtube(x)){const c=String(x.sourceId??'').startsWith('youtube-mix-')?x.sourceId:artist(x);return c?'youtube-channel:'+c:'';}return '';};
const series=x=>radio(x)&&youtube(x)&&youtubeSeries(x)?'youtube-series:'+youtubeSeries(x):'';
// Share identity across platforms where the same curator is documented.
export function mixCuratorKey(x){
  if(!radio(x))return '';
  if(nts(x)){const slug=link(x)?.pathname.match(/^\/shows\/([^/]+)\/episodes\//)?.[1];return norm(slug||x.creator||x.sourceId);}
  if(fip(x))return 'fip tape';
  if(x.sourceId==='abc-dinner-mix')return 'double j the dinner mix';
  return artist(x)||norm(x.sourceId||x.source);
}
const add=(s,v)=>{if(v)s.add(v)};
export function noveltyIndex(earlier=[],catalog=[],startsOn){
  const dated=[...catalog,...earlier.flatMap(e=>['albums','mixes','playlists','live'].flatMap(k=>(e[k]??[]).map(x=>({...x,publishedStartsOn:e.startsOn}))))];
  const ids=new Set(),urls=new Set(),works=new Set(),rotations=new Set(),seriesKeys=new Set(),mixCurators=new Set();
  const recentPlaylistCurators=Array.from({length:4},()=>new Set());
  for(const x of dated){const date=x.publishedStartsOn??x.shownStartsOn;if(date&&date>startsOn)continue;
    add(ids,x.id);add(urls,urlKey(x));add(works,work(x));
    const age=(Date.parse(startsOn)-Date.parse(date))/86400000;
    if(Number.isFinite(age)&&age>=0&&age<ROTATION_DAYS){if(x.format==='Playlist'&&x.creator)recentPlaylistCurators[Math.max(0,Math.ceil(age/7)-1)].add(x.creator);add(rotations,rotation(x));add(seriesKeys,series(x));if(date>='2026-12-07'||youtube(x)||nts(x))add(mixCurators,mixCuratorKey(x));}
  }return {ids,urls,works,rotations,seriesKeys,mixCurators,recentPlaylistCurators:recentPlaylistCurators.map(x=>[...x])};
}
export function noveltyRejection(x,i,{softPlaylistRotation=false}={}){
  if((x.id&&i.ids.has(x.id))||(urlKey(x)&&i.urls.has(urlKey(x)))||(work(x)&&i.works.has(work(x))))return 'Contenu déjà proposé';
  if(series(x)&&i.seriesKeys.has(series(x)))return 'Série de mix proposée récemment';
  if(!fip(x)&&mixCuratorKey(x)&&i.mixCurators?.has(mixCuratorKey(x)))return 'Curateur de mix proposé récemment';
  if(!(softPlaylistRotation&&x.format==='Playlist')&&rotation(x)&&i.rotations.has(rotation(x)))return 'Artiste, curateur ou programme proposé récemment';
}
