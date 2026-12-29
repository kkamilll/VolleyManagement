'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, X } from 'lucide-react';
import type { OnboardingStep } from '@/lib/onboarding';

export const OPEN_PROFILE_EVENT = 'openUserProfile';

const storageKey = (userId: string) => `vm_getting_started_hidden_${userId}`;

/** Pierwsze kroki po kolei. Znika, gdy wszystko jest zrobione albo gdy użytkownik ją ukryje. */
export default function GettingStarted({ userId, steps }: { userId: string; steps: OnboardingStep[] }) {
  // Do czasu odczytu localStorage nic nie pokazujemy, żeby ukryta karta nie mignęła
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    try {
      setHidden(localStorage.getItem(storageKey(userId)) === '1');
    } catch {
      setHidden(false);
    }
  }, [userId]);

  const current = steps.find((s) => !s.done);
  if (hidden || !current) return null;

  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(storageKey(userId), '1');
    } catch {
      /* tryb prywatny - ukryjemy tylko do odświeżenia */
    }
  };

  const buttonClass =
    'h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold inline-flex items-center justify-center transition';

  return (
    <section aria-labelledby="getting-started-title" className="rounded-3xl border border-sky-200 bg-sky-50/70 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="getting-started-title" className="text-lg font-black text-slate-900">
            Zacznij tutaj
          </h2>
          <p className="text-sm text-slate-600">
            Zrób te kroki po kolei. Odhaczą się same.{' '}
            <Link href="/pomoc" className="font-bold text-sky-700 underline underline-offset-2 hover:text-sky-900">
              Zobacz, gdzie co jest
            </Link>
          </p>
        </div>
        <button
          type="button"
          onClick={hide}
          aria-label="Ukryj pierwsze kroki"
          title="Ukryj"
          className="p-2 -m-1 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-white transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <ol className="mt-4 space-y-2">
        {steps.map((step, index) => {
          const isCurrent = step.id === current.id;
          return (
            <li
              key={step.id}
              aria-current={isCurrent ? 'step' : undefined}
              className={`rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 ${isCurrent ? 'bg-white border border-sky-300 shadow-sm' : ''}`}
            >
              <div className="flex items-start gap-3 flex-1 min-w-0">
                {step.done ? (
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" aria-label="Zrobione" />
                ) : (
                  <span
                    className={`w-7 h-7 rounded-full text-sm font-black flex items-center justify-center shrink-0 ${
                      isCurrent ? 'bg-sky-600 text-white' : 'bg-white text-slate-600 border border-slate-300'
                    }`}
                  >
                    {index + 1}
                  </span>
                )}
                <div className="min-w-0 pt-0.5">
                  <p className={`text-sm font-bold ${step.done ? 'text-slate-500' : 'text-slate-900'}`}>{step.title}</p>
                  {isCurrent && <p className="text-sm text-slate-600 mt-0.5">{step.description}</p>}
                </div>
              </div>
              {isCurrent &&
                (step.href ? (
                  <Link href={step.href} className={buttonClass}>
                    {step.action}
                  </Link>
                ) : (
                  <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_PROFILE_EVENT))} className={buttonClass}>
                    {step.action}
                  </button>
                ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
