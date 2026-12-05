'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { formatDuration, statusBadge, TaskItem, UserRecord } from '@/types/workflow';

interface Resp1ViewProps {
  tasks: TaskItem[];
  users: UserRecord[];
  notesByTask: Record<string, string>;
  busyId: string | null;
  onNoteChange: (taskId: string, note: string) => void;
  onReview: (taskId: string, decision: 'VALIDATED' | 'CORRECTION_REQUESTED' | 'REJECTED') => void;
  onRequestReject: (task: TaskItem) => void;
  getLiveTaskSeconds: (task: TaskItem) => { work: number; pause: number };
}

export function Resp1View({
  tasks,
  users,
  notesByTask,
  busyId,
  onNoteChange,
  onReview,
  onRequestReject,
  getLiveTaskSeconds,
}: Resp1ViewProps) {
  const submittedTasks = tasks.filter((t) => t.status === 'SUBMITTED');
  const otherTasks = tasks.filter((t) => t.status !== 'SUBMITTED');

  const getTechName = (userId: string) =>
    users.find((u) => u.id === userId)?.full_name || 'Technicien';

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
          Revue Responsable 1 (Tâche par tâche)
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
          {submittedTasks.length} tâche(s) en attente de revue • {otherTasks.length} autre(s) tâche(s)
        </p>
      </div>

      {/* Pending R1 Review */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
          À traiter ({submittedTasks.length})
        </h3>
        {submittedTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Aucune tâche soumise en attente de revue.
          </div>
        ) : (
          submittedTasks.map((task) => {
            const live = getLiveTaskSeconds(task);
            const isBusy = busyId === task.id;
            return (
              <div
                key={task.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        {task.task_code}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {getTechName(task.assigned_to)}
                      </span>
                    </div>
                    <h4 className="mt-1.5 break-words text-sm font-semibold text-slate-900 sm:text-base">
                      {task.title}
                    </h4>
                  </div>
                  <div className="font-mono text-xs text-slate-600 sm:text-right">
                    <div>Travail: <span className="font-semibold text-slate-900">{formatDuration(live.work)}</span></div>
                    <div>Pause: <span className="font-semibold text-amber-700">{formatDuration(live.pause)}</span></div>
                  </div>
                </div>

                <div className="mt-3">
                  <input
                    type="text"
                    value={notesByTask[task.id] || ''}
                    onChange={(e) => onNoteChange(task.id, e.target.value)}
                    placeholder="Commentaire R1 (obligatoire/utile pour correction ou rejet)..."
                    className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onReview(task.id, 'VALIDATED')}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Valider
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onReview(task.id, 'CORRECTION_REQUESTED')}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Demander correction
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRequestReject(task)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" />
                    Rejeter
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Other tasks summary */}
      {otherTasks.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Historique & en cours ({otherTasks.length})
          </h3>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {otherTasks.map((t) => {
              const badge = statusBadge(t.status);
              return (
                <div key={t.id} className="flex flex-col gap-1.5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <span className="font-mono text-xs text-slate-400">{t.task_code}</span>
                    <span className="mx-2 text-xs text-slate-400">•</span>
                    <span className="text-sm font-medium text-slate-800 break-words">{t.title}</span>
                  </div>
                  <span className={`inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
