import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createBookBot, BOOK_CODE } from '../server/book-bot.js';
import { getBank, BOOK_KEYS } from '../server/book-tests.js';

function setup() {
  const book = {}; const sent = [];
  const bot = createBookBot({
    tgCall: async (method, body) => { sent.push({ method, body }); return {}; },
    say: async (chatId, text, extra) => { sent.push({ method: 'say', chatId, text, extra }); },
    getBook: () => book, save: async () => {}, notifyAdmins: async () => {}, publicUrl: 'https://example.test',
    verifyInitData: (d) => (/^ok:(\d+)$/.test(d) ? { id: Number(d.slice(3)) } : null),
  });
  return { bot, book, sent };
}
const msg = (text) => ({ chat: { id: 5 }, text });

test('банк темы 1: 100 уникальных заданий, у каждого 5 разных вариантов', () => {
  const bank = getBank(1);
  assert.equal(bank.questions.length, 100);
  assert.equal(new Set(bank.questions.map((q) => q.text)).size, 100);
  for (const q of bank.questions) assert.equal(new Set([q.answer, ...q.wrong]).size, 5);
  assert.equal(getBank(2).questions.length, 100);
  assert.equal(new Set(getBank(2).questions.map((q) => q.text)).size, 100);
  const b3 = getBank(3).questions; assert.equal(b3.length, 100); assert.equal(new Set(b3.map((q) => q.text + (q.figure || ''))).size, 100);
  assert.ok(b3.filter((q) => q.figure).length >= 30);
  for (const n of [4, 5, 6, 7, 8, 9, 10]) { const b = getBank(n).questions; assert.equal(b.length, 40); assert.equal(new Set(b.map((q) => q.text + (q.figure || ''))).size, 40);
    for (const q of b) { assert.equal(new Set([q.answer, ...q.wrong]).size, 5); assert.equal(q.wrong.length, 4); } }
  assert.equal(getBank(11), null);
});

test('код 6767 → имя → кнопка «Перейти в кабинет» → Mini App: тесты по порядку', async () => {
  const { bot, book, sent } = setup();
  assert.equal(BOOK_CODE, '6767');
  assert.equal(await bot.handleMessage(msg('hello'), '5', { linked: false }), false);
  assert.equal(bot.isBookCode('676767'), true); assert.equal(bot.isBookCode('/start 6767'), true); assert.equal(bot.isBookCode('67670'), false);
  assert.equal(await bot.handleMessage(msg('/start 6767'), '5', { linked: false }), true);
  await bot.handleMessage(msg('А'), '5', { linked: false });
  assert.equal(book['5'].name, '');
  await bot.handleMessage(msg('Айгуль'), '5', { linked: false });
  const btn = sent.filter((x) => x.method === 'say').at(-1).extra.reply_markup.inline_keyboard[0][0];
  assert.equal(btn.text, 'Перейти в кабинет'); assert.equal(btn.web_app.url, 'https://example.test/book-app');

  const app = express(); app.use(express.json()); bot.registerRoutes(app); const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const H = { 'Content-Type': 'application/json', 'X-Tg-Init-Data': 'ok:5' };
  const post = (path, body, headers = H) => fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  try {
    assert.equal((await fetch(`${base}/api/book/app/me`)).status, 401);
    assert.equal((await fetch(`${base}/api/book/app/me`, { headers: { 'X-Tg-Init-Data': 'ok:99' } })).status, 401);
    const me = await (await fetch(`${base}/api/book/app/me`, { headers: H })).json();
    assert.equal(me.name, 'Айгуль'); assert.equal(me.tests.length, 10);
    assert.deepEqual(me.tests.map((t) => t.state), Array(10).fill('locked')); // сначала закрыто всё: тест 1 открывается кодом темы 1
    assert.deepEqual({ ...me.tests[0].step }, { prev: null, scoreOk: true, codeOk: false, codeLen: 6, canEnterCode: true });
    assert.equal(me.tests[1].step.canEnterCode, false);
    assert.equal((await post('/api/book/app/start', { n: 1 })).status, 403);
    assert.equal((await post('/api/book/app/code', { n: 2, code: 'DBCDCA' })).status, 403); // тест 1 ещё закрыт
    assert.equal((await post('/api/book/app/code', { n: 1, code: 'ABC' })).status, 400);
    const bad = await post('/api/book/app/code', { n: 1, code: 'AAAAAA' }); assert.equal(bad.status, 400); assert.match((await bad.json()).error, /неверный/);
    assert.equal(BOOK_KEYS[1], 'CBDDCB');
    const c1 = await (await post('/api/book/app/code', { n: 1, code: 'c-b d,D c б'.replace('б', 'B') })).json(); // регистр и разделители не мешают
    assert.equal(c1.ok, true); assert.equal(c1.opened, true); assert.equal(c1.cabinet.tests[0].state, 'open'); assert.equal(c1.cabinet.tests[1].state, 'locked');

    const a = await (await post('/api/book/app/start', { n: 1 })).json();
    const b = await (await post('/api/book/app/start', { n: 1 })).json();
    assert.equal(a.questions.length, 10); assert.equal(new Set(a.questions.map((q) => q.text)).size, 10);
    assert.notDeepEqual(a.questions.map((q) => q.text), b.questions.map((q) => q.text));
    assert.ok(a.questions.every((q) => q.options.length === 5 && !('answer' in q)));
    const byText = new Map(getBank(1).questions.map((q) => [q.text, q]));
    const answers = a.questions.map((q, i) => (i < 9 ? q.options.indexOf(byText.get(q.text).answer) : (q.options.indexOf(byText.get(q.text).answer) + 1) % 5));
    const res = await (await post('/api/book/app/submit', { attemptId: a.attemptId, answers })).json();
    // 9 из 10: тест 2 всё равно закрыт, пока не введён код темы 2
    assert.equal(res.score, 9); assert.equal(res.passed, true); assert.equal(res.nextOpen, false); assert.equal(res.needCode, true); assert.equal(res.codeLen, 6); assert.equal(res.review.length, 10);
    assert.deepEqual({ ...res.cabinet.tests[1].step }, { prev: 1, scoreOk: true, codeOk: false, codeLen: 6, canEnterCode: true });
    assert.equal((await post('/api/book/app/start', { n: 2 })).status, 403);
    assert.equal(BOOK_KEYS[2], 'DBCDCA');
    const c2 = await (await post('/api/book/app/code', { n: 2, code: 'DBCDCA' })).json();
    assert.equal(c2.opened, true); assert.equal(c2.cabinet.tests[1].state, 'open'); assert.equal(c2.cabinet.tests[2].state, 'locked');
    const t2 = await (await post('/api/book/app/start', { n: 2 })).json(); assert.equal(t2.questions.length, 10); assert.equal(t2.test, 2);
    assert.equal((await post('/api/book/app/start', { n: 3 })).status, 403);
    assert.equal(book['5'].results[1].best, 9);
    assert.equal((await post('/api/book/app/submit', { attemptId: a.attemptId, answers })).status, 400); // попытка одноразовая
    assert.equal((await post('/api/book/app/submit', { attemptId: t2.attemptId, answers: [] }, { ...H, 'X-Tg-Init-Data': 'ok:99' })).status, 401);
    // перебор кода ограничен: 5 неверных попыток, потом пауза (даже верный код не принимается)
    for (let i = 0; i < 5; i++) await post('/api/book/app/code', { n: 3, code: 'AAAAAA' });
    assert.equal((await post('/api/book/app/code', { n: 3, code: 'BCCDBB' })).status, 429);
  } finally { server.close(); }
});
