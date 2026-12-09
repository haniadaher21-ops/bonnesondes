// Coherent listening universes, not fixed weekly genre quotas.
const norm=x=>String(x??'').normalize('NFKC').toLowerCase().replace(/[-_]/g,' ').replace(/\s+/g,' ').trim();
const genreFamilies=[
 ['alternative',/\b(?:indie(?: pop| rock)?|alternative pop|alternative rock|dream pop|bedroom pop|art pop|hyperpop|synth ?pop|shoegaze|post punk|psychedelic rock|soft rock|sunshine pop|rock|pop)\b/i],
 ['folk',/\b(?:folk|americana|acoustic|singer songwriter|country)\b/i],
 ['hip-hop',/\b(?:hip hop|rap|grime|boom bap|cloud rap)\b/i],
 ['soul-rnb',/\b(?:r\s*&\s*b|rnb|soul|motown|blues|slow jams|new jack swing)\b/i],
 ['global',/\b(?:city pop|reggae|dub|bossa nova|samba|salsa|bolero|cumbia|afrobeats|afropop|highlife|world music|latin|mpb)\b/i],
 ['downtempo',/\b(?:trip hop|downtempo|ambient|chillwave)\b/i],
 ['funk-house',/\b(?:funk|house|disco|boogie)\b/i]
];
const primary={rnb:'soul-rnb',soul:'soul-rnb',blues:'soul-rnb',pop:'alternative',indie:'alternative',rock:'alternative',folk:'folk',rap:'hip-hop',global:'global',downtempo:'downtempo','light-house':'funk-house',funk:'funk-house'};
// Treat compound styles as one family rather than double-counting their words.
function familiesOf(text){
 const s=norm(text).replace(/\b(?:soulful|deep|mellow|light|soft|chill|funky|disco|organic|balearic|afro|vocal)\s+house\b/g,'house').replace(/\b(?:soul|jazz)\s+funk\b/g,'funk');
 const withoutGlobal=s.replace(/\b(?:city|latin) pop\b/g,'').replace(/\bindie folk\b/g,'folk');
 return genreFamilies.filter(([family,p])=>p.test(family==='alternative'?withoutGlobal:s)).map(([family])=>family);
}
const unique=values=>[...new Set(values)];
const vector=values=>{const families=unique(values);return Object.fromEntries(families.map(f=>[f,1/families.length]));};
const sum=weights=>Object.values(weights).reduce((a,b)=>a+b,0);
const preferred=f=>f!=='funk-house';
function addWeighted(target,weights,factor){for(const [f,w] of Object.entries(weights))target[f]=(target[f]??0)+w*factor;}
// A profile is a distribution of documentary evidence, NOT measured listening
// time. Genre labels are deduplicated; one artist contributes at most one vote.
export function mixGenreProfile(item,trackGenres=[]){
 if(item?.format!=='Radio show')return {weights:{},evidence:'unknown',documentedArtists:0,totalArtists:0};
 const segments=String(item.title??'').split(/[|｜]/);
 const titleFamilies=familiesOf(segments[0]);
 // Later title sections often contain artist/venue names. Only use them as
 // supporting genre evidence when they explicitly name several families.
 const laterFamilies=segments.slice(1).flatMap(part=>{const f=familiesOf(part);return f.length>=2?f:[];});
 const evidenceTags=Array.isArray(item.styleEvidence?.tags)&&item.styleEvidence.tags.length?item.styleEvidence.tags:(item.tags??[]);
 const tags=[...evidenceTags,...(item.mixGenres??[]),item.genre].filter(Boolean).flatMap(familiesOf);
 const explicit=unique([...titleFamilies,...laterFamilies,...tags]);
 const fallback=primary[item.mixStyle];
 const declared=vector(explicit.length?explicit:(fallback?[fallback]:[]));
 const artistFamilies=trackGenres.map(tags=>unique((Array.isArray(tags)?tags:[]).flatMap(familiesOf))).filter(f=>f.length);
 const totalArtists=trackGenres.length,documentedArtists=artistFamilies.length;
 const coverage=documentedArtists/Math.max(1,totalArtists);
 // Sparse evidence remains uncertain; do not treat unknown artists as a genre.
 const usable= documentedArtists>=3&&coverage>=.25;
 const tracks={};
 if(usable)for(const families of artistFamilies)addWeighted(tracks,vector(families),1/documentedArtists);
 const weights={};
 const hasDeclared=sum(declared)>0;
 if(hasDeclared){
   const trackShare=usable?.35*coverage:0;
   addWeighted(weights,declared,1-trackShare);
   addWeighted(weights,tracks,trackShare);
 }else if(usable)addWeighted(weights,tracks,1);
 return {weights,evidence:hasDeclared?(usable?'episode-and-artists':'episode'):(usable?'artists':'unknown'),documentedArtists,totalArtists};
}
export function summarizeMixProfile(profile){
 const ranked=Object.entries(profile?.weights??{}).sort((a,b)=>b[1]-a[1]);
 if(!ranked.length)return '';
 return ranked.length===1||ranked[0][1]>=(profile.evidence==='artists'?2/3:.8)?ranked[0][0]:'eclectic';
}
// Backward-compatible human-readable summary; never use this label to compute
// overlap, since two eclectic episodes can cover very different genres.
export function mixUniverse(item,trackGenres=[]){return summarizeMixProfile(mixGenreProfile(item,trackGenres));}
function weightsOf(row){return row?.mixGenreProfile?.weights??mixGenreProfile(row?.item??row).weights;}
export function mixDiversityBonus(item,chosen){
 const weights=weightsOf(item);
 const prior=chosen.map(weightsOf).filter(w=>sum(w)>0);
 if(!prior.length||!Object.keys(weights).some(preferred))return 0;
 // Reward the genuinely uncovered preferred mass, penalize actual overlap.
 // Repeated same-family sets retain the old -18 per match. A house/funk-only
 // set gets no diversity reward, and unknown evidence never creates novelty.
 const novelty=Object.entries(weights).filter(([f])=>preferred(f)).reduce((acc,[f,w])=>acc+Math.max(0,w-Math.max(0,...prior.map(p=>p[f]??0))),0);
 const overlap=prior.reduce((acc,p)=>acc+Object.entries(weights).reduce((a,[f,w])=>a+Math.min(w,p[f]??0),0),0);
 // Cap positive novelty below the repeat penalty: a new genre must not
 // overwhelm a substantially stronger editorial/musical candidate.
 return Math.round((14*novelty-18*overlap)*100)/100;
}

