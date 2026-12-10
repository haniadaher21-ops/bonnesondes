import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseWkncHtml,parseWfmuHtml,parseWxycJson,parseCampusSnapshot} from '../app/campus-relay.mjs';
const now=new Date('2026-12-10T14:26:00Z');
const html='<table><tbody><tr><td>Dec 10, 2026</td><td>09:24 am</td><td>Liftoff</td><td>trauma ray</td></tr></tbody></table>';
test('WKNC accepts a recent station-local date and rejects stale or malformed rows',()=>{
 assert.deepEqual(parseWkncHtml(html,now),{title:'Liftoff',artist:'trauma ray',kind:'last-confirmed',playedAt:'09:24 am'});
 assert.equal(parseWkncHtml(html.replace('Dec 10','Dec 09'),now),null);
 assert.equal(parseWkncHtml(html,new Date('2026-12-10T16:00:00Z')),null);
});
test('WFMU identifies only a tagged song on the main stream, never another show',()=>{
 const html='<div class="streamtitle">WFMU stream (<a>Schedule</a>)</div><div class="bigline"><span class="KDBFavIcon KDBsong" id="KDBsong-42"><a>favorite</a></span>&quot;Nottingham Town&quot; by karen dalton</div>';
 assert.deepEqual(parseWfmuHtml(html),{title:'Nottingham Town',artist:'karen dalton',kind:'last-confirmed'});
 assert.equal(parseWfmuHtml(html.replace('WFMU stream','Rock stream')),null);
 assert.equal(parseWfmuHtml(html.replace('KDBsong-42','KDBprogram-42')),null);
});
test('WXYC uses the same show and rejects ended shows; snapshots expire',()=>{
 const row={entry_type:'track',show_id:1,add_time:'2026-12-10T14:25:00Z',artist_name:'Artist',track_title:'Song'};
 assert.equal(parseWxycJson({entries:[row]},now)?.title,'Song');
 assert.equal(parseWxycJson({entries:[row,{...row,entry_type:'show_end',add_time:'2026-12-10T14:25:30Z'}]},now),null);
 const snapshot={wfmu:{title:'Song',artist:'Artist',checkedAt:+now}};
 assert.equal(parseCampusSnapshot(snapshot,'wfmu',now)?.artist,'Artist');
 assert.equal(parseCampusSnapshot(snapshot,'wknc',now),null);
 assert.equal(parseCampusSnapshot(snapshot,'wfmu',new Date(+now+91000)),null);
});
