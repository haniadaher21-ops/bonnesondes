import {musicalTags,styleAgreement} from './style-affinity.mjs';
const key=s=>String(s??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ');
const mbid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ageValid=(row,now)=>{const age=+now-Date.parse(row?.checkedAt);return Number.isFinite(age)&&age>=0&&age<90*86400000;};
// Artist similarity is public evidence only. No private tastes, scores or
// favorites are used or serialized. Require both a public relationship and
// compatible documented styles; never fill a fixed quota with guesses.
export function albumSoundsLike(item,cache,now=new Date()){
  if(item?.format!=='Album'||!key(item.creator))return [];
  const seed=cache.get(key(item.creator));
  if(seed?.status!=='verified'||!mbid.test(seed.mbid??'')||!ageValid(seed,now))return [];
  const genre=id=>{
    const row=cache.get('genre:'+id);
    return row?.status==='genre'&&ageValid(row,now)?musicalTags(row.tags):[];
  };
  const base=musicalTags([...(item.tags??[]),...(seed.tags??[]),...genre(seed.mbid)]);
  if(!base.length)return [];
  const seen=new Set([key(item.creator)]),ids=new Set([seed.mbid]);
  const rows=[];
  for(const n of seed.neighbors??[]){
    const name=key(n.artist);
    if(!name||name.length>120||seen.has(name)||ids.has(n.mbid)||!mbid.test(n.mbid??''))continue;
    const matched=cache.get(name);
    const tags=musicalTags([...(n.tags??[]),...genre(n.mbid),...(matched?.mbid===n.mbid&&ageValid(matched,now)?matched.tags??[]:[])]);
    const agreement=styleAgreement(base,tags);
    if(!['specific','family'].includes(agreement))continue;
    if(tags.length&&tags.every(t=>/jazz|bebop|hard bop/.test(t)))continue;
    seen.add(name);ids.add(n.mbid);
    rows.push({name:n.artist.trim(),url:'https://musicbrainz.org/artist/'+n.mbid,agreement});
  }
  return rows.sort((a,b)=>Number(b.agreement==='specific')-Number(a.agreement==='specific')).slice(0,3).map(({name,url})=>({name,url}));
}
export function enrichAlbumSoundsLike(albums,cache,now=new Date()){
  for(const item of albums){
    const related=albumSoundsLike(item,cache,now);
    if(related.length)item.soundsLike=related;
  }
  return albums;
}
