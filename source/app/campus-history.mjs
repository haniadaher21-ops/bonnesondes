// Small, deterministic radio history model. Only timestamped, broadcaster-
 // provided song events enter the history. No inference from show names,
 // poll counts, or stream metadata. No private listener information.
export const campusHistoryStations=['KCRW Eclectic24','WXYC 89.3'];
const clean=v=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,200):'';
const identity=v=>clean(v).normalize('NFC').toLocaleLowerCase('en');
const placeholder=v=>/^(unknown|unidentified|advertisement|station|on air|music|no title|your dj speaks|talkset|talk set)$/i.test(v);
const artwork=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!/\/placeholders?\//i.test(u.pathname)?u.href:undefined;}catch{return undefined;}};
export function campusEvents(station,payload,now=new Date()){
 if(!campusHistoryStations.includes(station))return [];
 const kcrw=station==='KCRW Eclectic24';
 const rows=kcrw?payload:payload?.entries;
 if(!Array.isArray(rows))return [];
 return rows.slice(0,500).flatMap(row=>{
   if(!row||(kcrw?row.program_id!=='e24':row.entry_type!=='track'))return [];
   const artist=clean(kcrw?row.artist:row.artist_name),title=clean(kcrw?row.title:row.track_title);
   const raw=kcrw?row.datetime:row.add_time;
   if(typeof raw!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(raw))return [];
   const t=Date.parse(raw),age=+now-t;
   if(!artist||!title||placeholder(artist)||placeholder(title)||!Number.isFinite(t)||age<0||age>7*86400000)return [];
   const playedAt=new Date(t).toISOString();
   // A source ID is preferred; a full timestamp and exact title/artist is
   // used only if the broadcaster omits its stable event ID.
   const sourceId=kcrw?row.play_id:row.id;
   const id=typeof sourceId==='number'||typeof sourceId==='string'&&sourceId.trim()?String(sourceId):playedAt+'|'+identity(artist)+'|'+identity(title);
   return [{station,id,artist,title,playedAt,artwork:artwork(kcrw?row.albumImageLarge||row.albumImage:row.artwork_url)}];
 });
}
export function mergeCampusHistory(previous,fresh,now=new Date()){
 const map=new Map();
 for(const row of [...(Array.isArray(previous)?previous:[]),...(Array.isArray(fresh)?fresh:[])]){
   if(!row||!campusHistoryStations.includes(row.station)||typeof row.id!=='string'||!clean(row.title)||!clean(row.artist))continue;
   const age=+now-Date.parse(row.playedAt);
   if(!Number.isFinite(age)||age<0||age>7*86400000||placeholder(row.title)||placeholder(row.artist))continue;
   map.set(row.station+'|'+row.id,{station:row.station,id:row.id,title:clean(row.title),artist:clean(row.artist),playedAt:row.playedAt,artwork:artwork(row.artwork)});
 }
 return [...map.values()].sort((a,b)=>Date.parse(b.playedAt)-Date.parse(a.playedAt)).slice(0,6000);
}
export function campusWeeklyRanking(events,now=new Date()){
 const groups=new Map();
 for(const row of mergeCampusHistory([],events,now)){
   const key=JSON.stringify([identity(row.artist),identity(row.title)]);
   let g=groups.get(key);
   if(!g){g={artist:row.artist,title:row.title,artwork:row.artwork,plays:0,stations:new Set(),latest:row.playedAt};groups.set(key,g);}
   g.plays++;g.stations.add(row.station);if(!g.artwork)g.artwork=row.artwork;
 }
 return [...groups.values()].map(g=>({...g,stations:[...g.stations].sort()})).sort((a,b)=>b.plays-a.plays||b.stations.length-a.stations.length||b.latest.localeCompare(a.latest)||a.artist.localeCompare(b.artist)||a.title.localeCompare(b.title));
}
