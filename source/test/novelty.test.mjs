import {test} from 'node:test';
import assert from 'node:assert/strict';
import {noveltyIndex,noveltyRejection} from '../editorial/novelty.mjs';
import {readRecommendationHistory} from '../scripts/editorial-files.mjs';
import {weeklyShortlist} from '../scripts/weekly-ranking.mjs';
import {emptyTasteProfile} from '../editorial/taste-profile.mjs';
import {validateEdition} from '../editorial/edition.mjs';
const startsOn='2026-12-07';
const index=noveltyIndex([],readRecommendationHistory(startsOn),startsOn);
test('removed playlists remain historical and Spotify aliases do not escape',()=>{
 const x={format:'Playlist',creator:'Mr Bongo',title:'Mr Bongo Weekly Selections',id:'other',url:'https://open.spotify.com/intl-fr/playlist/64WCJyxoGnhFHdDe6LYwNG?si=another'};
 assert.equal(noveltyRejection(x,index),'Contenu déjà proposé');
 assert.ok(noveltyRejection({...x,title:'Another playlist',url:'https://open.spotify.com/playlist/AAAAAAAAAAAAAAAAAAAAAA'},index));
});
test('recent live artists and alternative uploads are excluded',()=>{
 assert.equal(noveltyRejection({format:'Live session',creator:'Khruangbin',title:'New upload',id:'other',url:'https://youtu.be/DyWhFB9ijzA'},index),'Contenu déjà proposé');
 assert.ok(noveltyRejection({format:'Live session',creator:'Remi Wolf',title:'New song',id:'other',url:'https://www.youtube.com/watch?v=AAAAAAAAAAA'},index));
});
test('mix volumes and recent radio hosts rotate; different FIP subjects remain eligible',()=>{
 assert.ok(noveltyRejection({format:'Radio show',creator:'FALLBACK',title:'SOFT GIRL R&B MIX VOL. 3 | More artists',sourceId:'another-channel',id:'other',url:'https://www.youtube.com/watch?v=BBBBBBBBBBB'},index));
 assert.ok(noveltyRejection({format:'Radio show',title:'Different episode',id:'other',url:'https://www.nts.live/shows/early-bird-show-maria-somerville/episodes/new-episode'},index));
 assert.equal(noveltyRejection({format:'Radio show',title:'La mixtape de Prince',id:'other',url:'https://www.radiofrance.fr/fip/podcasts/fip-tape/la-mixtape-de-prince-12345'},index),undefined);
});
test('rotation expires after four weeks but identical content stays excluded',()=>{
 const old={format:'Live session',creator:'Artist',title:'Old song',id:'old',url:'https://www.youtube.com/watch?v=CCCCCCCCCCC',publishedStartsOn:'2026-11-09'};
 const i=noveltyIndex([],[old],startsOn);
 assert.equal(noveltyRejection({...old,id:'new',title:'Different song',url:'https://www.youtube.com/watch?v=DDDDDDDDDDD'},i),undefined);
 assert.ok(noveltyRejection({...old,id:'different'},i));
});
test('ranking and validation independently reject recent artists',()=>{
 const live={format:'Live session',creator:'Remi Wolf',title:'Another performance',id:'new',source:'BBC',sourceUrl:'https://www.bbc.co.uk/music',url:'https://www.youtube.com/watch?v=EEEEEEEEEEE',date:'2026-12-01',verificationStatus:'performance-verified',reason:'Official performance'};
 const prior={number:'003',startsOn:'2026-11-30',live:[{...live,id:'old',title:'Previous performance',url:'https://www.youtube.com/watch?v=FFFFFFFFFFF'}]};
 const r=weeklyShortlist({candidates:[live],profile:emptyTasteProfile(),earlier:[prior],catalog:[],startsOn,now:new Date('2026-12-07T08:00:00Z')});
 assert.equal(r.rankings.length,0);
 assert.ok(r.rejected.some(x=>/récemment/.test(x.reason)));
 assert.ok(validateEdition({...r.draft,live:[live]},[prior],[]).some(x=>/récemment/.test(x)));
});

test('mix curators rotate across YouTube and NTS for four weeks',()=>{
 const first={format:'Radio show',creator:'Aloha Got Soul',title:'Selection A',url:'https://www.youtube.com/watch?v=XXXXXXXXXXX',sourceId:'youtube-mix-UC'+'X'.repeat(22),publishedStartsOn:'2026-12-07'};
 const other={format:'Radio show',title:'Selection B',url:'https://www.nts.live/shows/aloha-got-soul/episodes/selection-b'};
 assert.match(noveltyRejection(other,noveltyIndex([],[first],'2026-12-14')),/récemment/);
 assert.equal(noveltyRejection(other,noveltyIndex([],[first],'2027-01-04')),undefined);
});

test('new playlist policy softens curator rotation only, retaining historical exact deduplication',()=>{
 const old={format:'Playlist',creator:'Numero Group',title:'Old selection',id:'old-playlist',source:'Numero Group',sourceUrl:'https://numerogroup.com/blogs/stream/old',url:'https://open.spotify.com/playlist/AAAAAAAAAAAAAAAAAAAAAA',verificationStatus:'source-verified',reason:'Editorial selection'};
 const fresh={...old,id:'new-playlist',title:'Different selection',url:'https://open.spotify.com/playlist/BBBBBBBBBBBBBBBBBBBBBB'};
 const earlier=[{number:'004',startsOn:'2026-12-07',playlists:[old]}];
 const index=noveltyIndex(earlier,[],'2026-12-14');
 assert.ok(noveltyRejection(fresh,index));
 assert.equal(noveltyRejection(fresh,index,{softPlaylistRotation:true}),undefined);
 assert.equal(noveltyRejection(old,index,{softPlaylistRotation:true}),'Contenu déjà proposé');
 assert.deepEqual(index.recentPlaylistCurators[0],['Numero Group']);
 const r=weeklyShortlist({candidates:[old,fresh],profile:emptyTasteProfile(),earlier,catalog:[],startsOn:'2026-12-14',now:new Date('2026-12-08T12:00:00Z')});
 assert.equal(r.draft.noveltyPolicy,'no-repeat-v2-soft-playlist');
 assert.equal(r.selected.playlists[0].item.id,fresh.id);
 assert.ok(r.rejected.some(x=>x.id===old.id&&/Déjà|déjà/.test(x.reason)));
 assert.ok(!validateEdition(r.draft,earlier,[]).some(x=>/récemment.*new-playlist/.test(x)));
 assert.ok(validateEdition({...r.draft,noveltyPolicy:'no-repeat-v1'},earlier,[]).some(x=>/récemment.*new-playlist/.test(x)));
});
