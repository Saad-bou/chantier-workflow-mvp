'use client';

import React from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { DailyReport, reportBadge, statusBadge, TaskItem, UserRecord } from '@/types/workflow';

interface Resp2ViewProps {
  reports: DailyReport[];
  tasks: TaskItem[];
  users: UserRecord[];
  r2CommentByReport: Record<string, string>;
  busyId: string | null;
  onCommentChange: (reportId: string, comment: string) => void;
  onDecision: (reportId: string, decision: 'APPROVED' | 'CORRECTION_REQUESTED') => void;
}

export function Resp2View({
  reports,
  tasks,
  users,
  r2CommentByReport,
  busyId,
  onCommentChange,
  onDecision,
}: Resp2ViewProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
          Validation Finale — Responsable 2
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
          Approbation globale des journées après revue complète de Responsable 1.
        </p>
      </div>

      <div className="space-y-4">
        {reports.map((report) => {
          const tech = users.find((u) => u.id === report.technicien_id);
          const repTasks = tasks.filter((t) => t.daily_report_id === report.id);
          const badge = reportBadge(report.status);
          const allReviewed =
            repTasks.length > 0 &&
            repTasks.every((t) => ['VALIDATED', 'REJECTED'].includes(t.status));
          const isBusy = busyId === report.id;

          return (
            <div
              key={report.id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 sm:text-base">
                    {tech?.full_name || 'Technicien'} — {report.work_date}
                  </h3>
                  <p className="text-xs text-slate-500">{repTasks.length} tâche(s) sur cette journée</p>
                </div>
                <span className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-medium ${badge.cls}`}>
                  {badge.label}
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {repTasks.map((t) => {
                  const tBadge = statusBadge(t.status);
                  return (
                    <div
                      key={t.id}
                      className="flex flex-col gap-1 rounded-lg bg-slate-50 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-xs text-slate-400">{t.task_code}</span>
                        <span className="mx-1.5 text-xs text-slate-400">•</span>
                        <span className="text-xs font-medium text-slate-800 sm:text-sm break-words">
                          {t.title}
                        </span>
                      </div>
                      <span className={`inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${tBadge.cls}`}>
                        {tBadge.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {report.status !== 'APPROVED' && (
                <div className="mt-4 space-y-3">
                  <input
                    type="text"
                    value={r2CommentByReport[report.id] || ''}
                    onChange={(e) => onCommentChange(report.id, e.target.value)}
                    placeholder="Commentaire de validation ou motif de correction R2..."
                    className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                  />
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={isBusy || !allReviewed}
                      onClick={() => onDecision(report.id, 'APPROVED')}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      Approuver la journée
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDecision(report.id, 'CORRECTION_REQUESTED')}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      Demander correction
                    </button>
                  </div>
                  {!allReviewed && (
                    <p className="text-xs text-slate-500">
                      Toutes les tâches doivent être validées ou rejetées par R1 avant approbation.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
