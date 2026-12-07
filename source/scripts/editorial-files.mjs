import { readFileSync } from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const publishedFile = new URL('../editorial/editions.json', import.meta.url);
export const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
export const legacyEdition = readJson(new URL('../editorial/legacy.json', import.meta.url));
export const legacyItems = Object.values(readJson(new URL('../editorial/legacy-catalog.json', import.meta.url))).flat();
export { editionItems } from '../editorial/edition.mjs';

export function readRecommendationHistory(startsOn){
  const stored=readJson(new URL('../editorial/recommendation-history.json',import.meta.url));
  const rows=[...stored.published,...stored.dismissed,...legacyItems.map(x=>({...x,publishedStartsOn:legacyEdition.startsOn}))];
  const cwd=fileURLToPath(new URL('../../',import.meta.url));
  const git=args=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','ignore'],maxBuffer:16*1024*1024});
  try {const path='source/editorial/editions.json';
    for(const sha of git(['log','--first-parent','--format=%H','--',path]).trim().split(/\s+/).filter(Boolean)){
      try{for(const e of JSON.parse(git(['show',sha+':'+path])))if(e.startsOn<startsOn)for(const k of ['albums','mixes','playlists','live'])for(const x of e[k]??[])rows.push({...x,publishedStartsOn:e.startsOn});}catch{}
    }
  }catch{/* Static archive is retained in source exports. */}
  return [...new Map(rows.filter(x=>!x.publishedStartsOn||x.publishedStartsOn<startsOn).map(x=>[(x.publishedStartsOn??x.shownStartsOn??'')+':'+x.id+':'+x.url,x])).values()];
}
