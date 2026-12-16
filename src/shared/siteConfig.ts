/* Настройки, которые сервер вставляет в страницу (server/login-urls.js): какая страница входа открыта и виден ли вход ученика. */
type SiteCfg = { page: 'admin_login' | 'teacher_login' | null; student: boolean; path?: string };
declare global { interface Window { __ST__?: SiteCfg } }

const cfg = (): SiteCfg => (typeof window !== 'undefined' && window.__ST__) || { page: null, student: Boolean(import.meta.env.DEV) };
const KEYS = { admin: 'study_task_admin_login_path', teacher: 'study_task_teacher_login_path' } as const;

export const loginPage = () => cfg().page;
export const studentLoginEnabled = () => cfg().student;

/** На странице входа запоминаем её адрес на этом устройстве, чтобы после выхода или окончания сеанса вернуть туда же. */
export function rememberLoginPath() {
  const { page, path } = cfg();
  if (!page || !path) return;
  try { localStorage.setItem(page === 'admin_login' ? KEYS.admin : KEYS.teacher, path); } catch { /* приватный режим: ничего страшного */ }
}

/** Куда вести человека на вход. Секретные адреса нигде не зашиты, поэтому на новом устройстве это главная страница. */
export function loginPath(role: 'student' | 'teacher' | 'admin'): string {
  if (role === 'student') return studentLoginEnabled() ? '/login' : '/';
  try { return localStorage.getItem(role === 'admin' ? KEYS.admin : KEYS.teacher) || '/'; } catch { return '/'; }
}
