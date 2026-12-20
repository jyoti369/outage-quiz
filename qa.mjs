// Browser QA, headless. Serve dist/ first and set URL=... (default http://localhost:8772/). Run: PW=<playwright path> node qa.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:8772/'; mkdirSync('qa-shots', { recursive: true });
const errors = []; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();

async function open(opts, tag, path = '') {
  const ctx = await b.newContext(opts); const p = await ctx.newPage();
  p.on('console', m => m.type() === 'error' && errors.push(tag + ': ' + m.text()));
  p.on('pageerror', e => errors.push(tag + ': ' + e.message));
  p.on('request', r => { if (r.url().includes('abacus')) errors.push(tag + ': bot hit the counter ' + r.url()); });
  await p.goto(URL + path); await p.waitForTimeout(150);
  return { ctx, p };
}
const noHScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const bad = p => p.evaluate(() => /NaN|Infinity|undefined|null/.test(document.body.innerText));
const smallTargets = p => p.evaluate(() => [...document.querySelectorAll('button, .btn')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.id || e.textContent));
const Q = p => p.evaluate(() => QUESTIONS);
const choiceTexts = p => p.$$eval('#choices button', bs => bs.map(x => x.childNodes[1].textContent));
// answer question i: right if want, else the first wrong one. by click, or by number key
async function pick(p, q, want, key) {
  const texts = await choiceTexts(p), target = want ? q.right : q.wrong[0], i = texts.indexOf(target);
  if (key) await p.keyboard.press(String(i + 1)); else await p.click(`#choices button[data-i="${i}"]`);
  return i;
}
// play all questions; plan[i] true = answer right
async function play(p, tag, plan, opts = {}) {
  const qs = await Q(p);
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    ok(await p.textContent('#prog') === `${i + 1} / ${qs.length}`, `${tag}: q${i + 1} progress`);
    ok(await p.textContent('#qSvc') === q.service && (await p.textContent('#qSaw')) === q.saw && /^\d{1,2} [a-z]{3} 2026$/.test(await p.textContent('#qDate')), `${tag}: q${i + 1} date, service, what people saw`);
    const texts = await choiceTexts(p);
    ok(texts.length === 3 && [q.right, ...q.wrong].every(t => texts.includes(t)), `${tag}: q${i + 1} has its 3 choices`);
    ok(await p.isHidden('#reveal'), `${tag}: q${i + 1} answer hidden before a pick`);
    if (i === 0 && opts.shot) await p.screenshot({ path: `qa-shots/${tag}-q1.png`, fullPage: true });
    const picked = await pick(p, q, plan[i], opts.keys);
    ok(await p.textContent('#verdictQ') === (plan[i] ? 'right.' : 'nope.'), `${tag}: q${i + 1} verdict ${plan[i] ? 'right' : 'nope'}`);
    const rightIdx = texts.indexOf(q.right);
    ok(await p.getAttribute(`#choices button[data-i="${rightIdx}"]`, 'class') === 'right', `${tag}: q${i + 1} right answer marked`);
    if (!plan[i]) ok(await p.getAttribute(`#choices button[data-i="${picked}"]`, 'class') === 'wrong', `${tag}: q${i + 1} wrong pick marked`);
    ok(await p.textContent('#why') === q.why, `${tag}: q${i + 1} why line`);
    const links = await p.$$eval('#src a', as => as.map(a => [a.textContent, a.href, a.target]));
    ok(links.length === q.src.length && links.every(([t, h, tg], j) => t === q.src[j][0] && h === new globalThis.URL(q.src[j][1]).href && tg === '_blank'), `${tag}: q${i + 1} source links`);
    ok(await p.evaluate(() => document.activeElement.id === 'next'), `${tag}: q${i + 1} focus on next`);
    // a second pick after the reveal changes nothing (key in keyboard mode so focus stays on next)
    if (opts.keys) await p.keyboard.press(String(((picked + 1) % 3) + 1));
    else await p.click(`#choices button[data-i="${(picked + 1) % 3}"]`, { force: true });
    ok(await p.textContent('#verdictQ') === (plan[i] ? 'right.' : 'nope.'), `${tag}: q${i + 1} second pick ignored`);
    ok(await p.textContent('#sofar') === `${plan.slice(0, i + 1).filter(Boolean).length} right so far`, `${tag}: q${i + 1} running score`);
    if (i === 0 && opts.shot) await p.screenshot({ path: `qa-shots/${tag}-q1-reveal.png`, fullPage: true });
    if (opts.keys) await p.keyboard.press('Enter'); else await p.click('#next');
  }
}
const plan7 = [true, true, false, true, true, false, true, true, false, true]; // 7 of 10

