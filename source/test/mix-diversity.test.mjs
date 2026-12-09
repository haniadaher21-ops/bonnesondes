import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mixUniverse,mixDiversityBonus,mixGenreProfile,mixFormatFamily,mixHistoryPenalty,mixSelectionDiversity} from '../editorial/mix-diversity.mjs';
import {verifiedYouTubeMix,diverseYouTubeMixPool} from '../scripts/youtube-mixes.mjs';
import {hasMixStyle} from '../editorial/youtube-curation.mjs';
const item=(title,mixStyle,tags=[])=>({format:'Radio show',title,mixStyle,tags});
test('diversity rewards a different musical universe, not a different label for soul',()=>{
 const first=item('Neo Soul & R&B','rnb');
 assert.equal(mixUniverse(first),'soul-rnb');
 assert.equal(mixDiversityBonus(item('Soul selection','soul'),[first]),-18);
 assert.equal(mixDiversityBonus(item('Dream pop vinyl session','pop'),[first]),14);
 assert.equal(mixDiversityBonus(item('Indie folk session','folk'),[first]),14);
 assert.equal(mixDiversityBonus(item('Hip-hop radio set','rap'),[first]),14);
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

import {mixCuratorPriority} from '../editorial/youtube-curation.mjs';
import {weeklyShortlist} from '../scripts/weekly-ranking.mjs';
import {emptyTasteProfile} from '../editorial/taste-profile.mjs';
import {editorialWorkScore,mixEditorialFit} from '../scripts/editorial-work-score.mjs';
const date='2026-12-01', now=new Date('2026-12-06T12:00:00Z');
const clip=(channelId,channelTitle,title,id='abcdefghijk',views='25000')=>({id,snippet:{title,channelId,channelTitle,publishedAt:date+'T00:00:00Z',description:'',tags:[]},status:{privacyStatus:'public',embeddable:true},contentDetails:{duration:'PT1H'},statistics:{viewCount:views}});
const noise='UCAm0DrrOiyi8Mk4T9ODIRmw',carter='UCAXMTH-2JBq2C96-WKlgdmw',analog='UC8TZwtZ17WKFJSmwTZQpBTA';
test('priority uses verified channel identity, not a copied name; preserve filters',()=>{
 const n=verifiedYouTubeMix(clip(noise,'Noise Complaints','Noise Complaints #12'),'2026-12-07','2026-12-06');
 assert.ok(n);assert.equal(n.mixStyle,'curated');assert.equal(mixCuratorPriority(n),6);
 assert.equal(mixCuratorPriority({...n,sourceId:'youtube-mix-UC'+'B'.repeat(22)}),0);
 assert.equal(verifiedYouTubeMix(clip(noise,'Noise Complaints','Noise Complaints jazz DJ set'),'2026-12-07','2026-12-06'),undefined);
 assert.equal(verifiedYouTubeMix(clip(noise,'Noise Complaints','Noise Complaints #12','abcdefghijk','19999'),'2026-12-07','2026-12-06'),undefined);
 const a=verifiedYouTubeMix(clip(analog,'My Analog Journal','Soul vinyl mix'),'2026-12-07','2026-12-06');assert.ok(a);assert.equal(mixCuratorPriority(a),6);
 const work=editorialWorkScore(n,{styles:[{tag:'soul',score:85}],now});assert.equal(work.artistFit,0);assert.equal(work.styleMatch,0);assert.equal(work.discovery,0);
});
test('documented formats receive equal credit regardless of curator name',()=>{
 const n=verifiedYouTubeMix(clip(noise,'Noise Complaints','Noise Complaints #12'),'2026-12-07','2026-12-06');
 const c=verifiedYouTubeMix(clip(carter,'Club Carter Radio','Club Carter Radio #21','abcdefghij2'),'2026-12-07','2026-12-06');
 const a=verifiedYouTubeMix(clip(analog,'My Analog Journal','Soul vinyl mix','abcdefghij3'),'2026-12-07','2026-12-06');
 assert.ok(n&&c&&a);assert.deepEqual(new Set(diverseYouTubeMixPool([a,n,c],3).map(x=>x.creator)),new Set(['Noise Complaints','Club Carter Radio','My Analog Journal']));
 const report=weeklyShortlist({candidates:[a,n,c],profile:emptyTasteProfile(),earlier:[],catalog:[],startsOn:'2026-12-07',now,weightedWeight:1,weightedProfile:{artists:[],known_artist_names:[],excluded_artists:[],style_preferences:[{tag:'soul',score:85}]}});
 assert.equal(report.rankings.find(x=>x.item.id===n.id)?.curatorPriority,6);
 assert.equal(report.rankings.find(x=>x.item.id===c.id)?.curatorPriority,6);
 const newSelector=verifiedYouTubeMix(clip('UC'+'B'.repeat(22),'New independent selector','Soul vinyl set','abcdefghij4','120000'),'2026-12-07','2026-12-06');
 assert.ok(newSelector);assert.equal(mixCuratorPriority(newSelector),6);
 assert.equal(report.selected.mixes.length,3);
});

test('a verified mixed episode is not collapsed to its first classified genre',()=>{
 const carter=item('Club Carter Radio #46 | vintage soul, mellow funk and indie pop','soul',['soul','funk','indie pop']);
 const profile=mixGenreProfile(carter);
 assert.equal(mixUniverse(carter),'eclectic');
 assert.deepEqual(Object.keys(profile.weights).sort(),['alternative','funk-house','soul-rnb']);
 assert.ok(Math.abs(profile.weights.alternative-1/3)<1e-8);
 assert.equal(mixDiversityBonus(carter,[item('Late Night R&B','rnb')]),-1.33);
 assert.equal(mixDiversityBonus(item('Soul selection','soul'),[item('Late Night R&B','rnb')]),-18);
});
test('eclectic profiles compare their actual genre overlap, not their shared summary',()=>{
 const a=item('Indie pop and folk','pop'),b=item('Hip hop and reggae','rap');
 assert.equal(mixUniverse(a),'eclectic');assert.equal(mixUniverse(b),'eclectic');
 assert.equal(mixDiversityBonus(b,[a]),14);
 assert.equal(mixDiversityBonus(a,[a]),-18);
 assert.equal(mixDiversityBonus(item('Funk and house','funk'),[a]),0);
 assert.equal(mixDiversityBonus(item('A handpicked selection','curated'),[a]),0);
});
test('style evidence is deduplicated and sparse artist metadata cannot define a mix',()=>{
 const x=item('A selection','curated');
 assert.deepEqual(mixGenreProfile(x,[['soul'],[],[],[],[],[],[],[],[],[]]).weights,{});
 const a=mixGenreProfile(x,[['soul'],['indie pop'],['folk'],[]]);
 assert.equal(a.evidence,'artists');assert.equal(a.documentedArtists,3);
 assert.equal(Object.keys(a.weights).length,3);
 assert.deepEqual(mixGenreProfile(item('City pop','global')).weights,{global:1});
 assert.deepEqual(mixGenreProfile(item('Hip hop & Salsa','rap')).weights,{'hip-hop':.5,global:.5});
 assert.equal(mixUniverse(x,[['indie rock'],['dream pop'],['hip hop']]),'alternative');
 assert.ok(mixGenreProfile(x,[['indie rock'],['dream pop'],['hip hop']]).weights['hip-hop']>0);
 assert.deepEqual(mixGenreProfile(item('Indie folk','folk')).weights,{folk:1});
 assert.deepEqual(mixGenreProfile(item('Soulful house','light-house')).weights,{'funk-house':1});
 const y={...item('Radio #1','soul',['soul','soul','soul','funk']),styleEvidence:{tags:['soul','indie pop','soul']}};
 assert.deepEqual(mixGenreProfile(y).weights,{'soul-rnb':.5,alternative:.5});
});

test('weekly rotation penalizes repeated mood R&B across different curators, not all R&B',()=>{
 const old={...item('Soft Girl R&B Mix Vol. 2','rnb'),creator:'A'};
 const next={...item('Late Night R&B Playlist Vol. 12','rnb'),creator:'B'};
 const editorial={...item('In Focus: A Soul Artist','soul'),creator:'C'};
 const history=[{startsOn:'2026-11-30',mixes:[old]},{startsOn:'2026-12-07',mixes:[old]}];
 assert.equal(mixFormatFamily(next),'mood-rnb');
 assert.equal(mixHistoryPenalty(next,history,'2026-12-14'),20);
 assert.equal(mixHistoryPenalty(editorial,history,'2026-12-14'),0);
 assert.equal(mixHistoryPenalty(next,history,'2027-01-11'),0);
});
test('positive diversity needs affinity, while similar genre overlap still counts',()=>{
 const first=item('Late Night R&B','rnb'),folk=item('Occitan Folk Revival','folk');
 assert.equal(mixSelectionDiversity({item:folk,editorialWork:{styleMatch:.40,artistFit:0}},[first]),0);
 assert.ok(mixSelectionDiversity({item:folk,editorialWork:{styleMatch:.57,artistFit:0}},[first])<4);
 assert.equal(mixSelectionDiversity({item:folk,editorialWork:{styleMatch:.8,artistFit:.4}},[first]),8.4);
 assert.equal(mixSelectionDiversity({item:first,editorialWork:{styleMatch:.9,artistFit:.4}},[first]),-18);
});
test('old cached reference does not gain a perfect score simply from missing editorial evidence',()=>{
 const n=verifiedYouTubeMix(clip(noise,'Noise Complaints','Noise Complaints #12'),'2026-12-07','2026-12-06');
 const {editorialEvidence,curatorEditorialProfile,...cached}=n;
 assert.equal(mixEditorialFit(cached),mixEditorialFit(n));
 assert.ok(mixEditorialFit(cached)<1);
});
