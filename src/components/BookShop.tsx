import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, Loader2, MessageCircle, Send, Smartphone, QrCode, X, ListChecks, PlayCircle, FileText } from 'lucide-react';
import '../landing/landing.css';

/* Страница продажи пособия «10 из 10: Математическая грамотность. ЕНТ 2027» (/posobie).
   Заказ → счёт в QutPay (Kaspi: QR/ссылка или счёт на телефон) → подтверждение по webhook → пособие приходит в Telegram-боте. */
type Order = { token: string; code: string; amount: number; name: string; phone: string; status: 'pending' | 'paid' | 'rejected'; delivered: boolean; claimedPaid: boolean; autoPay: boolean; botUrl: string; whatsapp: string };
type Step = 'form' | 'pay' | 'wait' | 'done';
const HEAD = { fontFamily: "Manrope, 'Golos Text', ui-sans-serif, system-ui, sans-serif" };
const KEY = 'st_book_order';
const SHOTS = [
  { src: '/posobie/p1.jpg', cap: 'Обложка' }, { src: '/posobie/p2.jpg', cap: 'Содержание' }, { src: '/posobie/p3.jpg', cap: 'Теория без лишнего' },
  { src: '/posobie/p4.jpg', cap: 'Разбор примеров' }, { src: '/posobie/p5.jpg', cap: 'Тема с диаграммами' }, { src: '/posobie/p6.jpg', cap: 'Как читать диаграммы' },
];
const TOPICS = ['Логические задания с числовыми значениями', 'Текстовые задачи: уравнения и буквенные выражения', 'Проценты. Круговые и столбчатые диаграммы', 'Среднее арифметическое, размах, медиана и мода', 'Таблицы, множества, комбинаторика, вероятность', 'Изменение одной величины в зависимости от другой', 'Последовательности и анализ данных в таблицах', 'Геометрические и нестандартные задачи', 'Площадь и периметр фигур', 'Площадь поверхности геометрических тел'];
const FAQ = [
  ['Как я получу пособие?', 'После оплаты откройте нашего Telegram-бота по кнопке на этой странице и нажмите «Запустить». Бот пришлёт PDF-файл, он останется у вас в чате, его можно скачать и распечатать.'],
  ['Как оплатить?', 'Через Kaspi. Можно перейти на страницу оплаты (QR или ссылка в приложении Kaspi.kz) или получить счёт прямо в приложение Kaspi.kz на ваш номер телефона. Оплата проходит за несколько секунд, подтверждение автоматическое.'],
  ['Как работают тесты?', 'После каждой темы есть тест из 10 вопросов в Telegram-кабинете, вопросы каждый раз случайные из большой базы. Тест темы открывается кодом из пособия (буквы верных ответов к заданиям «Тренируемся»), а со второго теста нужно набрать 8 из 10 в предыдущем.'],
  ['Оплатил, а пособие не пришло', 'Подождите минуту и нажмите «Проверить оплату» на этой странице. Если файла всё равно нет, напишите нам в WhatsApp, мы разберёмся и пришлём вручную.'],
  ['Для кого пособие?', 'Для тех, кто готовится к обязательному предмету «Математическая грамотность» на ЕНТ 2027: от простых тем к сложным, до уверенных 10 из 10.'],
];

const fmt = (n: number) => n.toLocaleString('ru-RU').replace(/ /g, ' ');
const store = (v: string | null) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* приватный режим */ } };
const saved = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((data as { error?: string }).error || 'Ошибка. Попробуйте ещё раз.'), { manual: (data as { manual?: boolean }).manual });
  return data as T;
}

