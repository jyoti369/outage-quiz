// Run: node test.mjs
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html = readFileSync(new URL('./game.html', import.meta.url), 'utf8');
const src = html.match(/<script id="logic">([\s\S]*?)<\/script>/)[1];
assert.ok(!/\b(document|window|location)\./.test(src), 'logic script has no DOM access');
const G = {};
vm.runInNewContext(src + '\nObject.assign(G,{QUESTIONS,fmtDate,shuffle,choices,verdict,shareText,shareUrl});', { G });
const { QUESTIONS, fmtDate, shuffle, choices, verdict, shareText, shareUrl } = G;
const plain = x => JSON.parse(JSON.stringify(x)); // vm objects have another realm's prototypes
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const BANNED = /\b(delve|leverage|utilize|robust|comprehensive|seamless|crucial|pivotal|landscape|game-changer|unlock)\b/i;
const strings = q => [q.date, q.service, q.saw, q.right, ...q.wrong, q.why, ...q.src.flat()];

t('10 questions, in date order, all in 2026', () => {
  assert.equal(QUESTIONS.length, 10);
  for (const q of QUESTIONS) assert.match(q.date, /^2026-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, q.date);
  for (const q of QUESTIONS) assert.equal(new Date(q.date + 'T00:00:00Z').toISOString().slice(0, 10), q.date, 'real calendar date ' + q.date);
  const ds = plain(QUESTIONS.map(q => q.date)); assert.deepEqual(ds, [...ds].sort());
});
t('every question: exactly 3 unique choices, one correct', () => {
  for (const q of QUESTIONS) {
    assert.equal(q.wrong.length, 2, q.service);
    const all = [q.right, ...q.wrong].map(s => s.trim().toLowerCase());
    assert.ok(all.every(Boolean), q.service + ': empty choice');
    assert.equal(new Set(all).size, 3, q.service + ': duplicate choice');
    const c = plain(choices(q));
    assert.equal(c.length, 3); assert.equal(c.filter(x => x.ok).length, 1); assert.equal(c.find(x => x.ok).text, q.right);
  }
});
t('every question: https source, why under 140 chars, what people saw', () => {
  for (const q of QUESTIONS) {
    assert.ok(q.src.length >= 1, q.service);
    for (const [name, u] of q.src) { assert.ok(name.trim()); assert.equal(new URL(u).protocol, 'https:', u); }
    assert.ok(q.why.length > 20 && q.why.length < 140, `${q.service}: why is ${q.why.length} chars`);
    assert.ok(q.saw.length > 20 && q.service.trim(), q.service);
  }
});
t('copy rules on every string: no banned words, no dashes, lowercase', () => {
  const all = QUESTIONS.flatMap(strings).concat([0, 3, 4, 6, 7, 9, 10].map(s => verdict(s, 10)), shareText(7, 10));
  for (const s of all) {
    assert.ok(!/[\u2013\u2014]/.test(s), 'en/em dash: ' + s);
    assert.ok(!BANNED.test(s), 'banned word: ' + s);
    assert.ok(!/\b(ai|bot|bots|automation|claude)\b/i.test(s), 'mentions ai/bots: ' + s);
  }
  for (const q of QUESTIONS) for (const s of [q.service, q.saw, q.right, ...q.wrong, q.why]) assert.equal(s, s.toLowerCase(), 'lowercase: ' + s);
});
t('shuffle: same items, every order shows up, seeded rnd is respected', () => {
  const seen = new Set();
  for (let i = 0; i < 600; i++) { const s = plain(shuffle([1, 2, 3])); assert.deepEqual([...s].sort(), [1, 2, 3]); seen.add(s.join('')); }
  assert.equal(seen.size, 6, 'all 6 orders of 3');
  assert.deepEqual(plain(shuffle([1, 2, 3], () => 0)), [2, 3, 1]);
  assert.deepEqual(plain(shuffle([1, 2, 3], () => 0.999)), [1, 2, 3]);
  const a = [1, 2, 3]; shuffle(a); assert.deepEqual(a, [1, 2, 3], 'input not mutated');
  // the right answer lands in each slot about a third of the time
  const slot = [0, 0, 0]; for (let i = 0; i < 3000; i++) slot[plain(choices(QUESTIONS[0])).findIndex(x => x.ok)]++;
  assert.ok(slot.every(c => c > 800), 'right answer spread: ' + slot);
});
t('verdict bands', () => {
  assert.equal(verdict(10, 10), 'you could run on-call for these people.');
  for (const s of [7, 8, 9]) assert.equal(verdict(s, 10), 'you read postmortems for fun. same.');
  for (const s of [4, 5, 6]) assert.equal(verdict(s, 10), 'middle of the pack. go read the postmortems you missed.');
  for (const s of [0, 1, 2, 3]) assert.ok(verdict(s, 10).startsWith('rough one.'));
  assert.ok(verdict(0, 0).startsWith('rough one.'), 'n = 0 does not divide by zero');
});
t('share text and x intent url', () => {
  assert.equal(shareText(7, 10), 'i got 7/10 on the 2026 outage quiz');
  const u = new URL(shareUrl(7, 10, 'https://jyoti369.github.io/outage-quiz/'));
  assert.equal(u.origin + u.pathname, 'https://x.com/intent/post');
  assert.equal(u.searchParams.get('text'), 'i got 7/10 on the 2026 outage quiz https://jyoti369.github.io/outage-quiz/');
  assert.ok(shareUrl(7, 10, 'https://x/').includes('text=i%20got%207%2F10%20on%20the%202026%20outage%20quiz%20https'));
});
t('dates print plain', () => {
  assert.equal(fmtDate('2026-01-08'), '8 jan 2026'); assert.equal(fmtDate('2026-12-13'), '13 dec 2026');
  for (const q of QUESTIONS) assert.ok(!/NaN|undefined/.test(fmtDate(q.date)));
});
t('copy rules on the shipped files', () => {
  for (const f of ['game.html', 'README.md', 'test.mjs', 'qa.mjs', 'build.sh']) {
    const s = readFileSync(new URL('./' + f, import.meta.url), 'utf8');
    assert.ok(!/[\u2013\u2014]/.test(s), f + ': no en/em dashes');
    assert.ok(!/\/Users\/|[\w.+-]+@[\w-]+\.(com|in|org)/i.test(s), f + ': no local path or email');
  }
  assert.ok(html.includes('https://github.com/jyoti369/outage-quiz') && html.includes('https://x.com/debojyoti_0_o'));
  assert.ok(html.includes('jyoti369-outage-quiz/plays') && html.includes('/github\\.io$/.test(location.hostname) && !navigator.webdriver'));
});
console.log(`all ${n} test groups passed`);
if (existsSync(new URL('./local-checks.mjs', import.meta.url))) await import('./local-checks.mjs');
