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
const bad=/\b(?:jazz|bebop|techno|hardstyle|dubstep|edm|trance|viral hits|top charts|sleep sounds|sleep with|meditation|white noise)\b/i;
const attr=/(?:^|\s)(?:href|src|data-src)\s*=\s*["']([^"']+)["']/gi;
export function publisherPlaylistLinks(html){
  return [...new Set([...String(html).matchAll(attr)].flatMap(m=>{
    const u=sourceUrl(m[1].replace(/&amp;/g,'&'));
    if(!u||u.port||!['open.spotify.com','play.spotify.com'].includes(u.hostname))return [];
    const id=u.pathname.match(/^\/(?:embed\/|user\/[^/]+\/)?playlist\/([a-zA-Z0-9]{22})\/?$/)?.[1];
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
// On Indiemono the public page lists sample artists under a dedicated heading,
// independently of Spotify. They are partial artist credits, not full tracks.
function indiemonoEvidence(html){
  const area=String(html);
  const start=area.search(/<h[2-4]\b[^>]*>\s*Artists in this playlist\s*<\/h[2-4]>/i);
  if(start<0)return [];
  const block=area.slice(start).replace(/^.*?<\/h[2-4]>/is,'').split(/<h[1-4]\b|More playlists like this/i)[0].slice(0,20000);
  return [...new Set([...block.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map(m=>clean(m[1])).filter(s=>s.length>0&&s.length<=100&&!/https?:\/\//i.test(s)))].slice(0,20);
}
function explicitGenre(html,source){
  if(source.playlistGenreFormat==='indiemono'){
    const block=String(html).match(/TAGS IN PLAYLIST\s*<\/[^>]+>([\s\S]{0,8000}?)(?:TAGS IN PLAYLIST|<h[1-4]\b|Tracklist)/i)?.[1]??'';
    return musicalTags([...block.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map(m=>clean(m[1])));
  }
  if(source.playlistGenreFormat!=='numero')return [];
  const section=articleContent(html);
  const match=clean(section).match(/Genre\s*:\s*(.{1,70}?)\s+Mood\s*:/i);
  return match?musicalTags(match[1].split(/[,/]/)): [];
}
export function excludedPlaylistCurator(item){
  return [item?.creator,item?.provider,item?.source,item?.sourceId].some(s=>/\b(?:indiemono|monolith cocktail|dominic valvona|monolith-monthly)\b/i.test(String(s??'')))||/^https:\/\/(?:www\.)?(?:indiemono|monolithcocktail)\.com(?:\/|$)/i.test(item?.sourceUrl??'');
}
// Artist-curated selections are interesting when the owner knows the selector,
// not just when a generic description fits. Keep the threshold separate from
// track affinity; explicit owner feedback overrides an incidental Spotify score.
// Match only provenance-backed editorial sources, not a random playlist name.
export function playlistCuratorPriority(item){
  if(item?.playlistEditorial!==true||item.verificationStatus!=='source-verified')return 0;
  const creator=key(item.creator),id=String(item.sourceId??'');
  if(creator==='solange'&&['solange-fader-selects','solange-selects-direct'].includes(id))return 18;
  if(creator==='numero group'&&id.startsWith('numero-')&&item.playlistEditorialKind==='historical-theme')return 12;
  if(creator==='flesh'&&id==='flesh-intimite'&&item.playlistEditorialKind==='place-portrait')return 12;
  return 0;
}
export function artistPlaylistEligibility(item,index,favoriteArtists=[]){
  const archiveSelection=item.sourceId==='crack-selections'||(/^https:\/\/crackmagazine\.net\/article\//i.test(item.sourceUrl??'')&&key(item.creator)==='crack magazine');
  if(item.playlistEditorialKind!=='artist-selection'&&!archiveSelection)return true;
  const selector=archiveSelection?String(item.title??'').match(/^Selections:\s*(.+)$/i)?.[1]:item.creator;
  const name=key(selector);
  if(!name||name==='qendresa')return false;
  if(index?.blocked?.has(name))return false;
  return (name==='solange'&&playlistCuratorPriority(item)>0)||favoriteArtists.some(x=>key(x)===name)||(index?.weights?.get(name)??0)>=25;
}

export function publisherPageCandidates(html,page,source,now){
  let urls=publisherPlaylistLinks(articleContent(html));
  if(source.playlistGenreFormat==='indiemono'){
    // The archive link in the introductory description is not the selected
    // playlist. Use the explicitly labelled listening link where unique.
    const area=String(html);
    const matches=[...area.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
      .filter(m=>/^spotify$/i.test(clean(m[2])));
    const primary=[...new Set(matches.flatMap(m=>publisherPlaylistLinks('<a href="'+m[1]+'">Spotify</a>')))];
    if(primary.length===1)urls=primary;
  }
  // One playlist per editorial article: no accidental attribution of a track
  // list to the wrong embed. Multi-playlist directories are leads, not proof.
  const multiple=urls.length!==1;
  if(multiple){
    const expected=source.playlistExactId;
    if(!expected||!urls.some(url=>spotifyPlaylistId(url)===expected))return [];
    urls=urls.filter(url=>spotifyPlaylistId(url)===expected);
  }
  const item=spotifyCandidate(urls[0],page);
  if(!item)return [];
  const date=publishedDate(html), age=date?(+now-Date.parse(date))/DAY:Infinity;
  // A dated article about a rolling list is useful only while very recent.
  // Immutable lists can be added later with an explicit publisher guarantee.
  // An explicitly verified fixed selection may retain dated snapshot evidence;
  // rolling playlists remain subject to the seven-day rule.
  const fixed=source.playlistImmutable===true&&source.playlistExactId===item.embed.id;
  const tracks=!multiple&&age>=0&&(age<=7||fixed)?explicitRows(html,source.playlistTrackFormat):[];
  const evidence=tracks.length>=5?{status:'available',method:'publisher-article',sourceUrl:page,playlistId:item.embed.id,publishedOn:date,checkedAt:now.toISOString(),...(fixed&&{immutable:true}),tracks}:null;
  const tags=[...new Set([...musicalTags(source.playlistTags),...explicitGenre(html,source)])];
  const artistSample=source.playlistGenreFormat==='indiemono'?indiemonoEvidence(html):[];
  const kind=source.playlistEditorialKind==='personal-portrait'&&/\/lintimite-musicale-(?:du-cafe|de-la-librairie|du-disquaire|du-restaurant|du-bar|du-lieu|de-la-galerie)(?:-|\/)/i.test(page)
    ?'place-portrait':source.playlistEditorialKind??(/(?:le-meilleur-des-novatunes|playlist-novatunes)-/i.test(page)&&source.provider==='Radio Nova'?'radio-retrospective':'editorial');
  return [{...item,playlistTracklist:evidence,tags,playlistEditorial:true,playlistEditorialKind:kind,
    playlistArtistSample:artistSample.length>=5?{method:'publisher-artist-list',sourceUrl:page,playlistId:item.embed.id,checkedAt:now.toISOString(),artists:artistSample}:null}];
}
export function verifiedPlaylistArtists(item,now){
  const e=item.playlistTracklist;
  if(item.format!=='Playlist'||item.verificationStatus!=='source-verified'||item.playlistEditorial!==true )return [];
  if(e?.method!=='publisher-article'||e.status!=='available'){
    const sample=item.playlistArtistSample, age=(+now-Date.parse(sample?.checkedAt))/DAY;
    if(sample?.method!=='publisher-artist-list'||!sourceUrl(sample.sourceUrl)||canonicalUrl(sample.sourceUrl)!==canonicalUrl(item.sourceUrl)||spotifyPlaylistId(item.url)!==sample.playlistId||!Number.isFinite(age)||age<0||age>7||!Array.isArray(sample.artists))return [];
    const names=[...new Set(sample.artists.filter(x=>typeof x==='string'&&x.trim()&&x.length<=100))];
    return names.length>=5?names:[];
  }
  if(!sourceUrl(e.sourceUrl)||canonicalUrl(e.sourceUrl)!==canonicalUrl(item.sourceUrl)||spotifyPlaylistId(item.url)!==e.playlistId)return [];
  const age=(+now-Date.parse(e.publishedOn))/DAY, checked=(+now-Date.parse(e.checkedAt))/DAY;
  if(!isoDate(e.publishedOn)||!Number.isFinite(age)||age<0||(age>7&&e.immutable!==true)||!Number.isFinite(checked)||checked<0||checked>7)return [];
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
  const sampleConfidence=item.playlistTracklist?.status==='available'?1:.7;
  const affinityFit=names.length?sampleConfidence*clamp((affinity?.points??0)/30)*Math.min(1,((affinity?.matches??0)+(affinity?.related??0))/Math.min(4,names.length)):0;
  const newFraction=names.length&&index?.known?.size?names.filter((n,i)=>!index.known.has(n)&&fits[i]>=.33).length/names.length:0;
  const novelty=sampleConfidence*clamp(newFraction+(affinity?.discoveries??0)/Math.max(1,names.length));
  // Evaluate the intent behind the selection independently of data coverage.
  // Source kinds are configured from verified editorial formats, not popularity.
  const generic=/\b(?:top\s+\d+|best (?:new )?(?:r&b|rnb|indie|pop|songs)|new (?:music|indie|alternative)|weekly|monthly|staff picks|bedroom pop|groovy vibes|retro music now|chill vibes|202[0-9] edition)\b/i.test(item.title??'');
  const kind=item.playlistEditorialKind;
  const distinctive=['artist-selection','collective-selection','personal-portrait','place-portrait','historical-theme','radio-retrospective','record-collector'].includes(kind);
  const quality=item.playlistEditorial===true
    ?(distinctive&&!generic?1:(kind==='music-discovery'||generic)?0.40:0.65)
    :(typeof item.creator==='string'&&item.creator.trim()?0.30:0);
  // A personal portrait or artist selection is a legitimate editorial discovery
  // even without credits; mark it as exploratory, never as proven musical fit.
  const exploratory=['artist-selection','collective-selection','personal-portrait','place-portrait','radio-retrospective','record-collector'].includes(kind)&&!generic&&item.playlistEditorial===true&&!names.length&&!tagFit;

  const age=(+now-Date.parse(item.playlistTracklist?.publishedOn))/DAY;
  const freshness=names.length?clamp(1-age/7):0;
  const curatorPriority=playlistCuratorPriority(item);
  const points=20*affinityFit+25*styleFit+10*novelty+45*quality+curatorPriority;
  const jazz=bad.test(item.title??'')||(item.tags??[]).some(t=>/\bjazz\b/i.test(t));
  return {points:Math.round(points*100)/100,artists:names.length,affinityFit,styleFit,novelty,quality,curatorPriority,freshness,jazz,exploratory,tasteSupported:!jazz&&(affinityFit>=.15||styleFit>=.18)};
}

 // Give each curator one representative in a preview. Weekly selection applies
 // the same ordering and a strong recent-curator penalty.
export function diversifyPlaylistRows(rows,{recentCurators=[],limit=5}={}){
  const used=new Set(),recent=recentCurators.map(names=>(Array.isArray(names)?names:[names]).map(key));
  const result=[];
  const sorted=[...rows].filter(row=>!row.playlistWork?.jazz&&!excludedPlaylistCurator(row.item)).sort((a,b)=>{
    const score=row=>{
      const work=row.playlistWork??{};
      const curator=key(row.item.creator);
      const penalty=recent.reduce((n,x,i)=>n+(x.includes(curator)?[24,14,8,4][i]??0:0),0);
      return (work.points??row.score??0)+Number(Boolean(work.tasteSupported))*6+Number(row.item.playlistEditorialKind==='place-portrait')*3-penalty;
    };
    return score(b)-score(a)||String(a.item.id).localeCompare(String(b.item.id));
  });
  for(const row of sorted){
    const curator=key(row.item.creator);
    if(!curator||used.has(curator))continue;
    used.add(curator);result.push(row);
    if(result.length>=limit)break;
  }
  return result;
}