// Cross-curator repetition: the same mood compilation can recur under a
// different name or channel. Keep artist-led/scene-led formats distinct.
export function mixFormatFamily(item){
 const title=norm(String(item?.title??'').split(/[|｜]/)[0]);
 const genres=mixGenreProfile(item).weights;
 if(/\b(?:in focus|guide to|mixtape de|tribute to|retrospective|discography|dedicated to)\b/i.test(title))return '';
 if((genres['soul-rnb']??0)>=.5&&/\b(?:late night|soft girl|slow jams|throwbacks?|old school|chill|mood|rnb playlist|r&b playlist|r&b mix|rnb mix)\b/i.test(title))return 'mood-rnb';
 if(/\b(?:indie playlist|dream pop playlist|chill playlist|night drive playlist|music for studying)\b/i.test(title))return 'mood-playlist';
 return '';
}
export function mixHistoryPenalty(item,earlier=[],startsOn){
 const format=mixFormatFamily(item);
 if(!format)return 0;
 const weights=mixGenreProfile(item).weights;
 let penalty=0;
 for(const edition of earlier){
   const age=(Date.parse(startsOn)-Date.parse(edition.startsOn))/86400000;
   if(!Number.isFinite(age)||age<=0||age>28)continue;
   if((edition.mixes??[]).some(old=>mixFormatFamily(old)===format)){
     penalty+=age<=7?12:age<=14?8:age<=21?5:3;
   }
 }
 // The history penalty is about repeated formula, not a ban on soul/R&B.
 return Math.min(20,penalty);
}
// No points for novelty alone: positive bonus depends on corroborated
// musical affinity. Retain the overlap penalty. No blanket folk exclusion.
export function mixSelectionDiversity(row,chosen){
 const raw=mixDiversityBonus(row,chosen);
 if(raw<=0||!row?.editorialWork)return raw;
 const {styleMatch=0,artistFit=0}=row.editorialWork;
 const confidence=Math.min(1,Math.max(0,(styleMatch-.40)/.40,artistFit/.35));
 return Math.round(raw*.60*confidence*100)/100;
}
