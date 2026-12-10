import {test} from 'node:test';
import assert from 'node:assert/strict';
import {campusEvents,mergeCampusHistory,campusWeeklyRanking} from '../app/campus-history.mjs';
const now=new Date('2026-12-10T12:00:00Z');
const k={program_id:'e24',play_id:1,artist:'Artist',title:'Track',datetime:'2026-12-10T03:30:00-08:00'};
const w={entry_type:'track',id:1,artist_name:'artist',track_title:'track',add_time:'2026-12-10T11:35:00Z'};
test('campus history accepts only broadcaster-confirmed songs and real timestamps',()=>{
 const rows=campusEvents('KCRW Eclectic24',[k,{...k,program_id:'fm'},{...k,datetime:'2026-12-10T15:00:00Z'},{...k,datetime:'2026-12-10T03:30:00'},{...k,title:'Talkset'}],now);
 assert.equal(rows.length,1);assert.equal(rows[0].playedAt,'2026-12-10T11:30:00.000Z');
 assert.equal(campusEvents('WXYC 89.3',{entries:[w,{...w,entry_type:'show_end'}]},now).length,1);
 assert.deepEqual(campusEvents('KALX 90.7',[k],now),[]);
});
test('repeated polling does not inflate spins; distinct broadcasts and stations count',()=>{
 const a=campusEvents('KCRW Eclectic24',[k,{...k,play_id:2,datetime:'2026-12-10T03:40:00-08:00'}],now);
 const b=campusEvents('WXYC 89.3',{entries:[w]},now);
 const merged=mergeCampusHistory(a,[...a,...b],now);
 assert.equal(merged.length,3);
 const rank=campusWeeklyRanking(merged,now);
 assert.equal(rank.length,1);assert.equal(rank[0].plays,3);assert.equal(rank[0].stations.length,2);
});
test('old and future events never enter seven-day rankings',()=>{
 const a=campusEvents('KCRW Eclectic24',[k],now);
 assert.deepEqual(mergeCampusHistory(a,[],new Date('2026-12-18T12:00:00Z')),[]);
 assert.deepEqual(mergeCampusHistory(a,[],new Date('2026-12-10T10:00:00Z')),[]);
});
