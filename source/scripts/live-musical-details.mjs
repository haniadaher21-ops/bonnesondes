import {normalizeTracks} from './mix-tracklists.mjs';
import {canonicalUrl,sourceUrl} from '../editorial/edition.mjs';
import {musicalTags} from './style-affinity.mjs';
const clean=s=>String(s??'').normalize('NFC').replace(/\s+/gu,' ').trim();
const key=s=>clean(s).normalize('NFKC').toLowerCase();
const escape=s=>s.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&');
const heading=/^(?:[#*=\s-]*)(?:set\s*list|track\s*list|songs(?: performed)?|song list|morceaux(?: joués)?|titres interprétés)(?:\s*[:：])?\s*$/iu;
const footer=/^(?:musicians|musiciens|credits?|crédits?|production|team|crew|personnel|band members|about|follow|subscribe|listen|links|support|recorded|filmed|mixed|produced|directed|sound|video|more|tickets|copyright|abonnez|suivez)\b/iu;
const stamp=/^\s*(?:\[\s*)?(?:\d{1,2}:)?\d{1,3}:\d{2}\s*(?:\])?\s*[-–—.:]?\s*/u;
const intro=/^(?:intro(?:duction)?|outro|interlude|encore|applause|opening|closing|talking|interview|banter|credits?|tuning|soundcheck|break|welcome)$/iu;
function songTitle(line,artist){
 let t=clean(line.replace(stamp,'').replace(/^\s*(?:\d{1,2}[.)]|[-•*])\s*/u,'').replace(/^\s*["“«]|["”»]\s*$/gu,''));
 if(t.length<2||t.length>120||intro.test(t)||footer.test(t)||/https?:|@|#|[<>]|(?:subscribe|follow us|copyright)/iu.test(t))return;
 // A clearly prefixed performer is redundant. Keep all other title text,
 // including cover credits, intact instead of guessing the original artist.
 const prefix=new RegExp('^'+escape(artist)+'\\s+[-–—]\\s+','iu');
 t=t.replace(prefix,'');
 if(t.split(/\s+/).length>16||/[.!?]$/.test(t)||/^(?:and |this |we |the band |thank )/i.test(t))return;
 return t;
}
export function liveSetlist(description,artist,title){
 if(!artist||typeof description!=='string')return [];
 const lines=description.slice(0,20000).split(/\r?\n/);
 let active=false,seenHeading=false,rows=[],timed=[],run=[];
 const flush=()=>{if(run.length>=3&&rows.length===0)timed.push(...run);run=[];};
 for(const raw of lines){
   const line=raw.trim();
   if(heading.test(line)){if(seenHeading&&rows.length)break;active=true;seenHeading=true;flush();continue;}
   if(!line){if(active&&rows.length)break;flush();continue;}
   if(footer.test(line)){if(active&&rows.length)break;active=false;flush();continue;}
   const name=songTitle(line,artist);
   if(active){if(name)rows.push({artist,title:name});else if(rows.length)break;}
   if(stamp.test(line)&&name){run.push({artist,title:name});}else flush();
 }
 flush();
 if(rows.length) return normalizeTracks(rows);
 // Do not mistake unrelated chapter labels for songs in a long description.
 // Timestamp-only evidence needs an explicit musical-list label.
 if(seenHeading&&timed.length)return normalizeTracks(timed);
 // Individual performances: extract the track only from supported title formats.
 const prefix=new RegExp('^'+escape(artist)+'\\s*[-–—]\\s*(.+?)\\s*(?:\\|\\s*|\\(\\s*|\\s+in the\\s+|\\s+)(?:A COLORS SHOW|(?:BBC Radio 1 )?Live Lounge|Live on KEXP|Mahogany Sessions?|A Take Away Show|Audiotree (?:Live|Far Out)|Like A Version)\\s*\\)?\\s*$','iu');
 const match=clean(title).match(prefix);
 if(match){const t=songTitle(match[1],artist);if(t&&!/^(?:full (?:performance|concert|set)|live session|live|concert|session)$/i.test(t))return [{artist,title:t}];}
 return [];
}
// Derive a few musical facts from explicitly performance-specific language.
// No copied publisher prose, invented review, or artist-biography filler.
export function liveMusicalDetails(description,artist,title,tags=[]){
 const tracks=liveSetlist(description??'',artist,title);
 const styles=musicalTags(tags).filter(t=>t!=='dance').slice(0,5);
 const facts=[];
 const sentences=String(description??'').slice(0,6500).split(/\n+|(?<=[.!?])\s+/);
 const cues=[
  [/\b(?:six[- ]part harmonies|six[- ]part vocal harmonies|harmonies à six voix)\b/i,'Harmonies vocales à six voix'],
  [/\b(?:three[- ]part harmonies|three[- ]part vocal harmonies|harmonies à trois voix)\b/i,'Harmonies vocales à trois voix'],
  [/\b(?:a cappella|acapella)\b/i,'Passages a cappella'],
  [/\b(?:stripped[- ]down|acoustic version|version acoustique|unplugged)\b/i,'Arrangement dépouillé ou acoustique'],
  [/\b(?:seamlessly (?:from|into|between)|continuous medley|without (?:a break|pauses)|sans interruption|sans pause)\b/i,'Morceaux enchaînés sans interruption'],
  [/\b(?:string quartet|quatuor à cordes)\b/i,'Quatuor à cordes'],
  [/\b(?:solo piano|piano solo|voice and piano|voix et piano)\b/i,'Piano et voix'],
 ];
 for(const sentence of sentences){
  if(!/\b(?:set|session|performance|concert|live|arrangement|rendition|version|plays?|performs?|joue|interprète|enchaîne|medley|desk)\b/i.test(sentence)||/\b(?:not|never|unlike|rather than|instead of|subscribe|follow|tickets|upcoming|will perform|previous|last year|inspired by|for fans of|compared to)\b/i.test(sentence)||/https?:\/\//.test(sentence))continue;
  for(const [rx,label] of cues)if(rx.test(sentence)&&!facts.includes(label))facts.push(label);
 }
 return {tracks,genres:styles,highlights:facts.slice(0,3)};
}
export function publicLiveDetails(item){
 if(item?.format!=='Live session'||item.verificationStatus!=='performance-verified'||!item.officialVideo)return {};
 const e=item.liveDetails;
 const u=sourceUrl(item.url),proof=sourceUrl(e?.sourceUrl);
 if(!u||!proof||u.hostname!=='www.youtube.com'||u.pathname!=='/watch'||canonicalUrl(u.href)!==canonicalUrl(proof.href)||u.searchParams.get('v')!==item.embed?.id)return {};
 const tracks=normalizeTracks(e.tracks);
 const genres=musicalTags(e.genres).slice(0,5);
 const allowed=new Set(['Harmonies vocales à six voix','Harmonies vocales à trois voix','Passages a cappella','Arrangement dépouillé ou acoustique','Morceaux enchaînés sans interruption','Quatuor à cordes','Piano et voix']);
 const highlights=[...new Set((Array.isArray(e.highlights)?e.highlights:[]).filter(x=>allowed.has(x)))].slice(0,3);
 return {...(tracks.length&&{listeningTracks:tracks,tracklistUrl:item.url}),...(genres.length&&{mixGenres:genres}),...(highlights.length&&{liveHighlights:highlights})};
}
