import test from 'node:test';
import assert from 'node:assert/strict';
import {liveSetlist,liveMusicalDetails,publicLiveDetails} from './live-musical-details.mjs';
test('official setlist supports plain titles, numbers, timestamps and stops before credits',()=>{
 const description='A live concert.\n\nSET LIST\n"Song A"\n2. Song B\n05:10 Song C\n\nMUSICIANS\nPerson: vocals\n';
 assert.deepEqual(liveSetlist(description,'Example Band','Example Band: Tiny Desk Concert'),['Song A','Song B','Song C'].map(title=>({artist:'Example Band',title})));
});
test('single-song title formats do not fabricate songs from generic full concerts',()=>{
 assert.deepEqual(liveSetlist('','Remi Wolf','Remi Wolf - Covered in Mud in the Live Lounge'),[{artist:'Remi Wolf',title:'Covered in Mud'}]);
 assert.deepEqual(liveSetlist('','Example Band','Example Band - Full Performance (Live on KEXP)'),[]);
 assert.deepEqual(liveSetlist('00:00 Intro\n00:20 Credits\n02:00 Song A\n03:00 Song B\n04:00 Song C','Example Band','Example Band: Tiny Desk Concert'),[]);
});
test('only specific musical facts in performance context are extracted',()=>{
 const result=liveMusicalDetails('The live set uses six-part harmonies. Last year the concert featured a string quartet. Subscribe for our acoustic version.','Example Band','Example Band: Tiny Desk Concert',['soul','unknown']);
 assert.deepEqual(result.highlights,['Harmonies vocales à six voix']);
 assert.deepEqual(result.genres,['soul']);
});
test('only official video-matched performance evidence can enter the public edition',()=>{
 const id='abcdefghijk',url='https://www.youtube.com/watch?v='+id;
 const details={sourceUrl:url,tracks:[{artist:'Example Band',title:'Song A'}],genres:['soul'],highlights:['Harmonies vocales à six voix','Private score 80']};
 const item={format:'Live session',verificationStatus:'performance-verified',officialVideo:true,url,embed:{id},liveDetails:details};
 assert.deepEqual(publicLiveDetails(item),{listeningTracks:details.tracks,tracklistUrl:url,mixGenres:['soul'],liveHighlights:['Harmonies vocales à six voix']});
 assert.deepEqual(publicLiveDetails({...item,liveDetails:{...details,sourceUrl:'https://www.youtube.com/watch?v=zzzzzzzzzzz'}}),{});
 assert.deepEqual(publicLiveDetails({...item,verificationStatus:'source-verified'}),{});
});
