import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, CheckCheck, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { SUBJECT_LIST } from '../shared/subjects';

/* Вкладка «Обратная связь»: все ученики + число новых отчётов преподавателя. При 8 и больше ученик подсвечивается,
   по клику открывается бланк обратной связи (по брендбуку) с автозаполнением и редактированием, печать — в PDF. */

type Person = { id: string; role: string; firstName: string; lastName: string; studentClass?: string; teacherId?: string; status?: string; subjects?: string[]; teacher?: { firstName: string; lastName: string } | null };
type Entry = { id: string; date: string; time: string; attendance?: boolean; attendanceReason?: string; homeworkGrade?: string; topic?: string; nextHomework?: string; testGrade?: string; reported?: boolean; createdAt?: string };
type Summary = Record<string, { count: number; total: number; lastFeedbackAt: string }>;
type Row = { id: string; date: string; topic: string; hw: string; test: string; next: string; att: string; on: boolean };

const THRESHOLD = 8;
const LOGO = '/static/ST.webp';
const dateRu = (key: string) => (key || '').split('-').reverse().join('.');
const todayRu = () => new Date().toLocaleDateString('ru-RU', { timeZone: 'Asia/Almaty', day: '2-digit', month: '2-digit', year: 'numeric' });
const fullName = (p?: { firstName: string; lastName: string } | null) => (p ? `${p.firstName} ${p.lastName}`.trim() : '');
const subjectsOf = (p: Person) => (p.subjects?.length ? p.subjects : ['math']).map((id) => SUBJECT_LIST.find((s) => s.id === id)?.name || id).join(', ');
const tone = (v: string) => { const n = parseInt(v, 10); return Number.isNaN(n) ? '' : n >= 80 ? 'good' : n >= 60 ? 'mid' : 'bad'; };

function toRows(entries: Entry[], since: string): Row[] {
  const reported = entries.filter((e) => e.reported).sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
  let chosen = since ? reported.filter((e) => String(e.createdAt || '') > since) : reported;
  if (!chosen.length) chosen = reported.slice(-THRESHOLD);
  return chosen.map((e) => ({
    id: e.id, date: dateRu(e.date).slice(0, 5), on: true,
    att: e.attendance === false ? 'Не был(а)' : 'Был(а)',
    topic: e.attendance === false ? `Занятие не состоялось${e.attendanceReason ? `: ${e.attendanceReason}` : ''}` : e.topic || '',
    hw: e.homeworkGrade || '', test: e.testGrade || '', next: e.attendance === false ? '' : e.nextHomework || '',
  }));
}

/* редактируемая ячейка: вставка только простым текстом, значение сохраняется при потере фокуса */
function Cell({ value, onChange, className = '', placeholder = '' }: { value: string; onChange: (v: string) => void; className?: string; placeholder?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  /* текст ставим вручную, чтобы React не спорил с браузером за содержимое редактируемого блока */
  useLayoutEffect(() => { const el = ref.current; if (el && el.textContent !== value) el.textContent = value; }, [value]);
  return <div ref={ref} className={`fb-cell ${className}`} contentEditable suppressContentEditableWarning spellCheck={false} data-ph={placeholder}
    onBlur={(e) => { const v = (e.currentTarget.textContent || '').replace(/\n+$/g, ''); if (v !== value) onChange(v); }}
    onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.currentTarget as HTMLElement).blur(); } }} />;
}

const LETTERS: { x: number; y: number; s: number; r: number; d: number; t: number }[] = [
  { x: 6, y: 5, s: 74, r: -14, d: 0, t: 7 }, { x: 40, y: 3, s: 58, r: 10, d: 1.2, t: 8.5 }, { x: 24, y: 17, s: 44, r: 18, d: 2.1, t: 6.5 },
  { x: 6, y: 40, s: 52, r: -8, d: .6, t: 9 }, { x: 90, y: 44, s: 60, r: 12, d: 1.7, t: 7.5 }, { x: 8, y: 66, s: 66, r: 16, d: 2.6, t: 8 },
  { x: 84, y: 70, s: 48, r: -16, d: .3, t: 6.8 }, { x: 18, y: 88, s: 76, r: -10, d: 1.4, t: 9.2 }, { x: 48, y: 90, s: 50, r: 8, d: 2.4, t: 7.2 }, { x: 74, y: 88, s: 70, r: -12, d: .9, t: 8.2 },
];

