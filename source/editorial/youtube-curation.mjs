// Public, explicitly selected music-curation sources, not arbitrary channel names.
export const trustedMixChannels=[
  {channelId:'UCAm0DrrOiyi8Mk4T9ODIRmw',name:'Noise Complaints',q:'alternative R&B soul hip hop filmed DJ sessions'},
  {channelId:'UCAXMTH-2JBq2C96-WKlgdmw',name:'Club Carter Radio',q:'eclectic indie alternative soul hip hop'},
  {channelId:'UC8TZwtZ17WKFJSmwTZQpBTA',name:'My Analog Journal',q:'soul funk R&B vinyl'},
  {channelId:'UCJOtExbMu0RqIdiE4nMUPxQ',name:'The Lot Radio',q:'soul R&B soulful house'},
  {channelId:'UCmfF7JZv26UUKyRedViGIlw',name:'HÖR Berlin',q:'soul funk soulful house'},
  {channelId:'UCQmEioliO9mSfg3VpcMjPoQ',name:'Soulection',q:'soul R&B mix'},
  // New editorial sources: their channel IDs are confirmed on YouTube.
  {channelId:'UC4A6JaiDGQ_CHbMDytlcBZQ',name:'RE: ANALOG',q:'city pop soul funk vinyl'},
  {channelId:'UCBB5tDVQbFmqcjRO6yyVxgg',name:'Everybody Loves To Boogie',q:'disco funk soul vinyl'},
  {channelId:'UC74siyigCvPZrrqh2q3RmLQ',name:'Unkompress Listening Bar',q:'samba boogie soul vinyl'},
  {channelId:'UCz6vzNV-ncL-2g1XI8GJwAA',name:'The Crunchy Beat',q:'eclectic indie pop hip hop'},
  {channelId:'UCal_TyiLk79vN9-OzEzUM6A',name:'Kiosk Radio',q:'alternative pop soul downtempo'},
];
export const referenceCurators={
  Gjkdb8Ap3gU:'Club Carter Radio',
  YO4VLJ9yLWU:'Aloha Got Soul',
  pIRcOVf4iAY:'Morning FM',
};
// Additional channel discovery anchors from public editorial research.
// These are not the user's supplied examples and do not enter the known-items list.
export const discoveryCuratorAnchors={HuwHQXrIL9M:'saving connie',rEEJGnJd6Kk:'The Vinyl Factory','1qGFGV2Jzxc':'BOROK'};
export const GENERAL_MIX_VIEWS=100000;
export const CURATOR_MIX_VIEWS=20000;
export function isTrustedMixCurator(item){
  const id=String(item?.sourceId??'').match(/^youtube-mix-(UC[\w-]{22})$/)?.[1];
  if(!id||item.sourceUrl!=='https://www.youtube.com/channel/'+id)return false;
  return trustedMixChannels.some(x=>x.channelId===id)
    || (Object.hasOwn({...referenceCurators,...discoveryCuratorAnchors},item.curatorReferenceId??'')&&item.creator===({...referenceCurators,...discoveryCuratorAnchors})[item.curatorReferenceId]&&item.curatorChannelId===id);
}
export const minimumMixViews=item=>isTrustedMixCurator(item)?CURATOR_MIX_VIEWS:GENERAL_MIX_VIEWS;
export const hasMixAudience=item=>item?.audienceVerified===true&&Number.isSafeInteger(item.viewCount)&&item.viewCount>=minimumMixViews(item);
export const hasMixStyle=item=>(item?.mixStyleVerified===true&&['rnb','soul','blues','pop','indie','rock','folk','rap','global','downtempo','light-house','funk'].includes(item.mixStyle))
  ||(item?.mixStyle==='curated'&&item.curatorFormatVerified===true&&isTrustedMixCurator(item));

// Curators explicitly declined by the owner; do not rediscover through generic search.
export const excludedMixCurator=item=>/^(?:bobby nsenga|bobbynsenga|alexrainbirdmusic|alexrainbird music|squirrel radio|cortelyou road radio)$/i.test(String(item?.creator??'').trim());

// Editorial references guide source discovery, not the ranking of names.
// saving connie is also an owner-approved example of this editorial approach.
export const editorialReferenceCurators=['Club Carter Radio','Noise Complaints','saving connie'];
// Small, work-specific credit for a documented listening/selector format.
// The same evidence has the same value for any verified channel.
export function mixCuratorPriority(item){
  if(item?.mixKind!=='curated-mix'||item.verificationStatus!=='source-verified'||item.curatorFormatVerified!==true||!hasMixAudience(item))return 0;
  const id=String(item.sourceId??'').match(/^youtube-mix-(UC[\w-]{22})$/)?.[1];
  if(!id||item.sourceUrl!=='https://www.youtube.com/channel/'+id)return 0;
  return 6;
}
