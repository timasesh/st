import React, { useEffect, useMemo, useState } from 'react';

type Person = { id: string; role: string; firstName: string; lastName: string; studentClass?: string; teacherId?: string; status?: string };
type Entry = { id: string; date: string; time: string; attendance?: boolean; attendanceReason?: string; homeworkGrade?: string; topic?: string; nextHomework?: string; testGrade?: string; testSource?: string; reported?: boolean };
type Pending = { key: string; date: string; time: string; current: boolean };
type Summary = Record<string, { unfilled: number; byStudent: Record<string, number> }>;

const dateRu = (key: string) => key.split('-').reverse().join('.');
const select = 'w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:border-primary';

export default function AdminTeacherReports({ accounts }: { accounts: Person[] }) {
  const teachers = useMemo(() => accounts.filter((a) => a.role === 'teacher').sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'ru')), [accounts]);
  const [teacherId, setTeacherId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [summary, setSummary] = useState<Summary>({});
  const [entries, setEntries] = useState<Entry[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const students = useMemo(() => accounts.filter((a) => a.role === 'student' && a.teacherId === teacherId && a.status !== 'withdrawn').sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'ru')), [accounts, teacherId]);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/teacher-reports/summary', { credentials: 'same-origin' })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (alive && ok) setSummary(d.summary || {}); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!studentId) { setEntries([]); setPending([]); return; }
    let alive = true; setLoading(true); setError('');
    fetch(`/api/admin/teacher-reports/${encodeURIComponent(studentId)}`, { credentials: 'same-origin' })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!alive) return; if (!ok) throw new Error(d.error || 'Не удалось загрузить отчёты.'); setEntries(d.entries || []); setPending(d.pending || []); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Не удалось загрузить отчёты.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [studentId]);

  const student = students.find((s) => s.id === studentId);

  return (
    <section className="space-y-4" aria-labelledby="admin-reports-title">
      <div className="rounded-2xl border border-border bg-white p-5 shadow-sm">
        <h2 id="admin-reports-title" className="font-display text-lg font-extrabold">Отчёты преподавателей</h2>
        <p className="mb-4 text-sm text-muted">Выберите преподавателя, затем ученика: ниже таблица всех отчётов по занятиям.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-bold">Преподаватель
            <select value={teacherId} onChange={(e) => { setTeacherId(e.target.value); setStudentId(''); }} className={select}>
              <option value="">Выберите преподавателя</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.firstName} {t.lastName}{summary[t.id]?.unfilled ? ` · не заполнено: ${summary[t.id].unfilled}` : ''}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-bold">Ученик
            <select value={studentId} disabled={!teacherId} onChange={(e) => setStudentId(e.target.value)} className={`${select} disabled:opacity-50`}>
              <option value="">{teacherId ? (students.length ? 'Выберите ученика' : 'У преподавателя нет учеников') : 'Сначала выберите преподавателя'}</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName}{s.studentClass ? ` · ${s.studentClass}` : ''}{summary[teacherId]?.byStudent?.[s.id] ? ` · не заполнено: ${summary[teacherId].byStudent[s.id]}` : ''}</option>)}
            </select>
          </label>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}

      {studentId && (
        <div className="rounded-2xl border border-border bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-extrabold">{student ? `${student.firstName} ${student.lastName}` : 'Ученик'}{student?.studentClass ? ` · ${student.studentClass}` : ''}</h3>
            <span className="flex gap-2 text-xs font-bold">
              <span className="rounded-full bg-primary-light px-3 py-1 text-primary">Заполнено: {entries.length}</span>
              {pending.length > 0 && <span className="rounded-full bg-rose-100 px-3 py-1 text-rose-700">Не заполнено: {pending.length}</span>}
            </span>
          </div>
          {loading ? <p className="py-10 text-center text-sm text-muted">Загружаем отчёты…</p> : !entries.length && !pending.length ? <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted">Отчётов по этому ученику пока нет.</p> : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                <thead className="bg-primary-light text-[11px] uppercase tracking-wide text-muted">
                  <tr><th className="px-3 py-3">Дата</th><th className="px-3 py-3">Время</th><th className="px-3 py-3">Посещаемость</th><th className="px-3 py-3">Причина отсутствия</th><th className="px-3 py-3">Оценка за Д/З</th><th className="px-3 py-3">Тема урока</th><th className="px-3 py-3">Д/З на следующее</th><th className="px-3 py-3">Оценка за тест</th><th className="px-3 py-3">Статус</th></tr>
                </thead>
                <tbody>
                  {pending.map((p) => (
                    <tr key={p.key} className="border-t border-border bg-rose-50/60 align-top">
                      <td className="whitespace-nowrap px-3 py-3">{dateRu(p.date)}</td><td className="whitespace-nowrap px-3 py-3">{p.time}</td>
                      <td className="px-3 py-3 text-muted" colSpan={6}>Преподаватель ещё не заполнил отчёт</td>
                      <td className="px-3 py-3"><span className="rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700">{p.current ? 'Идёт занятие' : 'Не заполнен'}</span></td>
                    </tr>
                  ))}
                  {entries.map((e) => (
                    <tr key={e.id} className="border-t border-border align-top">
                      <td className="whitespace-nowrap px-3 py-3">{dateRu(e.date)}</td><td className="whitespace-nowrap px-3 py-3">{e.time}</td>
                      <td className="px-3 py-3 font-bold">{e.attendance === undefined ? '—' : e.attendance ? <span className="text-emerald-700">Да</span> : <span className="text-rose-700">Нет</span>}</td>
                      <td className="max-w-56 px-3 py-3">{e.attendance === false ? e.attendanceReason || 'Не указана' : '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3">{e.homeworkGrade || '—'}</td>
                      <td className="max-w-56 whitespace-pre-wrap px-3 py-3">{e.topic || '—'}</td>
                      <td className="max-w-64 whitespace-pre-wrap px-3 py-3">{e.nextHomework || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3">{e.testGrade || '—'}{e.testGrade && e.testSource === 'auto' ? <span className="ml-1 text-[10px] text-muted">(авто)</span> : e.testGrade && e.testSource === 'manual' ? <span className="ml-1 text-[10px] text-muted">(вручную)</span> : null}</td>
                      <td className="px-3 py-3"><span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">Заполнен</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
