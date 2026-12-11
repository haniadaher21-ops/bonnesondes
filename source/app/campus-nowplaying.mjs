// Parses broadcaster-provided metadata, not arbitrary music search results.
// Unverifiable or stale titles must never be called "now playing".
const normalize = value => String(value ?? '').replace(/\s+/g,' ').trim();
const safeArtwork = url => {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
      /\/placeholders?\//i.test(parsed.pathname)) return undefined;
    return parsed.href;
  } catch { return undefined; }
};

function ageMinutes(localTime, timezone, now) {
  const expected = new Intl.DateTimeFormat('en-US', {
    timeZone:timezone,hour:'numeric',minute:'2-digit',hour12:true,
  }).format(now).replace(/\u202f/g,' ').replace(/\s+/g,' ').trim();
  const parse = value => {
    const match=String(value).replace(/\u202f/g,' ').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!match) return undefined;
    return Number(match[1])%12*60+Number(match[2])+(match[3].toUpperCase()==='PM'?720:0);
  };
  const clock=parse(localTime), current=parse(expected);
  if (clock===undefined || current===undefined) return Infinity;
  return (current-clock+1440)%1440;
}

// Jina's reader turns public Spinitron playlist tables into timestamped entries
// with the original cover URLs. This is used only on explicitly configured stations.
export function parseSpinitronReader(text, timezone, now=new Date()) {
  if (typeof text!=='string' || !text.includes('Markdown Content:')) return null;
  const markdown=text.slice(text.indexOf('Markdown Content:')+'Markdown Content:'.length);
  // The same clock time occurs every day. Match the actual station-local
  // broadcast date, otherwise a cached page from yesterday could look live.
  const stationDate=new Intl.DateTimeFormat('en-US',{
    timeZone:timezone,month:'short',day:'numeric',year:'numeric',
  }).format(now);
  // Match clock links independently of the cover. Reader output varies between
  // adjacent links, Markdown tables and line breaks; some tracks have no art.
  const link=/\[(\d{1,2}:\d{2}\s*[AP]M)\]\(https:\/\/[^)\s]+\/pl\/[^)]+[?&]sp=\d+[^)]*\)/gi;
  const matches=[...markdown.matchAll(link)];
  if(!matches.length || !markdown.slice(0,matches[0].index).includes(stationDate)) return null;
  const rows=matches.map((m,i)=>{
    const segment=markdown.slice(m.index+m[0].length, matches[i+1]?.index ?? Math.min(markdown.length,m.index+m[0].length+1200));
    // Never use an image from the next programme or past playlist.
    const row=segment.split(/\n\s*#{1,6}\s|\n\s*(?:Coming up|Recent)\s*\n/i)[0];
    const art=row.match(/!\[(?:Image(?:\s+\d+)?:\s*)?([^\]]+)\]\((https:\/\/[^)\s]+)\)/i);
    const text=art?.[1]??'';
    const separator=text.indexOf(' - ');
    const artist=separator>0?normalize(text.slice(0,separator)):'';
    const title=separator>0?normalize(text.slice(separator+3)):'';
    return {age:ageMinutes(m[1],timezone,now),title,artist,artwork:safeArtwork(art?.[2]),playedAt:normalize(m[1])};
  }).filter(row=>row.age<=45).sort((a,b)=>a.age-b.age);
  const row=rows[0];
  if(!row || !row.artist || !row.title || /^(unknown|station|no title|unidentified|advertisement|talkset|talk set)$/i.test(row.title))return null;
  return {title:row.title,artist:row.artist,artwork:row.artwork,kind:'last-confirmed',playedAt:row.playedAt};
  return null;
}

export function parseCampusParisReader(text, now=new Date()) {
  if(typeof text!=='string' || !text.includes('Markdown Content:')) return null;
  const markdown=text.slice(text.indexOf('Markdown Content:')+'Markdown Content:'.length);
  const anchor=markdown.indexOf("C’était quoi ce morceau ?");
  const section=anchor<0?markdown:markdown.slice(anchor);
  const match=section.match(/!\[Image\s+\d+:\s*([^\]]+)\]\((https:\/\/[^)\s]+)\)([\s\S]{0,330})/);
  if(!match) return null;
  const separator=match[1].indexOf(' - ');
  if(separator<1) return null;
  const artist=normalize(match[1].slice(0,separator));
  const title=normalize(match[1].slice(separator+3));
  if(!artist || !title) return null;
  const time=match[3].match(/\b(\d{2}:\d{2})\b/)?.[1];
  if(!time) return null;
  const local=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
  const toMinute=clock=>Number(clock.split(':')[0])*60+Number(clock.split(':')[1]);
  if((toMinute(local)-toMinute(time)+1440)%1440>45) return null;
  return {title,artist,artwork:safeArtwork(match[2]),kind:'last-confirmed',playedAt:time};
}

