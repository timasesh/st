import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, MessageCircle, RotateCcw, Share2, SkipForward, XCircle } from 'lucide-react';
import { DIAG5 } from '../data/diagnostics/grade5';
import { Confidence, DiagAnswer, STYLES, analyse, errInfo } from '../shared/diagnostic';
import { QuestionFigure } from '../shared/MathText';
import { whatsappUrl } from '../constants';

const D = DIAG5;
const LETTERS = 'АБВГ';
const CONF: { id: Confidence; label: string; hint: string }[] = [
  { id: 'sure', label: 'Уверен', hint: 'знаю, как решать' },
  { id: 'doubt', label: 'Сомневаюсь', hint: 'не до конца уверен' },
  { id: 'guess', label: 'Угадываю', hint: 'выбрал наугад' },
];
const DIFF = ['', 'Лёгкий', 'Средний', 'Сложный'];

function Radar({ values, labels }: { values: number[]; labels: string[] }) {
  const size = 300, cx = 150, cy = 150, r = 98, n = values.length;
  const pt = (i: number, k: number) => [cx + k * Math.sin((2 * Math.PI * i) / n), cy - k * Math.cos((2 * Math.PI * i) / n)];
  const poly = (k: (i: number) => number) => values.map((_, i) => pt(i, k(i)).map((v) => v.toFixed(1)).join(',')).join(' ');
  return (
    <svg viewBox={`-60 0 ${size + 120} ${size}`} className="mx-auto block h-auto w-full max-w-[420px]" role="img" aria-label="Профиль ученика по шести качествам">
      {[25, 50, 75, 100].map((p) => <polygon key={p} points={poly(() => (r * p) / 100)} fill="none" stroke="currentColor" className="text-border" strokeWidth="1" />)}
      {values.map((_, i) => { const [x, y] = pt(i, r); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="currentColor" className="text-border" />; })}
      {labels.map((l, i) => { const [x, y] = pt(i, r + 26); return <text key={l} x={x} y={y + 4} textAnchor={Math.abs(x - cx) < 8 ? 'middle' : x > cx ? 'start' : 'end'} fontSize="12" fill="currentColor" className="text-navy">{l}</text>; })}
      <polygon points={poly((i) => (r * values[i]) / 100)} fill="currentColor" fillOpacity=".2" stroke="currentColor" strokeWidth="2.5" className="text-primary" />
      {values.map((v, i) => { const [x, y] = pt(i, (r * v) / 100); return <circle key={i} cx={x} cy={y} r="4" fill="currentColor" className="text-primary" />; })}
    </svg>
  );
}

const Bar = ({ pct, tone = 'primary' }: { pct: number; tone?: 'good' | 'mid' | 'bad' | 'primary' }) => (
  <div className="h-2.5 overflow-hidden rounded-full bg-accent-light">
    <div className={`h-full rounded-full ${tone === 'good' ? 'bg-emerald-500' : tone === 'mid' ? 'bg-amber-500' : tone === 'bad' ? 'bg-rose-500' : 'bg-primary'}`} style={{ width: `${Math.max(2, pct)}%` }} />
  </div>
);
const toneOf = (p: number) => (p >= 80 ? 'good' : p >= 60 ? 'mid' : 'bad');

