import test from 'node:test';
import assert from 'node:assert/strict';
import { publishedRecords, randomOther } from '../app/discovery-play.mjs';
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