export default function BookShop() {
  const [price, setPrice] = useState(1990);
  const [open, setOpen] = useState(false); const [step, setStep] = useState<Step>('form');
  const [order, setOrder] = useState<Order | null>(null);
  const [name, setName] = useState(''); const [phone, setPhone] = useState('+7 ');
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [info, setInfo] = useState('');
  const [shot, setShot] = useState(-1); const [faq, setFaq] = useState(0);
  const poll = useRef<number | null>(null);

  useEffect(() => { document.title = 'Пособие «10 из 10: Математическая грамотность» ЕНТ 2027 | Study Task'; api<{ price: number }>('/api/book/shop/info').then((d) => setPrice(d.price)).catch(() => {}); }, []);

  const apply = useCallback((o: Order) => {
    setOrder(o);
    setStep(o.status === 'paid' ? 'done' : 'wait');
    if (o.status === 'paid') store(o.token);
  }, []);
  const refresh = useCallback(async (token: string, check = true) => {
    try { apply(await api<Order>(`/api/book/shop/order/${token}${check ? '?check=1' : ''}`)); } catch { store(null); }
  }, [apply]);

  /* возврат со страницы оплаты (?order=…) или сохранённый заказ */
  useEffect(() => {
    const q = new URLSearchParams(window.location.search); const token = q.get('order') || saved();
    if (!token) return;
    setOpen(true); setStep('wait'); void refresh(token);
    if (q.get('failed')) setErr('Оплата не прошла. Можно попробовать ещё раз.');
  }, [refresh]);
  /* пока ждём оплату, спрашиваем статус каждые 5 секунд */
  useEffect(() => {
    if (step !== 'wait' || !order) return undefined;
    poll.current = window.setInterval(() => { void refresh(order.token); }, 5000);
    return () => { if (poll.current) window.clearInterval(poll.current); };
  }, [step, order, refresh]);
  useEffect(() => { document.body.style.overflow = open || shot >= 0 ? 'hidden' : ''; return () => { document.body.style.overflow = ''; }; }, [open, shot]);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setBusy('order');
    try { const o = await api<Order>('/api/book/shop/order', { name, phone, website: String(new FormData(e.currentTarget).get('website') || '') }); store(o.token); setOrder(o); setStep(o.status === 'paid' ? 'done' : 'pay'); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(''); }
  };
  const pay = async (kind: 'qr' | 'phone') => {
    if (!order) return; setErr(''); setInfo(''); setBusy(kind);
    try {
      const r = await api<Order & { payUrl: string; pushed: boolean; paid?: boolean }>(`/api/book/shop/order/${order.token}/pay`, { kind });
      if (r.paid) { apply(r); return; }
      if (kind === 'qr' && r.payUrl) { window.location.href = r.payUrl; return; }
      setInfo('Счёт отправлен в приложение Kaspi.kz. Откройте его, оплатите и вернитесь сюда: страница обновится сама.'); setStep('wait');
    } catch (x) { setErr((x as Error).message); if ((x as { manual?: boolean }).manual) setOrder({ ...order, autoPay: false }); } finally { setBusy(''); }
  };
  const iPaid = async () => { if (!order) return; setBusy('paid'); try { apply(await api<Order>(`/api/book/shop/order/${order.token}/paid`, {})); setInfo('Спасибо! Мы проверяем оплату и пришлём пособие в Telegram.'); } catch (x) { setErr((x as Error).message); } finally { setBusy(''); } };
  const start = () => { setErr(''); setInfo(''); if (!order) setStep('form'); setOpen(true); };

  const BuyButton = ({ className = '' }: { className?: string }) => (
    <button type="button" onClick={start} className={`lp-btn lp-btn-primary ${className}`}>Купить за {fmt(price)} ₸</button>
  );

  return (
    <div className="lp" style={{ paddingBottom: 84 }}>
      <header className="lp-header"><div className="lp-wrap flex h-16 items-center justify-between">
        <a href="/" className="flex items-center gap-2.5" aria-label="Study Task"><img src="/static/st-logo-3d.webp" alt="" className="h-10 w-10" /><span className="text-lg font-extrabold text-[#172554]" style={HEAD}>Study Task</span></a>
        <BuyButton className="!min-h-[44px] !px-5 !py-2.5 !text-sm" />
      </div></header>

      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-[#DBEAFE] opacity-70 blur-3xl" />
        <div className="lp-wrap relative grid items-center gap-10 py-12 lg:grid-cols-2 lg:py-20">
          <div>
            <span className="lp-eyebrow">ЕНТ 2027 · обязательный предмет</span>
            <h1 className="mt-4 text-[2.4rem] font-extrabold leading-[1.05] tracking-tight text-[#172554] sm:text-6xl" style={HEAD}>10 из 10<br /><span className="text-[#2563EB]">Математическая грамотность</span></h1>
            <p className="mt-5 max-w-lg text-lg text-[#1E3A5F]">Пособие по заданиям ЕНТ: темы, разбор типовых задач, тренировка и тесты в Telegram. От простого к сложному, до максимума.</p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <BuyButton />
              <div><div className="text-3xl font-extrabold text-[#172554]" style={HEAD}>{fmt(price)} ₸</div><div className="text-sm text-[#64748B]">PDF, приходит в Telegram сразу после оплаты</div></div>
            </div>
            <ul className="mt-7 grid max-w-lg gap-2.5 text-[15px] font-medium text-[#172554]">
              {['46 страниц: 10 тем и пробный тест', 'Теория без лишнего и пошаговый разбор примеров', 'Тренировка к каждой теме с ответами', 'Тесты по 10 вопросов из базы более чем в 500 заданий'].map((t) => (
                <li key={t} className="flex items-start gap-2.5"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#2563EB] text-white"><Check className="h-3 w-3" strokeWidth={3} /></span>{t}</li>
              ))}
            </ul>
          </div>
          <button type="button" onClick={() => setShot(0)} className="mx-auto block w-full max-w-[420px] rotate-2 rounded-3xl border-2 border-[#BFDBFE] bg-white p-2 transition hover:rotate-0" style={{ boxShadow: '0 8px 0 #93C5FD' }} aria-label="Открыть обложку">
            <img src="/posobie/p1.jpg" alt="Обложка пособия «10 из 10»" className="w-full rounded-2xl" />
          </button>
        </div>
      </section>

      <section className="lp-section bg-white"><div className="lp-wrap">
        <h2 className="lp-h2">Что внутри</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[[FileText, 'Теория', 'Коротко и простым языком, только то, что встречается на ЕНТ.'], [ListChecks, 'Разбор примеров', 'Типовые задачи по шагам: от простых к сложным.'], [PlayCircle, 'Тренируемся', 'Шесть заданий к каждой теме, ответы внизу страницы.'], [Send, 'Тесты в Telegram', '10 случайных вопросов, результат сразу, объяснения к ответам.']].map(([Icon, t, d]) => {
            const I = Icon as typeof FileText; return (
              <div key={t as string} className="rounded-3xl border-2 border-[#BFDBFE] bg-[#EFF6FF] p-5" style={{ boxShadow: '0 4px 0 #BFDBFE' }}>
                <I className="h-7 w-7 text-[#2563EB]" /><div className="mt-3 text-lg font-extrabold text-[#172554]" style={HEAD}>{t as string}</div><p className="mt-1 text-[15px] text-[#1E3A5F]">{d as string}</p>
              </div>);
          })}
        </div>
        <h3 className="mt-12 text-xl font-extrabold text-[#172554]" style={HEAD}>10 тем пособия</h3>
        <ol className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {TOPICS.map((t, i) => (<li key={t} className="flex items-center gap-3 rounded-2xl border border-[#E2ECFB] bg-[#FAFCFF] px-4 py-3 text-[15px] font-semibold text-[#172554]"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#2563EB] text-sm font-extrabold text-white" style={HEAD}>{i + 1}</span>{t}</li>))}
        </ol>
      </div></section>

      <section className="lp-section"><div className="lp-wrap">
        <h2 className="lp-h2">Страницы пособия</h2>
        <p className="mt-3 max-w-xl text-[#64748B]">Нажмите на страницу, чтобы рассмотреть её крупнее.</p>
        <div className="-mx-5 mt-8 flex snap-x gap-4 overflow-x-auto px-5 pb-6 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0">
          {SHOTS.map((s, i) => (
            <button key={s.src} type="button" onClick={() => setShot(i)} className="w-[72%] shrink-0 snap-center rounded-3xl border-2 border-[#BFDBFE] bg-white p-2 text-left transition hover:-translate-y-1 sm:w-[44%] lg:w-auto" style={{ boxShadow: '0 5px 0 #BFDBFE' }}>
              <img src={s.src} alt={s.cap} loading="lazy" className="w-full rounded-2xl" /><div className="px-2 pb-1 pt-2 text-sm font-bold text-[#172554]">{s.cap}</div>
            </button>))}
        </div>
      </div></section>

      <section className="lp-section bg-white"><div className="lp-wrap">
        <h2 className="lp-h2">Как получить</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[['Оплатите в Kaspi', 'QR или ссылка, либо счёт прямо в приложение Kaspi.kz на ваш номер.', QrCode], ['Откройте бота', 'Нажмите «Запустить» в Telegram-боте Study Task. Пособие придёт файлом.', Send], ['Проходите тесты', 'Кабинет с тестами откроется в Telegram, прямо с телефона.', BookOpen]].map(([t, d, Icon], i) => {
            const I = Icon as typeof QrCode; return (
              <div key={t as string} className="rounded-3xl border-2 border-[#BFDBFE] bg-white p-6" style={{ boxShadow: '0 5px 0 #BFDBFE' }}>
                <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#2563EB] font-extrabold text-white" style={HEAD}>{i + 1}</span><I className="h-6 w-6 text-[#2563EB]" /></div>
                <div className="mt-4 text-lg font-extrabold text-[#172554]" style={HEAD}>{t as string}</div><p className="mt-1 text-[15px] text-[#1E3A5F]">{d as string}</p>
              </div>);
          })}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-4"><BuyButton /><span className="text-sm text-[#64748B]">Оплата через Kaspi, {fmt(price)} ₸ один раз</span></div>
      </div></section>

      <section className="lp-section"><div className="lp-wrap max-w-3xl">
        <h2 className="lp-h2">Вопросы</h2>
        <div className="mt-6 grid gap-3">
          {FAQ.map(([q, a], i) => (
            <div key={q} className="rounded-2xl border-2 border-[#BFDBFE] bg-white">
              <button type="button" onClick={() => setFaq(faq === i ? -1 : i)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-[16px] font-extrabold text-[#172554]" style={HEAD} aria-expanded={faq === i}>{q}<ChevronDown className={`h-5 w-5 shrink-0 text-[#2563EB] transition ${faq === i ? 'rotate-180' : ''}`} /></button>
              {faq === i && <p className="px-5 pb-4 text-[15px] leading-relaxed text-[#1E3A5F]">{a}</p>}
            </div>))}
        </div>
        <p className="mt-8 text-[15px] text-[#64748B]">Остались вопросы? Напишите нам в <a className="font-bold text-[#2563EB] underline" href="https://wa.me/77000373431" target="_blank" rel="noreferrer">WhatsApp</a> или в Instagram <a className="font-bold text-[#2563EB] underline" href="https://instagram.com/studytask.kz" target="_blank" rel="noreferrer">@studytask.kz</a>.</p>
      </div></section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E2ECFB] bg-white/95 px-4 py-3 backdrop-blur sm:hidden">
        <div className="flex items-center gap-3"><div className="text-xl font-extrabold text-[#172554]" style={HEAD}>{fmt(price)} ₸</div><BuyButton className="!min-h-[48px] flex-1 !py-3" /></div>
      </div>

      {shot >= 0 && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#172554]/80 p-4" onClick={() => setShot(-1)} role="dialog" aria-label="Страница пособия">
          <img src={SHOTS[shot].src} alt={SHOTS[shot].cap} className="max-h-full max-w-full rounded-2xl bg-white shadow-2xl" />
          <button type="button" onClick={() => setShot(-1)} aria-label="Закрыть" className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white text-[#172554]"><X className="h-5 w-5" /></button>
        </div>)}

      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#172554]/60 p-0 sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget && step !== 'wait') setOpen(false); }} role="dialog" aria-modal="true" aria-label="Покупка пособия">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-6 sm:rounded-3xl" style={{ boxShadow: '0 8px 0 #93C5FD' }}>
            <div className="flex items-start justify-between gap-3">
              <div><div className="text-xl font-extrabold text-[#172554]" style={HEAD}>{step === 'done' ? 'Оплата получена 🎉' : 'Пособие «10 из 10»'}</div>{step !== 'done' && <div className="text-sm text-[#64748B]">{fmt(price)} ₸ · PDF в Telegram</div>}</div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Закрыть" className="grid h-10 w-10 place-items-center rounded-full text-[#64748B] hover:bg-[#EFF6FF]"><X className="h-5 w-5" /></button>
            </div>
            {err && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-[14px] font-semibold text-rose-700">{err}</p>}
            {info && <p className="mt-4 rounded-xl bg-[#EFF6FF] px-3 py-2 text-[14px] font-semibold text-[#1E3A5F]">{info}</p>}

            {step === 'form' && (
              <form onSubmit={submit} className="mt-5 grid gap-3">
                <label className="grid gap-1 text-sm font-bold text-[#172554]">Ваше имя<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={60} autoComplete="name" className="h-12 rounded-xl border-2 border-[#BFDBFE] px-3 text-base font-medium outline-none focus:border-[#2563EB]" placeholder="Айгуль" /></label>
                <label className="grid gap-1 text-sm font-bold text-[#172554]">Номер телефона (для счёта Kaspi)<input value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" autoComplete="tel" className="h-12 rounded-xl border-2 border-[#BFDBFE] px-3 text-base font-medium outline-none focus:border-[#2563EB]" placeholder="+7 700 000 00 00" /></label>
                <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
                <button type="submit" disabled={busy === 'order'} className="lp-btn lp-btn-primary mt-1 w-full disabled:opacity-60">{busy === 'order' ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Перейти к оплате'}</button>
                <p className="text-xs text-[#64748B]">Номер нужен, чтобы выставить счёт в Kaspi и найти ваш заказ. Мы не передаём его третьим лицам.</p>
              </form>)}

            {step === 'pay' && order && (
              <div className="mt-5 grid gap-3">
                <p className="text-[15px] text-[#1E3A5F]">Заказ <b>№{order.code}</b> для {order.name}. Как удобнее оплатить?</p>
                {order.autoPay ? (<>
                  <button type="button" onClick={() => pay('qr')} disabled={Boolean(busy)} className="lp-btn lp-btn-primary w-full disabled:opacity-60">{busy === 'qr' ? <Loader2 className="h-5 w-5 animate-spin" /> : <><QrCode className="h-5 w-5" /> Оплатить через Kaspi</>}</button>
                  <button type="button" onClick={() => pay('phone')} disabled={Boolean(busy)} className="lp-btn lp-btn-ghost w-full disabled:opacity-60">{busy === 'phone' ? <Loader2 className="h-5 w-5 animate-spin" /> : <><Smartphone className="h-5 w-5" /> Счёт на мой телефон в Kaspi</>}</button>
                  <p className="text-xs text-[#64748B]">Откроется страница оплаты Kaspi (QR или ссылка). Или мы отправим счёт в приложение Kaspi.kz на номер {order.phone}.</p>
                </>) : (<>
                  <p className="rounded-xl bg-[#EFF6FF] px-3 py-3 text-[14px] text-[#1E3A5F]">Автоматическая оплата скоро заработает. Пока напишите нам в WhatsApp, мы отправим реквизиты для оплаты и пришлём пособие.</p>
                  <a className="lp-btn lp-btn-primary w-full" href={`https://wa.me/${order.whatsapp}?text=${encodeURIComponent(`Здравствуйте! Хочу купить пособие «10 из 10». Заказ №${order.code}, ${order.name}`)}`} target="_blank" rel="noreferrer"><MessageCircle className="h-5 w-5" /> Написать в WhatsApp</a>
                  <button type="button" onClick={iPaid} disabled={busy === 'paid'} className="lp-btn lp-btn-ghost w-full">Я уже оплатил</button>
                </>)}
              </div>)}

            {step === 'wait' && order && (
              <div className="mt-5 grid gap-3 text-center">
                <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#2563EB]" />
                <div className="text-lg font-extrabold text-[#172554]" style={HEAD}>Ждём подтверждения оплаты</div>
                <p className="text-[15px] text-[#1E3A5F]">Заказ №{order.code}. Страница обновится сама, как только оплата пройдёт. Можно сразу открыть бота: пособие придёт туда автоматически.</p>
                <a className="lp-btn lp-btn-primary w-full" href={order.botUrl} target="_blank" rel="noreferrer"><Send className="h-5 w-5" /> Открыть бота в Telegram</a>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void refresh(order.token)} className="lp-btn lp-btn-ghost !min-h-[46px] !px-3 !py-2 !text-sm">Проверить оплату</button>
                  <button type="button" onClick={() => { setStep('pay'); setInfo(''); }} className="lp-btn lp-btn-ghost !min-h-[46px] !px-3 !py-2 !text-sm">Оплатить заново</button>
                </div>
                <button type="button" onClick={iPaid} disabled={busy === 'paid'} className="text-sm font-bold text-[#2563EB] underline">Оплатил, но не пришло</button>
              </div>)}

            {step === 'done' && order && (
              <div className="mt-5 grid gap-3">
                <p className="text-[15px] text-[#1E3A5F]">Спасибо, {order.name}! {order.delivered ? 'Пособие уже отправлено в Telegram.' : 'Осталось открыть бота: он пришлёт пособие файлом и откроет кабинет с тестами.'}</p>
                <a className="lp-btn lp-btn-primary w-full" href={order.botUrl} target="_blank" rel="noreferrer"><Send className="h-5 w-5" /> {order.delivered ? 'Открыть чат с ботом' : 'Получить пособие в Telegram'}</a>
                <p className="text-xs text-[#64748B]">Нажмите «Запустить» в боте. Если что-то не так, напишите в <a className="font-bold underline" href="https://wa.me/77000373431" target="_blank" rel="noreferrer">WhatsApp</a>, номер заказа №{order.code}.</p>
              </div>)}
          </div>
        </div>)}
    </div>
  );
}
