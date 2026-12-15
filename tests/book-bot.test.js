import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createBookBot, BOOK_CODE } from '../server/book-bot.js';
import { getBank } from '../server/book-tests.js';

function setup() {
  const book = {}; const sent = [];
  const bot = createBookBot({
    tgCall: async (method, body) => { sent.push({ method, body }); return {}; },
    say: async (chatId, text, extra) => { sent.push({ method: 'say', chatId, text, extra }); },
    getBook: () => book, save: async () => {}, notifyAdmins: async () => {}, secret: 'test-secret', publicUrl: 'https://example.test',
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
  assert.equal(getBank(3), null);
});

test('код 6767 → имя → панель только с тестом 1 → ссылка на сайт → тест и результат', async () => {
  const { bot, book, sent } = setup();
  assert.equal(BOOK_CODE, '6767');
  assert.equal(await bot.handleMessage(msg('hello'), '5', { linked: false }), false);
  assert.equal(bot.isBookCode('676767'), true); assert.equal(bot.isBookCode('/start 6767'), true); assert.equal(bot.isBookCode('67670'), false);
  assert.equal(await bot.handleMessage(msg('/start 6767'), '5', { linked: false }), true);
  await bot.handleMessage(msg('А'), '5', { linked: false });
  assert.equal(book['5'].name, '');
  await bot.handleMessage(msg('Айгуль'), '5', { linked: false });
  const kb = sent.at(-1).extra.reply_markup.inline_keyboard;
  assert.equal(kb.length, 1); assert.match(kb[0][0].text, /Открыть тест 1/);
  await bot.handleCallback({ id: 'c', from: { id: 5 }, message: { chat: { id: 5 } }, data: 'bk:open:2' });
  assert.ok(sent.at(-1).body?.show_alert);
  await bot.handleCallback({ id: 'c', from: { id: 5 }, message: { chat: { id: 5 } }, data: 'bk:open:1' });
  const url = sent.at(-1).extra.reply_markup.inline_keyboard[0][0].url;
  assert.match(url, /^https:\/\/example\.test\/book-test\?t=/);
  const token = new URL(url).searchParams.get('t');

  const app = express(); app.use(express.json()); bot.registerRoutes(app); const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/api/book/test?t=bad&n=1`)).status, 401);
    assert.equal((await fetch(`${base}/api/book/test?t=${encodeURIComponent(token)}&n=2`)).status, 403);
    const a = await (await fetch(`${base}/api/book/test?t=${encodeURIComponent(token)}&n=1`)).json();
    const b = await (await fetch(`${base}/api/book/test?t=${encodeURIComponent(token)}&n=1`)).json();
    assert.equal(a.questions.length, 10); assert.equal(new Set(a.questions.map((q) => q.text)).size, 10);
    assert.notDeepEqual(a.questions.map((q) => q.text), b.questions.map((q) => q.text)); // каждый раз новый набор и порядок
    assert.ok(a.questions.every((q) => q.options.length === 5 && !('answer' in q)));
    // правильные ответы находим по банку
    const bank = getBank(1).questions; const byText = new Map(bank.map((q) => [q.text, q]));
    const answers = a.questions.map((q, i) => (i < 9 ? q.options.indexOf(byText.get(q.text).answer) : (q.options.indexOf(byText.get(q.text).answer) + 1) % 5));
    const res = await (await fetch(`${base}/api/book/test/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, attemptId: a.attemptId, answers }) })).json();
    assert.equal(res.score, 9); assert.equal(res.passed, true); assert.equal(res.nextOpen, true); assert.equal(res.review.length, 10);
    // тест 2 открылся и тоже даёт 10 случайных заданий из своего банка
    const t2 = await (await fetch(`${base}/api/book/test?t=${encodeURIComponent(token)}&n=2`)).json();
    assert.equal(t2.questions.length, 10); assert.equal(t2.test, 2);
    assert.equal((await fetch(`${base}/api/book/test?t=${encodeURIComponent(token)}&n=3`)).status, 403);
    assert.equal(book['5'].results[1].best, 9);
    // повторная отправка той же попытки не принимается
    assert.equal((await fetch(`${base}/api/book/test/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, attemptId: a.attemptId, answers }) })).status, 400);
  } finally { server.close(); }
});
