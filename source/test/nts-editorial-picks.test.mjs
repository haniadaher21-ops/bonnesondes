import test from 'node:test';
import assert from 'node:assert/strict';
import {ntsEditorialEpisodeLinks,collectNtsEditorialPicks} from '../scripts/discovery.mjs';

const picks='https://www.nts.live/nts-picks';
const page='<a href="/shows/indie-host/episodes/guest-session">Guest</a>'
  +'<a href="https://www.nts.live/shows/indie-host/episodes/guest-session?from=radio">Tracklist</a>'
  +'<a href="/shows/another-host/episodes/other-mix">Another</a>'
  +'<a href="https://example.com/shows/fake/episodes/fake">Fake</a>'
  +'<a href="//www.nts.live.evil.test/shows/fake/episodes/fake">Fake</a>'
  +'<a href="/shows/indie-host">Show</a>';
test('NTS editorial links are exact same-origin episodes, deduplicated and bounded',()=>{
  assert.deepEqual(ntsEditorialEpisodeLinks(page,picks).map(x=>[x.show,x.alias]),[['indie-host','guest-session'],['another-host','other-mix']]);
  assert.equal(ntsEditorialEpisodeLinks(page,picks,1).length,1);
});
test('NTS picks discover previously unknown shows but require an exact published API episode',async()=>{
  const requested=[];
  const request=async url=>{
    requested.push(url);
    if(url===picks)return new Response(page);
    if(url.endsWith('/shows/indie-host/episodes'))return Response.json({results:[
      {show_alias:'indie-host',episode_alias:'guest-session',name:'Guest listening session',broadcast:'2026-12-01T10:00:00Z',status:'published',genres:['Indie Rock']},
      {show_alias:'indie-host',episode_alias:'unlisted',name:'Unlisted episode',broadcast:'2026-12-02',status:'published'},
      {show_alias:'wrong-host',episode_alias:'guest-session',name:'Wrong show',broadcast:'2026-12-01',status:'published'}]});
    if(url.endsWith('/shows/another-host/episodes'))return Response.json({results:[
      {show_alias:'another-host',episode_alias:'other-mix',name:'Not public yet',broadcast:'2026-12-03',status:'draft'}]});
    throw Error('unexpected request');
  };
  const rows=await collectNtsEditorialPicks({request,feed:picks,source:{}});
  assert.equal(requested.length,3);
  assert.equal(rows.length,1);
  assert.equal(rows[0].url,'https://www.nts.live/shows/indie-host/episodes/guest-session');
  assert.deepEqual(rows[0].tags,['Indie Rock']);
});
