import { ReactNode, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, RotateCcw, X } from 'lucide-react';
import '../landing/landing.css';

/* Тест к пособию «10 из 10»: /book-test?t=<личная ссылка из Telegram-бота>&n=<номер теста>.
   Каждый раз сервер отдаёт 10 случайных заданий из банка темы, порядок заданий и вариантов тоже случайный. */
type Question = { text: string; options: string[] };
type Loaded = { name: string; test: number; title: string; passScore: number; attemptId: string; questions: Question[] };
type Review = { correct: number; picked: number; ok: boolean; why: string };
type Result = { score: number; passed: boolean; nextOpen: boolean; best: number; review: Review[] };
const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export default function BookTest() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const token = params.get('t') || '';
  const n = Number(params.get('n')) || 1;
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setData(null); setError(''); setIdx(0); setAnswers([]); setResult(null);
    fetch(`/api/book/test?t=${encodeURIComponent(token)}&n=${n}`).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || 'Не удалось загрузить тест.');
      setData(d); setAnswers(new Array(d.questions.length).fill(-1));
    }).catch((e) => setError(e.message));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!data) return;
    setBusy(true);
    try {
      const r = await fetch('/api/book/test/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, attemptId: data.attemptId, answers }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || 'Не удалось сохранить результат.');
      setResult(d);
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const shell = (children: ReactNode) => (
    <div className="lp lp-hero min-h-screen px-4 py-6">
      <div className="mx-auto w-full max-w-xl">
        <div className="mb-5 flex items-center gap-3">
          <img src="/static/st-logo-3d.webp" alt="Study Task" width={56} height={40} className="h-10 w-auto object-contain" />
          <div className="text-left"><div className="text-xs font-bold uppercase tracking-wide text-muted">Пособие «10 из 10» · Математическая грамотность</div>{data && <div className="font-display text-sm font-extrabold text-navy">Тест {data.test}. {data.title}</div>}</div>
        </div>
        {children}
      </div>
    </div>
  );
  const card = 'rounded-3xl border-2 border-[#BFDBFE] bg-white p-5 shadow-[0_5px_0_#93C5FD] sm:p-6';

  if (error && !result) return shell(<div className={card}><p className="font-bold text-rose-700">{error}</p><p className="mt-2 text-sm text-slate-600">Вернитесь в Telegram-бот и нажмите «Открыть тест».</p></div>);
  if (!data) return shell(<div className={card}><p className="font-semibold text-navy">Загружаем тест…</p></div>);

  if (result) {
    return shell(
      <div className="space-y-4">
        <div className={`${card} text-center`}>
          <div className="font-display text-5xl font-extrabold text-primary">{result.score}<span className="text-2xl text-muted"> / {data.questions.length}</span></div>
          <p className="mt-3 text-lg font-bold text-navy">{result.passed ? (result.nextOpen ? 'Отлично! Следующий тест открыт 🎉' : 'Отлично! 🎉') : `Нужно набрать ${data.passScore} из 10, чтобы открыть следующий тест`}</p>
          <p className="mt-1 text-sm text-slate-600">Лучший результат: {result.best} из 10. Результат отправлен в Telegram.</p>
          <button type="button" onClick={load} className="lp-btn lp-btn-primary mt-5 w-full"><RotateCcw className="h-5 w-5" /> Пройти ещё раз (новые задания)</button>
        </div>
        {data.questions.map((q, i) => {
          const r = result.review[i];
          return (
            <div key={i} className={card}>
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white ${r.ok ? 'bg-green-600' : 'bg-rose-600'}`}>{r.ok ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}</span>
                <div className="text-left">
                  <p className="font-bold text-navy">{i + 1}. {q.text}</p>
                  <p className="mt-2 text-sm text-slate-700">Верный ответ: <b>{LETTERS[r.correct]}. {q.options[r.correct]}</b></p>
                  {!r.ok && <p className="text-sm text-slate-600">Ваш ответ: {r.picked >= 0 ? `${LETTERS[r.picked]}. ${q.options[r.picked]}` : 'не выбран'}</p>}
                  <p className="mt-2 rounded-xl bg-[#EFF6FF] px-3 py-2 text-sm text-navy">{r.why}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>,
    );
  }

  const q = data.questions[idx]; const last = idx === data.questions.length - 1; const done = answers.filter((a) => a >= 0).length;
  return shell(
    <div className={card}>
      <div className="mb-4">
        <div className="flex justify-between text-xs font-bold text-muted"><span>Вопрос {idx + 1} из {data.questions.length}</span><span>Отвечено: {done}</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#DBEAFE]"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((idx + 1) / data.questions.length) * 100}%` }} /></div>
      </div>
      <p className="text-left font-display text-xl font-extrabold leading-snug text-navy">{q.text}</p>
      <div className="mt-5 grid gap-3">
        {q.options.map((o, i) => {
          const on = answers[idx] === i;
          return (
            <button key={i} type="button" onClick={() => setAnswers((a) => a.map((v, k) => (k === idx ? i : v)))}
              className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-base font-bold transition ${on ? 'border-primary bg-[#DBEAFE] text-navy shadow-[0_3px_0_#93C5FD]' : 'border-[#BFDBFE] bg-white text-navy hover:bg-[#EFF6FF]'}`}>
              <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm ${on ? 'bg-primary text-white' : 'bg-[#EFF6FF] text-primary'}`}>{LETTERS[i]}</span>{o}
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}
      <div className="mt-6 flex gap-3">
        <button type="button" disabled={idx === 0} onClick={() => setIdx(idx - 1)} className="lp-btn lp-btn-ghost !px-4 disabled:opacity-40" aria-label="Назад"><ArrowLeft className="h-5 w-5" /></button>
        {last
          ? <button type="button" disabled={busy || done < data.questions.length} onClick={submit} className="lp-btn lp-btn-primary flex-1 disabled:opacity-50">{busy ? 'Проверяем…' : done < data.questions.length ? `Ответьте на все вопросы (${done}/${data.questions.length})` : 'Завершить тест'}</button>
          : <button type="button" onClick={() => setIdx(idx + 1)} className="lp-btn lp-btn-primary flex-1">Далее <ArrowRight className="h-5 w-5" /></button>}
      </div>
    </div>,
  );
}
