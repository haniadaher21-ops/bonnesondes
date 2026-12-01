import test from 'node:test';
import assert from 'node:assert/strict';
import {extractAlbumQuote,enrichAlbumReviews} from './album-review-quotes.mjs';
const item={format:'Album',title:'Night Drive',creator:'Test Artist',editorialSource:'Test Press',editorialUrl:'https://example.com/reviews/night-drive'};
const positive='A gorgeous record with rich melodies and inventive production';
test('exact heading isolates the requested album and keeps a literal short excerpt',()=>{
 const html='<article><h3>Other Artist: Other Album</h3><p>A brilliant album with dazzling arrangements and excellent vocals.</p><h3>Test Artist</h3><a href="https://test.bandcamp.com/album/night-drive">Night Drive</a><p>'+positive+'.</p><h3>Third Artist</h3><p>A magnificent record with sublime production and brilliant melodies.</p></article>';
 const q=extractAlbumQuote(html,item);assert.equal(q,positive);assert.ok(html.includes(q));assert.ok(q.split(/\s+/).length<=18);
});
test('rejects wrong album, missing review and mixed negative or quoted speech',()=>{
 assert.equal(extractAlbumQuote('<article><h3>Test Artist</h3><a>Other Album</a><p>'+positive+'</p></article>',item),undefined);
 assert.equal(extractAlbumQuote('<h1>Album Of The Week: Test Artist Night Drive</h1>',item),undefined);
 assert.equal(extractAlbumQuote('<article><h1>Album Of The Week: Test Artist Night Drive</h1><p>It is not a gorgeous record with beautiful melodies.</p><p>She said “a gorgeous record with excellent songs”.</p></article>',item),undefined);
});
test('single album headline permits an excerpt, failed request leaves link-only fallback',async()=>{
 const html='<article><h1>Album Of The Week: Test Artist Night Drive</h1><p>'+positive+'.</p></article>';
 assert.equal(extractAlbumQuote(html,item),positive);
 const result=await enrichAlbumReviews([{...item}],{fetcher:async()=>{throw Error('blocked')}});
 assert.equal(result[0].editorialQuote,undefined);assert.equal(result[0].editorialUrl,item.editorialUrl);
});
