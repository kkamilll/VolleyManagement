'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Circle,
  ClipboardList,
  CreditCard,
  FileText,
  HelpCircle,
  ListChecks,
  Megaphone,
  Search,
  Target,
  Wallet,
} from 'lucide-react';
import type {
  Announcement,
  AttendanceStatus,
  EventItem,
  Fee,
  FeePayment,
  ScoutingReport,
  TacticalMaterial,
  TacticalPlay,
  TrainingPlan,
} from '@/lib/types';

/**
 * "Twoja lista na najbliższe dni" — jedno miejsce, w którym zawodnik widzi,
 * co musi przeczytać i zrobić przed każdym wydarzeniem, żeby nic mu nie umknęło.
 *
 * Zadania wynikające z danych (obecność, składka, komunikat) odhaczają się same.
 * Zadania "do przeczytania" (taktyka, plan treningu, analiza rywala) zawodnik odhacza
 * sam lub automatycznie przy otwarciu — stan trzymany jest lokalnie w przeglądarce.
 */

const HORIZON_DAYS = 14;
const MAX_EVENTS = 6;

type TaskKind = 'attendance' | 'tactic' | 'material' | 'plan' | 'scouting' | 'fee' | 'announcement';

interface Task {
  id: string;
  kind: TaskKind;
  label: string;
  detail?: string;
  href?: string;
  external?: boolean;
  done: boolean;
  /** Zadanie odhaczane ręcznie (czytanie) — można je zaznaczyć/odznaczyć */
  manual: boolean;
  urgent?: boolean;
  eventId?: string;
  announcement?: Announcement;
}

interface EventGroup {
  event: EventItem;
  tasks: Task[];
}

interface Props {
  userId: string;
  events: EventItem[];
  fees: Fee[];
  userPayments: FeePayment[];
  announcements: Announcement[];
  tactics: TacticalPlay[];
  materials: TacticalMaterial[];
  scoutingReports: ScoutingReport[];
  trainingPlans: TrainingPlan[];
  onAttendance: (eventId: string, status: AttendanceStatus) => Promise<void> | void;
  onRefresh: () => void;
  attendanceBusy?: boolean;
}

export const EVENT_TYPE_LABEL: Record<EventItem['type'], string> = {
  MECZ: 'Mecz ligowy',
  SPARING: 'Sparing',
  TURNIEJ: 'Turniej',
  TRENING: 'Trening',
};

