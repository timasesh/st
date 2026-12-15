import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { LogIn, UserPlus } from 'lucide-react';
import './landing.css';

/* Страница /education/: полноэкранная заставка с двумя кнопками. Ссылки меняются здесь. */
const LOGIN_URL = '/education/login';
const REGISTER_URL = '/education/register';

const FloatLetter = lazy(() => import('./FloatingLetters'));
type LetterProps = Parameters<typeof FloatLetter>[0];
function Letter(props: LetterProps) {
  return <Suspense fallback={null}><FloatLetter {...props} /></Suspense>;
}

/* Общая оболочка страниц /education/*: полный экран, фон-градиент и плавающие буквы */
export function EducationShell({ children }: { children: ReactNode }) {
  return (
    <div className="lp lp-hero relative isolate flex min-h-screen items-center justify-center overflow-hidden px-5 py-8">
      {/* плавающие 3D-буквы на фоне, как на лендинге */}
      <Letter ch="S" size={260} phase={0} className="-left-16 top-[6%] -z-10" />
      <Letter ch="T" size={220} phase={2.1} spin={[0.37, -0.29, 0.13]} className="-right-14 top-[14%] -z-10" />
      <Letter ch="T" size={170} phase={4.2} spin={[-0.3, 0.4, 0.2]} className="-left-8 bottom-[4%] -z-10 hidden sm:block" />
      <Letter ch="S" size={190} phase={1.3} spin={[0.35, 0.28, -0.15]} className="-right-10 bottom-[6%] -z-10" />

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-col items-center text-center">{children}</main>
    </div>
  );
}

export default function Education() {
  return (
    <EducationShell>
        <img src="/static/st-logo-3d.webp" alt="Study Task" width={200} height={140} className="h-32 w-auto object-contain sm:h-40" />
        <h1 className="mt-6 font-display text-[2.2rem] font-extrabold leading-[1.05] tracking-tight text-navy sm:text-5xl">
          Study Task <span className="text-primary">Education</span>
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-slate-600">Платформа для подготовки по математике</p>
        <div className="mt-10 flex w-full flex-col gap-4">
          <a href={REGISTER_URL} className="lp-btn lp-btn-primary w-full"><UserPlus className="h-5 w-5" /> Регистрация</a>
          <a href={LOGIN_URL} className="lp-btn lp-btn-ghost w-full"><LogIn className="h-5 w-5" /> Вход</a>
        </div>
    </EducationShell>
  );
}
