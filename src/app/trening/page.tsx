'use client';

import React, { Suspense } from 'react';
import { TrainingPlannerContent } from '@/components/TrainingPlanner';
import PageHeader from '@/components/PageHeader';

function TreningPageInner() {
  return (
    <div className="w-full max-w-[2000px] mx-auto px-3 sm:px-6 lg:px-10 xl:px-12 pt-6 sm:pt-8 pb-24 md:pb-16 space-y-6 sm:space-y-8">
      <PageHeader section="trainings" />

      <TrainingPlannerContent mode="TRAININGS" hideHeader={true} />
    </div>
  );
}

export default function TreningPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 space-y-3">
          <div className="w-10 h-10 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-slate-500">Wczytywanie planów treningowych...</p>
        </div>
      }
    >
      <TreningPageInner />
    </Suspense>
  );
}
