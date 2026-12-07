// Brief, attributed excerpts from the actual publisher's album review.
// No generated quotations, full review storage, paywall workarounds, or
// reliance on generic page descriptions. A missing quote is entirely normal.
import {sourceUrl,canonicalUrl} from '../editorial/edition.mjs';
import {readPublicPage} from './album-catalogues.mjs';
import {musicalTags} from './style-affinity.mjs';
const plain=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/g,' ').replace(/&amp;/g,'&').replace(/&(?:quot|ldquo|rdquo);/g,'"').replace(/&(?:apos|lsquo|rsquo|#39|#8217);/g,"'").replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>{const v=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return v>0&&v<=0x10ffff&&!(v>=0xd800&&v<=0xdfff)?String.fromCodePoint(v):' ';}).replace(/\s+/g,' ').trim();
const key=s=>plain(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const positive=/\b(?:beautiful|brilliant|gorgeous|stunning|remarkable|excellent|wonderful|exceptional|captivating|mesmerizing|magnificent|masterful|compelling|inventive|thrilling|delightful|exquisite|sublime|swoon-worthy|timeless|rich|radiant|impressive|superb|magnifique|splendide|sublime|captivant|remarquable|envoûtant|éblouissant|magistral|impressionnant|somptueux|excellent|réjouissant|bouleversant)\b/iu;
const negative=/\b(?:not|never|hardly|barely|but|however|although|unfortunately|disappoint\w*|lack\w*|fails?|weak|overrated|mediocre|pas|jamais|pourtant|malheureusement|décevant|manque|mais)\b/iu;
const unsafe=/[\u0000-\u001f<>]|https?:\/\/|(?:subscribe|sign up|newsletter|cookie|pre-order|buy now|read more|related posts|listen now|abonnez-vous)/iu;
const paragraphs=s=>[...String(s).matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>plain(m[1])).filter(p=>p.length>30&&!unsafe.test(p));
export function extractAlbumQuote(html,item){
  if(typeof html!=='string'||!item?.creator||!item?.title||!sourceUrl(item.editorialUrl))return;
  const artist=key(item.creator),album=key(item.title);
  if(!artist||!album)return;
  // Multi-album articles: exact heading or artist heading plus an exact album
  // link/title before the following heading. Never use a neighboring review.
  const body=(html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]??html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]??html).split(/<footer\b|<aside\b/i)[0];
  const heads=[...body.matchAll(/<h[234]\b[^>]*>([\s\S]*?)<\/h[234]>/gi)];
  let sections=[];
  for(let i=0;i<heads.length;i++){
    const heading=key(heads[i][1]);
    const section=body.slice(heads[i].index+heads[i][0].length,heads[i+1]?.index??body.length);
    const exact=heading===artist+' '+album||heading===album+' '+artist;
    const linked=heading===artist&&[...section.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].some(m=>key(m[1])===album);
    if(exact||linked)sections.push(section);
  }
  if(!sections.length){
    const h1=key(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??'');
    const title=h1.replace(/^album of the (?:week|day)\s+/,'');
    if(title!==artist+' '+album&&title!==album+' '+artist)return;
    sections=[body];
  }
  if(sections.length!==1)return;
  const candidates=[];
  for(const p of paragraphs(sections[0])){
    // Keep an intact, short sentence when possible; otherwise a contiguous
    // short clause. Reject mixed/negative sentences, quoted speech and lyrics.
    for(const sentence of p.split(/(?<=[.!?])\s+(?=[\p{Lu}])/u)){
      if(negative.test(sentence)||/["“”«»]/u.test(sentence))continue;
      for(const clause of [sentence,...sentence.split(/[,;:—–]/u)]){
        const q=clause.trim().replace(/^[,;:—–]\s*/,'').replace(/[.!?;,:]+$/,'').trim();
        const words=q.split(/\s+/u).length;
        if(words<4||words>18||!positive.test(q)||unsafe.test(q))continue;
        // Prefer useful musical descriptions over generic praise.
        const score=Number(/\b(?:sound|songs?|production|record|album|debut|vocals?|melodies|arrangements?|groove|music|soul|pop|funk|rap|voix|musique|mélodies|chansons?)\b/iu.test(q))*5+Number(positive.test(q))*2+Math.min(words,12)/12;
        candidates.push({q,score});
      }
    }
  }
  return candidates.sort((a,b)=>b.score-a.score)[0]?.q;
}
export async function enrichAlbumReviews(albums,{fetcher=fetch}={}){
  const articles=new Map();
  for(const item of albums){
    if(item.format!=='Album'||!item.editorialSource||!sourceUrl(item.editorialUrl))continue;
    const url=canonicalUrl(item.editorialUrl);
    try{
      // The URL already passed the editorial endorsement checks upstream.
      if(!articles.has(url))articles.set(url,readPublicPage(item.editorialUrl,fetcher));
      const q=extractAlbumQuote(await articles.get(url),item);
      if(q)item.editorialQuote=q;
    }catch{/* Link-only fallback; don't block an edition. */}
  }
  return albums;
}

const genreFrench={
 rnb:'R&B',soul:'soul','alternative r&b':'R&B alternatif','contemporary r&b':'R&B contemporain',
 'neo soul':'néo-soul',folk:'folk','indie folk':'folk indépendante',americana:'americana',country:'country',
 pop:'pop','alternative pop':'pop alternative','indie pop':'indie pop','dream pop':'dream pop',hyperpop:'hyperpop',
 'hip hop':'hip-hop',rap:'rap',electronic:'textures électroniques',gospel:'gospel',rock:'rock',
 'indie rock':'indie rock','alternative rock':'rock alternatif',ambient:'ambient',downtempo:'downtempo',
 blues:'blues','art pop':'art pop',synthpop:'synth-pop'
};
export function albumDescriptionFallback(item){
 if(item?.format!=='Album')return;
 const tags=[...new Set(musicalTags([...(item.tags??[]),item.genre]).map(x=>genreFrench[x]).filter(Boolean))].slice(0,4);
 if(!tags.length)return;
 return tags.length===1?'Un disque dans l’univers '+tags[0]+'.':'À la croisée de '+tags.slice(0,-1).join(', ')+' et '+tags.at(-1)+'.';
}
