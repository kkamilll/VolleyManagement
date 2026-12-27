import React from 'react';
import { APP_SECTIONS, type SectionId } from '@/lib/app-sections';

interface PageHeaderProps {
  section: SectionId;
  /** Domyślnie nazwa działu z menu */
  title?: string;
  /** Domyślnie opis działu */
  description?: React.ReactNode;
  badge?: React.ReactNode;
  /** Przyciski po prawej stronie */
  children?: React.ReactNode;
  className?: string;
}

/** Wspólny nagłówek strony: gdzie jestem, do czego służy ta strona i co mogę tu zrobić. */
export default function PageHeader({ section, title, description, badge, children, className = '' }: PageHeaderProps) {
  const { icon: Icon, label, description: defaultDescription } = APP_SECTIONS[section];

  return (
    <div className={`flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 ${className}`}>
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-11 h-11 rounded-2xl bg-sky-600 flex items-center justify-center text-white shrink-0 shadow-sm">
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight font-athletic text-slate-900 leading-tight">
              {title || label}
            </h1>
            {badge}
          </div>
          <p className="text-sm text-slate-600 mt-0.5">{description || defaultDescription}</p>
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">{children}</div>}
    </div>
  );
}
