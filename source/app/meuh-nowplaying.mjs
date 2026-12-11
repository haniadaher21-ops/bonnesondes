export function parseMeuhNowPlaying(data,now=Date.now()){
 const row=data?.track;
 if(!row||typeof row.artist!=='string'||typeof row.title!=='string'||!Number.isFinite(row.observedAt))return null;
 const artist=row.artist.trim(),title=row.title.trim();
 if(!artist||!title||artist.length>180||title.length>180||now-row.observedAt>45000||row.observedAt-now>5000)return null;
 return {artist,title,kind:'current-track'};
}
