import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const journal = readFileSync(new URL('../app/journal.tsx',import.meta.url),'utf8');
const css = readFileSync(new URL('../app/globals.css',import.meta.url),'utf8');
test('radio roulette stays in radio sections and not on the homepage',()=>{
 assert.doesNotMatch(journal,/\{radioRoulette\(\)\}/);
 assert.match(journal,/\{radioRoulette\(page === 'campus'\)\}/);
});
test('on-air indicator preserves square and opts out of reduced motion',()=>{
 assert.match(css,/\.on-air-square\s*\{\s*width:\s*10px;\s*height:\s*10px/);
 assert.match(css,/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.on-air-label > \.on-air-square\s*\{\s*animation: studio-on-air/);
});
