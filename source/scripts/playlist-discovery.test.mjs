import test from 'node:test';
import assert from 'node:assert/strict';
import {archivePageLinks,publisherPlaylistLinks,publisherPageCandidates,verifiedPlaylistArtists,playlistWorkScore,diversifyPlaylistRows,excludedPlaylistCurator,artistPlaylistEligibility} from './playlist-discovery.mjs';
import {makeWeightedAffinity,weightedAffinity} from './weighted-affinity.mjs';
const date=new Date('2026-12-01T10:00:00Z'),page='https://pitchfork.com/story/test-pitchfork-selects-playlist/';
const id='abcdefghijklmnopqrstuv',url='https://open.spotify.com/playlist/'+id;
const source={playlistTrackFormat:'pitchfork'};
const list=['Erika de Casier','D’Angelo','Sampha','FKA twigs','Kelela'].map(a=>'<p>'+a+': “Title”</p>').join('');
const html='<meta property="article:published_time" content="2026-11-30T09:00:00Z"><article><a href="'+url+'">Playlist</a><h2>Pitchfork Selects: November 30, 2026</h2>'+list+'</article><footer><a href="https://open.spotify.com/playlist/2222222222222222222222">Other</a></footer>';
test('archive follows only bounded same-origin editorial paths',()=>{
 const links=archivePageLinks('<a href="/story/a-pitchfork-selects-playlist/">A</a><a href="https://other.example/story/x-pitchfork-selects-playlist/">B</a><a href="/story/jazz-pitchfork-selects-playlist/">C</a><a href="/story/b-pitchfork-selects-playlist/">D</a>',page,'^/story/.*pitchfork-selects-playlist/?$',1);
 assert.deepEqual(links,['https://pitchfork.com/story/a-pitchfork-selects-playlist/']);
});
test('publisher links canonicalize embeds, reject tracks and unrelated hosts',()=>{
 assert.deepEqual(publisherPlaylistLinks('<iframe src="https://play.spotify.com/playlist/'+id+'"></iframe><a href="https://open.spotify.com/embed/playlist/'+id+'?x=1">same</a><a href="https://open.spotify.com/track/'+id+'">track</a><a href="https://evil.example/playlist/'+id+'">bad</a>'),[url]);
});
test('explicit recent artist rows stay associated with a unique playlist',()=>{
 const [item]=publisherPageCandidates(html,page,source,date);
 assert.equal(item.url,url);
 assert.equal(item.playlistTracklist.tracks.length,5);
 assert.equal(verifiedPlaylistArtists({...item,verificationStatus:'source-verified'},date).length,5);
 assert.equal(verifiedPlaylistArtists({...item,verificationStatus:'source-verified',url:'https://open.spotify.com/playlist/2222222222222222222222'},date).length,0);
 assert.equal(verifiedPlaylistArtists({...item,verificationStatus:'source-verified'},new Date('2026-12-10')).length,0);
 assert.equal(publisherPageCandidates(html.replace('</article>','<iframe src="https://open.spotify.com/playlist/2222222222222222222222"></iframe></article>'),page,source,date).length,0);
});
test('older article gives provenance but not current track evidence',()=>{
 const [item]=publisherPageCandidates(html.replace('2026-11-30T09','2025-11-30T09'),page,source,date);
 assert.equal(item.playlistTracklist,null);
});
test('verified matching tracks beat link-only curation, jazz is excluded',()=>{
 const [candidate]=publisherPageCandidates(html,page,source,date);
 const item={...candidate,verificationStatus:'source-verified',creator:'Pitchfork'};
 const index=makeWeightedAffinity({artists:[{artist:'Erika de Casier',score:100},{artist:'Kelela',score:90},{artist:'Sampha',score:80}],known_artist_names:['Erika de Casier','Kelela','Sampha']});
 const affinity=weightedAffinity(verifiedPlaylistArtists(item,date),index,new Map(),{tracklist:true});
 const options={styles:[{tag:'alternative r&b',score:100}],affinity,index,metadata:new Map(),now:date};
 const score=playlistWorkScore(item,options),fallback=playlistWorkScore({...item,playlistTracklist:null},options);
 assert.ok(score.points>fallback.points);
 assert.equal(score.tasteSupported,true);
 assert.equal(playlistWorkScore({...item,title:'Smooth jazz'},options).jazz,true);
});

test('legacy Spotify links are canonicalized and thematic selection beats generic catalog',()=>{
 assert.deepEqual(publisherPlaylistLinks('<a href="https://open.spotify.com/user/thefader/playlist/'+id+'">listen</a>'),[url]);
 const [base]=publisherPageCandidates(html,page,source,date);
 const item={...base,verificationStatus:'source-verified',creator:'Generic curator',title:'New Indie & Alternative',playlistEditorialKind:'music-discovery'};
 const index=makeWeightedAffinity({artists:[{artist:'Erika de Casier',score:100},{artist:'Kelela',score:90},{artist:'Sampha',score:80}],known_artist_names:['Erika de Casier','Kelela','Sampha']});
 const affinity=weightedAffinity(verifiedPlaylistArtists(item,date),index,new Map(),{tracklist:true});
 const options={styles:[{tag:'soul',score:100}],affinity,index,metadata:new Map(),now:date};
 const theme={...item,title:'Eccentric Street Soul',creator:'Numero Group',playlistEditorialKind:'historical-theme',playlistTracklist:null,tags:['soul']};
 const portrait={...theme,creator:'flesh',title:'ovni x flesh.',playlistEditorialKind:'personal-portrait',tags:[]};
 const g=playlistWorkScore(item,options),h=playlistWorkScore(theme,options),p=playlistWorkScore(portrait,options);
 assert.ok(h.points>g.points);
 assert.equal(p.exploratory,true);assert.equal(p.tasteSupported,false);
 const rows=[{item,playlistWork:g},{item:{...item,id:'generic-2'},playlistWork:g},{item:theme,playlistWork:h},{item:portrait,playlistWork:p}];
 assert.equal(diversifyPlaylistRows(rows).length,3);
 assert.equal(diversifyPlaylistRows(rows)[0].item.creator,'Numero Group');
 assert.equal(diversifyPlaylistRows(rows,{recentCurators:['Numero Group']})[0].item.creator,'flesh');
});

