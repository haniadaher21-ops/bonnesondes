import {profiledEditorialFit} from './curator-editorial-profile.mjs';
import {musicalTags,styleAgreement} from './style-affinity.mjs';
import {isTrustedMixCurator,editorialReferenceCurators,trustedMixChannels,referenceCurators,discoveryCuratorAnchors} from '../editorial/youtube-curation.mjs';
import {editorialEndorsement,isNtsMix,isNovaMix,isFipTape,isEditorialRadioMix,isYouTubeMix,excludesJazz,excludesElectronicMix} from './recommendation-policy.mjs';
const clamp=x=>Math.min(1,Math.max(0,Number.isFinite(x)?x:0));
const key=x=>String(x??'').normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ');
const mixTags={rnb:'rnb',soul:'soul',blues:'blues',pop:'pop',indie:'indie rock',rock:'rock',folk:'folk',rap:'hip hop',global:'',downtempo:'downtempo','light-house':'house',funk:'funk'};
function styleFit(tags,styles){
  const scores=styles.map(s=>({weight:clamp(s.score/100),agreement:styleAgreement(tags,[s.tag])}))
    .map(x=>x.weight*({specific:1,family:.6,different:0,unknown:0}[x.agreement]??0))
    .sort((a,b)=>b-a);
  return clamp((scores[0]??0)+.10*(scores[1]??0));
}
// Generic tags alone cannot establish close affinity for an unfamiliar album.
const broadAlbumTags=new Set(['pop','rock','electronic','indie','dance','hip hop','rap','classical','latin']);
export function albumStyleFit(tags,styles){
  tags=musicalTags(tags);
  const precise=tags.filter(t=>!broadAlbumTags.has(t));
  if(!precise.length)return Math.min(.18,styleFit(tags,styles)*.25);
  const scores=styles.map(s=>{
    const agreement=styleAgreement(precise,[s.tag]);
    return clamp(s.score/100)*({specific:1,family:.45,different:0,unknown:0}[agreement]??0);
  }).sort((a,b)=>b-a);
  return clamp((scores[0]??0)+.08*(scores[1]??0));
}
// Editorial affinity is independent of the musical artists and genres. Only
// verified episode formats qualify; a display name alone cannot establish trust.
export function mixEditorialFit(item){
  if(item?.format!=='Radio show'||!['source-verified','editor-verified'].includes(item.verificationStatus)
      ||excludesJazz(item)||excludesElectronicMix(item))return 0;
  if(isEditorialRadioMix(item))return .95;
  // Fresh, source-specific evidence replaces name-based credit. Cached rows
  // without this evidence retain their legacy behavior until recollected.
  const profiled=profiledEditorialFit(item);
  if(profiled!==null&&(isYouTubeMix(item)||isNtsMix(item)||isNovaMix(item))){
    const evidence=item.editorialEvidence,p=item.curatorEditorialProfile;
    // Sparse descriptions and missing tracklists are uncertainty, not a
    // negative judgment. A provisional floor applies only to previously
    // verified radio/curator sources with no documented generic signal.
    // Unknown channels never gain trust or this prior from their own claims.
    const negative=evidence.generic||evidence.seoList||(p?.genericRate??0)>=.25;
    if(!negative){
      if(isYouTubeMix(item)&&isTrustedMixCurator(item)&&item.curatorFormatVerified===true){
        const documented=(Number(evidence.context)+Number(evidence.theme)+Number(evidence.cultural)+Number((evidence.artistCount??0)>=4))/4;
        return Math.max(profiled,.65*(1-.5*documented));
      }
      if(isNtsMix(item)||isNovaMix(item))return Math.max(profiled,.35);
    }
    return profiled;
  }
  if(isYouTubeMix(item)&&item.curatorFormatVerified===true){
    const channelId=String(item.sourceId??'').match(/^youtube-mix-(UC[\w-]{22})$/)?.[1];
    const verifiedName=trustedMixChannels.find(c=>c.channelId===channelId)?.name
      ?? ((item.curatorChannelId===channelId)&&({...referenceCurators,...discoveryCuratorAnchors})[item.curatorReferenceId]);
    const trusted=isTrustedMixCurator(item);
    if(trusted&&verifiedName===item.creator&&editorialReferenceCurators.includes(verifiedName))return 1;
    return trusted?.75:.55;
  }
  return (isNtsMix(item)||isNovaMix(item))?.35:isYouTubeMix(item)?.20:0;
}
// Only episode / release / performance tags and independently enriched track
// credits. Never substitute the channel or DJ's own artist style for the set.
export function editorialWorkScore(item,{styles=[],affinity,known,now=new Date(),credits=[],metadata=new Map(),knownArtists=new Set(),tracklistVerified=false}={}){
  const tags=musicalTags([...(item.tags??[]),...(isYouTubeMix(item)&&mixTags[item.mixStyle]?[mixTags[item.mixStyle]]:[])]);
  const mix=item.format==='Radio show',live=item.format==='Live session';
  const names=[...new Set(credits.map(key).filter(Boolean))];
  const documented=names.flatMap(name=>{
    const row=metadata.get(name);
    return ['verified','identity','public-style'].includes(row?.status)&&musicalTags(row.tags).length?[{name,fit:live?albumStyleFit(row.tags,styles):styleFit(musicalTags(row.tags),styles)}]:[];
  });
  const album=item.format==='Album';
  const explicitFit=(album||live||!isYouTubeMix(item))?albumStyleFit(tags,styles):styleFit(tags,styles);
  let style=explicitFit;
  if(mix&&tracklistVerified&&documented.length){
    // Unknown artist metadata is not negative evidence. Estimate fit on the
    // documented subset, then discount sparse coverage rather than counting
    // every unobserved artist as incompatible. One artist cannot define a set.
    const coverage=documented.length/Math.max(1,names.length);
    const reliability=documented.length===1?Math.min(.2,.85*coverage):Math.min(1,documented.length/4)*(.55+.45*coverage);
    const observedFit=documented.reduce((sum,row)=>sum+row.fit,0)/documented.length;
    style=tags.length ? (1-.35*reliability)*explicitFit+.35*reliability*observedFit
      : observedFit*reliability;
  }
  // An artist's genres are a weaker proxy for a specific performance.
  if(live&&!tags.length&&documented.length)style=.6*documented.reduce((s,r)=>s+r.fit,0)/Math.max(1,names.length);
  const editorial=editorialEndorsement(item);
  let quality=editorial?.kind==='critic-pick'||['Album of the Week','Album of the Day'].includes(editorial?.claim)?1:editorial?.kind==='curator-pick' ? .8:0;
  if(live)quality=item.verificationStatus==='performance-verified'&&item.officialVideo===true ? .8:0;
  if(mix)quality=(isNtsMix(item)||isNovaMix(item)||isEditorialRadioMix(item)||isYouTubeMix(item))&&['source-verified','editor-verified'].includes(item.verificationStatus)?(.75+(tracklistVerified ? .25:0)):0;
  const age=(+now-Date.parse(item.releaseDate??item.date))/86400000;
  const window=live?90:mix?(item.mixKind==='curated-mix'?(isTrustedMixCurator(item)?3650:365):365):30;
  const freshness=Number.isFinite(age)&&age>=0?clamp(1-age/window):0;
  const newFraction=names.length?names.filter(n=>!knownArtists.has(n)).length/names.length:0;
  const supportedNew=mix&&tracklistVerified&&names.length>=2&&(explicitFit>=.35||documented.some(r=>r.fit>=.35));
  const artistFit=clamp((affinity?.points??0)/30);
  const editorialFit=mix?mixEditorialFit(item):0;
  const editorialExploration=mix&&editorialFit>=.75&&!tags.length
    &&(documented.length===0||style>=.18)
    &&(isYouTubeMix(item)||(isEditorialRadioMix(item)&&tracklistVerified));
  const tasteSupported=style>=.33||artistFit>=.20||(isYouTubeMix(item)&&isTrustedMixCurator(item)&&item.curatorFormatVerified===true)||editorialExploration;
  const discovery=mix?(tasteSupported&&supportedNew?newFraction:0):(!known&&tasteSupported&&(style>=.33||affinity?.corroborated>0)?1:0);
  // A bounded exploration allowance is separate from musical affinity. It is
  // never awarded when episode genre evidence actually contradicts the profile.
  const editorialUncertaintyAllowance=editorialExploration&&editorialFit>=.90
    ? 10*(1-Math.min(1,documented.length/4)):0;
  const points=mix?30*style+25*artistFit+25*editorialFit+10*quality+5*discovery+5*freshness+editorialUncertaintyAllowance:live?40*style+35*artistFit+15*quality+5*discovery+5*freshness:50*style+25*artistFit+15*quality+5*discovery+5*freshness;
  return {points:Math.round(points*100)/100,styleEvidence:tags.length>0,styleMatch:style,artistFit,tasteSupported,quality,discovery,freshness,documentedCredits:documented.length,totalCredits:names.length,...(mix&&{editorialFit,editorialExploration,editorialUncertaintyAllowance})};
}
