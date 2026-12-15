// Пособие «10 из 10: Математическая грамотность». Код 6767 (QR в книге ведёт в бота: t.me/<бот>?start=6767).
// Бот спрашивает имя и показывает доступный тест. Тест открывается на сайте (/book-test) по личной ссылке из бота:
// каждый раз 10 случайных заданий из банка темы в случайном порядке, варианты тоже перемешиваются.
// Следующий тест открывается, когда в предыдущем набрано 8+ из 10. Участники никак не связаны с аккаунтами учеников, учителей и админов.
import crypto from 'node:crypto';
import { BOOK_TOPICS, TEST_SIZE, getBank } from './book-tests.js';

export const BOOK_CODE = process.env.BOOK_CODE_MATH || '6767';
const BOOK_CODES = new Set([BOOK_CODE, '676767']); /* 6767 и вариант 676767 */
export const PASS_SCORE = 8;
const LINK_TTL = 24 * 3600 * 1000;
const ATTEMPT_TTL = 3 * 3600 * 1000;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function createBookBot({ tgCall, say, getBook, save, notifyAdmins, secret, publicUrl }) {
  const attempts = new Map(); // attemptId -> { tgId, test, items: [{ id, correct, why }], exp }
  const isBookCode = (text) => BOOK_CODES.has(String(text || '').replace(/^\/start(@\w+)?\s*/i, '').replace(/[\s-]/g, ''));
  const participant = (tgId) => getBook()[tgId] || null;
  const hasBank = (n) => Boolean(getBank(n));
  const isOpen = (p, n) => hasBank(n) && (n === 1 || (p.results?.[n - 1]?.best || 0) >= PASS_SCORE);
  const openTests = (p) => BOOK_TOPICS.map((_, i) => i + 1).filter((n) => isOpen(p, n));

  /* ссылка на сайт: подписана секретом бота, действует сутки */
  const sign = (body) => crypto.createHmac('sha256', secret).update(`book-link:${body}`).digest('base64url');
  const makeToken = (tgId) => { const body = Buffer.from(JSON.stringify({ tg: tgId, exp: Date.now() + LINK_TTL })).toString('base64url'); return `${body}.${sign(body)}`; };
  function readToken(token) {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig || sig.length !== sign(body).length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(body)))) return null;
    try { const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); return p.exp > Date.now() ? String(p.tg) : null; } catch { return null; }
  }
  const testUrl = (tgId, n) => `${publicUrl}/book-test?t=${encodeURIComponent(makeToken(tgId))}&n=${n}`;

  function panel(p) {
    const lines = openTests(p).map((n) => { const r = p.results?.[n]; return `${r && r.best >= PASS_SCORE ? '✅' : '🔓'} <b>Тест ${n}.</b> ${esc(BOOK_TOPICS[n - 1].title)}${r ? `\nЛучший результат: ${r.best} из 10` : ''}`; });
    const keyboard = openTests(p).map((n) => [{ text: `Открыть тест ${n} · ${BOOK_TOPICS[n - 1].short}`, callback_data: `bk:open:${n}` }]);
    return { text: `<b>Пособие «10 из 10»: тесты по математической грамотности</b>\n\nКаждый тест это 10 случайных заданий по теме, он открывается на сайте. Чтобы открылся следующий тест, нужно набрать <b>${PASS_SCORE} из 10</b> и больше.\n\n${lines.join('\n\n')}`, reply_markup: { inline_keyboard: keyboard } };
  }
  const showPanel = (chatId, p) => { const v = panel(p); return say(chatId, v.text, { reply_markup: v.reply_markup }); };

  async function handleMessage(message, tgId, { linked }) {
    const chatId = message.chat.id; const text = String(message.text || '').trim();
    const book = getBook(); let p = participant(tgId);
    if (isBookCode(text)) {
      if (p?.name) { await say(chatId, `С возвращением, <b>${esc(p.name)}</b>! 👋`); await showPanel(chatId, p); return true; }
      book[tgId] = p = { name: '', awaitingName: true, results: {}, at: new Date().toISOString() };
      await save();
      await say(chatId, 'Добро пожаловать в тесты к пособию <b>«10 из 10: Математическая грамотность. ЕНТ 2027»</b>! 📘\n\nКак вас зовут? Напишите своё имя.');
      return true;
    }
    if (!p) return false;
    if (p.awaitingName) {
      const name = text.replace(/\s+/g, ' ').slice(0, 40);
      if (name.length < 2 || name.startsWith('/')) { await say(chatId, 'Напишите, пожалуйста, ваше имя (не меньше двух букв).'); return true; }
      p.name = name; p.awaitingName = false; await save();
      await say(chatId, `Приятно познакомиться, <b>${esc(name)}</b>! ✅\nСейчас доступен первый тест. Следующие откроются, когда вы наберёте ${PASS_SCORE} из 10 и больше.`);
      await showPanel(chatId, p);
      void Promise.resolve(notifyAdmins?.(`📘 <b>Пособие: новый участник</b> ${esc(name)}`, false)).catch(() => {});
      return true;
    }
    if (/^\d{6}$/.test(text.replace(/[\s-]/g, '')) || linked) return false; // STID ученика обрабатывается как раньше
    await showPanel(chatId, p);
    return true;
  }

  async function handleCallback(cb) {
    const tgId = String(cb.from?.id || ''); const p = participant(tgId); const chatId = cb.message?.chat?.id;
    const m = /^bk:open:(\d{1,2})$/.exec(cb.data || '');
    if (!p || !p.name || !m || !chatId) return false;
    const n = Number(m[1]);
    if (!isOpen(p, n)) { await tgCall('answerCallbackQuery', { callback_query_id: cb.id, text: 'Этот тест пока закрыт', show_alert: true }); return true; }
    await tgCall('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
    await say(chatId, `<b>Тест ${n}. ${esc(BOOK_TOPICS[n - 1].title)}</b>\n10 случайных заданий. Нажмите кнопку, тест откроется на сайте. Ссылка личная и действует сутки.`, { reply_markup: { inline_keyboard: [[{ text: 'Пройти тест на сайте', url: testUrl(tgId, n) }]] } });
    return true;
  }

  /* ───── сайт ───── */
  function newAttempt(tgId, n) {
    const bank = getBank(n);
    for (const [id, a] of attempts) if (a.exp < Date.now()) attempts.delete(id);
    const picked = shuffle(bank.questions).slice(0, TEST_SIZE);
    const items = []; const questions = [];
    for (const q of picked) {
      const options = shuffle([q.answer, ...q.wrong]);
      items.push({ id: q.id, correct: options.indexOf(q.answer), why: q.why });
      questions.push({ text: q.text, options });
    }
    const attemptId = crypto.randomBytes(12).toString('base64url');
    attempts.set(attemptId, { tgId, test: n, items, exp: Date.now() + ATTEMPT_TTL });
    return { attemptId, questions };
  }

  function registerRoutes(app) {
    app.get('/api/book/test', (req, res) => {
      res.set('Cache-Control', 'no-store');
      const tgId = readToken(req.query.t); const n = Number(req.query.n) || 1; const p = tgId && participant(tgId);
      if (!p || !p.name) return res.status(401).json({ error: 'Ссылка устарела. Откройте тест из Telegram-бота ещё раз.' });
      if (!isOpen(p, n)) return res.status(403).json({ error: 'Этот тест пока закрыт.' });
      const { attemptId, questions } = newAttempt(tgId, n);
      return res.json({ name: p.name, test: n, title: BOOK_TOPICS[n - 1].title, passScore: PASS_SCORE, attemptId, questions });
    });

    app.post('/api/book/test/submit', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        const tgId = readToken(req.body?.t); const p = tgId && participant(tgId);
        const attempt = attempts.get(String(req.body?.attemptId || ''));
        if (!p || !attempt || attempt.tgId !== tgId) return res.status(400).json({ error: 'Тест устарел. Откройте его из Telegram-бота ещё раз.' });
        attempts.delete(String(req.body.attemptId));
        const picked = Array.isArray(req.body?.answers) ? req.body.answers : [];
        let score = 0;
        const review = attempt.items.map((item, i) => { const choice = Number.isInteger(picked[i]) ? picked[i] : -1; const ok = choice === item.correct; if (ok) score += 1; return { correct: item.correct, picked: choice, ok, why: item.why }; });
        const prev = p.results[attempt.test] || { best: 0, attempts: 0 };
        p.results[attempt.test] = { best: Math.max(prev.best, score), attempts: prev.attempts + 1, last: score, at: new Date().toISOString() };
        await save();
        const passed = score >= PASS_SCORE; const nextOpen = passed && isOpen(p, attempt.test + 1);
        void Promise.resolve(say(Number(tgId), `Тест ${attempt.test}: <b>${score} из 10</b>. ${passed ? (nextOpen ? `🎉 Отлично! Тест ${attempt.test + 1} открыт.` : '🎉 Отлично!') : `Чтобы открыть следующий тест, нужно набрать ${PASS_SCORE} из 10 и больше. Повторите тему и попробуйте ещё раз.`}`, { reply_markup: panel(p).reply_markup })).catch(() => {});
        void Promise.resolve(notifyAdmins?.(`📘 <b>Пособие: ${esc(p.name)}</b> — тест ${attempt.test}: ${score}/10`, false)).catch(() => {});
        return res.json({ score, passed, nextOpen, best: p.results[attempt.test].best, review });
      } catch (error) { console.error('Book submit:', error); return res.status(500).json({ error: 'Не удалось сохранить результат. Попробуйте ещё раз.' }); }
    });
  }

  const summary = () => Object.entries(getBook()).map(([tgId, p]) => ({ tgId, name: p.name, at: p.at, results: p.results }));
  return { isBookCode, participant, handleMessage, handleCallback, registerRoutes, summary };
}
