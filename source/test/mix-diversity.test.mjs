import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mixUniverse,mixDiversityBonus} from '../editorial/mix-diversity.mjs';
import {verifiedYouTubeMix,diverseYouTubeMixPool} from '../scripts/youtube-mixes.mjs';
import {hasMixStyle} from '../editorial/youtube-curation.mjs';
const item=(title,mixStyle,tags=[])=>({format:'Radio show',title,mixStyle,tags});
test('diversity rewards a different musical universe, not a different label for soul',()=>{
 const first=item('Neo Soul & R&B','rnb');
 assert.equal(mixUniverse(first),'soul-rnb');
 assert.equal(mixDiversityBonus(item('Soul selection','soul'),[first]),-18);
 assert.equal(mixDiversityBonus(item('Dream pop vinyl session','pop'),[first]),24);
 assert.equal(mixDiversityBonus(item('Indie folk session','folk'),[first]),24);
 assert.equal(mixDiversityBonus(item('Hip-hop radio set','rap'),[first]),24);
 assert.equal(mixDiversityBonus(item('Funk vinyl set','funk'),[first]),0);
 assert.equal(mixUniverse(item('A handpicked selection','curated')),'');
});
test('non-soul YouTube mixes are admitted with real genre and audience evidence',()=>{
 for(const [title,style] of [['Indie rock DJ mix','indie'],['Indie folk DJ mix','folk'],['Alternative hip-hop DJ mix','rap'],['Bossa nova vinyl mix','global'],['Trip-hop DJ set','downtempo']]){
 const video={id:'abcdefghijk',snippet:{title,channelId:'UC'+'B'.repeat(22),channelTitle:'Independent selector',publishedAt:'2026-11-17T00:00:00Z',tags:[],description:''},status:{privacyStatus:'public',embeddable:true},contentDetails:{duration:'PT1H'},statistics:{viewCount:'150000'}};
 const candidate=verifiedYouTubeMix(video,'2026-12-07','2026-12-06');
 assert.equal(candidate?.mixStyle,style,title);assert.ok(hasMixStyle(candidate));
 video.snippet.channelTitle='Bobby Nsenga';assert.equal(verifiedYouTubeMix(video,'2026-12-07','2026-12-06'),undefined);
 }
});
test('collection balances selectors as well as genres',()=>{
 const candidates=Array.from({length:20},(_,i)=>({id:'s'+i,creator:'Same',mixStyle:'soul',date:'2026-11-30',viewCount:1000000-i}));
 const other={id:'other',creator:'Other',mixStyle:'soul',date:'2026-11-15',viewCount:100000};
 const pop={id:'pop',creator:'Pop',mixStyle:'pop',date:'2026-11-15',viewCount:100000};
 assert.ok(diverseYouTubeMixPool([...candidates,other,pop],4).includes(other));
 assert.ok(diverseYouTubeMixPool([...candidates,other,pop],4).includes(pop));
});
