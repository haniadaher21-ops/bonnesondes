// Shared, deliberately narrow parsers for broadcaster-owned public feeds.
const decode=s=>String(s??'').replace(/<[^>]*>/g,'').replace(/&(?:amp|quot|apos|#39|lt|gt|nbsp|#x[0-9a-f]+|#\d+);/gi,m=>{
 const known={'&amp;':'&','&quot;':'"','&apos;':"'",'&#39;':"'",'&lt;':'<','&gt;':'>','&nbsp;':' '};
 if(known[m])return known[m];const n=m.startsWith('&#x')?parseInt(m.slice(3,-1),16):parseInt(m.slice(2,-1),10);
 return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):m;
}).replace(/\s+/g,' ').trim();
const valid=(s)=>typeof s==='string'&&s.trim().length>0&&s.length<=200&&!/^(unknown|unidentified|advertisement|station|on air|music|no title|talkset|talk set)$/i.test(s);
const track=(title,artist,extra={})=>valid(title)&&valid(artist)?{title,artist,kind:'last-confirmed',...extra}:null;
export function parseWkncHtml(html,now=new Date()){
 if(typeof html!=='string'||html.length>2000000)return null;
 const table=html.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1];if(!table)return null;
 const row=table.match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/i)?.[1];if(!row)return null;
 const cells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>decode(m[1]));
 if(cells.length!==4)return null;
 const [day,clock,title,artist]=cells;
 const tz='America/New_York';
 const today=new Intl.DateTimeFormat('en-US',{timeZone:tz,month:'short',day:'numeric',year:'numeric'}).format(now);
 if(day!==today)return null;
 const m=clock.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
 if(!m||+m[1]<1||+m[1]>12||+m[2]>59)return null;
 const minute=(+m[1]%12)*60+ +m[2]+(m[3].toLowerCase()==='pm'?720:0);
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
 const age=+parts.hour*60+ +parts.minute-minute;
 if(age<0||age>40)return null;
 return track(title,artist,{playedAt:clock});
}
export function parseWfmuHtml(html){
 if(typeof html!=='string'||html.length>500000)return null;
 const first=html.match(/<div class="streamtitle">\s*WFMU stream\b[\s\S]*?<\/div>\s*<div class="bigline">([\s\S]*?)<\/div>/i)?.[1];
 if(!first||!first.includes('KDBsong-'))return null;
 const info=decode(first.replace(/<span\b[^>]*class="[^"]*KDBsong[^"]*"[^>]*>[\s\S]*?<\/span>/i,''));
 const m=info.match(/^"(.+)"\s+by\s+(.+)$/i);return m?track(m[1],m[2]):null;
}
export function parseWxycJson(payload,now=new Date()){
 const rows=payload?.entries;if(!Array.isArray(rows)||!rows.length)return null;
 const sorted=[...rows].filter(x=>Number.isFinite(Date.parse(x?.add_time))).sort((a,b)=>Date.parse(b.add_time)-Date.parse(a.add_time));
 const latest=sorted[0];if(!latest||latest.entry_type==='show_end')return null;
 for(const row of sorted){
 if(row.show_id!==latest.show_id)break;if(row.entry_type!=='track')continue;
 const date=Date.parse(row.add_time),age=+now-date;
 if(age<0||age>40*60000)return null;
 let artwork;try{const u=new URL(row.artwork_url);if(u.protocol==='https:'&&!u.username&&!u.password)artwork=u.href;}catch{}
 return track(decode(row.track_title),decode(row.artist_name),{playedAt:new Intl.DateTimeFormat('fr-FR',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(date)),...(artwork?{artwork}:{})});
 }
 return null;
}
export function parseCampusSnapshot(snapshot,station,now=new Date()){
 const row=snapshot?.[station];
 if(!row||!Number.isFinite(row.checkedAt)||+now-row.checkedAt< -5000||+now-row.checkedAt>90000)return null;
 if(!valid(row.title)||!valid(row.artist))return null;
 return {title:row.title,artist:row.artist,kind:'last-confirmed',...(typeof row.playedAt==='string'?{playedAt:row.playedAt}:{}),...(typeof row.artwork==='string'&&row.artwork.startsWith('https://')?{artwork:row.artwork}:{})};
}
