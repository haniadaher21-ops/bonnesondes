import {isoDate,sourceUrl} from '../editorial/edition.mjs';

const key=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const plain=value=>String(value??'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&(?:nbsp|amp|quot);/gi,' ').replace(/&#(?:36|x24);/gi,'$').replace(/\s+/g,' ').trim();
const editionMarker=/\b(?:deluxe|expanded|re[- ]?issue(?:d)?|remaster(?:ed)?|anniversary(?: edition)?|originally released)\b/i;
const explicitEP=/\b(?:EP|extended play)\b/i;

// An explicit positive statement about this edition is required. Generic bonus
// material, remixes, remasters, or the absence of a negative marker aren't proof.
export function hasNewMusic(description){
  const sentences=plain(description).split(/[.!?;](?:\s|$)/);
  return sentences.some(s=>!/\b(?:no|not|without|only|previously released|remix(?:es)?|remaster(?:ed|s)?|live versions?|demos?)\b/i.test(s)
    && /\b(?:previously unreleased|never[- ]before[- ]released|brand[- ]new|new(?:ly recorded)?)\s+(?:(?:original|studio|bonus)\s+)?(?:songs?|tracks?|recordings?)\b/i.test(s));
}
export function classifyRelease({title,description='',type,trackCount}){
  if(type==='SingleRelease')return;
  const ep=type==='EPRelease'||explicitEP.test(title??'')||explicitEP.test(description);
  if(Number.isSafeInteger(trackCount)&&trackCount<(ep?3:5))return;
  if(editionMarker.test(title??'')||editionMarker.test(description)){
    return hasNewMusic(description)?'expanded':undefined;
  }
  return ep?'ep':'album';
}
export function matchingAlbumMetadata(html,record){
  for(const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{
      const data=JSON.parse(match[1]);
      for(const row of [data,data?.['@graph']??[]].flat(2)){
        if(![row?.['@type']].flat().includes('MusicAlbum')||key(row.name)!==key(record.title)
          ||![row.byArtist].flat().some(a=>key(a?.name)===key(record.creator)))continue;
        return row;
      }
    }catch{/* Ignore unrelated or malformed structured data. */}
  }
}
export function primaryEditionKind(html,record){
  const row=matchingAlbumMetadata(html,record);
  return classifyRelease({title:record.title,description:row?.description??'',type:row?.albumReleaseType,trackCount:row?.numTracks});
}
// Major-label announcements may document the new companion and its release date
// while streaming platforms group it with the original album. Accept only an
// explicitly registered official source, both names, an explicit date and new music.
export function labelCompanionRelease(html,record){
  const source=sourceUrl(record.sourceUrl);
  if(source?.hostname!=='www.sonymusic.ca'||!source.pathname.startsWith('/press_release/')||
    !isoDate(record.releaseDate)||!record.baseTitle||!record.companionTitle||
    key(record.title)!==key(record.baseTitle+' / '+record.companionTitle))return;
  const text=plain(html), identity=key(text);
  if(![record.creator,record.baseTitle,record.companionTitle].every(x=>key(x)&&identity.includes(key(x)))||
    !hasNewMusic(text))return;
  const day=new Date(record.releaseDate+'T12:00:00Z');
  const month=day.toLocaleString('en-US',{month:'long',timeZone:'UTC'});
  const year=day.getUTCFullYear(),date=day.getUTCDate();
  const releaseDate=new RegExp('\\b(?:due out|out|released on|arrives|available|release(?:d)? on)\\s+(?:on\\s+)?'+month+'\\s+'+date+'(?:st|nd|rd|th)?\\b','i');
  if(!releaseDate.test(text)||!new RegExp('\\b'+year+'\\b').test(text))return;
  return {releaseDate:record.releaseDate,releaseKind:'expanded',newMusicProofUrl:source.href};
}