export default function DiagnosticGrade5({ leadId, onRestart }: { leadId: string | null; onRestart: () => void }) {
  const total = D.questions.length;
  const [idx, setIdx] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<number, DiagAnswer>>({});
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const started = useRef(Date.now());
  const sent = useRef(false);
  const leadRef = useRef(leadId);
  leadRef.current = leadId;
  const q = D.questions[idx];

  useEffect(() => { started.current = Date.now(); setPick(null); window.scrollTo({ top: 0 }); }, [idx]);
  useEffect(() => { if (done) window.scrollTo({ top: 0 }); }, [done]);

  const commit = (p: number, conf: Confidence) => {
    const sec = Math.min(300, Math.round((Date.now() - started.current) / 1000));
    setAnswers((prev) => ({ ...prev, [q.id]: { pick: p, conf, sec } }));
    if (idx + 1 >= total) setDone(true); else setIdx(idx + 1);
  };

  const rep = useMemo(() => (done ? analyse(D, answers) : null), [done, answers]);

  useEffect(() => {
    if (!rep || sent.current || !leadRef.current) return;
    sent.current = true;
    const diagnostic = {
      style: STYLES[rep.style].name, accuracy: rep.acc, attention: rep.attention, speed: rep.speed, ready: rep.ready, minutes: rep.minutes,
      errors: Object.fromEntries(Object.entries(rep.errs).map(([k, v]) => [errInfo(D, k)?.name ?? k, v])),
      topics: Object.fromEntries(rep.topics.map((t) => [t.name, t.pct])), growth: rep.top3.map((t) => t.name),
    };
    void fetch(`/api/public/test-leads/${leadRef.current}/result`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ score: rep.right, total: rep.N, missedTopics: rep.topics.filter((t) => t.lost > 0).map((t) => t.name), diagnostic }),
    }).catch(() => undefined);
  }, [rep]);

  const share = async () => {
    const url = `${window.location.origin}/test/5`;
    try {
      if (navigator.share) await navigator.share({ title: 'Диагностика по математике, 5 класс', url });
      else { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2000); }
    } catch { /* окно закрыто */ }
  };

  if (!done) {
    const progress = (idx / total) * 100;
    return (
      <section key={`q${idx}`} className="mt-2 space-y-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm font-bold text-muted">
            <span>Вопрос {idx + 1} из {total}</span>
            <span className="rounded-full border border-border bg-white px-3 py-0.5 text-xs font-extrabold">{DIFF[q.difficulty]}</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-accent-light" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={idx}>
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <div className="clay-card space-y-6 p-6 sm:p-9">
          <p className="text-xs font-extrabold uppercase tracking-wide text-primary">{D.topics[q.topic].name}</p>
          <h2 className="font-display text-2xl font-extrabold leading-snug text-navy sm:text-3xl">{q.question}</h2>
          {q.figure && <QuestionFigure figure={q.figure} maxHeight={320} />}
          <div className="grid gap-3 sm:grid-cols-2">
            {q.choices.map((c, i) => (
              <button key={i} type="button" onClick={() => setPick(i)} aria-pressed={pick === i}
                className={`flex min-h-16 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-lg font-extrabold transition ${pick === i ? 'border-primary bg-primary-light text-navy' : 'border-border bg-white hover:border-primary'}`}>
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm ${pick === i ? 'bg-primary text-white' : 'bg-accent-light text-muted'}`}>{LETTERS[i]}</span>
                <span>{q.figure && /^[А-Г]$/.test(c.text) ? `Фигура ${c.text}` : c.text}</span>
              </button>
            ))}
          </div>
          {pick !== null ? (
            <div className="space-y-3 rounded-2xl border-2 border-primary/30 bg-primary-light p-4">
              <p className="font-display text-lg font-extrabold text-navy">Насколько вы уверены в ответе?</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {CONF.map((c) => (
                  <button key={c.id} type="button" onClick={() => commit(pick, c.id)} className="clay-btn bg-white px-4 py-3 text-center font-extrabold text-navy hover:border-primary">
                    <span className="block text-base">{c.label}</span><span className="block text-xs font-semibold text-muted">{c.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <button type="button" onClick={() => commit(-1, 'guess')} className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-border bg-white px-6 py-3 text-base font-extrabold text-muted transition hover:border-primary hover:text-primary"><SkipForward className="h-5 w-5" /> Не знаю, пропустить</button>
              <p className="text-center text-xs text-muted">Верно или нет, мы не показываем до конца теста. Вернуться назад нельзя.</p>
            </div>
          )}
        </div>
      </section>
    );
  }

  const r = rep!;
  const style = STYLES[r.style];
  const split = [
    { v: r.right, c: 'bg-emerald-500', l: 'верно' },
    { v: r.carelessCount, c: 'bg-amber-500', l: 'по невнимательности' },
    { v: r.wrongCount - r.carelessCount, c: 'bg-violet-500', l: 'пробел в знании' },
  ];
  const readyText = r.ready >= 80 ? 'Готов к 6 классу' : r.ready >= 60 ? 'Почти готов: нужно подтянуть 2–3 темы' : 'Нужно закрыть базу до начала 6 класса';
  const weakNames = r.top3.map((t) => t.name);
  const plan = [
    r.top3[0] && `Дни 1–2. ${r.top3[0].name}: по 10 минут, разбор ошибки из отчёта и 8–10 похожих примеров.`,
    r.top3[1] && `Дни 3–4. ${r.top3[1].name}: то же самое.`,
    r.top3[2] && `День 5. ${r.top3[2].name}.`,
    'День 6. Смешанный набор из 10 задач. Перед ответом ребёнок говорит вслух, как проверит себя.',
    'День 7. Пройти диагностику ещё раз и сравнить результат с первым.',
  ].filter(Boolean) as string[];
  const card = 'clay-card space-y-4 p-6 sm:p-8';

  return (
    <section className="mt-2 space-y-6">
      <div className={`${card} !space-y-5`}>
        <p className="text-sm font-extrabold uppercase tracking-wide text-primary">5 класс · отчёт по диагностике</p>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-display text-6xl font-extrabold leading-none text-navy">{r.right}<span className="text-2xl text-muted"> из {r.N} · {r.acc}%</span></h1>
          <p className="text-sm text-muted">Затрачено {r.minutes} мин</p>
        </div>
        {r.wrongCount > 0 && (
          <div>
            <p className="font-extrabold text-navy">Куда ушли {r.wrongCount} потерянных баллов</p>
            <div className="my-2 flex h-4 overflow-hidden rounded-full bg-accent-light" role="img" aria-label="Распределение ответов">
              {split.map((s) => s.v > 0 && <div key={s.l} className={s.c} style={{ flex: s.v }} />)}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {split.map((s) => <span key={s.l}><i className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-baseline ${s.c}`} /><b className="text-navy">{s.v}</b> {s.l}</span>)}
            </div>
          </div>
        )}
      </div>

      <div className={`${card} grid gap-6 sm:grid-cols-2`}>
        <div><h3 className="font-display text-xl font-extrabold text-navy">Профиль</h3><p className="mb-2 text-sm text-muted">Шесть качеств по результатам теста, 0–100.</p>
          <Radar values={[r.skills.calc, r.skills.concept, r.skills.logic, r.skills.visual, r.attention, r.speed]} labels={['Вычисления', 'Понятия', 'Логика задач', 'Наглядность', 'Внимательность', 'Скорость']} /></div>
        <div className="space-y-3">
          <p className="text-sm text-muted">Стиль решения</p>
          <p className="font-display text-3xl font-extrabold text-primary">{style.name}</p>
          <p className="text-navy">{style.text}</p>
          {([['Внимательность', r.attention, `${r.attention}%`], ['Скорость', r.speed, String(r.speed)], ['Уверенных ответов', r.sureShare, `${r.sureShare}%`]] as [string, number, string][]).map(([l, v, t]) => (
            <div key={l} className="space-y-1"><div className="flex justify-between text-sm"><span>{l}</span><b>{t}</b></div><Bar pct={v} tone={toneOf(v)} /></div>
          ))}
          <p className="text-xs text-muted">Стиль описывает поведение на этом тесте, а не характер ребёнка.</p>
        </div>
      </div>

      {r.wrongCount > 0 && (
        <div className={card}>
          <h3 className="font-display text-xl font-extrabold text-navy">Сколько баллов можно вернуть</h3>
          <p className="text-sm text-muted">Результат, если закрывать причины по очереди.</p>
          {r.steps.map((s, i) => (
            <div key={s.label} className="space-y-1"><div className="flex justify-between text-sm font-bold"><span>{s.label}</span><span>{s.pct}%</span></div><Bar pct={s.pct} tone={i === 0 ? 'mid' : 'good'} /></div>
          ))}
        </div>
      )}

      <div className={`${card} grid gap-6 sm:grid-cols-2`}>
        <div className="space-y-3"><h3 className="font-display text-xl font-extrabold text-navy">Карта тем</h3><p className="text-sm text-muted">От слабых к сильным. Зелёный от 80%, жёлтый от 60%.</p>
          {[...r.topics].sort((a, b) => a.pct - b.pct).map((t) => (
            <div key={t.key} className="space-y-1"><div className="flex justify-between gap-2 text-sm font-bold"><span>{t.name}</span><span>{t.pct}%</span></div><Bar pct={t.pct} tone={toneOf(t.pct)} /><p className="text-xs text-muted">верно {t.right} из {t.n}</p></div>
          ))}</div>
        <div className="space-y-3"><h3 className="font-display text-xl font-extrabold text-navy">Уверенность и правильность</h3><p className="text-sm text-muted">Где ученик знает, а где ему только кажется.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {([[r.conf.sureRight, 'Уверен и прав: знание закреплено', 'bg-emerald-50 text-emerald-800'], [r.conf.sureWrong, 'Уверен, но ошибся: ложная уверенность, самый опасный случай', 'bg-rose-50 text-rose-800'], [r.conf.unsureRight, 'Сомневался, но прав: знает больше, чем думает', 'bg-amber-50 text-amber-800'], [r.conf.unsureWrong, 'Сомневался и ошибся: честный пробел', 'bg-accent-light text-muted']] as [number, string, string][]).map(([n, l, c]) => (
              <div key={l} className={`rounded-2xl p-3 ${c}`}><b className="font-display text-3xl leading-none">{n}</b><p className="mt-1 text-xs font-semibold">{l}</p></div>
            ))}
          </div></div>
      </div>

      {r.top3.length > 0 && (
        <div className={card}>
          <h3 className="font-display text-xl font-extrabold text-navy">Три точки роста</h3><p className="text-sm text-muted">Только то, что даст самый большой прирост.</p>
          {r.top3.map((t, i) => (
            <article key={t.key} className="flex gap-4 rounded-2xl border-2 border-border bg-primary-light p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary font-display font-extrabold text-white">{i + 1}</span>
              <div className="space-y-1.5 text-sm text-navy">
                <h4 className="font-display text-lg font-extrabold">{t.name}</h4>
                <p><b>Что произошло.</b> В задаче «{t.example.q}» выбран ответ «{t.example.text}». {t.example.why}.</p>
                <p><b>Тип ошибки:</b> {errInfo(D, t.dominant)?.name}. Потеряно баллов: {Math.round(t.lost * 10) / 10}.</p>
                <p><b>Что делать 10 минут в день.</b> {t.tip}</p>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className={`${card} !bg-primary-light`}>
        <h3 className="font-display text-xl font-extrabold text-navy">Для родителей</h3>
        <div className="flex flex-wrap items-center gap-4"><span className="font-display text-5xl font-extrabold text-primary">{r.ready}%</span><div><b className="text-navy">{readyText}</b><p className="text-sm text-muted">Готовность к материалу 6 класса по ключевым темам</p></div></div>
        <p className="text-navy"><b>Что мы увидели.</b> {style.parents}{weakNames.length > 0 ? ` Сильнее всего это заметно в темах: ${weakNames.slice(0, 2).join(' и ')}. Это поправимо.` : ' Слабых мест по этой диагностике не найдено.'}</p>
        <div className="text-navy"><b>План на неделю, по 10 минут в день.</b><ol className="mt-1 list-decimal space-y-1 pl-5">{plan.map((p) => <li key={p}>{p}</li>)}</ol></div>
        <div className="text-navy"><b>Как поддержать.</b><ul className="mt-1 list-disc space-y-1 pl-5"><li>Просить проговаривать вслух, как он проверит ответ, а не просто «подумай ещё».</li><li>Хвалить за найденную свою ошибку, не только за верный ответ.</li><li>Не сравнивать с другими детьми и не повышать голос из-за неверного ответа.</li></ul></div>
        <p className="text-navy"><b>Если тема не пошла за неделю.</b> Лучше разобрать её с преподавателем, чем повторять тот же способ дома.</p>
      </div>

      <div className={card}>
        <button type="button" onClick={() => setShowReview((v) => !v)} aria-expanded={showReview} className="clay-btn inline-flex w-full items-center justify-center gap-2 bg-primary px-6 py-4 text-lg font-extrabold text-white hover:bg-primary-dark sm:w-auto">{showReview ? 'Скрыть разбор по вопросам' : 'Разбор по вопросам'}</button>
        {showReview && (
          <ol className="space-y-2">
            {r.rows.map((row) => {
              const qq = D.questions.find((x) => x.id === row.id)!;
              const good = qq.choices[qq.correctIndex].text;
              return (
                <li key={row.id} className="flex items-start gap-3 rounded-xl bg-primary-light px-3 py-2">
                  {row.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />}
                  <div className="text-sm text-navy">
                    <p className="font-bold">{row.id}. {D.topics[row.topic].name}</p>
                    <p>{row.q}</p>
                    {!row.ok && <p className="text-rose-700">Ваш ответ: {row.text}. {row.why}. Верный ответ: {good}.</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="clay-card space-y-4 p-7 text-center sm:p-9" style={{ background: 'var(--color-primary)', borderColor: 'var(--color-primary-dark)' }}>
        <h3 className="font-display text-2xl font-extrabold text-white">Закрыть пробелы вместе с Study Task</h3>
        <p className="text-white/85">Бесплатный пробный урок: разберём слабые темы из отчёта и составим план. Математика 1–11 классов, онлайн.</p>
        <a href={whatsappUrl(`Здравствуйте! Прошёл(ла) диагностику на study-task.kz для 5 класса: ${r.right} из ${r.N}, стиль «${style.name}». Хочу записаться на бесплатный пробный урок.`)} target="_blank" rel="noreferrer"
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 py-4 text-lg font-extrabold text-primary shadow-lg transition hover:-translate-y-0.5 sm:w-auto"><MessageCircle className="h-5 w-5" /> Записаться на пробный урок</a>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="button" onClick={onRestart} className="clay-card-sm inline-flex flex-1 items-center justify-center gap-2 px-5 py-3 font-extrabold text-navy hover:border-primary"><RotateCcw className="h-5 w-5" /> Пройти заново</button>
        <button type="button" onClick={share} className="clay-card-sm inline-flex flex-1 items-center justify-center gap-2 px-5 py-3 font-extrabold text-navy hover:border-primary"><Share2 className="h-5 w-5" /> {copied ? 'Ссылка скопирована' : 'Поделиться тестом'}</button>
      </div>
    </section>
  );
}
