import test from 'node:test';
import assert from 'node:assert/strict';
import { publishedRecords, randomOther, recordSpinFrames } from '../app/discovery-play.mjs';
const a = {id:'a', format:'Album', url:'https://example.com/a'};
const b = {id:'b', format:'Album', url:'https://example.com/b'};
test('crate only contains deduplicated albums from published weeks, newest snapshot first', () => {
  const rows = publishedRecords([
    {startsOn:'2026-11-30',number:'003',albums:[a,b]},
    {startsOn:'2026-12-07',number:'004',albums:[{...a,title:'new'}, {id:'not-album',format:'Track',url:'x'}]},
    {startsOn:'2026-12-14',number:'005',albums:[{...b,id:'future'}]},
  ],'2026-12-07');
  assert.deepEqual(rows.map(row=>row.item.id),['a','b']);
  assert.equal(rows[0].number,'004');
  assert.equal(rows[0].item.title,'new');
  assert.deepEqual(publishedRecords([], '2026-12-07'), []);
});
test('roulette excludes current station or record, handles empty and singleton', () => {
  const pool = [{name:'FIP'},{name:'NTS'},{name:'Nova'}];
  assert.equal(randomOther(pool,'FIP','name',()=>0).name,'NTS');
  assert.equal(randomOther(pool,'FIP','name',()=>0.999).name,'Nova');
  assert.equal(randomOther([pool[0]],'FIP','name'),pool[0]);
  assert.equal(randomOther([],'FIP','name'),undefined);
});

test('record draw visibly cycles through valid records and ends on the preselected result', () => {
  const frames = recordSpinFrames(12, 0, 7);
  assert.equal(frames.at(-1).index, 7);
  assert.ok(new Set(frames.map(f=>f.index)).size > 3);
  assert.ok(frames.at(-1).delay > frames[1].delay);
  assert.ok(frames.every(f=>f.index>=0&&f.index<12));
  assert.deepEqual(recordSpinFrames(1,0,0),[]);
});