test('exclude Indiemono including cached entries and retain musical portraits of places',()=>{
 assert.equal(excludedPlaylistCurator({creator:'Indiemono'}),true);
 assert.equal(excludedPlaylistCurator({sourceUrl:'https://indiemono.com/playlist/a/'}),true);
 assert.equal(excludedPlaylistCurator({creator:'flesh'}),false);
 const page='https://www.fleshplaylists.com/lintimite-musicale-du-cafe-ovni/';
 const [place]=publisherPageCandidates(html,page,{playlistEditorialKind:'personal-portrait'},date);
 assert.equal(place.playlistEditorialKind,'place-portrait');
 const item={...place,creator:'flesh',verificationStatus:'source-verified',title:'ovni x flesh.'};
 const work=playlistWorkScore(item,{now:date});
 assert.equal(work.exploratory,true);
 const other={...item,id:'other',playlistEditorialKind:'personal-portrait'};
 const blocked={...item,id:'blocked',creator:'Indiemono'};
 assert.equal(diversifyPlaylistRows([{item:other,playlistWork:work},{item,playlistWork:work},{item:blocked,playlistWork:{points:100}}])[0].item.playlistEditorialKind,'place-portrait');
 assert.equal(diversifyPlaylistRows([{item:blocked,playlistWork:{points:100}}]).length,0);
});

test('artist playlists require a familiar selector, not merely a matching genre or incidental score',()=>{
 const index=makeWeightedAffinity({artists:[{artist:'Solange',score:50},{artist:'Qendresa',score:90},{artist:'Unfamiliar',score:7},{artist:'Blocked',score:90}],excluded_artists:['Blocked']});
 const artist=creator=>({creator,playlistEditorialKind:'artist-selection',tags:['soul']});
 assert.equal(artistPlaylistEligibility(artist('Solange'),index),true);
 assert.equal(artistPlaylistEligibility(artist('Qendresa'),index),false);
 assert.equal(artistPlaylistEligibility(artist('Unfamiliar'),index),false);
 assert.equal(artistPlaylistEligibility(artist('Unknown'),index),false);
 assert.equal(artistPlaylistEligibility(artist('Manual favourite'),index,['Manual favourite']),true);
 assert.equal(artistPlaylistEligibility(artist('Blocked'),index,['Blocked']),false);
 assert.equal(artistPlaylistEligibility({...artist('Qendresa'),creator:'Crack Magazine',sourceId:'crack-selections',title:'Selections: Qendresa'},index),false);
 assert.equal(artistPlaylistEligibility({...artist('Solange'),creator:'Crack Magazine',sourceId:'crack-selections',title:'Selections: Solange'},index),true);
 assert.equal(artistPlaylistEligibility({creator:'Joe Kay / Soulection',playlistEditorialKind:'collective-selection'},index),true);
 assert.equal(artistPlaylistEligibility({creator:'flesh',playlistEditorialKind:'place-portrait'},index),true);
});

test('editorial examples do not give named playlists a ranking advantage',()=>{
 const item={creator:'Solange',sourceId:'solange-selects-direct',verificationStatus:'source-verified',playlistEditorial:true,playlistEditorialKind:'artist-selection',title:'Solange Selects',tags:['alternative r&b']};
 const other={...item,creator:'Another Artist',sourceId:'other-editorial',title:'Another Artist Selects'};
 const index=makeWeightedAffinity({artists:[],known_artist_names:[],excluded_artists:[]});
 assert.equal(artistPlaylistEligibility(item,index),false);
 assert.equal(artistPlaylistEligibility(item,index,['Solange']),true);
 assert.equal(playlistWorkScore(item).points,playlistWorkScore(other).points);
 assert.equal(playlistWorkScore({...item,creator:'Numero Group',sourceId:'numero-stream',playlistEditorialKind:'historical-theme'}).points,playlistWorkScore({...other,playlistEditorialKind:'historical-theme'}).points);
});
test('explicit immutable snapshot retains dated evidence; ambiguous links never get attributed tracks',()=>{
 const old=html.replace('2026-11-30T09','2025-11-30T09');
 const fixed={...source,playlistExactId:id,playlistImmutable:true};
 const [item]=publisherPageCandidates(old,page,fixed,date);
 assert.equal(item.playlistTracklist.immutable,true);assert.equal(verifiedPlaylistArtists({...item,verificationStatus:'source-verified'},date).length,5);
 const [specific]=publisherPageCandidates(html.replace('</article>','<iframe src="https://open.spotify.com/playlist/2222222222222222222222"></iframe></article>'),page,fixed,date);
 assert.equal(specific.url,url);assert.equal(specific.playlistTracklist,null);
});