export function parseRadioCultLive(payload) {
  if (!payload || payload.success!==true || !payload.result || payload.result.status==='offAir') return null;
  const data=payload.result;
  const recognized=data.musicRecognition?.status==='match' ? data.musicRecognition : null;
  const metadata=recognized ?? data.metadata;
  if (!metadata || typeof metadata.title!=='string' || typeof metadata.artist!=='string') return null;
  const title=normalize(metadata.title), artist=normalize(metadata.artist);
  if(!title || !artist || /^(unknown|live|stream|radio|on air)$/i.test(title))return null;
  const art=metadata.artwork;
  const artwork=safeArtwork(typeof art==='string' ? art : art?.['256x256'] ?? art?.default ?? art?.original);
  return {title,artist,artwork,kind:'live'};
}


// KCRW publishes an official cross-channel JSON history. Filter strictly to
// Eclectic24, use broadcaster timestamps and official artwork, and reject
// stale/missing/invalid metadata. Never infer an exact Spotify track ID.
export function parseKcrwNowPlaying(payload, now=new Date()) {
  if(!Array.isArray(payload)) return null;
  const recent=payload.filter(row=>row && row.program_id==='e24'
    && typeof row.title==='string' && typeof row.artist==='string'
    && typeof row.datetime==='string').map(row=>({
      row,age:now.getTime()-Date.parse(row.datetime),
    })).filter(item=>Number.isFinite(item.age) && item.age>=-120_000 && item.age<=40*60_000)
    .sort((a,b)=>a.age-b.age)[0];
  if(!recent) return null;
  const row=recent.row;
  const title=normalize(row.title),artist=normalize(row.artist);
  if(!title||!artist || /^(unknown|on air|advertisement|music|station)$/i.test(title)) return null;
  return {
    title,artist,artwork:safeArtwork(row.albumImageLarge)||safeArtwork(row.albumImage),
    kind:'last-confirmed',playedAt:normalize(row.time),
  };
}


// WXYC's public flowsheet is the DJ-entered broadcast log. Use the most
// recent track only when its show hasn't ended, and never call a show title
// or talkset a song. Jina is used only as a CORS-safe pass-through for JSON.
export function parseWxycReader(text, now=new Date()) {
  if(typeof text!=='string') return null;
  const marker='Markdown Content:';
  const i=text.indexOf(marker);
  if(i<0)return null;
  let payload;
  try{payload=JSON.parse(text.slice(i+marker.length).trim());}
  catch{return null;}
  const entries=payload?.entries;
  if(!Array.isArray(entries)||!entries.length)return null;
  const newest=[...entries].sort((a,b)=>Date.parse(b.add_time)-Date.parse(a.add_time));
  // A just-ended show cannot donate its last song to a new, unlogged show.
  const latest=newest[0];
  if(latest?.entry_type==='show_end')return null;
  for(const row of newest){
    if(row?.show_id!==latest?.show_id) break;
    if(row?.entry_type!=='track')continue;
    const age=now.getTime()-Date.parse(row.add_time);
    if(!Number.isFinite(age)||age< -120_000 || age>40*60_000)return null;
    const artist=normalize(row.artist_name),title=normalize(row.track_title);
    if(!artist||!title ||/^(unknown|station|unidentified)$/i.test(title))return null;
    return {
      title,artist,artwork:safeArtwork(row.artwork_url),
      playedAt:new Intl.DateTimeFormat('fr-FR',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'}).format(new Date(row.add_time)),
      kind:'last-confirmed',
    };
  }
  return null;
}


 // Worldwide FM: the scheduled event is distinct from recognition metadata.
export function parseRadioCultShow(payload) {
  if (payload?.success !== true || payload.result?.status !== 'schedule') return null;
  const title = typeof payload.result.content?.title === 'string' ? normalize(payload.result.content.title) : '';
  return title ? { title, kind: 'show' } : null;
}

// Official weekly grid, via the same public reader used by other stations.
// Never invent a show when today's grid or the matching time slot is missing.
export function parseWorldwideSchedule(text, now = new Date()) {
  if (typeof text !== 'string' || !text.includes('Markdown Content:')) return null;
  const markdown = text.split('Markdown Content:').slice(1).join('Markdown Content:');
  const zone = /TIMES ARE DISPLAYED IN\s*\[GMT\]/i.test(markdown) ? 'UTC' : 'Europe/London';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, weekday: 'short', day: '2-digit', month: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(part => [part.type, part.value]));
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  let today = false;
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim().replace(/^#{1,6}\s+/, '').replace(/^\*\*|\*\*$/g, '');
    const heading = line.match(/^(MON|TUE|WED|THU|FRI|SAT|SUN)\s+(\d{1,2})\.(\d{1,2})(?:\.\d{2,4})?$/i);
    if (heading) {
      today = heading[1].toLowerCase() === parts.weekday.toLowerCase() &&
        Number(heading[2]) === Number(parts.day) && Number(heading[3]) === Number(parts.month);
      continue;
    }
    if (!today) continue;
    const clean = line.replace(/^[-*]\s+/, '').replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    const slot = clean.match(/^(\d{2}):(\d{2})\s*[-–—]\s*(\d{2}):(\d{2})\s+(.+)$/);
    if (!slot) continue;
    const start = Number(slot[1])*60+Number(slot[2]), end = Number(slot[3])*60+Number(slot[4]);
    const title = normalize(slot[5]);
    if (title && start <= minute && minute < end) return { title, kind: 'scheduled-show' };
  }
  return null;
}
