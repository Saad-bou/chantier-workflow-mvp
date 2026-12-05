'use client';

import React, { useState } from 'react';
import { AlertTriangle, Clock, Pause, Pencil, Play, Plus, SquareCheck, Trash2 } from 'lucide-react';
import {
  DailyReport,
  formatDuration,
  reportBadge,
  statusBadge,
  TaskItem,
  UserRecord,
} from '@/types/workflow';

interface TechnicianViewProps {
  techUser: UserRecord | undefined;
  report: DailyReport | undefined;
  tasks: TaskItem[];
  newTitle: string;
  newPeriod: 'AVANT_PAUSE' | 'APRES_PAUSE';
  busyId: string | null;
  onNewTitleChange: (val: string) => void;
  onNewPeriodChange: (val: 'AVANT_PAUSE' | 'APRES_PAUSE') => void;
  onCreateTask: (e: React.FormEvent) => void;
  onEditTask: (taskId: string, title: string, period: 'AVANT_PAUSE' | 'APRES_PAUSE') => Promise<void>;
  onRequestDeleteTask: (task: TaskItem) => void;
  onSessionAction: (taskId: string, action: 'START' | 'PAUSE' | 'RESUME' | 'FINISH') => void;
  getLiveTaskSeconds: (task: TaskItem) => { work: number; pause: number };
}