for (const [opts, tag] of [[{ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }, 'desktop'], [{ ...devices['iPhone 13'], colorScheme: 'light' }, 'iphone13'], [{ ...devices['Pixel 7'], colorScheme: 'dark' }, 'pixel7']]) {
  const { ctx, p } = await open(opts, tag);
  ok(await p.isVisible('#start') && await p.isHidden('#quiz') && await p.isHidden('#end'), `${tag}: start screen first`);
  ok((await p.textContent('#intro')).startsWith('10 real outages from 2026'), `${tag}: intro`);
  ok(await p.isHidden('#count'), `${tag}: counter line hidden off github.io`);
  ok(await noHScroll(p), `${tag}: start, no horizontal scroll`);
  await p.click('#go');
  { const st = await smallTargets(p); ok(st.length === 0, `${tag}: tap targets >= 44px (${st.slice(0, 5).join(', ')})`); }
  ok(await noHScroll(p), `${tag}: question, no horizontal scroll`);
  await play(p, tag, plan7, { shot: true, keys: tag === 'desktop' });
  ok(await p.isVisible('#end') && await p.isHidden('#quiz'), `${tag}: score screen after the last question`);
  ok((await p.textContent('#cScore')) === '7/10', `${tag}: score card says 7/10 (${await p.textContent('#cScore')})`);
  ok((await p.textContent('#cVerdict')) === 'you read postmortems for fun. same.', `${tag}: verdict for 7`);
  const u = new globalThis.URL(await p.getAttribute('#shareX', 'href'));
  ok(u.origin + u.pathname === 'https://x.com/intent/post' && u.searchParams.get('text') === 'i got 7/10 on the 2026 outage quiz ' + URL, `${tag}: share link (${u.searchParams.get('text')})`);
  ok(await p.getAttribute('#shareX', 'target') === '_blank', `${tag}: share opens a new tab`);
  const ratio = await p.$eval('#card', e => e.getBoundingClientRect().width / e.getBoundingClientRect().height);
  ok(Math.abs(ratio - (tag === 'desktop' ? 16 / 9 : 1)) < 0.03, `${tag}: score card fixed aspect (${ratio.toFixed(3)})`);
  ok(await p.$eval('#card', e => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1), `${tag}: score card content fits, no overflow`);
  ok(await p.$eval('#card', e => getComputedStyle(e).backgroundColor) === 'rgb(13, 17, 23)', `${tag}: card stays dark in ${opts.colorScheme} mode`);
  ok(!(await bad(p)), `${tag}: no NaN/undefined/null on the page`);
  ok(await noHScroll(p), `${tag}: score, no horizontal scroll`);
  { const st = await smallTargets(p); ok(st.length === 0, `${tag}: score tap targets >= 44px (${st.slice(0, 5).join(', ')})`); }
  await p.screenshot({ path: `qa-shots/${tag}-score.png`, fullPage: true });
  // try again starts over at 0
  await p.click('#again');
  ok(await p.textContent('#prog') === '1 / 10' && await p.textContent('#sofar') === '0 right so far' && await p.isHidden('#end'), `${tag}: try again resets`);
  await play(p, tag + '-again', Array(10).fill(true));
  ok((await p.textContent('#cScore')) === '10/10' && (await p.textContent('#cVerdict')) === 'you could run on-call for these people.', `${tag}: perfect run says 10/10`);
  await p.click('#again'); await play(p, tag + '-zero', Array(10).fill(false));
  ok((await p.textContent('#cScore')) === '0/10' && (await p.textContent('#cVerdict')).startsWith('rough one.'), `${tag}: zero run says 0/10`);
  await ctx.close();
}

// choice order is shuffled: the right answer to q1 does not always sit in the same slot
{
  const { ctx, p } = await open({ viewport: { width: 800, height: 600 } }, 'shuffle'); const q = (await Q(p))[0]; const slots = new Set();
  for (let i = 0; i < 15; i++) { if (i) await p.reload(); await p.click('#go'); slots.add((await choiceTexts(p)).indexOf(q.right)); }
  ok(slots.size >= 2, `shuffle: right answer seen in ${slots.size} different slots over 15 starts`);
  await ctx.close();
}
// smallest phone (320px)
{
  const { ctx, p } = await open({ ...devices['iPhone SE'], viewport: { width: 320, height: 568 } }, 'se320');
  await p.click('#go'); ok(await noHScroll(p), 'se320: question, no horizontal scroll');
  await play(p, 'se320', plan7);
  ok(await noHScroll(p) && await p.$eval('#card', e => e.scrollHeight <= e.clientHeight + 1), 'se320: score card fits, no horizontal scroll');
  await p.screenshot({ path: 'qa-shots/se320-score.png', fullPage: true });
  await ctx.close();
}
// launch post shots, 1200x675 dark: question 1 and a 7/10 score card
{
  const { ctx, p } = await open({ viewport: { width: 1200, height: 675 }, colorScheme: 'dark', deviceScaleFactor: 2 }, 'launch');
  await p.click('#go'); await p.mouse.move(0, 0); await p.evaluate(() => document.activeElement.blur());
  await p.screenshot({ path: 'qa-shots/launch-q1-1200x675.png' });
  await play(p, 'launch', plan7);
  await p.evaluate(() => document.activeElement.blur());
  ok(await p.$eval('#end .row', e => e.getBoundingClientRect().bottom <= 675), 'launch: score card and buttons fit in 1200x675');
  await p.screenshot({ path: 'qa-shots/launch-score-1200x675.png' });
  await ctx.close();
}
ok(errors.length === 0, 'no console errors / counter not hit by the bot' + (errors.length ? ': ' + errors.join(' | ') : ''));

// social card
if (!process.env.NO_OG) { const ctx = await b.newContext({ viewport: { width: 1200, height: 630 } }); const p = await ctx.newPage(); await p.goto(URL + '#og'); await p.waitForTimeout(300); await p.screenshot({ path: 'og.png' }); await ctx.close(); console.log('wrote og.png'); }
await b.close();
