import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Radio } from 'lucide-react';

export type ReportSlot = {
  key: string; subjectId: string; studentName: string; studentClass: string; lessonId: string; date: string; time: string; endsAt: string; current: boolean; trial: boolean;
  test: { id: string; title: string; state: 'completed' | 'pending' | 'missed'; score: number | null; total: number; percent: number | null } | null;
};

const input = 'w-full rounded-lg border border-border bg-primary-light px-3 py-2 text-sm font-normal outline-none focus:border-primary';
const dateRu = (key: string) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' }).format(new Date(`${key}T12:00:00Z`));

function ReportForm({ slot, reasons, onSaved }: { slot: ReportSlot; reasons: string[]; onSaved: () => void }) {
  const [attendance, setAttendance] = useState<boolean | null>(null);
  const [reason, setReason] = useState('');
  const [hw, setHw] = useState('');
  const [noHw, setNoHw] = useState(false);
  const [topic, setTopic] = useState('');
  const [next, setNext] = useState('');
  const [manualTest, setManualTest] = useState(!slot.test);
  const [testGrade, setTestGrade] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const t = slot.test;
  const autoBlocked = !!t && !manualTest && t.state === 'pending';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (attendance === null) { setError('Отметьте посещаемость: да или нет.'); return; }
    setBusy(true); setError('');
    try {
      const body = {
        subjectId: slot.subjectId, lessonId: slot.lessonId, date: slot.date, attendance, reason,
        homeworkGrade: noHw ? null : hw === '' ? null : Number(hw), noHomeworkGrade: noHw, topic, nextHomework: next,
        testMode: manualTest ? 'manual' : 'auto', testGrade: testGrade === '' ? null : Number(testGrade),
      };
      const r = await fetch('/api/teacher/reports', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Не удалось сохранить отчёт.');
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Не удалось сохранить отчёт.'); }
    finally { setBusy(false); }
  };

  const yn = (val: boolean, label: string, on: string) => (
    <button type="button" onClick={() => { setAttendance(val); setError(''); }} aria-pressed={attendance === val}
      className={`flex-1 rounded-xl border-2 px-4 py-2.5 text-sm font-extrabold transition ${attendance === val ? on : 'border-border bg-white text-muted hover:bg-primary-light'}`}>{label}</button>
  );

  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <p className="mb-1.5 text-sm font-bold">Посещаемость</p>
        <div className="flex gap-2">{yn(true, 'Да, был', 'border-emerald-500 bg-emerald-50 text-emerald-800')}{yn(false, 'Нет, не был', 'border-rose-500 bg-rose-50 text-rose-800')}</div>
      </div>

      {attendance === false && (
        <label className="space-y-1 text-sm font-bold sm:col-span-2">Причина отсутствия
          <select required value={reason} onChange={(e) => setReason(e.target.value)} className={input}>
            <option value="">Выберите причину</option>
            {reasons.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
      )}

      {attendance === true && <>
        <div className="space-y-1 text-sm font-bold">
          <label htmlFor={`hw-${slot.key}`}>Оценка за Д/З, %</label>
          <input id={`hw-${slot.key}`} type="number" inputMode="numeric" min={0} max={100} step={1} disabled={noHw} required={!noHw} value={hw} onChange={(e) => setHw(e.target.value)} placeholder="0–100" className={`${input} disabled:opacity-50`} />
          <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-muted"><input type="checkbox" checked={noHw} onChange={(e) => setNoHw(e.target.checked)} />Д/З не задавалось</label>
        </div>

        <div className="space-y-1 text-sm font-bold">
          <p>Оценка за тест</p>
          {t && !manualTest ? (
            <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${t.state === 'completed' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : t.state === 'pending' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
              {t.state === 'completed' ? `Подтянется автоматически: ${t.percent}% (${t.score} из ${t.total})` : t.state === 'pending' ? 'Тест ещё идёт. Оценка подтянется после сдачи.' : 'Ученик не сдал тест: будет записано «не сдан».'}
            </p>
          ) : (
            <input type="number" inputMode="numeric" min={0} max={100} step={1} required={!!t} value={testGrade} onChange={(e) => setTestGrade(e.target.value)} placeholder={t ? '0–100' : '0–100 (необязательно)'} className={input} aria-label="Оценка за урок, %" />
          )}
          <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-muted">
            <input type="checkbox" checked={manualTest} onChange={(e) => setManualTest(e.target.checked)} disabled={!t} />Оценка за урок (ввести вручную, не брать из теста)
          </label>
        </div>

        <label className="space-y-1 text-sm font-bold sm:col-span-2">Тема урока
          <input required maxLength={200} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Тема и пройденный материал" className={input} />
          <span className="block text-right text-[11px] font-semibold text-muted">{topic.length}/200</span>
        </label>
        <label className="space-y-1 text-sm font-bold sm:col-span-2">Д/З на следующее занятие
          <textarea required maxLength={200} rows={2} value={next} onChange={(e) => setNext(e.target.value)} placeholder="Задание, страницы или номера задач. Если задания нет, напишите «Нет»" className={`${input} resize-none`} />
          <span className="block text-right text-[11px] font-semibold text-muted">{next.length}/200</span>
        </label>
      </>}

      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700 sm:col-span-2">{error}</p>}
      {attendance !== null && (
        <div className="flex justify-end sm:col-span-2">
          <button type="submit" disabled={busy || autoBlocked} className="rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-50">{busy ? 'Сохраняем…' : 'Сохранить отчёт'}</button>
        </div>
      )}
    </form>
  );
}

export default function TeacherReportsTab({ onCount }: { onCount?: (n: number) => void }) {
  const [slots, setSlots] = useState<ReportSlot[] | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [openKey, setOpenKey] = useState('');
  const [saved, setSaved] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/teacher/reports', { credentials: 'same-origin', cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Не удалось загрузить отчёты.');
      setSlots(d.pending || []); setReasons(d.absenceReasons || []); setError('');
      onCount?.((d.pending || []).length);
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось загрузить отчёты.'); }
  }, [onCount]);

  useEffect(() => { void load(); const t = window.setInterval(() => void load(), 30000); return () => window.clearInterval(t); }, [load]);

  return (
    <section className="rounded-2xl border border-border bg-white p-5 shadow-sm" aria-labelledby="reports-title">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="reports-title" className="font-display text-lg font-extrabold">Отчёты по занятиям</h2>
          <p className="text-sm text-muted">Отчёт появляется за 5 минут до конца занятия и остаётся здесь, пока вы его не заполните.</p>
        </div>
        <span className="rounded-full bg-primary-light px-3 py-1 text-sm font-bold text-primary">{slots?.length ?? 0}</span>
      </div>

      {saved && <p role="status" className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800"><CheckCircle2 className="h-4 w-4" />{saved}</p>}
      {error && <p role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
      {!slots && !error && <p className="py-10 text-center text-sm text-muted">Загружаем отчёты…</p>}
      {slots && !slots.length && <p className="rounded-xl border border-dashed border-border py-12 text-center text-sm text-muted">Все отчёты заполнены. Новый появится за 5 минут до конца следующего занятия.</p>}

      <div className="space-y-3">
        {slots?.map((s) => {
          const open = openKey === s.key;
          return (
            <article key={s.key} className={`rounded-xl border p-4 ${s.current ? 'border-blue-400 bg-blue-50 ring-2 ring-blue-200' : 'border-amber-200 bg-amber-50/50'}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {s.studentName}
                    {s.trial && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">Пробный</span>}
                    {s.current ? <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white"><Radio className="h-3 w-3" />Занятие идёт</span> : <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">Не заполнен</span>}
                  </p>
                  <p className="text-sm text-muted">{s.studentClass || 'Класс не указан'} · {dateRu(s.date)}, {s.time}–{String(Number(s.time.slice(0, 2)) + 1).padStart(2, '0')}:00{s.test ? ` · тест: ${s.test.state === 'completed' ? `${s.test.percent}%` : s.test.state === 'pending' ? 'идёт' : 'не сдан'}` : ''}</p>
                </div>
                <button type="button" onClick={() => { setOpenKey(open ? '' : s.key); setSaved(''); }} aria-expanded={open}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-primary-dark"><ClipboardCheck className="h-4 w-4" />{open ? 'Свернуть' : 'Заполнить отчёт'}</button>
              </div>
              {open && <ReportForm slot={s} reasons={reasons} onSaved={() => { setOpenKey(''); setSaved(`Отчёт по ученику ${s.studentName} сохранён.`); void load(); }} />}
            </article>
          );
        })}
      </div>
    </section>
  );
}
