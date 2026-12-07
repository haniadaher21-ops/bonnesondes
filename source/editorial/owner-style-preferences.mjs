// Explicit editorial preference: funk and house are not priority genres.
// This is a soft preference, not the hard jazz / club-electro exclusion.
const key=x=>String(x??'').normalize('NFKC').toLowerCase().replace(/[-_]/g,' ').trim();
const lessPreferred=/\b(?:funk|funky|house)\b/i;
const alternatives=/\b(?:r\s*&\s*b|rnb|soul|blues|pop|hyperpop|hip\s*hop|rap|folk|rock|reggae|bossa\s*nova|ambient|downtempo)\b/i;
// A title explicitly describing "soulful house" or "funky house" still
// describes house; "soul" in those modifiers is not a second style.
const stripModifiers=x=>key(x).replace(/\b(?:soulful|deep|mellow|light|soft|chill|funky|disco|organic|balearic|afro|vocal)\s+house\b/g,'house').replace(/\b(?:soul|jazz)\s+funk\b/g,'funk');
export function lessPreferredGenre(item){
  const title=stripModifiers(item?.title);
  const primary=stripModifiers([item?.mixStyle,item?.genre].filter(Boolean).join(' '));
  const tags=(item?.tags??[]).filter(x=>typeof x==='string').map(stripModifiers);
  // A named house or funk theme matters more than unrelated metadata tags.
  // Never read a channel/curator name as a genre.
  const titleFocus=lessPreferred.test(title);
  if(titleFocus&&!alternatives.test(title))return 'dominant';
  if(titleFocus&&alternatives.test(title))return 'mixed';
  if(lessPreferred.test(primary)&&!alternatives.test(primary)){
    if(alternatives.test(title))return 'mixed';
    return 'dominant';
  }
  if(lessPreferred.test(primary)||tags.some(x=>lessPreferred.test(x))){
    const other=tags.some(x=>alternatives.test(x))||alternatives.test(primary)||alternatives.test(title);
    return other?'mixed':'dominant';
  }
  return 'none';
}
export function ownerStylePenalty(item){
  const focus=lessPreferredGenre(item);
  return focus==='dominant'?(item?.format==='Radio show'?35:22):focus==='mixed'?5:0;
}
