import { readPublicPage } from './album-catalogues.mjs';
import { normalized } from './release-metadata.mjs';
import { isoDate } from '../editorial/edition.mjs';
import { bandcampAlbum, bandcampLinks } from './bandcamp-albums.mjs';
import { parseFeed } from './discovery-feeds.mjs';
import {musicalTags} from './style-affinity.mjs';

// Articles published within the previous month are leads, not proof that an
// album was released then. Primary release dates and Spotify identity are
// verified separately before any recommendation can be published.
const DAY=86400000;
const text = html => String(html).replace(/<[^>]+>/g,' ')
  .replace(/&#(x[0-9a-f]+|[0-9]+);?/gi,(_,code) => {
    const value=code.toLowerCase().startsWith('x') ? Number.parseInt(code.slice(1),16) : Number(code);
    return Number.isInteger(value) && value>0 && value<=0x10ffff && !(value>=0xd800 && value<=0xdfff)
      ? String.fromCodePoint(value) : ' ';
  })
  .replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&nbsp;/g,' ')
  .replace(/\s+/g,' ').trim();
const titleKey = value => normalized(value).replace(/\band\b/g,'').replace(/\s+/g,' ').trim();
const articlePath = {
  'bandcamp-essential': /^\/essential-releases\/essential-releases-[a-z0-9-]+\/?$/i,
  'nova-weekly': /^\/news\/[^?#]*albums-immanquables-de-la-semaine[^?#]*\/?$/i,
  'stereogum-aotw': /^\/\d+\/album-of-the-week-[a-z0-9-]+\/reviews\/album-of-the-week\/?$/i,
  'pitchfork-weekly': /^\/story\/\d+-new-albums-you-should-listen-to-now-[a-z0-9-]+\/?$/i,
  'nialler9-weekly': /^\/recommended-new-albums-[a-z0-9-]+\/?$/i,
};

export function musicPressLinks(html, source) {
  const listing=new URL(source.listingUrl);
  const pattern=articlePath[source.method];
  if (!pattern || typeof html!=='string') return [];
  const found=[];
  for(const match of html.matchAll(/href\s*=\s*["']([^"'<>]+)["']/gi)) {
    try {
      const url=new URL(match[1].replace(/&amp;/g,'&'),listing);
      if(url.protocol==='https:' && url.hostname===listing.hostname && pattern.test(url.pathname)) {
        const href=url.origin+url.pathname;
        if(!found.includes(href))found.push(href);
      }
    } catch {}
  }
  return found.slice(0,8);
}

export function pressPublicationDate(html) {
  const published = html.match(/"datePublished"\s*:\s*"([^"]+)"/i)?.[1]
    ?? html.match(/(?:property|name)=["']article:published_time["'][^>]*content=["']([^"']+)/i)?.[1]
    ?? html.match(/content=["']([^"']+)["'][^>]*(?:property|name)=["']article:published_time["']/i)?.[1]
    ?? html.match(/<time\b[^>]*datetime=["']([^"']+)/i)?.[1];
  const day=published?.slice(0,10);
  return isoDate(day)?day:undefined;
}

export function musicPressMentions(html, source, articleUrl, today) {
  if(typeof html!=='string'||typeof today!=='string'||!isoDate(today))return [];
  const date=pressPublicationDate(html);
  const age=date?(Date.parse(today)-Date.parse(date))/DAY:Infinity;
  if(age<0||age>30)return [];
  const matches=[];
  if(source.method==='nialler9-weekly') {
    for(const heading of html.matchAll(/<h[234]\b[^>]*>([\s\S]*?)<\/h[234]>/gi)){
      const h=text(heading[1]);
      const parts=h.match(/^(.+?)\s*(?:[–—]|:\s|\s-\s)\s*(.+)$/u);
      if(parts)matches.push({creator:parts[1].trim(),title:parts[2].trim()});
      else if(h.length>=4&&h.length<=180)matches.push({headline:h});
    }
  } else if(source.method==='nova-weekly'||source.method==='pitchfork-weekly') {
    const headings=[...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map(x=>text(x[1]));
    for(const heading of headings) {
      const match= source.method==='nova-weekly'
        ? heading.match(/^(.+?)\s*[–—-]\s*(.+)$/)
        : heading.match(/^(.+?):\s*(.+?)(?:\s*\[[^\]]+\])?$/);
      if (!match) continue;
      const artist=match[1].trim(), title=match[2].replace(/\s*\[[^\]]+\]$/,'').trim();
      if(artist.length<2||title.length<2)continue;
      matches.push({creator:artist,title});
    }
  } else if(source.method==='bandcamp-essential') {
    for(const heading of html.matchAll(/<h[234]\b[^>]*>([\s\S]*?)<\/h[234]>/gi)){
      const h=text(heading[1]);
      const parts=h.match(/^(.+?)\s*(?:[–—]|:\s|,\s*[“"])(.+?)[”"]?$/u);
      if(parts)matches.push({creator:parts[1].trim(),title:parts[2].trim()});
      else if(h.length>=4&&h.length<=180)matches.push({headline:h});
    }
  } else if(source.method==='stereogum-aotw') {
    const h1=text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??'');
    if(/^Album Of The Week:\s*/i.test(h1))matches.push({headline:h1.replace(/^Album Of The Week:\s*/i,'')});
  }
  return matches.map(item=>({...item,editorialSource:source.name,editorialUrl:articleUrl,
    editorialPublishedAt:date,editorialKind:'curator-pick',
    editorialClaim:source.method==='stereogum-aotw'?'Album of the Week':
      source.method==='nova-weekly'?'Albums immanquables':source.method==='bandcamp-essential'?'Essential Releases':source.method==='nialler9-weekly'?'Recommended new albums':'New albums to listen to'}));
}

export function nprMusicFridayMentions(xml,source,today) {
  let parsed;
  try { parsed=parseFeed(xml); } catch { return []; }
  const episodes=parsed.rss?.channel?.item??[];
  const mentions=[];
  for(const episode of episodes.slice(0,35)) {
    const title=String(episode.title??'');
    if(!/new music friday/i.test(title))continue;
    const pubDate=Number.isFinite(Date.parse(episode.pubDate??''))
      ? new Date(episode.pubDate).toISOString().slice(0,10) : undefined;
    const age=pubDate?(Date.parse(today)-Date.parse(pubDate))/DAY:Infinity;
    if(age<0||age>30)continue;
    const link=String(episode.link??'');
    let valid;
    try {
      const url=new URL(link);
      valid=url.protocol==='https:' && ['www.npr.org','npr.org'].includes(url.hostname)
        && /new-music-friday/.test(url.pathname);
    } catch {valid=false;}
    if(!valid)continue;
    const raw=episode.description?.['#text']??episode.description??'';
    const description=text(raw);
    const start=description.toLowerCase().indexOf('the starting 5');
    if(start<0)continue;
    const limit=description.toLowerCase().indexOf('the lightning round',start);
    const picks=description.slice(start,limit<0?undefined:limit);
    // Parse explicitly named, paired artist and album titles from the
    // broadcaster's own episode notes, never transcribe speech speculatively.
    const rx=/-\s*([^,\n]{2,80}),\s*['"“]([^'"”]{2,120})['"”]/g;
    for(const match of picks.matchAll(rx)) {
      const creator=match[1].trim().replace(/\s*\(.*?\)\s*/g,'');
      const album=match[2].trim();
      if(!creator||!album)continue;
      mentions.push({creator,title:album,editorialSource:source.name,
        editorialUrl:link,editorialPublishedAt:pubDate,
        editorialKind:'curator-pick',editorialClaim:'New Music Friday'});
    }
  }
  return mentions;
}

// When a press article itself links to an artist's original Bandcamp album,
// the link can become a genuine discovery lead. Align each link to its
// heading, and let verifyAlbums independently check the primary release date,
// album identity, Spotify link and artwork before it can rank.
export function musicPressAlbumReferences(html, articleUrl, mentions) {
  if (typeof html !== 'string' || !Array.isArray(mentions)) return [];
  const sections = [...html.matchAll(/<h[234]\b[^>]*>([\s\S]*?)<\/h[234]>/gi)];
  const records = [];
  for (let i = 0; i < sections.length; i++) {
    const head = text(sections[i][1]).replace(/\s*\[[^\]]+\]\s*$/, '');
    const parsed = head.match(/^(.+?)\s*(?:[–—]|:\s|,\s*[“"])(.+?)[”"]?$/u);
    if (!parsed) continue;
    const creator = parsed[1].trim(), title = parsed[2].trim();
    const mention = mentions.find(m => m.title && titleKey(m.title) === titleKey(title)
      && titleKey(m.creator) === titleKey(creator));
    if (!mention) continue;
    const section = html.slice(sections[i].index + sections[i][0].length,
      sections[i+1]?.index ?? html.length);
    const bandcamp = bandcampLinks(section, articleUrl);
    // Ambiguous sections (e.g. two related reissues) must not be mapped
    // automatically to a single album.
    if (bandcamp.length !== 1) continue;
    const ids = [...new Set([...section.matchAll(/https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?album\/([a-zA-Z0-9]{22})/gi)].map(m=>m[1]))];
    const albumUrl = ids.length === 1 ? 'https://open.spotify.com/album/' + ids[0] : undefined;
    records.push({
      title,creator,sourceUrl:bandcamp[0],method:'bandcamp-album',
      label:mention.editorialSource??'Musical press', ...mention,
      tags:pressStyleTags(html,{creator,title}),
      ...(albumUrl && {url:albumUrl}),
    });
  }
  return records.slice(0,8);
}

export function matchMusicPress(record, mentions) {
  const artist=titleKey(record.creator??''), title=titleKey(record.title??'');
  if(!artist||!title)return;
  return mentions.find(x=>x.headline
    ? titleKey(x.headline)===artist+' '+title
    : titleKey(x.creator)===artist && titleKey(x.title)===title);
}

// A single-album Stereogum review can lead to primary releases directly,
// but only the exact independently verified artist/title can match its headline.
export async function stereogumPrimaryRecords(html,url,mentions,fetcher){
  if(!mentions.some(m=>m.headline))return [];
  const records=[];
  for(const link of bandcampLinks(html,url).slice(0,4)){
    try{
      const primary=bandcampAlbum(await readPublicPage(link,fetcher),link,'Stereogum');
      const match=primary&&matchMusicPress(primary,mentions);
      if(match)records.push({...primary,...match});
    }catch{/* No primary evidence, no candidate. */}
  }
  return records;
}

// The roundup may place the artist and album in one unpunctuated
// heading. Verify each linked original record independently and require an
// exact heading match in either order; an incidental article link is not a pick.
// Scope descriptive evidence to the exact artist/album heading. Do not copy
// prose or classify artists mentioned in comparisons outside that section.
export function pressStyleTags(html,record){
  const sections=[...html.matchAll(/<h[234]\b[^>]*>([\s\S]*?)<\/h[234]>/gi)];
  const artist=titleKey(record.creator),album=titleKey(record.title);
  if(!artist||!album)return [];
  const i=sections.findIndex(h=>{
    const name=titleKey(text(h[1]).replace(/\s*\[[^\]]+\]\s*$/, ''));
    return name===artist+' '+album||name===album+' '+artist;
  });
  if(i<0)return [];
  const content=text(html.slice(sections[i].index+sections[i][0].length,sections[i+1]?.index??html.length)).slice(0,3500);
  const genreRx=/\b(?:alternative r&b|contemporary r&b|neo[- ]soul|r&b|rnb|soul|funk|dream pop|indie pop|art pop|alternative pop|hyperpop|synth[- ]?pop|indie rock|psychedelic rock|folk rock|indie folk|folk|hip[- ]hop|grime|rap|afrobeats|reggaeton|blues|disco|trip[- ]hop|downtempo|bossa nova|ambient)\b/gi;
  const tags=[];
  for(const sentence of content.split(/[.!?](?=\s|$)/)){
    if(/\b(?:not|rather than|unlike|sounds like|compared to|for fans of|reminiscent of|cover of)\b/i.test(sentence))continue;
    tags.push(...(sentence.match(genreRx)??[]));
  }
  return musicalTags(tags);
}
export async function essentialPrimaryRecords(html,url,mentions,fetcher,limit=20){
  const records=[];
  if(!mentions.length)return records;
  for(const link of bandcampLinks(html,url).slice(0,limit)){
    try{
      const primary=bandcampAlbum(await readPublicPage(link,fetcher),link,mentions[0].editorialSource??'Musical press');
      if(!primary)continue;
      const match=matchMusicPress(primary,mentions)??mentions.find(m=>m.headline&&titleKey(m.headline)===titleKey(primary.title)+' '+titleKey(primary.creator));
      if(match){const pressTags=pressStyleTags(html,primary);records.push({...primary,...match,tags:[...new Set([...(primary.tags??[]),...pressTags])],pressStyleEvidence:{tags:pressTags,url}});}
    }catch{/* Unverified records remain outside selection. */}
  }
  return records;
}

export async function collectMusicPress(sources,{fetcher=fetch,today=new Date().toISOString().slice(0,10)}={}) {
  const mentions=[],records=[],status=[];
  for(const source of sources) {
    if(source.mode!=='automatic') {
      status.push({source:source.name,status:source.mode==='existing'?'handled-elsewhere':'manual-review',articles:0,mentions:0});
      continue;
    }
    try {
      const html=await readPublicPage(source.listingUrl,fetcher);
      if(source.method==='npr-new-music-friday') {
        const items=nprMusicFridayMentions(html,source,today);
        mentions.push(...items);
        let articles=0,primaryCount=0;
        for(const url of [...new Set(items.map(x=>x.editorialUrl))].slice(0,4)){
          try{
            const article=await readPublicPage(url,fetcher);articles++;
            const primary=await essentialPrimaryRecords(article,url,items.filter(x=>x.editorialUrl===url),fetcher,10);
            records.push(...primary);primaryCount+=primary.length;
          }catch{/* The official RSS mention remains a lead, not release proof. */}
        }
        status.push({source:source.name,status:items.length?'ok':'empty',articles,mentions:items.length,primaryRecords:primaryCount});
        continue;
      }
      const links=musicPressLinks(html,source);
      let examined=0,verified=0;
      for(const url of links) {
        try {
          const article=await readPublicPage(url,fetcher);
          const items=musicPressMentions(article,source,url,today);
          examined++; verified+=items.length; mentions.push(...items);
          if(['bandcamp-essential','nialler9-weekly'].includes(source.method))records.push(...await essentialPrimaryRecords(article,url,items,fetcher));
          else {
            const direct=musicPressAlbumReferences(article,url,items);
            records.push(...direct);
            if(source.method==='stereogum-aotw')records.push(...await stereogumPrimaryRecords(article,url,items,fetcher));
            else if(items.length>direct.length)records.push(...await essentialPrimaryRecords(article,url,items,fetcher,8));
          }
        } catch { /* A blocked or changed article cannot be treated as endorsement. */ }
      }
      status.push({source:source.name,status:verified?'ok':links.length?'empty':'no-articles',
        articles:examined,mentions:verified});
    } catch(error) {
      status.push({source:source.name,status:'unavailable',articles:0,mentions:0,
        reason:String(error.message??error).slice(0,160)});
    }
  }
  return {mentions,records,status};
}