export function TechnicianView({
  techUser,
  report,
  tasks,
  newTitle,
  newPeriod,
  busyId,
  onNewTitleChange,
  onNewPeriodChange,
  onCreateTask,
  onEditTask,
  onRequestDeleteTask,
  onSessionAction,
  getLiveTaskSeconds,
}: TechnicianViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editPeriod, setEditPeriod] = useState<'AVANT_PAUSE' | 'APRES_PAUSE'>('AVANT_PAUSE');
  const isApproved = report?.status === 'APPROVED';
  const repBadge = report ? reportBadge(report.status) : null;
  const activeTask = tasks.find((t) => t.status === 'IN_PROGRESS');

  const statusPriority: Record<TaskItem['status'], number> = {
    IN_PROGRESS: 0,
    PAUSED: 1,
    CORRECTION_REQUESTED: 2,
    ASSIGNED: 3,
    SUBMITTED: 4,
    VALIDATED: 5,
    REJECTED: 6,
  };

  const sortedTasks = [...tasks].sort(
    (a, b) => statusPriority[a.status] - statusPriority[b.status]
  );

  const renderTaskCard = (task: TaskItem) => {
    const badge = statusBadge(task.status);
    const live = getLiveTaskSeconds(task);
    const isBusy = busyId === task.id;
    const blockedByOtherActive = Boolean(activeTask && activeTask.id !== task.id);

    return (
      <div
        key={task.id}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-slate-300"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-500">
                {task.task_code}
              </span>
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                {badge.label}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {task.period === 'AVANT_PAUSE' ? 'Avant pause' : 'Après pause'}
              </span>
            </div>
            <h3 className="mt-2 break-words text-sm font-semibold text-slate-900 sm:text-base">
              {task.title}
            </h3>
          </div>

          <div className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 sm:shrink-0">
            <Clock className="h-4 w-4 shrink-0 text-slate-400" />
            <div className="flex items-center gap-3 font-mono text-xs sm:text-sm">
              <div>
                <span className="text-slate-400">Travail </span>
                <span className="font-semibold text-slate-900">{formatDuration(live.work)}</span>
              </div>
              <div className="h-3 w-px bg-slate-200" />
              <div>
                <span className="text-slate-400">Pause </span>
                <span className="font-semibold text-amber-700">{formatDuration(live.pause)}</span>
              </div>
            </div>
          </div>
        </div>

        {task.status === 'CORRECTION_REQUESTED' && task.r1_note && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-orange-200 bg-orange-50 p-3 text-xs text-orange-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
            <div className="min-w-0">
              <span className="font-semibold">Correction demandée (R1) : </span>
              <span className="break-words">{task.r1_note}</span>
            </div>
          </div>
        )}

        {task.status === 'REJECTED' && task.r1_note && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <span className="font-semibold">Motif rejet (R1) : </span>
            <span className="break-words">{task.r1_note}</span>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {(task.status === 'ASSIGNED' || task.status === 'CORRECTION_REQUESTED') && (
              <button
                type="button"
                disabled={isBusy || blockedByOtherActive}
                onClick={() => onSessionAction(task.id, 'START')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
              >
                <Play className="h-4 w-4" />
                {task.status === 'CORRECTION_REQUESTED' ? 'Reprendre pour corriger' : 'Démarrer'}
              </button>
            )}

            {task.status === 'ASSIGNED' && editingId !== task.id && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setEditingId(task.id);
                    setEditTitle(task.title);
                    setEditPeriod(task.period);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Pencil className="h-4 w-4" />
                  Modifier
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRequestDeleteTask(task)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Supprimer
                </button>
              </>
            )}

          {task.status === 'IN_PROGRESS' && (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onSessionAction(task.id, 'PAUSE')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 sm:flex-none"
              >
                <Pause className="h-4 w-4" />
                Pause
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onSessionAction(task.id, 'FINISH')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 sm:flex-none"
              >
                <SquareCheck className="h-4 w-4" />
                Terminer & Soumettre
              </button>
            </>
          )}

          {task.status === 'PAUSED' && (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onSessionAction(task.id, 'RESUME')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 sm:flex-none"
              >
                <Play className="h-4 w-4" />
                Reprendre
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onSessionAction(task.id, 'FINISH')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 sm:flex-none"
              >
                <SquareCheck className="h-4 w-4" />
                Terminer & Soumettre
              </button>
            </>
          )}
          </div>
          {(task.status === 'ASSIGNED' || task.status === 'CORRECTION_REQUESTED') && blockedByOtherActive && activeTask && (
            <p className="text-xs text-amber-700">
              La tâche {activeTask.task_code} est déjà en cours. Mettez-la en pause ou terminez-la avant d’en démarrer une autre.
            </p>
          )}
          {editingId === task.id && task.status === 'ASSIGNED' && (
            <div className="mt-2 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row">
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="min-h-[44px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              />
              <select
                value={editPeriod}
                onChange={(e) => setEditPeriod(e.target.value as 'AVANT_PAUSE' | 'APRES_PAUSE')}
                className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="AVANT_PAUSE">Avant pause</option>
                <option value="APRES_PAUSE">Après pause</option>
              </select>
              <button
                type="button"
                disabled={isBusy || editTitle.trim().length < 3}
                onClick={async () => {
                  await onEditTask(task.id, editTitle.trim(), editPeriod);
                  setEditingId(null);
                }}
                className="min-h-[44px] rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Enregistrer
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setEditingId(null)}
                className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
            {techUser?.full_name || 'Technicien'}
          </h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            {techUser?.specialty_label} {report ? `• Journée du ${report.work_date}` : ''}
          </p>
        </div>
        {repBadge && (
          <span className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-medium ${repBadge.cls}`}>
            {repBadge.label}
          </span>
        )}
      </div>

      {/* R2 correction banner (only while report is in CORRECTION_REQUESTED and technician still has tasks to fix) */}
      {report?.status === 'CORRECTION_REQUESTED' &&
        report.r2_comment &&
        tasks.some((t) => t.status === 'CORRECTION_REQUESTED') && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="min-w-0">
            <p className="font-semibold">Correction demandée par Responsable 2</p>
            <p className="mt-0.5 break-words text-xs text-amber-800 sm:text-sm">{report.r2_comment}</p>
          </div>
        </div>
      )}

      {/* Create task form */}
      <form
        onSubmit={onCreateTask}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <h3 className="text-sm font-semibold text-slate-900">Nouvelle tâche</h3>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => onNewTitleChange(e.target.value)}
            placeholder="Ex: Contrôle ferraillage dalle secteur C..."
            disabled={isApproved || busyId === 'CREATE'}
            className="min-h-[44px] flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none disabled:bg-slate-50"
          />
          <select
            value={newPeriod}
            onChange={(e) => onNewPeriodChange(e.target.value as 'AVANT_PAUSE' | 'APRES_PAUSE')}
            disabled={isApproved || busyId === 'CREATE'}
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-slate-400 focus:outline-none disabled:bg-slate-50"
          >
            <option value="AVANT_PAUSE">Avant pause</option>
            <option value="APRES_PAUSE">Après pause</option>
          </select>
          <button
            type="submit"
            disabled={isApproved || busyId === 'CREATE' || newTitle.trim().length < 3}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {busyId === 'CREATE' ? 'Ajout...' : 'Ajouter'}
          </button>
        </div>
        {isApproved && (
          <p className="mt-2 text-xs text-emerald-700">
            Cette journée est déjà approuvée par Responsable 2.
          </p>
        )}
      </form>

      {/* Task list */}
      <div className="space-y-3">
        {sortedTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Aucune tâche enregistrée pour le moment.
          </div>
        ) : (
          sortedTasks.map(renderTaskCard)
        )}
      </div>
    </div>
  );
}
