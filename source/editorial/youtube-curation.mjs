// Public, explicitly selected music-curation sources, not arbitrary channel names.
export const trustedMixChannels=[
  {channelId:'UC8TZwtZ17WKFJSmwTZQpBTA',name:'My Analog Journal',q:'soul funk R&B vinyl'},
  {channelId:'UCJOtExbMu0RqIdiE4nMUPxQ',name:'The Lot Radio',q:'soul R&B soulful house'},
  {channelId:'UCmfF7JZv26UUKyRedViGIlw',name:'HÖR Berlin',q:'soul funk soulful house'},
  {channelId:'UCQmEioliO9mSfg3VpcMjPoQ',name:'Soulection',q:'soul R&B mix'},
  // New editorial sources: their channel IDs are confirmed on YouTube.
  {channelId:'UC4A6JaiDGQ_CHbMDytlcBZQ',name:'RE: ANALOG',q:'city pop soul funk vinyl'},
  {channelId:'UCBB5tDVQbFmqcjRO6yyVxgg',name:'Everybody Loves To Boogie',q:'disco funk soul vinyl'},
  {channelId:'UC74siyigCvPZrrqh2q3RmLQ',name:'Unkompress Listening Bar',q:'samba boogie soul vinyl'},
  {channelId:'UCz6vzNV-ncL-2g1XI8GJwAA',name:'The Crunchy Beat',q:'eclectic indie pop hip hop'},
];
export const referenceCurators={
  Gjkdb8Ap3gU:'Club Carter Radio',
  YO4VLJ9yLWU:'Aloha Got Soul',
  pIRcOVf4iAY:'Morning FM',
};
export const GENERAL_MIX_VIEWS=100000;
export const CURATOR_MIX_VIEWS=20000;
export function isTrustedMixCurator(item){
  const id=String(item?.sourceId??'').match(/^youtube-mix-(UC[\w-]{22})$/)?.[1];
  if(!id||item.sourceUrl!=='https://www.youtube.com/channel/'+id)return false;
  return trustedMixChannels.some(x=>x.channelId===id)
    || (Object.hasOwn(referenceCurators,item.curatorReferenceId??'')&&item.creator===referenceCurators[item.curatorReferenceId]&&item.curatorChannelId===id);
}
export const minimumMixViews=item=>isTrustedMixCurator(item)?CURATOR_MIX_VIEWS:GENERAL_MIX_VIEWS;
export const hasMixAudience=item=>item?.audienceVerified===true&&Number.isSafeInteger(item.viewCount)&&item.viewCount>=minimumMixViews(item);
export const hasMixStyle=item=>(item?.mixStyleVerified===true&&['rnb','soul','blues','pop','light-house','funk'].includes(item.mixStyle))
  ||(item?.mixStyle==='curated'&&item.curatorFormatVerified===true&&isTrustedMixCurator(item));
