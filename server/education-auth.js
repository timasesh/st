// Самостоятельная регистрация на /education: имя + телефон -> 4-значный код -> аккаунт -> пароль.
// Код хранится только как HMAC, живёт 5 минут, 5 попыток, повторная отправка не чаще раза в минуту.
// Доставка: шаблон WhatsApp Cloud API (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_OTP_TEMPLATE [, WHATSAPP_OTP_LANG]).
// Без настроенной доставки в продакшене код НЕ отправляется (ответ 503); вне продакшена код пишется в лог сервера.
import crypto from 'node:crypto';

const CODE_TTL = 5 * 60 * 1000;
const RESEND_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const PASSWORD_WINDOW = 30 * 60 * 1000;

export function createEducationAuth({ getAccounts, refreshAccounts, writeAccounts, hashPassword, getSecret, cleanLeadPhone, setUserSessionCookie, getUserSession, accountAccess, identity, isProduction, env = process.env }) {
  const pending = new Map(); // phone -> { hash, name, exp, attempts, sentAt, sends: number[] }
  const needPassword = new Map(); // accountId -> exp
  const ipLog = new Map();

  const mac = (phone, code) => crypto.createHmac('sha256', getSecret()).update(`edu-otp:${phone}:${code}`).digest('hex');
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const cleanName = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 80) : '');
  const configured = () => Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_OTP_TEMPLATE);

  async function deliver(phone, code) {
    if (!configured()) {
      if (isProduction) { const e = new Error('not-configured'); e.status = 503; throw e; }
      console.log(`[education] код для +${phone}: ${code} (доставка не настроена, режим разработки)`);
      return { dev: true };
    }
    const res = await fetch(`https://graph.facebook.com/${env.WHATSAPP_API_VERSION || 'v21.0'}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to: phone, type: 'template',
        template: {
          name: env.WHATSAPP_OTP_TEMPLATE, language: { code: env.WHATSAPP_OTP_LANG || 'ru' },
          components: [
            { type: 'body', parameters: [{ type: 'text', text: code }] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
          ],
        },
      }),
    });
    if (!res.ok) { const t = await res.text().catch(() => ''); console.warn('[education] WhatsApp OTP:', res.status, t.slice(0, 300)); const e = new Error('send-failed'); e.status = 502; throw e; }
    return {};
  }

  function register(app) {
    app.post('/api/education/register/start', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        const name = cleanName(req.body?.name);
        const phone = cleanLeadPhone(req.body?.phone);
        if (name.length < 2) return res.status(400).json({ error: 'Введите имя.' });
        if (!phone) return res.status(400).json({ error: 'Введите номер полностью: +7 и код 700–709, 747, 771, 775–778.' });
        const ip = req.ip || req.socket.remoteAddress || 'unknown';
        const hourAgo = Date.now() - 3600 * 1000;
        const ipHits = (ipLog.get(ip) || []).filter((t) => t > hourAgo);
        if (ipHits.length >= 10) return res.status(429).json({ error: 'Слишком много попыток. Попробуйте позже.' });
        await refreshAccounts();
        if (getAccounts().some((a) => a.phone === phone)) return res.status(409).json({ error: 'Аккаунт с таким номером уже есть. Нажмите «Вход».' });
        const prev = pending.get(phone);
        const sends = (prev?.sends || []).filter((t) => t > hourAgo);
        if (prev && Date.now() - prev.sentAt < RESEND_MS) return res.status(429).json({ error: 'Код уже отправлен. Повторить можно через минуту.', resendIn: Math.ceil((RESEND_MS - (Date.now() - prev.sentAt)) / 1000) });
        if (sends.length >= 5) return res.status(429).json({ error: 'Слишком много кодов для этого номера. Попробуйте через час.' });
        const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
        const info = await deliver(phone, code);
        ipHits.push(Date.now()); ipLog.set(ip, ipHits);
        sends.push(Date.now());
        pending.set(phone, { hash: mac(phone, code), name, exp: Date.now() + CODE_TTL, attempts: 0, sentAt: Date.now(), sends });
        return res.json({ ok: true, resendIn: RESEND_MS / 1000, ...(info.dev && !isProduction ? { devCode: code } : {}) });
      } catch (error) {
        if (error.status === 503) return res.status(503).json({ error: 'Отправка кодов пока не подключена. Напишите нам в WhatsApp.' });
        if (error.status === 502) return res.status(502).json({ error: 'Не удалось отправить код. Проверьте номер и попробуйте ещё раз.' });
        console.error('[education] start failed:', error);
        return res.status(500).json({ error: 'Не удалось отправить код. Попробуйте позже.' });
      }
    });

    app.post('/api/education/register/verify', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        const phone = cleanLeadPhone(req.body?.phone);
        const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
        const entry = phone ? pending.get(phone) : null;
        if (!entry || entry.exp < Date.now()) { if (entry) pending.delete(phone); return res.status(400).json({ error: 'Код устарел. Запросите новый.' }); }
        if (!/^\d{4}$/.test(code)) return res.status(400).json({ error: 'Введите 4 цифры кода.' });
        if (entry.attempts >= MAX_ATTEMPTS) { pending.delete(phone); return res.status(429).json({ error: 'Слишком много неверных попыток. Запросите новый код.' }); }
        if (!same(entry.hash, mac(phone, code))) { entry.attempts += 1; return res.status(400).json({ error: `Неверный код. Осталось попыток: ${MAX_ATTEMPTS - entry.attempts}.` }); }
        pending.delete(phone);
        await refreshAccounts();
        if (getAccounts().some((a) => a.phone === phone)) return res.status(409).json({ error: 'Аккаунт с таким номером уже есть. Нажмите «Вход».' });
        // аккаунт создаётся сразу после верного кода; пароль задаётся следующим шагом (до этого входа по паролю нет: случайный)
        const salt = crypto.randomBytes(16);
        const hash = await hashPassword(crypto.randomBytes(24).toString('hex'), salt);
        const account = {
          id: crypto.randomUUID(), role: 'student', phone, firstName: entry.name, lastName: '', status: 'active',
          studentClass: '', children: [], lessonLink: '', lessonDescription: '',
          salt: salt.toString('base64'), passwordHash: hash.toString('base64'), createdAt: new Date().toISOString(),
        };
        await writeAccounts([...getAccounts(), account]);
        needPassword.set(account.id, Date.now() + PASSWORD_WINDOW);
        setUserSessionCookie(res, account);
        void Promise.resolve(identity?.ensureStid?.(account.id)).catch(() => {});
        void Promise.resolve(identity?.notifyAdmins?.(`🆕 <b>Новая регистрация на /education</b>\n👤 ${entry.name.replace(/[<>&]/g, '')}\n📞 +${phone}`)).catch(() => {});
        return res.json({ ok: true, needPassword: true });
      } catch (error) {
        console.error('[education] verify failed:', error);
        return res.status(500).json({ error: 'Не удалось создать аккаунт. Попробуйте позже.' });
      }
    });

    app.post('/api/education/register/password', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        await refreshAccounts();
        const user = getUserSession(req);
        const exp = user ? needPassword.get(user.account.id) : 0;
        if (!user || !exp || exp < Date.now()) return res.status(403).json({ error: 'Время для создания пароля истекло. Войдите или обратитесь к нам в WhatsApp.' });
        const password = req.body?.password;
        if (typeof password !== 'string' || password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Пароль должен содержать от 8 до 128 символов.' });
        const salt = crypto.randomBytes(16);
        const hash = await hashPassword(password, salt);
        const next = getAccounts().map((a) => (a.id === user.account.id ? { ...a, salt: salt.toString('base64'), passwordHash: hash.toString('base64') } : a));
        await writeAccounts(next);
        needPassword.delete(user.account.id);
        void accountAccess.remember(user.account.id, password);
        return res.json({ ok: true, next: '/student' });
      } catch (error) {
        console.error('[education] password failed:', error);
        return res.status(500).json({ error: 'Не удалось сохранить пароль. Попробуйте ещё раз.' });
      }
    });
  }
  return { register };
}
