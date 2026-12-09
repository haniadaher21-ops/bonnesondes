import test from 'node:test';
import assert from 'node:assert/strict';
import {editorialWorkScore,mixEditorialFit} from './editorial-work-score.mjs';
import {diverseYouTubeMixPool} from './youtube-mixes.mjs';

const now=new Date('2026-12-09T12:00:00Z');
const styles=[{tag:'indie pop',score:85},{tag:'alternative r&b',score:90}];
const carterId='UCAXMTH-2JBq2C96-WKlgdmw';
const noiseId='UCAm0DrrOiyi8Mk4T9ODIRmw';
function mix({id='youtube-fixture1',channel=carterId,creator='Club Carter Radio',...rest}={}){
  return {id,creator,format:'Radio show',mixKind:'curated-mix',
    title:'An afternoon of selected records',date:'2026-11-01',
    sourceId:'youtube-mix-'+channel,sourceUrl:'https://www.youtube.com/channel/'+channel,
    source:'YouTube · '+creator,url:'https://www.youtube.com/watch?v=fixture1234',
    embed:{provider:'youtube',id:'fixture1234'},audienceVerified:true,viewCount:150000,
    verificationStatus:'source-verified',curatorFormatVerified:true,mixStyle:'curated',
    ...rest};
}
test('verified editorial affinity is separate from unknown musical affinity',()=>{
  const item=mix();
  const score=editorialWorkScore(item,{styles,now});
  assert.equal(score.editorialFit,.65);
  assert.equal(score.styleMatch,0);
  assert.equal(score.artistFit,0);
  assert.equal(score.tasteSupported,true);
  assert.equal(score.editorialUncertaintyAllowance,0);
  assert.ok(score.points>20 && score.points<40);
});
test('unknown channel cannot obtain the explicit curator preference by copying a name',()=>{
  const item=mix({channel:'UC'+ 'a'.repeat(22),mixStyle:'indie',mixStyleVerified:true});
  assert.ok(mixEditorialFit(item)<.65);
  assert.equal(editorialWorkScore(item,{styles,now}).editorialUncertaintyAllowance,0);
});
test('explicit incompatible episode evidence receives no missing-evidence allowance',()=>{
  const score=editorialWorkScore(mix({mixStyle:'folk',mixStyleVerified:true,tags:['folk']}),{styles,now});
  assert.equal(score.styleMatch,0);
  assert.equal(score.editorialUncertaintyAllowance,0);
});
test('editorial score cannot reward an excluded or unverified mix',()=>{
  assert.equal(mixEditorialFit(mix({title:'Jazz session'})),0);
  assert.equal(mixEditorialFit(mix({title:'Techno club DJ set'})),0);
  assert.equal(mixEditorialFit(mix({verificationStatus:'unverified'})),0);
  assert.equal(mixEditorialFit(mix({viewCount:500})),0);
});
test('official thematic radio with a verified tracklist can qualify for exploration',()=>{
  const item={id:'fip-fixture',format:'Radio show',mixKind:'editorial-mixtape',sourceId:'fip-tape',
    source:'FIP · Fip Tape',title:'La mixtape de Test',date:'2026-09-10',
    url:'https://www.radiofrance.fr/fip/podcasts/fip-tape/la-mixtape-de-test-123',
    verificationStatus:'source-verified'};
  const score=editorialWorkScore(item,{styles,now,tracklistVerified:true});
  assert.equal(score.editorialFit,.95);
  assert.equal(score.tasteSupported,true);
  assert.equal(score.styleMatch,0);
  assert.ok(score.freshness>0);
  assert.equal(editorialWorkScore(item,{styles,now}).tasteSupported,false);
});
test('sparse verified genres are discounted rather than treating unknown artists as incompatible',()=>{
  const credits=Array.from({length:12},(_,i)=>'artist '+i);
  const metadata=new Map(credits.slice(0,3).map(name=>[name,{status:'verified',tags:['indie pop']}]));
  const score=editorialWorkScore(mix(),{styles,now,credits,metadata,tracklistVerified:true});
  assert.ok(score.styleMatch>.33 && score.styleMatch<.85);
  assert.equal(score.documentedCredits,3);
  assert.equal(score.totalCredits,12);
});
test('pool retains a second qualified episode per verified source before balancing styles',()=>{
  const rows=[
    mix({id:'c1',date:'2026-12-01'}),mix({id:'c2',date:'2026-11-01',tracklist:{status:'available'}}),
    mix({id:'c3',date:'2026-11-15'}),
    mix({id:'n1',channel:noiseId,creator:'Noise Complaints',date:'2026-11-30'}),
    mix({id:'n2',channel:noiseId,creator:'Noise Complaints',date:'2026-11-02'}),
  ];
  assert.deepEqual(diverseYouTubeMixPool(rows,4).map(x=>x.id),['c1','n1','c2','n2']);
});
