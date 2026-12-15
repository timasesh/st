// Пособие «10 из 10: Математическая грамотность». Код 6767 или 676767 (QR в книге ведёт в бота: t.me/<бот>?start=6767).
// Бот просит имя и после этого даёт кнопку «Перейти в кабинет». Тест N открывается кодом из пособия (буквы верных ответов к заданиям «Тренируемся» темы N); тест 2 и дальше ещё и при 8+ из 10 в предыдущем. Кабинет и тесты работают внутри Telegram (Mini App, /book-app):
// вход по подписи Telegram (initData), каждый тест это 10 случайных заданий из банка темы, порядок заданий и вариантов случайный.
// Тест N открывается, когда введён код темы N и (для N ≥ 2) в тесте N−1 набрано 8+ из 10. Участники никак не связаны с аккаунтами учеников, учителей и админов.
import crypto from 'node:crypto';
import { BOOK_TOPICS, BOOK_KEYS, TEST_SIZE, getBank } from './book-tests.js';

export const BOOK_CODE = process.env.BOOK_CODE_MATH || '6767';
const BOOK_CODES = new Set([BOOK_CODE, '676767']); /* 6767 и вариант 676767 */
export const PASS_SCORE = 8;
const ATTEMPT_TTL = 3 * 3600 * 1000;
const CODE_TRIES = 5; const CODE_WINDOW = 10 * 60 * 1000; /* 5 неверных кодов за 10 минут, потом пауза */
/* буквы кода: латиница A–E, кириллические А, В, С, Е (похожи на латиницу) принимаем тоже */
const normalizeCode = (v) => String(v || '').toUpperCase().replace(/А/g, 'A').replace(/В/g, 'B').replace(/С/g, 'C').replace(/Е/g, 'E').replace(/[^A-E]/g, '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function createBookBot({ tgCall, say, getBook, save, notifyAdmins, publicUrl, verifyInitData }) {
  const attempts = new Map(); // attemptId -> { tgId, test, items: [{ id, correct, why }], exp }
  const cabinetUrl = `${publicUrl}/book-app`;
  const cabinetMarkup = { inline_keyboard: [[{ text: 'Перейти в кабинет', web_app: { url: cabinetUrl } }]] };
  const isBookCode = (text) => BOOK_CODES.has(String(text || '').replace(/^\/start(@\w+)?\s*/i, '').replace(/[\s-]/g, ''));
  const participant = (tgId) => getBook()[tgId] || null;
  const hasBank = (n) => Boolean(getBank(n));
  const scoreOk = (p, n) => (p.results?.[n]?.best || 0) >= PASS_SCORE;
  const codeOk = (p, n) => Boolean(p.keys?.[n]);
  const isOpen = (p, n) => hasBank(n) && codeOk(p, n) && (n === 1 || scoreOk(p, n - 1));
  const tries = new Map(); // tgId -> [время неверной попытки]
  const setMenu = (chatId) => Promise.resolve(tgCall('setChatMenuButton', { chat_id: chatId, menu_button: { type: 'web_app', text: 'Кабинет', web_app: { url: cabinetUrl } } })).catch(() => {});
  const cabinet = (chatId, text) => say(chatId, text, { reply_markup: cabinetMarkup });

  async function handleMessage(message, tgId, { linked }) {
    const chatId = message.chat.id; const text = String(message.text || '').trim();
    const book = getBook(); let p = participant(tgId);
    if (isBookCode(text)) {
      if (p?.name) { await cabinet(chatId, `С возвращением, <b>${esc(p.name)}</b>! 👋\nВаши тесты ждут в кабинете.`); void setMenu(chatId); return true; }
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
      await cabinet(chatId, `Приятно познакомиться, <b>${esc(name)}</b>! ✅\n\nВаш кабинет готов. Чтобы открыть тест 1, введите в кабинете код: буквы верных ответов к заданиям «Тренируемся» темы 1 в пособии. Следующие тесты открываются так же (код темы) и после ${PASS_SCORE} из 10 в предыдущем.`);
      void setMenu(chatId);
      void Promise.resolve(notifyAdmins?.(`📘 <b>Пособие: новый участник</b> ${esc(name)}`, false)).catch(() => {});
      return true;
    }
    if (/^\d{6}$/.test(text.replace(/[\s-]/g, '')) || linked) return false; // STID ученика обрабатывается как раньше
    await cabinet(chatId, 'Тесты и результаты в вашем кабинете 👇');
    return true;
  }
  const handleCallback = async () => false; // тесты теперь внутри Mini App

  /* ───── Mini App ───── */
  const auth = (req) => {
    const user = verifyInitData?.(String(req.get('x-tg-init-data') || ''));
    const tgId = user?.id ? String(user.id) : ''; const p = tgId && participant(tgId);
    return p && p.name ? { tgId, p } : null;
  };
  function cabinetData(p) {
    const tests = BOOK_TOPICS.map((t, i) => {
      const n = i + 1; const r = p.results?.[n]; const best = r?.best || 0;
      const state = !hasBank(n) ? 'soon' : !isOpen(p, n) ? 'locked' : best >= PASS_SCORE ? 'passed' : 'open';
      /* условия открытия теста n: код темы n (всегда) и 8+ в тесте n−1 (с теста 2) */
      const step = { prev: n > 1 ? n - 1 : null, scoreOk: n > 1 ? scoreOk(p, n - 1) : true, codeOk: codeOk(p, n), codeLen: BOOK_KEYS[n].length, canEnterCode: n === 1 || isOpen(p, n - 1) };
      return { n, title: t.title, short: t.short, state, best, attempts: r?.attempts || 0, last: r?.last ?? null, step };
    });
    return { name: p.name, passScore: PASS_SCORE, size: TEST_SIZE, tests };
  }
  function newAttempt(tgId, n) {
    const bank = getBank(n);
    for (const [id, a] of attempts) if (a.exp < Date.now()) attempts.delete(id);
    const picked = shuffle(bank.questions).slice(0, TEST_SIZE);
    const items = []; const questions = [];
    for (const q of picked) {
      const options = shuffle([q.answer, ...q.wrong]);
      items.push({ id: q.id, correct: options.indexOf(q.answer), why: q.why });
      questions.push({ text: q.text, options, ...(q.figure ? { figure: q.figure } : {}) });
    }
    const attemptId = crypto.randomBytes(12).toString('base64url');
    attempts.set(attemptId, { tgId, test: n, items, exp: Date.now() + ATTEMPT_TTL });
    return { attemptId, questions };
  }

  function registerRoutes(app) {
    const noAuth = (res) => res.status(401).json({ error: 'Откройте кабинет из Telegram-бота: нажмите «Перейти в кабинет».' });

    app.get('/api/book/app/me', (req, res) => {
      res.set('Cache-Control', 'no-store');
      const a = auth(req); if (!a) return noAuth(res);
      return res.json(cabinetData(a.p));
    });

    /* ввод кода из пособия: открывает следующий тест (вместе с результатом 8+ в предыдущем) */
    app.post('/api/book/app/code', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        const a = auth(req); if (!a) return noAuth(res);
        const n = Number(req.body?.n) || 0;
        if (!BOOK_TOPICS[n - 1] || !hasBank(n)) return res.status(404).json({ error: 'Такого теста нет.' });
        if (n > 1 && !isOpen(a.p, n - 1)) return res.status(403).json({ error: `Сначала откройте тест ${n - 1}.` });
        if (codeOk(a.p, n)) return res.json({ ok: true, cabinet: cabinetData(a.p) });
        const now = Date.now(); const recent = (tries.get(a.tgId) || []).filter((t) => now - t < CODE_WINDOW);
        if (recent.length >= CODE_TRIES) { const wait = Math.ceil((CODE_WINDOW - (now - recent[0])) / 60000); return res.status(429).json({ error: `Слишком много неверных попыток. Попробуйте через ${wait} мин.` }); }
        const code = normalizeCode(req.body?.code);
        if (code.length !== BOOK_KEYS[n].length) return res.status(400).json({ error: `В коде ${BOOK_KEYS[n].length} ${BOOK_KEYS[n].length === 6 ? 'букв' : 'буквы'}: ответы на задания по порядку.` });
        if (code !== BOOK_KEYS[n]) { recent.push(now); tries.set(a.tgId, recent); return res.status(400).json({ error: `Код неверный. Осталось попыток: ${Math.max(0, CODE_TRIES - recent.length)}. Проверьте ответы к заданиям «Тренируемся» темы ${n}.` }); }
        tries.delete(a.tgId);
        (a.p.keys ||= {})[n] = true; await save();
        const unlocked = isOpen(a.p, n);
        void Promise.resolve(notifyAdmins?.(`📘 <b>Пособие: ${esc(a.p.name)}</b>: код темы ${n} введён${unlocked ? `, тест ${n} открыт` : ''}`, false)).catch(() => {});
        return res.json({ ok: true, opened: unlocked, cabinet: cabinetData(a.p) });
      } catch (error) { console.error('Book code:', error); return res.status(500).json({ error: 'Не удалось проверить код. Попробуйте ещё раз.' }); }
    });

    app.post('/api/book/app/start', (req, res) => {
      res.set('Cache-Control', 'no-store');
      const a = auth(req); if (!a) return noAuth(res);
      const n = Number(req.body?.n) || 0;
      if (!BOOK_TOPICS[n - 1] || !hasBank(n)) return res.status(404).json({ error: 'Такого теста нет.' });
      if (!isOpen(a.p, n)) return res.status(403).json({ error: `Тест ${n} откроется после кода темы ${n} из пособия${n > 1 ? ` и ${PASS_SCORE}+ из 10 в тесте ${n - 1}` : ''}.` });
      const { attemptId, questions } = newAttempt(a.tgId, n);
      return res.json({ test: n, title: BOOK_TOPICS[n - 1].title, passScore: PASS_SCORE, attemptId, questions });
    });

    app.post('/api/book/app/submit', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        const a = auth(req); if (!a) return noAuth(res);
        const { tgId, p } = a; const id = String(req.body?.attemptId || '');
        const attempt = attempts.get(id);
        if (!attempt || attempt.tgId !== tgId) return res.status(400).json({ error: 'Тест устарел. Начните его заново.' });
        attempts.delete(id);
        const picked = Array.isArray(req.body?.answers) ? req.body.answers : [];
        let score = 0;
        const review = attempt.items.map((item, i) => { const choice = Number.isInteger(picked[i]) ? picked[i] : -1; const ok = choice === item.correct; if (ok) score += 1; return { correct: item.correct, picked: choice, ok, why: item.why }; });
        const prev = p.results[attempt.test] || { best: 0, attempts: 0 };
        p.results[attempt.test] = { best: Math.max(prev.best, score), attempts: prev.attempts + 1, last: score, at: new Date().toISOString() };
        await save();
        const passed = score >= PASS_SCORE; const hasNext = attempt.test < BOOK_TOPICS.length && hasBank(attempt.test + 1);
        const nextOpen = passed && hasNext && isOpen(p, attempt.test + 1); const needCode = passed && hasNext && !codeOk(p, attempt.test + 1);
        void Promise.resolve(cabinet(Number(tgId), `Тест ${attempt.test}: <b>${score} из 10</b>. ${passed ? (nextOpen ? `🎉 Отлично! Тест ${attempt.test + 1} открыт.` : needCode ? `🎉 Отлично! Чтобы открыть тест ${attempt.test + 1}, введите в кабинете код темы ${attempt.test + 1}: ответы на задания «Тренируемся» этой темы в пособии.` : '🎉 Отлично!') : `Чтобы открыть следующий тест, нужно набрать ${PASS_SCORE} из 10 и больше. Повторите тему и попробуйте ещё раз.`}`)).catch(() => {});
        void Promise.resolve(notifyAdmins?.(`📘 <b>Пособие: ${esc(p.name)}</b>: тест ${attempt.test}, ${score}/10`, false)).catch(() => {});
        return res.json({ score, passed, nextOpen, needCode, codeLen: BOOK_KEYS[attempt.test + 1]?.length || 0, best: p.results[attempt.test].best, review, cabinet: cabinetData(p) });
      } catch (error) { console.error('Book submit:', error); return res.status(500).json({ error: 'Не удалось сохранить результат. Попробуйте ещё раз.' }); }
    });
  }

  const summary = () => Object.entries(getBook()).map(([tgId, p]) => ({ tgId, name: p.name, at: p.at, results: p.results }));
  return { isBookCode, participant, handleMessage, handleCallback, registerRoutes, summary };
}
