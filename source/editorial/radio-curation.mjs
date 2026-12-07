export const ABC_DINNER_URL='https://www.abc.net.au/listen/programs/the-dinner-mix';
export function isDinnerMixUrl(value){
  try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='www.abc.net.au'&&!u.username&&!u.password&&/^\/listen\/programs\/the-dinner-mix\/[a-z0-9-]+\/\d+\/?$/.test(u.pathname);}catch{return false;}
}
export function isDinnerMix(item){
  return item?.format==='Radio show'&&item.sourceId==='abc-dinner-mix'&&item.mixKind==='editorial-mixtape'&&item.source==='Double J · The Dinner Mix'&&item.officialEpisode===true&&isDinnerMixUrl(item.url);
}
export function isEditorialRadioMix(item){
  if(isDinnerMix(item))return true;
  try{const u=new URL(item?.url);return item?.format==='Radio show'&&item.sourceId==='fip-tape'&&item.mixKind==='editorial-mixtape'&&item.source==='FIP · Fip Tape'&&['www.radiofrance.fr','radiofrance.fr'].includes(u.hostname)&&/^\/fip\/podcasts\/fip-tape\/la-mixtape-de-[a-z0-9-]+-\d+\/?$/.test(u.pathname);}catch{return false;}
}
