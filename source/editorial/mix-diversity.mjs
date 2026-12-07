// Coherent listening universes, not fixed weekly genre quotas.
const norm=x=>String(x??'').normalize('NFKC').toLowerCase().replace(/[-_]/g,' ').replace(/\s+/g,' ').trim();
const genreFamilies=[
 ['alternative',/\b(?:indie(?: pop| rock)?|alternative pop|alternative rock|dream pop|bedroom pop|art pop|hyperpop|synth ?pop|shoegaze|post punk|psychedelic rock|soft rock|sunshine pop|rock|pop)\b/i],
 ['folk',/\b(?:folk|americana|acoustic|singer songwriter|country)\b/i],
 ['hip-hop',/\b(?:hip hop|rap|grime|boom bap|cloud rap)\b/i],
 ['soul-rnb',/\b(?:r\s*&\s*b|rnb|soul|motown|blues|slow jams|new jack swing)\b/i],
 ['global',/\b(?:city pop|reggae|dub|bossa nova|samba|cumbia|afrobeats|afropop|highlife|world music|latin|mpb)\b/i],
 ['downtempo',/\b(?:trip hop|downtempo|ambient|chillwave)\b/i],
 ['funk-house',/\b(?:funk|house|disco|boogie)\b/i]
];
const primary={rnb:'soul-rnb',soul:'soul-rnb',blues:'soul-rnb',pop:'alternative',indie:'alternative',rock:'alternative',folk:'folk',rap:'hip-hop',global:'global',downtempo:'downtempo','light-house':'funk-house',funk:'funk-house'};
function familiesOf(text){const s=norm(text);return genreFamilies.filter(([,p])=>p.test(s)).map(([family])=>family);}
export function mixUniverse(item,trackGenres=[]){
 if(item?.format!=='Radio show')return '';
 // Use the documented episode style rather than the DJ's usual repertoire.
 const title=String(item.title??'').split(/[|｜]/)[0];
 const titleFamilies=familiesOf(title);
 const explicit=primary[item.mixStyle];
 const tags=[...(item.tags??[]),...(item.mixGenres??[]),item.genre].filter(Boolean).flatMap(familiesOf);
 // Explicit non-soul genre labels in titles outrank ambient genre tags.
 if(titleFamilies.length===1)return titleFamilies[0];
 if(explicit&&titleFamilies.includes(explicit))return explicit;
 if(titleFamilies.length>1)return 'eclectic';
 if(explicit)return explicit;
 const counts=new Map();
 for(const family of tags)counts.set(family,(counts.get(family)??0)+1);
 const sorted=[...counts].sort((a,b)=>b[1]-a[1]);
 if(sorted.length&&(!sorted[1]||sorted[0][1]>sorted[1][1]))return sorted[0][0];
 if(sorted.length)return 'eclectic';
 const artistFamilies=trackGenres.map(tags=>[...new Set(tags.flatMap(familiesOf))]).filter(x=>x.length===1).map(x=>x[0]);
 if(artistFamilies.length>=3){const counts=new Map();for(const family of artistFamilies)counts.set(family,(counts.get(family)??0)+1);const ranked=[...counts].sort((a,b)=>b[1]-a[1]);if(ranked[0][1]/artistFamilies.length>=2/3)return ranked[0][0];if(ranked.length>=2)return 'eclectic';}
 // A curated format alone is not proof of any genre.
 return '';
}
export function mixDiversityBonus(item,chosen){
 const universe=item?.item?item.mixUniverse??mixUniverse(item.item):mixUniverse(item);
 if(!universe||universe==='funk-house'||!chosen.length)return 0;
 const prior=chosen.map(row=>row.mixUniverse??mixUniverse(row.item??row));
 const count=prior.filter(x=>x===universe).length;
 // A meaningful but bounded boost: a strong mix may still win if similar.
 if(count)return -18*count;
 return prior.some(Boolean)?24:0;
}
