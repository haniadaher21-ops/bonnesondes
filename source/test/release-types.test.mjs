import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyRelease,hasNewMusic,labelCompanionRelease} from '../scripts/release-types.mjs';
import {bandcampAlbum} from '../scripts/bandcamp-albums.mjs';
import {verifyAlbums} from '../scripts/weekly-evidence.mjs';

test('EPs qualify without treating singles as albums; expanded editions require new music',()=>{
  assert.equal(classifyRelease({title:'Example EP',type:'EPRelease',trackCount:3}),'ep');
  assert.equal(classifyRelease({title:'Example',type:'SingleRelease',trackCount:3}),undefined);
  assert.equal(classifyRelease({title:'Example (Deluxe)',description:'Includes three new songs.',trackCount:9}),'expanded');
  assert.equal(classifyRelease({title:'Example (Deluxe)',description:'Includes remastered tracks.',trackCount:9}),undefined);
  assert.equal(classifyRelease({title:'Example (Deluxe)',description:'No new songs.',trackCount:9}),undefined);
  assert.equal(classifyRelease({title:'Example',description:'Originally released in 1990.',trackCount:9}),undefined);
  assert.equal(hasNewMusic('Features previously unreleased tracks.'),true);
});
const url='https://artist.bandcamp.com/album/example';
const page=(title,kind,tracks,about='')=>{
  const date='04 Dec 2026 00:00:00 GMT';
  const tralbum={artist:'Artist',current:{title,about},album_release_date:date};
  const json={'@type':'MusicAlbum','@id':url,name:title,byArtist:{name:'Artist'},datePublished:date,albumReleaseType:kind,numTracks:tracks};
  return '<div data-tralbum="'+JSON.stringify(tralbum).replaceAll('"','&quot;')+'" >x</div><script type="application/ld+json">'+JSON.stringify(json)+'</script>';
};
test('Bandcamp release pages establish an EP or new-content deluxe edition',()=>{
  assert.equal(bandcampAlbum(page('Example EP','EPRelease',3),url,'Label').releaseKind,'ep');
  assert.equal(bandcampAlbum(page('Example Deluxe','AlbumRelease',9,'Includes previously unreleased songs.'),url,'Label').newMusicProofUrl,url);
  assert.equal(bandcampAlbum(page('Example Deluxe','AlbumRelease',9,'No new songs.'),url,'Label'),undefined);
});
test('official companion proof checks both titles, new material and edition date before Spotify',async()=>{
  const record={title:'First Record / Second Record',baseTitle:'First Record',companionTitle:'Second Record',creator:'Artist',method:'label-companion',label:'Label',releaseDate:'2026-12-04',sourceUrl:'https://www.sonymusic.ca/press_release/example',url:'https://open.spotify.com/album/1234567890123456789012'};
  const html='<p>October 5, 2026 – Artist announces Second Record, due out December 4th, a companion to First Record. Second Record is comprised entirely of new songs.</p>';
  assert.equal(labelCompanionRelease(html,record).releaseKind,'expanded');
  assert.equal(labelCompanionRelease(html.replace('December 4th','December 5th'),record),undefined);
  assert.equal(labelCompanionRelease(html.replace('new songs','old songs'),record),undefined);
  const [row]=await verifyAlbums([record],async u=>u===record.sourceUrl?new Response(html):Response.json({title:record.title,provider_name:'Spotify',iframe_url:'https://open.spotify.com/embed/album/1234567890123456789012'}));
  assert.equal(row.candidate.releaseDate,'2026-12-04');
  assert.equal(row.candidate.releaseKind,'expanded');
  assert.equal(row.candidate.newMusicProofUrl,record.sourceUrl);
});
