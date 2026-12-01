// Public publisher pages only: no Spotify track scraping, private-profile
// queries or attempts to bypass access restrictions.
import {canonicalUrl,sourceUrl,isoDate} from '../editorial/edition.mjs';
import {spotifyCandidate,spotifyPlaylistId} from './discovery-feeds.mjs';
import {normalizeTracks} from './mix-tracklists.mjs';
import {musicalTags} from './style-affinity.mjs';
import {albumStyleFit} from './editorial-work-score.mjs';
const DAY=86400000;
const clean=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;|&#34;/g,'"').replace(/&#39;|&apos;|&#8217;/g,"'").replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,' ').trim();
const key=s=>String(s??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
const bad=/\b(?:jazz|bebop|techno|hardstyle|dubstep|edm|trance|viral hits|top charts|sleep sounds|white noise)\b/i;
const attr=/(?:^|\s)(?:href|src|data-src)\s*=\s*["']([^"']+)["']/gi;
export function publisherPlaylistLinks(html){
  return [...new Set([...String(html).matchAll(attr)].flatMap(m=>{
    const u=sourceUrl(m[1].replace(/&amp;/g,'&'));
    if(!u||u.port||!['open.spotify.com','play.spotify.com'].includes(u.hostname))return [];
    const id=u.pathname.match(/^\/(?:embed\/)?playlist\/([a-zA-Z0-9]{22})\/?$/)?.[1];
    return id?['https://open.spotify.com/playlist/'+id]:[];
  }))];
}
export function archivePageLinks(html,base,pattern,limit=12){
  const origin=new URL(base).origin, re=new RegExp(pattern,'i'), found=new Set();
  for(const m of String(html).matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)){
    try{
      const u=new URL(m[1].replace(/&amp;/g,'&'),base);
      if(u.origin!==origin||u.username||u.password||u.port||!re.test(u.pathname)||bad.test(u.pathname.replace(/[-_]/g,' ')))continue;
      u.search='';u.hash='';
      if(canonicalUrl(u.href)!==canonicalUrl(base))found.add(u.href);
    }catch{}
    if(found.size>=Math.max(1,Math.min(16,limit)))break;
  }
  return [...found];
}
function articleContent(html){
  // Ignore footers, related content, share links and global navigation.
  return (String(html).match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]
    ??String(html).match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]??String(html))
    .split(/<footer\b|<aside\b|<h[2-4][^>]*>\s*(?:related|recommended|comments|read next|share article)/i)[0];
}
function publishedDate(html){
  for(const m of String(html).matchAll(/<meta\b[^>]+>/gi)){
    if(!/(?:article:published_time|datePublished)/i.test(m[0]))continue;
    const d=m[0].match(/\bcontent=["'](\d{4}-\d{2}-\d{2})/i)?.[1];
    if(isoDate(d))return d;
  }
  const d=String(html).match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})/i)?.[1];
  return isoDate(d)?d:undefined;
}
function explicitRows(html,format){
  // Only article-specific syntaxes; not mentions of artists elsewhere.
  const heading=format==='pitchfork'?/Pitchfork Selects:\s+[A-Za-z]+\s+\d{1,2},\s+\d{4}/i:
    format==='bestfit'?/New Music Discovery,\s+\d{1,2}\s+[A-Za-z]+\s+\d{4}/i:
    format==='monolith'?/The Track List For\s+[A-Za-z]+\s+\d{4}/i:null;
  if(!heading)return [];
  const lines=articleContent(html).replace(/<\/(?:p|li|h[1-6]|div)>|<br\s*\/?>/gi,'\n').split('\n').map(clean).filter(Boolean);
  const start=lines.findIndex(l=>heading.test(l));
  if(start<0)return [];
  const rows=[];
  for(const l of lines.slice(start+1,start+101)){
    let m, row;
    if(format==='pitchfork'&&(m=l.match(/^(.{1,100}?):\s*[“"](.+?)[”"](?:\s|$)/)))row={artist:m[1],title:m[2]};
    if(format==='bestfit'&&(m=l.match(/^[“"](.+?)[”"]\s+by\s+(.+)$/i)))row={artist:m[2],title:m[1]};
    if(format==='monolith'&&(m=l.match(/^(.{1,120}?)\s+[‘’'](.+)[’']$/)))row={artist:m[1],title:m[2]};
    if(row)rows.push(row);
    else if(rows.length)break;
  }
  return normalizeTracks(rows);
}
function explicitGenre(html,source){
  if(source.playlistGenreFormat!=='numero')return [];
  const section=articleContent(html);
  const match=clean(section).match(/Genre\s*:\s*(.{1,70}?)\s+Mood\s*:/i);
  return match?musicalTags(match[1].split(/[,/]/)): [];
}
export function publisherPageCandidates(html,page,source,now){
  const urls=publisherPlaylistLinks(articleContent(html));
  // One playlist per editorial article: no accidental attribution of a track
  // list to the wrong embed. Multi-playlist directories are leads, not proof.
  if(urls.length!==1)return [];
  const item=spotifyCandidate(urls[0],page);
  if(!item)return [];
  const date=publishedDate(html), age=date?(+now-Date.parse(date))/DAY:Infinity;
  // A dated article about a rolling list is useful only while very recent.
  // Immutable lists can be added later with an explicit publisher guarantee.
  const tracks=age>=0&&age<=7?explicitRows(html,source.playlistTrackFormat):[];
  const evidence=tracks.length>=5?{status:'available',method:'publisher-article',sourceUrl:page,playlistId:item.embed.id,publishedOn:date,checkedAt:now.toISOString(),tracks}:null;
  const tags=[...new Set([...musicalTags(source.playlistTags),...explicitGenre(html,source)])];
  return [{...item,playlistTracklist:evidence,tags,playlistEditorial:true}];
}
export function verifiedPlaylistArtists(item,now){
  const e=item.playlistTracklist;
  if(item.format!=='Playlist'||item.verificationStatus!=='source-verified'||item.playlistEditorial!==true||e?.method!=='publisher-article'||e.status!=='available')return [];
  if(!sourceUrl(e.sourceUrl)||canonicalUrl(e.sourceUrl)!==canonicalUrl(item.sourceUrl)||spotifyPlaylistId(item.url)!==e.playlistId)return [];
  const age=(+now-Date.parse(e.publishedOn))/DAY, checked=(+now-Date.parse(e.checkedAt))/DAY;
  if(!isoDate(e.publishedOn)||!Number.isFinite(age)||age<0||age>7||!Number.isFinite(checked)||checked<0||checked>7)return [];
  const tracks=normalizeTracks(e.tracks);
  return tracks.length>=5?[...new Set(tracks.map(row=>row.artist))]:[];
}
const clamp=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
// Score is private. No unknown artist is a confirmed discovery without style
// support or an independently corroborated relationship.
export function playlistWorkScore(item,{styles=[],affinity,index,metadata=new Map(),now=new Date()}={}){
  const names=verifiedPlaylistArtists(item,now).map(key);
  const tagFit=albumStyleFit(item.tags??[],styles);
  const fits=names.map(n=>albumStyleFit(metadata.get(n)?.tags??[],styles));
  const trackFit=fits.reduce((a,b)=>a+b,0)/Math.max(1,names.length);
  const styleFit=names.length?Math.max(tagFit*.7,trackFit):tagFit*.65;
  const affinityFit=names.length?clamp((affinity?.points??0)/30)*Math.min(1,((affinity?.matches??0)+(affinity?.related??0))/Math.min(4,names.length)):0;
  const newFraction=names.length&&index?.known?.size?names.filter((n,i)=>!index.known.has(n)&&fits[i]>=.33).length/names.length:0;
  const novelty=clamp(newFraction+(affinity?.discoveries??0)/Math.max(1,names.length));
  const quality=item.playlistEditorial===true?1:typeof item.creator==='string'&&item.creator.trim()?0.45:0;
  const age=(+now-Date.parse(item.playlistTracklist?.publishedOn))/DAY;
  const freshness=names.length?clamp(1-age/7):0;
  const points=35*affinityFit+25*styleFit+20*novelty+15*quality+5*freshness;
  const jazz=bad.test(item.title??'')||(item.tags??[]).some(t=>/\bjazz\b/i.test(t));
  return {points:Math.round(points*100)/100,artists:names.length,affinityFit,styleFit,novelty,quality,freshness,jazz,tasteSupported:!jazz&&(affinityFit>=.15||styleFit>=.18)};
}
