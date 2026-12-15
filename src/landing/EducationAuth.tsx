import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { ArrowLeft, KeyRound, LogIn, Send } from 'lucide-react';
import PhoneInput from '../shared/PhoneInput';
import { fullPhone, phoneProblem, prefixOk } from '../shared/phone';
import { EducationShell } from './Education';

const FIELD = 'w-full rounded-2xl border-2 border-[#BFDBFE] bg-white px-4 py-3.5 text-base font-semibold text-navy outline-none transition focus:border-[#2563EB] focus:shadow-[0_0_0_4px_rgba(37,99,235,.15)]';
const LABEL = 'mb-1.5 block text-left text-sm font-bold text-navy';

async function post(url: string, body: unknown) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data?.error || 'Не удалось выполнить запрос. Попробуйте ещё раз.'), { data });
  return data;
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="w-full">
      <img src="/static/st-logo-3d.webp" alt="Study Task" width={120} height={84} className="mx-auto h-20 w-auto object-contain" />
      <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy">{title}</h1>
      {subtitle && <p className="mt-2 text-base text-slate-600">{subtitle}</p>}
      <div className="mt-7 rounded-3xl border-2 border-[#BFDBFE] bg-white/90 p-5 text-left shadow-[0_5px_0_#93C5FD] backdrop-blur sm:p-6">{children}</div>
      <a href="/education/" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-primary"><ArrowLeft className="h-4 w-4" /> Назад</a>
    </div>
  );
}
const Err = ({ text }: { text: string }) => text ? <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{text}</p> : null;

/* ───────── Вход ───────── */
export function EducationLogin() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = phoneProblem(phone);
    if (problem) { if (prefixOk(phone)) setError(problem); return; }
    if (!password) { setError('Введите пароль.'); return; }
    setBusy(true); setError('');
    try {
      const data = await post('/api/auth/login', { phone: fullPhone(phone), password });
      const role = data?.account?.role;
      window.location.assign(role === 'teacher' ? '/teacher/' : role === 'parent' ? '/parent' : '/student');
    } catch (err: any) { setError(err.message); setBusy(false); }
  };

  return (
    <EducationShell>
      <Card title="Вход" subtitle="Введите номер телефона и пароль">
        <form onSubmit={submit} noValidate>
          <label className={LABEL} htmlFor="edu-phone">Номер телефона</label>
          <PhoneInput id="edu-phone" className={FIELD} value={phone} onChange={(d) => { setPhone(d); setError(''); }} invalid={Boolean(phoneProblem(phone, Boolean(error)))} autoFocus />
          <label className={`${LABEL} mt-4`} htmlFor="edu-pass">Пароль</label>
          <input id="edu-pass" type="password" autoComplete="current-password" className={FIELD} value={password} maxLength={128} onChange={(e) => { setPassword(e.target.value); setError(''); }} />
          <Err text={error} />
          <button type="submit" disabled={busy} className="lp-btn lp-btn-primary mt-6 w-full disabled:opacity-60"><LogIn className="h-5 w-5" /> {busy ? 'Входим…' : 'Войти'}</button>
        </form>
        <p className="mt-5 text-center text-sm text-slate-600">Нет аккаунта? <a href="/education/register" className="font-bold text-primary">Регистрация</a></p>
      </Card>
    </EducationShell>
  );
}

/* ───────── Регистрация: имя + телефон → код → пароль ───────── */
type Step = 'form' | 'code' | 'password';

