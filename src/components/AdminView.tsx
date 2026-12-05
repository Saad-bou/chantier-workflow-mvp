'use client';

import React from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock, RotateCcw } from 'lucide-react';
import {
  DailyReport,
  formatDuration,
  reportBadge,
  statusBadge,
  SystemLog,
  TaskItem,
  UserRecord,
} from '@/types/workflow';

interface AdminViewProps {
  users: UserRecord[];
  reports: DailyReport[];
  tasks: TaskItem[];
  logs: SystemLog[];
  busyReset: boolean;
  onRequestReset: () => void;
}

export function AdminView({
  users,
  reports,
  tasks,
  logs,
  busyReset,
  onRequestReset,
}: AdminViewProps) {
  const approvedReports = reports.filter((r) => r.status === 'APPROVED').length;
  const activeTasks = tasks.filter((t) => t.status === 'IN_PROGRESS').length;
  const pendingValidations = tasks.filter((t) => t.status === 'SUBMITTED').length;
  const errorLogs = logs.filter((l) => l.level === 'ERROR' || l.level === 'WARN').length;

  const validatedCount = tasks.filter((t) => t.status === 'VALIDATED').length;
  const inProgressOrPaused = tasks.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'PAUSED').length;
  const correctionOrRejected = tasks.filter((t) => t.status === 'CORRECTION_REQUESTED' || t.status === 'REJECTED').length;

  const getUserName = (userId: string) =>
    users.find((u) => u.id === userId)?.full_name || 'Technicien';

  return (
    <div className="space-y-6">
      {/* Command Center Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Centre de Contrôle Opérationnel
            </span>
          </div>
          <h2 className="mt-1 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            Administration & Audit Chantier
          </h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            Supervision en temps réel des rapports journaliers, validations R1/R2 et journaux système.
          </p>
        </div>
        <button
          type="button"
          disabled={busyReset}
          onClick={onRequestReset}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" />
          Reset Demo
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Tâches totales</p>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{tasks.length}</p>
          <p className="mt-1 text-[11px] text-slate-500">{activeTasks} en cours d’exécution</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">En attente R1</p>
            <Activity className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-sky-700">{pendingValidations}</p>
          <p className="mt-1 text-[11px] text-slate-500">Tâches soumises à revoir</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Journées approuvées</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700">
            {approvedReports}/{reports.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Validation finale R2</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Alertes / Erreurs</p>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-700">{errorLogs}</p>
          <p className="mt-1 text-[11px] text-slate-500">Événements WARN / ERROR</p>
        </div>
      </div>

      {/* Real Status Distribution */}
      {tasks.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Répartition des tâches</h3>
            <div className="flex flex-wrap gap-3 text-xs text-slate-600">
              <span>Validées: <strong>{validatedCount}</strong></span>
              <span>Soumises: <strong>{pendingValidations}</strong></span>
              <span>Actives: <strong>{inProgressOrPaused}</strong></span>
              <span>Correction/Rejet: <strong>{correctionOrRejected}</strong></span>
            </div>
          </div>
          <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-emerald-500 transition-all"
              style={{ width: `${(validatedCount / tasks.length) * 100}%` }}
            />
            <div
              className="bg-sky-500 transition-all"
              style={{ width: `${(pendingValidations / tasks.length) * 100}%` }}
            />
            <div
              className="bg-amber-500 transition-all"
              style={{ width: `${(inProgressOrPaused / tasks.length) * 100}%` }}
            />
            <div
              className="bg-rose-500 transition-all"
              style={{ width: `${(correctionOrRejected / tasks.length) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* Reports & Tasks Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <h3 className="text-sm font-semibold text-slate-900">Rapports journaliers ({reports.length})</h3>
          <div className="mt-3 divide-y divide-slate-100">
            {reports.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">Aucun rapport disponible.</p>
            ) : (
              reports.map((r) => {
                const badge = reportBadge(r.status);
                const repTasks = tasks.filter((t) => t.daily_report_id === r.id);
                const totalWork = repTasks.reduce((acc, t) => acc + t.metrics.workSeconds, 0);
                const totalPause = repTasks.reduce((acc, t) => acc + t.metrics.pauseSeconds, 0);
                return (
                  <div key={r.id} className="space-y-1.5 py-3">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <div className="text-sm font-medium text-slate-800">
                        {getUserName(r.technicien_id)}{' '}
                        <span className="text-xs text-slate-400">({r.work_date})</span>
                      </div>
                      <span className={`inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                      <span>{repTasks.length} tâche(s)</span>
                      <span className="font-mono">Travail: {formatDuration(totalWork)}</span>
                      <span className="font-mono">Pause: {formatDuration(totalPause)}</span>
                    </div>
                    {r.r2_comment && (
                      <p className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 break-words">
                        <span className="font-semibold">Note R2 : </span>
                        {r.r2_comment}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <h3 className="text-sm font-semibold text-slate-900">Toutes les tâches ({tasks.length})</h3>
          <div className="mt-3 max-h-96 divide-y divide-slate-100 overflow-y-auto pr-1">
            {tasks.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">Aucune tâche enregistrée.</p>
            ) : (
              tasks.map((t) => {
                const badge = statusBadge(t.status);
                return (
                  <div key={t.id} className="space-y-1.5 py-3">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <span className="font-mono text-xs text-slate-400">{t.task_code}</span>
                        <span className="mx-1.5 text-xs text-slate-300">•</span>
                        <span className="text-xs font-medium text-slate-800 break-words">{t.title}</span>
                      </div>
                      <span className={`inline-flex w-fit shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span>{getUserName(t.assigned_to)}</span>
                      <span className="font-mono">Travail: {formatDuration(t.metrics.workSeconds)}</span>
                      <span className="font-mono">Pause: {formatDuration(t.metrics.pauseSeconds)}</span>
                      {t.r1_decision && <span>R1: {t.r1_decision}</span>}
                    </div>
                    {t.r1_note && (
                      <p
                        className={`rounded-md px-2.5 py-1.5 text-xs break-words ${
                          t.status === 'REJECTED'
                            ? 'bg-rose-50 text-rose-800'
                            : t.status === 'CORRECTION_REQUESTED'
                            ? 'bg-orange-50 text-orange-800'
                            : 'bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span className="font-semibold">Motif / Note R1 : </span>
                        {t.r1_note}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* System logs */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-900">Journal système ({logs.length})</h3>
        </div>
        <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
          {logs.map((log) => {
            const levelCls =
              log.level === 'ERROR'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : log.level === 'WARN'
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-slate-100 text-slate-700 border-slate-200';
            return (
              <div key={log.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${levelCls}`}>
                    {log.level}
                  </span>
                  <span className="font-mono font-semibold text-slate-800">{log.action}</span>
                  {log.actor_role && (
                    <span className="text-slate-400">• {log.actor_role}</span>
                  )}
                </div>
                {log.details && (
                  <p className="mt-1 break-words text-slate-600">{log.details}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