const EVENT_TYPE_STYLE: Record<EventItem['type'], string> = {
  MECZ: 'bg-sky-50 text-sky-800 border-sky-200',
  SPARING: 'bg-amber-50 text-amber-800 border-amber-200',
  TURNIEJ: 'bg-purple-50 text-purple-800 border-purple-200',
  TRENING: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function relativeDayLabel(date: Date): string {
  const diff = Math.round((startOfDay(date) - startOfDay(new Date())) / 86_400_000);
  if (diff < 0) return diff === -1 ? 'Wczoraj' : `${-diff} dni temu`;
  if (diff === 0) return 'Dzisiaj';
  if (diff === 1) return 'Jutro';
  if (diff === 2) return 'Pojutrze';
  return `Za ${diff} dni`;
}

function sameName(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return norm(a) === norm(b);
}

/** 1 pilna, 2–4 pilne, 5+ pilnych (12–14 pilnych) */
function urgentWord(n: number): string {
  if (n === 1) return 'pilna';
  const last = n % 10;
  const lastTwo = n % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? 'pilne' : 'pilnych';
}

function storageKey(userId: string) {
  return `vm_checklist_done_${userId}`;
}

export default function PlayerChecklist({
  userId,
  events,
  fees,
  userPayments,
  announcements,
  tactics,
  materials,
  scoutingReports,
  trainingPlans,
  onAttendance,
  onRefresh,
  attendanceBusy,
}: Props) {
  const [manualDone, setManualDone] = useState<Set<string>>(new Set());
  const [openAnnouncement, setOpenAnnouncement] = useState<string | null>(null);
  const [markingRead, setMarkingRead] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey(userId));
      if (raw) setManualDone(new Set(JSON.parse(raw)));
    } catch {
      // brak dostępu do localStorage (tryb prywatny) — lista działa bez zapamiętywania
    }
  }, [userId]);

  const persist = (next: Set<string>) => {
    setManualDone(next);
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(Array.from(next)));
    } catch {
      /* ignorujemy */
    }
  };

  const toggleManual = (taskId: string, value?: boolean) => {
    const next = new Set(manualDone);
    const shouldBeDone = value ?? !next.has(taskId);
    if (shouldBeDone) next.add(taskId);
    else next.delete(taskId);
    persist(next);
  };

  const markAnnouncementRead = async (id: string) => {
    setMarkingRead(id);
    try {
      const res = await fetch(`/api/announcements/${id}/read`, { method: 'POST' });
      if (res.ok) {
        setOpenAnnouncement(null);
        onRefresh();
      }
    } finally {
      setMarkingRead(null);
    }
  };

  const { readNow, eventGroups, feeTasks } = useMemo(() => {
    const now = Date.now();
    const horizon = now + HORIZON_DAYS * 86_400_000;

    // 1. Komunikaty, których zawodnik jeszcze nie przeczytał
    const priorityRank = { PILNY: 0, WAZNY: 1, NORMALNY: 2 } as const;
    const readNow: Task[] = announcements
      .filter((a) => !(a.readBy || []).some((r) => r.userId === userId))
      .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority] || Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((a) => ({
        id: `ann:${a.id}`,
        kind: 'announcement' as const,
        label: a.title,
        detail: `${a.createdByName} • ${new Date(a.createdAt).toLocaleDateString('pl-PL')}`,
        done: false,
        manual: false,
        urgent: a.priority === 'PILNY',
        announcement: a,
      }));

    // 2. Nadchodzące wydarzenia i wszystko, co trzeba zrobić przed każdym z nich
    const upcoming = events
      .filter((e) => {
        const t = Date.parse(e.date);
        return t >= now - 2 * 3_600_000 && t <= horizon && !e.isCompleted && e.status !== 'ZAKONCZONY';
      })
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
      .slice(0, MAX_EVENTS);

    const eventGroups: EventGroup[] = upcoming.map((ev) => {
      const tasks: Task[] = [];
      const myRecord = ev.attendees?.find((a) => a.userId === userId);
      const statusText =
        myRecord?.status === 'BEDE' ? 'Będę' : myRecord?.status === 'NIEPEWNE' ? 'Może' : myRecord?.status === 'NIE_BEDE' ? 'Nie będę' : '';

      tasks.push({
        id: `att:${ev.id}`,
        kind: 'attendance',
        label: myRecord ? `Obecność zgłoszona: ${statusText}` : 'Zgłoś, czy będziesz',
        detail: myRecord?.status === 'NIEPEWNE' ? 'Potwierdź ostatecznie, gdy będziesz wiedzieć' : undefined,
        done: Boolean(myRecord) && myRecord?.status !== 'NIEPEWNE',
        manual: false,
        urgent: !myRecord && Date.parse(ev.date) - now < 2 * 86_400_000,
        eventId: ev.id,
      });

      // Zawodnik, który zgłosił nieobecność, nie musi czytać materiałów na to wydarzenie
      const skipPrep = myRecord?.status === 'NIE_BEDE';
      if (!skipPrep) {
        tactics
          .filter((t) => t.eventId === ev.id && t.isVisibleToPlayers !== false)
          .forEach((t) => {
            const id = `tac:${t.id}`;
            tasks.push({
              id,
              kind: 'tactic',
              label: `Przeczytaj taktykę: ${t.title}`,
              detail: t.directives?.length ? `${t.directives.length} wskazówek od trenera` : undefined,
              href: `/taktyka?eventId=${ev.id}&tacticId=${t.id}`,
              done: manualDone.has(id),
              manual: true,
            });
          });

        materials
          .filter((m) => m.eventId === ev.id)
          .forEach((m) => {
            const id = `mat:${m.id}`;
            tasks.push({
              id,
              kind: 'material',
              label: `Zobacz materiał: ${m.title}`,
              detail: m.type === 'VIDEO' ? 'Wideo' : m.type === 'PDF' ? 'PDF' : 'Grafika',
              href: m.fileUrl || `/taktyka?eventId=${ev.id}`,
              external: Boolean(m.fileUrl),
              done: manualDone.has(id),
              manual: true,
            });
          });

        if (ev.type !== 'TRENING' && ev.opponent) {
          scoutingReports
            .filter((r) => sameName(r.opponentTeam, ev.opponent))
            .forEach((r) => {
              const id = `scout:${r.id}`;
              tasks.push({
                id,
                kind: 'scouting',
                label: `Przeczytaj analizę rywala: ${r.opponentTeam}`,
                detail: r.keyPlayers?.length ? `${r.keyPlayers.length} kluczowych zawodników do pilnowania` : undefined,
                href: `/taktyka?eventId=${ev.id}`,
                done: manualDone.has(id),
                manual: true,
              });
            });
        }

        const plan = trainingPlans.find((p) => p.eventId === ev.id);
        if (plan && (plan.exercises?.length || plan.mainGoal)) {
          const id = `plan:${plan.id}`;
          tasks.push({
            id,
            kind: 'plan',
            label: 'Przeczytaj plan treningu',
            detail: [plan.mainGoal, plan.equipmentNeeded ? `Zabierz: ${plan.equipmentNeeded}` : '']
              .filter(Boolean)
              .join(' • '),
            href: `/trening?eventId=${ev.id}`,
            done: manualDone.has(id),
            manual: true,
          });
        }
      }

      return { event: ev, tasks };
    });

    // 3. Składki do zapłaty
    const feeTasks: Task[] = userPayments
      .filter((p) => p.status === 'OCZEKUJE' || p.status === 'ZALEGLE')
      .map((p) => {
        const fee = fees.find((f) => f.id === p.feeId);
        const due = fee?.dueDate ? new Date(fee.dueDate) : null;
        const overdue = p.status === 'ZALEGLE' || (due ? due.getTime() < startOfDay(new Date()) : false);
        return {
          id: `fee:${p.id}`,
          kind: 'fee' as const,
          label: `Zapłać ${p.amount} zł — ${fee?.title || 'składka klubowa'}`,
          detail: due
            ? `${overdue ? 'Termin minął' : 'Termin'}: ${due.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })} (${relativeDayLabel(due).toLowerCase()})`
            : undefined,
          href: '/fees?tab=my_fees',
          done: false,
          manual: false,
          urgent: overdue,
        };
      })
      .sort((a, b) => Number(b.urgent) - Number(a.urgent));

    // Komunikat „Nowe wydarzenie” powtarzałby zadanie z listy poniżej; pozostałe (skład, wynik) zostają
    const readTasks = readNow.filter((t) => !upcoming.some((e) => t.announcement?.id.startsWith(`ann_evt_${e.id}_`)));

    return { readNow: readTasks, eventGroups, feeTasks };
  }, [announcements, events, fees, userPayments, tactics, materials, scoutingReports, trainingPlans, userId, manualDone]);

  const allTasks = [...readNow, ...eventGroups.flatMap((g) => g.tasks), ...feeTasks];
  const total = allTasks.length;
  const doneCount = allTasks.filter((t) => t.done).length;
  const todo = total - doneCount;
  const urgentCount = allTasks.filter((t) => !t.done && t.urgent).length;
  const progress = total > 0 ? Math.round((doneCount / total) * 100) : 100;

  const visible = (tasks: Task[]) => (showDone ? tasks : tasks.filter((t) => !t.done));

  return (
    <section className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden" aria-labelledby="checklist-title">
      <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-100 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${todo === 0 ? 'bg-emerald-600' : 'bg-sky-600'} text-white shadow-sm`}>
              {todo === 0 ? <CheckCircle2 className="w-5 h-5" /> : <ListChecks className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 id="checklist-title" className="text-lg font-black text-slate-900">
                Do zrobienia
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                {todo === 0
                  ? 'Nie masz teraz nic do zrobienia.'
                  : `Masz ${todo} ${todo === 1 ? 'rzecz' : 'rzeczy'} do zrobienia${urgentCount ? `, w tym ${urgentCount} ${urgentWord(urgentCount)}` : ''}.`}
              </p>
            </div>
          </div>
        </div>

        {total > 0 && (
          <div className="flex items-center gap-3">
            <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full transition-all duration-500 ${todo === 0 ? 'bg-emerald-500' : 'bg-sky-600'}`} style={{ width: `${progress}%` }} />
            </div>
            <span className="text-xs font-bold text-slate-600 font-mono shrink-0">
              {doneCount}/{total}
            </span>
            {doneCount > 0 && (
              <button
                type="button"
                onClick={() => setShowDone((v) => !v)}
                className="shrink-0 h-8 px-3 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition whitespace-nowrap"
              >
                {showDone ? 'Ukryj zrobione' : `Zrobione (${doneCount})`}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="divide-y divide-slate-100">
        {/* Komunikaty */}
        {visible(readNow).length > 0 && (
          <div className="px-5 sm:px-6 py-4 space-y-2">
            <SectionTitle icon={<Megaphone className="w-4 h-4" />} title="Przeczytaj teraz" subtitle="Nowe komunikaty od sztabu" tone="amber" />
            <ul className="space-y-2">
              {visible(readNow).map((task) => {
                const a = task.announcement!;
                const isOpen = openAnnouncement === a.id;
                return (
                  <li key={task.id} className={`rounded-2xl border ${task.urgent ? 'border-rose-200 bg-rose-50/50' : 'border-slate-200 bg-slate-50/60'}`}>
                    <button
                      type="button"
                      onClick={() => setOpenAnnouncement(isOpen ? null : a.id)}
                      className="w-full flex items-center gap-3 p-3 text-left"
                      aria-expanded={isOpen}
                    >
                      <Circle className={`w-5 h-5 shrink-0 ${task.urgent ? 'text-rose-400' : 'text-slate-300'}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {a.priority !== 'NORMALNY' && (
                            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase ${a.priority === 'PILNY' ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-900'}`}>
                              {a.priority === 'PILNY' ? 'Pilne' : 'Ważne'}
                            </span>
                          )}
                          <span className="text-sm font-bold text-slate-900">{task.label}</span>
                        </div>
                        <span className="text-xs text-slate-500">{task.detail}</span>
                      </div>
                      <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {isOpen && (
                      <div className="px-3 pb-3 pl-11 space-y-3">
                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{a.content}</p>
                        {a.link && /^https?:\/\//i.test(a.link) && (
                          <a href={a.link} target="_blank" rel="noopener noreferrer" className="inline-block text-sm font-bold text-sky-700 hover:text-sky-900 underline underline-offset-2">
                            Otwórz link z komunikatu
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => markAnnouncementRead(a.id)}
                          disabled={markingRead === a.id}
                          className="h-9 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {markingRead === a.id ? 'Zapisywanie…' : 'Przeczytane'}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Wydarzenia */}
        {eventGroups.map(({ event, tasks }) => {
          const list = visible(tasks);
          if (list.length === 0) return null;
          const d = new Date(event.date);
          const rel = relativeDayLabel(d);
          const isSoon = rel === 'Dzisiaj' || rel === 'Jutro';
          return (
            <div key={event.id} className="px-5 sm:px-6 py-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className={`w-14 shrink-0 rounded-2xl border text-center py-1.5 ${isSoon ? 'bg-sky-600 border-sky-600 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
                  <div className={`text-[10px] font-black uppercase ${isSoon ? 'text-sky-100' : 'text-amber-600'}`}>
                    {d.toLocaleDateString('pl-PL', { weekday: 'short' })}
                  </div>
                  <div className="text-lg font-black leading-none font-mono">{d.getDate()}</div>
                  <div className={`text-[10px] font-bold ${isSoon ? 'text-sky-100' : 'text-slate-500'}`}>
                    {d.toLocaleDateString('pl-PL', { month: 'short' })}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-black uppercase ${isSoon ? 'text-sky-700' : 'text-slate-500'}`}>
                      {rel}, godz. {d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase border ${EVENT_TYPE_STYLE[event.type]}`}>
                      {EVENT_TYPE_LABEL[event.type]}
                    </span>
                  </div>
                  <Link href={`/events?eventId=${event.id}`} className="block text-sm sm:text-base font-black text-slate-900 hover:text-sky-700 leading-snug">
                    {event.title}
                  </Link>
                  {(event.location || event.costPerPerson) && (
                    <p className="text-xs text-slate-500">
                      {event.location}
                      {event.location && event.costPerPerson ? ' • ' : ''}
                      {event.costPerPerson ? `Koszt: ${event.costPerPerson} zł/os.` : ''}
                    </p>
                  )}
                </div>
              </div>

              <ul className="space-y-2 sm:pl-[4.25rem]">
                {list.map((task) =>
                  task.kind === 'attendance' ? (
                    <li key={task.id} className={`rounded-2xl border p-3 ${task.done ? 'border-emerald-200 bg-emerald-50/50' : task.urgent ? 'border-rose-200 bg-rose-50/50' : 'border-slate-200 bg-slate-50/60'}`}>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          {task.done ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          ) : task.urgent ? (
                            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
                          ) : (
                            <Circle className="w-5 h-5 text-slate-300 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className={`text-sm font-bold ${task.done ? 'text-emerald-900' : 'text-slate-900'}`}>{task.label}</span>
                            {task.detail && <p className="text-xs text-slate-500">{task.detail}</p>}
                          </div>
                        </div>
                        <AttendanceButtons
                          busy={attendanceBusy}
                          current={event.attendees?.find((a) => a.userId === userId)?.status}
                          onPick={(s) => onAttendance(event.id, s)}
                        />
                      </div>
                    </li>
                  ) : (
                    <TaskRow key={task.id} task={task} onToggle={() => toggleManual(task.id)} onOpen={() => toggleManual(task.id, true)} />
                  )
                )}
              </ul>
            </div>
          );
        })}

        {/* Składki */}
        {feeTasks.length > 0 && (
          <div className="px-5 sm:px-6 py-4 space-y-2">
            <SectionTitle icon={<Wallet className="w-4 h-4" />} title="Do zapłaty" subtitle="Twoje nieopłacone składki" tone="rose" />
            <ul className="space-y-2">
              {feeTasks.map((task) => (
                <TaskRow key={task.id} task={task} />
              ))}
            </ul>
          </div>
        )}

        {total === 0 && (
          <div className="px-5 sm:px-6 py-6 text-center text-sm text-slate-500">
            W najbliższych {HORIZON_DAYS} dniach nie masz nic do zrobienia. Nowe zadania pojawią się tu same, gdy sztab doda wydarzenie, taktykę albo składkę.
          </div>
        )}
      </div>
    </section>
  );
}

function SectionTitle({ icon, title, subtitle, tone }: { icon: React.ReactNode; title: string; subtitle: string; tone: 'amber' | 'rose' }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={`w-8 h-8 rounded-xl flex items-center justify-center border ${tone === 'amber' ? 'bg-amber-50 text-amber-600 border-amber-100' : 'bg-rose-50 text-rose-600 border-rose-100'}`}>
        {icon}
      </div>
      <div>
        <h3 className="text-sm font-black text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>
    </div>
  );
}

const KIND_ICON: Record<TaskKind, React.ReactNode> = {
  attendance: <ClipboardList className="w-4 h-4" />,
  tactic: <Target className="w-4 h-4" />,
  material: <FileText className="w-4 h-4" />,
  plan: <BookOpen className="w-4 h-4" />,
  scouting: <Search className="w-4 h-4" />,
  fee: <CreditCard className="w-4 h-4" />,
  announcement: <Megaphone className="w-4 h-4" />,
};

function TaskRow({ task, onToggle, onOpen }: { task: Task; onToggle?: () => void; onOpen?: () => void }) {
  const tone = task.done
    ? 'border-emerald-200 bg-emerald-50/50'
    : task.urgent
      ? 'border-rose-200 bg-rose-50/50'
      : 'border-slate-200 bg-slate-50/60';

  const checkbox = task.manual ? (
    <button
      type="button"
      onClick={onToggle}
      className="shrink-0 rounded-full"
      aria-label={task.done ? 'Oznacz jako niezrobione' : 'Oznacz jako zrobione'}
      title={task.done ? 'Oznacz jako niezrobione' : 'Oznacz jako zrobione'}
    >
      {task.done ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <Circle className="w-5 h-5 text-slate-300 hover:text-sky-500" />}
    </button>
  ) : task.urgent ? (
    <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
  ) : (
    <Circle className="w-5 h-5 text-slate-300 shrink-0" />
  );

  const linkClass =
    'shrink-0 h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition border ' +
    (task.done ? 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50' : 'bg-sky-600 text-white border-sky-600 hover:bg-sky-700');

  const actionLabel = task.kind === 'fee' ? 'Zapłać' : task.done ? 'Otwórz ponownie' : 'Otwórz';

  return (
    <li className={`rounded-2xl border p-3 flex flex-col sm:flex-row sm:items-center gap-2.5 ${tone}`}>
      <div className="flex items-center gap-3 flex-1 min-w-0">
        {checkbox}
        <span className={`hidden sm:flex w-7 h-7 rounded-lg items-center justify-center shrink-0 ${task.done ? 'text-emerald-600' : 'text-slate-500'} bg-white border border-slate-200`}>
          {KIND_ICON[task.kind]}
        </span>
        <div className="min-w-0">
          <span className={`text-sm font-bold ${task.done ? 'text-slate-500 line-through decoration-slate-300' : 'text-slate-900'}`}>{task.label}</span>
          {task.detail && <p className={`text-xs ${task.urgent && !task.done ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>{task.detail}</p>}
        </div>
      </div>
      {task.href &&
        (task.external ? (
          <a href={task.href} target="_blank" rel="noopener noreferrer" onClick={onOpen} className={linkClass}>
            {actionLabel}
          </a>
        ) : (
          <Link href={task.href} onClick={onOpen} className={linkClass}>
            {actionLabel}
          </Link>
        ))}
    </li>
  );
}

function AttendanceButtons({
  current,
  onPick,
  busy,
}: {
  current?: AttendanceStatus;
  onPick: (s: AttendanceStatus) => void;
  busy?: boolean;
}) {
  const btn = (status: AttendanceStatus, label: string, icon: React.ReactNode, active: string) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => onPick(status)}
      aria-pressed={current === status}
      className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-60 ${
        current === status ? active : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
      }`}
    >
      {icon}
      {label}
    </button>
  );
  return (
    <div className="grid grid-cols-3 sm:inline-flex gap-1 p-1 rounded-2xl bg-white border border-slate-200 shrink-0">
      {btn('BEDE', 'Będę', <CheckCircle2 className="w-4 h-4" />, 'bg-emerald-600 text-white')}
      {btn('NIEPEWNE', 'Może', <HelpCircle className="w-4 h-4" />, 'bg-amber-500 text-slate-950')}
      {btn('NIE_BEDE', 'Nie', <AlertCircle className="w-4 h-4" />, 'bg-rose-600 text-white')}
    </div>
  );
}
