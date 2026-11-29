import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectEdition } from '../editorial/edition.mjs';
import { editionImagePath, nextEditionImageId } from '../editorial/edition-art.mjs';
import legacy from '../editorial/legacy.json' with { type: 'json' };
import editions from '../editorial/editions.json' with { type: 'json' };

const e2=editions.find(e=>e.number==='002');
const e3={number:'003',startsOn:'2026-11-30',publishedAt:'2026-11-29',coverImageId:'nice-day'};

test('early publication changes the homepage illustration on Sunday, not at midnight',()=>{
  const issues=[legacy,e2,e3];
  assert.equal(editionImagePath(selectEdition(issues,new Date('2026-11-28T20:00:00Z')).coverImageId),'/edition-images/disco-night.jpg');
  assert.equal(editionImagePath(selectEdition(issues,new Date('2026-11-29T20:00:00Z')).coverImageId),'/edition-images/nice-day.jpg');
  assert.equal(editionImagePath(selectEdition(issues,new Date('2026-11-30T00:00:00Z')).coverImageId),'/edition-images/nice-day.jpg');
});

test('if an edition is delayed its illustration stays the same until publication',()=>{
  assert.equal(selectEdition([legacy,e2],new Date('2026-12-01T10:00:00Z')).coverImageId,'disco-night');
});

test('regular editions change illustration at Paris midnight only when the new edition becomes active',()=>{
  const scheduled={...e3,publishedAt:undefined};
  const issues=[legacy,e2,scheduled];
  assert.equal(selectEdition(issues,new Date('2026-11-29T22:59:59Z')).coverImageId,'disco-night');
  assert.equal(selectEdition(issues,new Date('2026-11-29T23:00:00Z')).coverImageId,'nice-day');
});

test('each published edition retains its own cover and the next edition receives a different one',()=>{
  const published=[legacy,...editions];
  for(let i=1;i<published.length;i++){
    assert.ok(editionImagePath(published[i].coverImageId));
    assert.notEqual(published[i].coverImageId,published[i-1].coverImageId);
  }
  assert.notEqual(nextEditionImageId(published),published.at(-1).coverImageId);
});

test('homepage and archives render the selected edition cover, not a calendar-based cover',()=>{
  const page=readFileSync(new URL('../app/journal.tsx',import.meta.url),'utf8');
  assert.match(page,/const updateEdition = \(\) => setIssue\(selectEdition\(issues\) \?\? issues\[0\]\)/);
  assert.match(page,/const editionTimer = setInterval\(updateEdition, 1000\)/);
  assert.match(page,/src=\{editionCover\(issue\.coverImageId\)\.src\}/);
  assert.match(page,/editionCover\(archivedIssue\.coverImageId\)\.src/);
  assert.doesNotMatch(page,/weeklyHomeImageId|weeklyArtId/);
});