export function EducationRegister() {
  const [step, setStep] = useState<Step>('form');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);
  useEffect(() => { if (step === 'code') codeRef.current?.focus(); }, [step]);

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    if (name.trim().length < 2) { setError('Введите имя.'); return; }
    const problem = phoneProblem(phone);
    if (problem) { if (prefixOk(phone)) setError(problem); return; }
    setBusy(true); setError('');
    try {
      const data = await post('/api/education/register/start', { name: name.trim(), phone: fullPhone(phone) });
      setWait(data.resendIn || 60); setCode(''); setStep('code');
      setHint(data.devCode ? `Режим разработки: код ${data.devCode}` : '');
    } catch (err: any) {
      if (err.data?.resendIn) { setWait(err.data.resendIn); setStep('code'); }
      setError(err.message);
    } finally { setBusy(false); }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(code)) { setError('Введите 4 цифры кода.'); return; }
    setBusy(true); setError('');
    try { await post('/api/education/register/verify', { phone: fullPhone(phone), code }); setStep('password'); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) { setError('Пароль должен быть не короче 8 символов.'); return; }
    if (password !== password2) { setError('Пароли не совпадают.'); return; }
    setBusy(true); setError('');
    try { const data = await post('/api/education/register/password', { password }); window.location.assign(data.next || '/student'); }
    catch (err: any) { setError(err.message); setBusy(false); }
  };

  if (step === 'password') {
    return (
      <EducationShell>
        <Card title="Создайте пароль" subtitle="Аккаунт создан. Придумайте пароль для входа">
          <form onSubmit={savePassword} noValidate>
            <label className={LABEL} htmlFor="edu-p1">Пароль (от 8 символов)</label>
            <input id="edu-p1" type="password" autoComplete="new-password" className={FIELD} value={password} maxLength={128} autoFocus onChange={(e) => { setPassword(e.target.value); setError(''); }} />
            <label className={`${LABEL} mt-4`} htmlFor="edu-p2">Повторите пароль</label>
            <input id="edu-p2" type="password" autoComplete="new-password" className={FIELD} value={password2} maxLength={128} onChange={(e) => { setPassword2(e.target.value); setError(''); }} />
            <Err text={error} />
            <button type="submit" disabled={busy} className="lp-btn lp-btn-primary mt-6 w-full disabled:opacity-60"><KeyRound className="h-5 w-5" /> {busy ? 'Сохраняем…' : 'Сохранить и войти'}</button>
          </form>
        </Card>
      </EducationShell>
    );
  }

  if (step === 'code') {
    return (
      <EducationShell>
        <Card title="Введите код" subtitle={`Мы отправили 4-значный код на +7 ${phone.slice(0, 3)} ${phone.slice(3, 6)} ${phone.slice(6, 8)} ${phone.slice(8)}`}>
          <form onSubmit={verify} noValidate>
            <label className={LABEL} htmlFor="edu-code">Код из сообщения</label>
            <input id="edu-code" ref={codeRef} inputMode="numeric" autoComplete="one-time-code" maxLength={4} placeholder="••••" className={`${FIELD} text-center font-display text-3xl tracking-[.6em]`} value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(''); }} />
            {hint && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{hint}</p>}
            <Err text={error} />
            <button type="submit" disabled={busy || code.length < 4} className="lp-btn lp-btn-primary mt-6 w-full disabled:opacity-60">{busy ? 'Проверяем…' : 'Подтвердить'}</button>
          </form>
          <button type="button" disabled={wait > 0 || busy} onClick={() => sendCode()} className="mt-4 w-full text-center text-sm font-bold text-primary disabled:text-slate-400">
            {wait > 0 ? `Отправить код ещё раз через ${wait} с` : 'Отправить код ещё раз'}
          </button>
          <button type="button" onClick={() => { setStep('form'); setError(''); setHint(''); }} className="mt-2 w-full text-center text-sm font-semibold text-slate-500">Изменить номер</button>
        </Card>
      </EducationShell>
    );
  }

  return (
    <EducationShell>
      <Card title="Регистрация" subtitle="Укажите имя и номер телефона, мы отправим код">
        <form onSubmit={sendCode} noValidate>
          <label className={LABEL} htmlFor="edu-name">Имя</label>
          <input id="edu-name" autoComplete="given-name" className={FIELD} value={name} maxLength={80} autoFocus onChange={(e) => { setName(e.target.value); setError(''); }} />
          <label className={`${LABEL} mt-4`} htmlFor="edu-phone">Номер телефона</label>
          <PhoneInput id="edu-phone" className={FIELD} value={phone} onChange={(d) => { setPhone(d); setError(''); }} invalid={Boolean(phoneProblem(phone, Boolean(error)))} />
          <Err text={error} />
          <button type="submit" disabled={busy} className="lp-btn lp-btn-primary mt-6 w-full disabled:opacity-60"><Send className="h-5 w-5" /> {busy ? 'Отправляем…' : 'Отправить код'}</button>
        </form>
        <p className="mt-5 text-center text-sm text-slate-600">Уже есть аккаунт? <a href="/education/login" className="font-bold text-primary">Вход</a></p>
      </Card>
    </EducationShell>
  );
}