function Editor({ student, teacherName, since, count, onClose, onMarked }: { student: Person; teacherName: string; since: string; count: number; onClose: () => void; onMarked: (at: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [name, setName] = useState(fullName(student));
  const [teacher, setTeacher] = useState(teacherName);
  const [subject, setSubject] = useState(subjectsOf(student));
  const [date, setDate] = useState(todayRu());
  const [comment, setComment] = useState('');
  const [scale, setScale] = useState(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/teacher-reports/${encodeURIComponent(student.id)}`, { credentials: 'same-origin' })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!alive) return; if (!ok) throw new Error(d.error || 'Не удалось загрузить отчёты.'); setRows(toRows(d.entries || [], since)); })
      .catch((e) => { if (alive) { setError(e instanceof Error ? e.message : 'Не удалось загрузить отчёты.'); setRows([]); } });
    return () => { alive = false; };
  }, [student.id, since]);

  useEffect(() => {
    const fit = () => setScale(Math.min(1, (window.innerWidth - 24) / 794));
    fit(); window.addEventListener('resize', fit);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('resize', fit); document.body.style.overflow = prev; };
  }, []);

  const patch = (id: string, p: Partial<Row>) => setRows((list) => (list || []).map((r) => (r.id === id ? { ...r, ...p } : r)));
  const shown = (rows || []).filter((r) => r.on);

  const print = () => {
    const prev = document.title;
    document.title = `Обратная связь — ${name}`;
    const restore = () => { document.title = prev; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    window.print();
  };
  const mark = async () => {
    setSaving(true); setInfo('');
    try {
      const r = await fetch(`/api/admin/feedback/${encodeURIComponent(student.id)}/mark`, { method: 'POST', credentials: 'same-origin' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Не удалось сохранить.');
      onMarked(d.lastFeedbackAt); setInfo('Готово: счётчик обнулён, новые отчёты пойдут со следующей обратной связи.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось сохранить.'); } finally { setSaving(false); }
  };

  return createPortal(
    <div className="fb-root" role="dialog" aria-label="Обратная связь">
      <style>{FB_CSS}</style>
      <div className="fb-bar fb-noprint">
        <button type="button" onClick={onClose} className="fb-btn ghost"><ArrowLeft size={16} /> К списку</button>
        <span className="fb-bar-info">{fullName(student)} · новых отчётов: <b>{count}</b></span>
        <div className="fb-bar-actions">
          <button type="button" onClick={() => setRows((l) => [...(l || []), { id: `n${Date.now()}`, date: '', topic: '', hw: '', test: '', next: '', att: 'Был(а)', on: true }])} className="fb-btn ghost"><Plus size={16} /> Строка</button>
          <button type="button" onClick={mark} disabled={saving} className="fb-btn ghost" title="Нажмите после отправки родителю: счётчик отчётов начнётся заново"><CheckCheck size={16} /> Отправлено, обнулить счётчик</button>
          <button type="button" onClick={print} className="fb-btn"><Printer size={16} /> Скачать PDF</button>
        </div>
      </div>
      {(error || info) && <p className={`fb-note fb-noprint ${error ? 'bad' : 'ok'}`}>{error || info}</p>}
      <p className="fb-hint fb-noprint">Любой текст на бланке можно править прямо в нём. В окне печати выберите «Сохранить как PDF», поля и фон включать не нужно: они уже учтены.</p>
      <div className="fb-stage">
        <div style={{ zoom: scale }}>
          <article className="fb-sheet">
            <div className="fb-letters" aria-hidden>
              {LETTERS.map((l, i) => <img key={i} src={LOGO} alt="" style={{ left: `${l.x}%`, top: `${l.y}%`, width: l.s, ['--r' as string]: `${l.r}deg`, animationDelay: `${l.d}s`, animationDuration: `${l.t}s` }} />)}
            </div>
            <header className="fb-head">
              <div className="fb-brand"><div><b>Study Task</b><span>образовательный центр</span></div><img src={LOGO} alt="Study Task" /></div>
            </header>
            <section className="fb-card">
              <div className="fb-title"><h2>Обратная связь</h2><Cell value={date} onChange={setDate} className="fb-date" /></div>
              <div className="fb-meta">
                <div><span>Ученик</span><Cell value={name} onChange={setName} /></div>
                <div><span>Преподаватель</span><Cell value={teacher} onChange={setTeacher} placeholder="Укажите преподавателя" /></div>
                <div><span>Предмет</span><Cell value={subject} onChange={setSubject} /></div>
              </div>
              {rows === null ? <p className="fb-empty">Загружаем отчёты…</p> : (
                <table className="fb-table">
                  <thead><tr><th style={{ width: 56 }}>Дата</th><th>Тема занятия</th><th style={{ width: 62 }}>Оценка за Д/З</th><th style={{ width: 62 }}>Оценка за урок</th><th style={{ width: 150 }}>Д/З на следующее занятие</th><th className="fb-noprint" style={{ width: 30 }} /></tr></thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.id} className={r.att === 'Не был(а)' ? 'absent' : ''}>
                        <td><Cell value={r.date} onChange={(v) => patch(r.id, { date: v })} placeholder="дд.мм" /></td>
                        <td><Cell value={r.topic} onChange={(v) => patch(r.id, { topic: v })} /></td>
                        <td><Cell value={r.hw} onChange={(v) => patch(r.id, { hw: v })} className={`grade ${tone(r.hw)}`} /></td>
                        <td><Cell value={r.test} onChange={(v) => patch(r.id, { test: v })} className={`grade ${tone(r.test)}`} /></td>
                        <td><Cell value={r.next} onChange={(v) => patch(r.id, { next: v })} /></td>
                        <td className="fb-noprint"><button type="button" className="fb-x" aria-label="Убрать строку" title="Убрать строку" onClick={() => patch(r.id, { on: false })}><Trash2 size={14} /></button></td>
                      </tr>
                    ))}
                    {!shown.length && <tr><td colSpan={6} className="fb-empty">Отчётов нет. Добавьте строку кнопкой «Строка».</td></tr>}
                  </tbody>
                </table>
              )}
              <div className="fb-comment"><span>Комментарий преподавателя</span><Cell value={comment} onChange={setComment} className="fb-comment-text" placeholder="Нажмите, чтобы добавить итог или рекомендации (если пусто, блок не печатается)" /></div>
            </section>
            <footer className="fb-foot"><b>Математический образовательный центр</b><span>study-task.kz · WhatsApp +7 700 037 34 31 · @studytask.kz</span></footer>
          </article>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function AdminFeedback({ accounts }: { accounts: Person[] }) {
  const [summary, setSummary] = useState<Summary>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState('');

  const load = useCallback(() => {
    fetch('/api/admin/feedback/summary', { credentials: 'same-origin' })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!ok) throw new Error(d.error || 'Не удалось загрузить сводку.'); setSummary(d.summary || {}); setError(''); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Не удалось загрузить сводку.'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const students = useMemo(() => accounts.filter((a) => a.role === 'student' && a.status !== 'withdrawn' && `${a.firstName} ${a.lastName}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (summary[b.id]?.count || 0) - (summary[a.id]?.count || 0) || `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'ru')), [accounts, summary, search]);
  const ready = students.filter((s) => (summary[s.id]?.count || 0) >= THRESHOLD).length;
  const open = accounts.find((a) => a.id === openId);
  const teacherOf = (s: Person) => fullName(s.teacher) || fullName(accounts.find((a) => a.id === s.teacherId));

  return (
    <section className="space-y-4" aria-labelledby="admin-feedback-title">
      <div className="rounded-2xl border border-border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="admin-feedback-title" className="font-display text-lg font-extrabold">Обратная связь родителям</h2>
            <p className="mt-1 text-sm text-muted">Число отчётов преподавателя с момента прошлой обратной связи. Когда набирается {THRESHOLD}, ученик подсвечивается: нажмите на него, чтобы открыть бланк.</p>
          </div>
          <span className={`rounded-full px-4 py-2 text-sm font-bold ${ready ? 'bg-amber-100 text-amber-800' : 'bg-primary-light text-muted'}`}>{ready ? `Готовы к отправке: ${ready}` : 'Пока никто не готов'}</span>
        </div>
        <div className="relative mt-4 max-w-md"><Search className="absolute left-3 top-3 h-4 w-4 text-muted" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск ученика по имени" className="admin-input w-full rounded-xl border border-border bg-primary-light py-2.5 pl-10 pr-3 text-sm focus:border-primary focus:outline-none" /></div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{error}</p>}
      <div className="overflow-x-auto rounded-2xl border border-border bg-white shadow-sm">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead className="bg-primary-light text-xs uppercase tracking-wide text-muted"><tr><th className="px-4 py-3">Ученик</th><th className="px-4 py-3">Класс</th><th className="px-4 py-3">Предмет</th><th className="px-4 py-3">Преподаватель</th><th className="px-4 py-3">Отчётов</th><th className="px-4 py-3">Прошлая обратная связь</th></tr></thead>
          <tbody>
            {students.map((s) => {
              const info = summary[s.id]; const n = info?.count || 0; const hot = n >= THRESHOLD;
              return (
                <tr key={s.id} tabIndex={0} role="button" onClick={() => setOpenId(s.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenId(s.id); } }}
                  className={`cursor-pointer border-t border-border transition ${hot ? 'bg-amber-50 shadow-[inset_4px_0_0_#F59E0B] hover:bg-amber-100' : 'hover:bg-primary-light/60'}`}>
                  <td className="px-4 py-3 font-bold">{s.firstName} {s.lastName}</td>
                  <td className="px-4 py-3">{s.studentClass || '—'}</td>
                  <td className="px-4 py-3 text-muted">{subjectsOf(s)}</td>
                  <td className="px-4 py-3">{teacherOf(s) || <span className="text-amber-600">Не назначен</span>}</td>
                  <td className="px-4 py-3"><span className={`inline-flex min-w-9 justify-center rounded-full px-3 py-1 text-xs font-extrabold ${hot ? 'bg-amber-400 text-navy' : 'bg-primary-light text-primary'}`}>{loading ? '…' : n}</span>{hot && <span className="ml-2 text-xs font-bold text-amber-700">пора отправить</span>}</td>
                  <td className="px-4 py-3 text-muted">{info?.lastFeedbackAt ? new Date(info.lastFeedbackAt).toLocaleDateString('ru-RU', { timeZone: 'Asia/Almaty' }) : 'ещё не отправляли'}</td>
                </tr>
              );
            })}
            {!students.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">Учеников не найдено.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <Editor key={open.id} student={open} teacherName={teacherOf(open)} since={summary[open.id]?.lastFeedbackAt || ''} count={summary[open.id]?.count || 0} onClose={() => setOpenId('')} onMarked={(at) => setSummary((m) => ({ ...m, [open.id]: { ...(m[open.id] || { total: 0 }), count: 0, lastFeedbackAt: at } as Summary[string] }))} />}
    </section>
  );
}

const FB_CSS = `
.fb-root{position:fixed;inset:0;z-index:70;overflow:auto;background:#e8effc;font-family:"Golos Text",Inter,system-ui,sans-serif;color:#1E3A5F}
.fb-bar{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 16px;background:#fff;border-bottom:2px solid #BFDBFE}
.fb-bar-info{font-weight:600;font-size:14px;color:#64748B}.fb-bar-info b{color:#2563EB}
.fb-bar-actions{margin-left:auto;display:flex;flex-wrap:wrap;gap:8px}
.fb-btn{display:inline-flex;align-items:center;gap:7px;border:0;border-radius:14px;padding:9px 16px;font:700 14px/1 "Manrope",sans-serif;background:#2563EB;color:#fff;cursor:pointer;box-shadow:0 4px 0 #1D4ED8}
.fb-btn:active{transform:translateY(2px);box-shadow:0 2px 0 #1D4ED8}.fb-btn:disabled{opacity:.6}
.fb-btn.ghost{background:#EFF6FF;color:#1D4ED8;box-shadow:0 4px 0 #BFDBFE}
.fb-note{margin:10px auto 0;max-width:794px;padding:10px 14px;border-radius:12px;font-weight:700;font-size:13px}.fb-note.bad{background:#ffe4e6;color:#be123c}.fb-note.ok{background:#d1fae5;color:#047857}
.fb-hint{margin:10px auto 0;max-width:794px;padding:0 14px;font-size:12.5px;color:#64748B}
.fb-stage{display:flex;justify-content:center;padding:14px 12px 40px}
.fb-sheet{position:relative;width:794px;min-height:1123px;box-sizing:border-box;padding:44px 48px 90px;overflow:hidden;background:radial-gradient(520px 420px at 96% 0,#DBEAFE 0,rgba(219,234,254,0) 70%),radial-gradient(480px 480px at 0 75%,#EFF6FF 0,rgba(239,246,255,0) 70%),#F3F7FF;box-shadow:0 18px 50px rgba(30,64,175,.18)}
.fb-letters{position:absolute;inset:0;pointer-events:none}
.fb-letters img{position:absolute;opacity:.07;transform:rotate(var(--r));animation:fb-float 8s ease-in-out infinite alternate;user-select:none}
@keyframes fb-float{from{transform:translateY(-9px) rotate(var(--r))}to{transform:translateY(11px) rotate(calc(var(--r) + 5deg))}}
.fb-head{position:relative;display:flex;justify-content:flex-end;margin-bottom:26px}
.fb-brand{display:flex;align-items:center;gap:12px}.fb-brand div{text-align:right}
.fb-brand b{display:block;font:800 19px/1.1 "Manrope",sans-serif;color:#172554}.fb-brand span{font-size:12px;color:#64748B;font-weight:500}
.fb-brand img{width:54px;height:54px;object-fit:contain}
.fb-card{position:relative;background:#fff;border:2px solid #BFDBFE;border-radius:24px;box-shadow:0 6px 0 #93C5FD;padding:26px 26px 22px}
.fb-title{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}
.fb-title h2{margin:0;font:800 32px/1.1 "Manrope",sans-serif;color:#172554;letter-spacing:-.5px}
.fb-date{color:#64748B;font-weight:500;font-size:14px;text-align:right;min-width:90px}
.fb-meta{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:18px}
.fb-meta>div{background:#EFF6FF;border-radius:14px;padding:9px 12px}
.fb-meta span,.fb-comment>span{display:block;font:700 10.5px/1 "Manrope",sans-serif;text-transform:uppercase;letter-spacing:.6px;color:#64748B;margin-bottom:5px}
.fb-meta .fb-cell{font-weight:700;font-size:14px;color:#172554}
.fb-cell{outline:none;border-radius:6px;min-height:1.3em;word-break:break-word;white-space:pre-wrap}
.fb-cell:hover{background:rgba(37,99,235,.07)}.fb-cell:focus{background:#DBEAFE;box-shadow:0 0 0 2px #3B82F6}
.fb-cell:empty:before{content:attr(data-ph);color:#94a3b8;font-weight:500}
.fb-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12px;line-height:1.35;border:1.5px solid #BFDBFE;border-radius:14px;overflow:hidden}
.fb-table th{background:#EFF6FF;color:#172554;font:700 11px/1.25 "Manrope",sans-serif;text-align:left;padding:9px 8px;border-bottom:1.5px solid #BFDBFE}
.fb-table td{padding:7px 8px;vertical-align:top;border-bottom:1px solid #E1ECFD}.fb-table tr:last-child td{border-bottom:0}
.fb-table tr{break-inside:avoid}
.fb-table tr.absent td{background:#fff7f7}
.fb-cell.grade{font-weight:800;font-family:"Manrope",sans-serif;text-align:center}
.fb-cell.grade.good{color:#16A34A}.fb-cell.grade.mid{color:#B45309}.fb-cell.grade.bad{color:#E5484D}
.fb-x{border:0;background:transparent;color:#E5484D;cursor:pointer;padding:4px;border-radius:8px}.fb-x:hover{background:#ffe4e6}
.fb-empty{text-align:center;color:#64748B;padding:18px 8px;font-size:13px}
.fb-comment{margin-top:16px;background:#EFF6FF;border-radius:14px;padding:10px 12px}
.fb-comment-text{font-size:13px;min-height:2.6em}
.fb-comment:has(.fb-comment-text:empty){}
.fb-foot{position:absolute;left:0;right:0;bottom:26px;text-align:center}
.fb-foot b{display:block;font:800 17px/1.2 "Manrope",sans-serif;color:#172554}.fb-foot span{display:block;margin-top:3px;font-size:11.5px;color:#64748B;font-weight:500}
@media print{
  @page{size:A4;margin:0}
  html,body{background:#fff!important;overflow:visible!important;height:auto!important}
  body>*:not(.fb-root){display:none!important}
  .fb-root{position:static!important;overflow:visible!important;background:#fff!important}
  .fb-noprint{display:none!important}
  .fb-stage{display:block;padding:0}.fb-stage>div{zoom:1!important}
  .fb-sheet{box-shadow:none;width:210mm;min-height:297mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .fb-sheet *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .fb-letters img{animation:none}
  .fb-cell:hover,.fb-cell:focus{background:transparent;box-shadow:none}
  .fb-cell:empty:before{content:""}
  .fb-comment:has(.fb-comment-text:empty){display:none}
}
`;
