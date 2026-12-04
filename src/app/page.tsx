'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  SquareCheck,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';

type RoleType = 'TECH_STANDARD' | 'TECH_GENIE_CIVIL' | 'RESP_1' | 'RESP_2' | 'ADMIN';

interface UserRecord {
  id: string;
  full_name: string;
  role: RoleType;
  specialty_label: string;
}

interface DailyReport {
  id: string;
  technicien_id: string;
  work_date: string;
  status: 'OPEN' | 'PENDING_REVIEW' | 'CORRECTION_REQUESTED' | 'APPROVED';
  r2_comment: string | null;
  approved_at: string | null;
}

interface TaskMetrics {
  workSeconds: number;
  pauseSeconds: number;
  totalElapsedSeconds: number;
}

interface TaskItem {
  id: string;
  task_code: string;
  daily_report_id: string;
  assigned_to: string;
  title: string;
  period: 'AVANT_PAUSE' | 'APRES_PAUSE';
  status:
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'SUBMITTED'
  | 'CORRECTION_REQUESTED'
  | 'VALIDATED'
  | 'REJECTED';
  r1_note: string | null;
  r1_decision: string | null;
  activeSession: {
    id: string;
    session_type: 'WORK' | 'PAUSE';
    started_at: string;
    ended_at: string | null;
  } | null;
  metrics: TaskMetrics;
}

interface SystemLog {
  id: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  actor_role: string | null;
  action: string;
  details: string | null;
  created_at: string;
}

const ROLES: { key: RoleType; label: string; short: string; icon: React.ReactNode }[] = [
  { key: 'TECH_STANDARD', label: 'Technicien Standard', short: 'Tech Std', icon: <Wrench className="w-3.5 h-3.5" /> },
  { key: 'TECH_GENIE_CIVIL', label: 'Technicien Génie Civil', short: 'Génie Civil', icon: <Layers className="w-3.5 h-3.5" /> },
  { key: 'RESP_1', label: 'Responsable 1 (Revue)', short: 'Resp 1', icon: <UserCheck className="w-3.5 h-3.5" /> },
  { key: 'RESP_2', label: 'Responsable 2 (Validation)', short: 'Resp 2', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { key: 'ADMIN', label: 'Admin & Logs', short: 'Admin', icon: <Activity className="w-3.5 h-3.5" /> },
];

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function statusBadge(status: TaskItem['status']) {
  const map: Record<TaskItem['status'], { label: string; cls: string }> = {
    ASSIGNED: { label: 'Assignée', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
    IN_PROGRESS: { label: 'En cours', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    PAUSED: { label: 'En pause', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    SUBMITTED: { label: 'Soumise (R1)', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
    CORRECTION_REQUESTED: { label: 'Correction requise', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
    VALIDATED: { label: 'Validée', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
    REJECTED: { label: 'Rejetée', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  };
  return map[status];
}

function reportBadge(status: DailyReport['status']) {
  const map: Record<DailyReport['status'], { label: string; cls: string }> = {
    OPEN: { label: 'Journée ouverte', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
    PENDING_REVIEW: { label: 'En revue', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
    CORRECTION_REQUESTED: { label: 'Correction demandée', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    APPROVED: { label: 'Approuvée (R2)', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  };
  return map[status];
}

export default function ChantierWorkflowPage() {
  const [activeRole, setActiveRole] = useState<RoleType>('TECH_STANDARD');
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [tickNowMs, setTickNowMs] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // نموذج إضافة مهمة جديدة للتقني
  const [newTitle, setNewTitle] = useState<string>('');
  const [newPeriod, setNewPeriod] = useState<'AVANT_PAUSE' | 'APRES_PAUSE'>('AVANT_PAUSE');
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string>('');

  // ملاحظات المراجعة
  const [notesByTask, setNotesByTask] = useState<Record<string, string>>({});
  const [r2CommentByReport, setR2CommentByReport] = useState<Record<string, string>>({});

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/tasks', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Erreur de chargement' });
        return;
      }
      setUsers(data.users || []);
      setReports(data.reports || []);
      setTasks(data.tasks || []);
      setLogs(data.logs || []);

      if (data.serverTime) {
        const srvMs = new Date(data.serverTime).getTime();
        setServerOffsetMs(srvMs - Date.now());
      }
      setTickNowMs(Date.now());
    } catch {
      setFeedback({ type: 'err', text: 'Impossible de joindre le serveur API.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadState();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadState]);

  // نبض ثانية واحدة للكرونومتر الحي
  useEffect(() => {
    const interval = setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const getLiveTaskSeconds = useCallback(
    (task: TaskItem) => {
      let extraWork = 0;
      let extraPause = 0;

      if (task.activeSession && !task.activeSession.ended_at && tickNowMs > 0) {
        const startedMs = new Date(task.activeSession.started_at).getTime();
        const alignedNowMs = tickNowMs + serverOffsetMs;
        const delta = Math.max(0, Math.floor((alignedNowMs - startedMs) / 1000));
        if (task.activeSession.session_type === 'WORK') {
          extraWork = delta;
        } else {
          extraPause = delta;
        }
      }

      return {
        work: task.metrics.workSeconds + extraWork,
        pause: task.metrics.pauseSeconds + extraPause,
      };
    },
    [tickNowMs, serverOffsetMs]
  );

  const currentTechUser = useMemo(() => {
    if (activeRole === 'TECH_GENIE_CIVIL') {
      return users.find((u) => u.role === 'TECH_GENIE_CIVIL') || null;
    }
    return users.find((u) => u.role === 'TECH_STANDARD') || null;
  }, [activeRole, users]);

  const techTasks = useMemo(() => {
    if (!currentTechUser) return [];
    return tasks.filter((t) => t.assigned_to === currentTechUser.id);
  }, [tasks, currentTechUser]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTechUser || !newTitle.trim()) return;

    setBusyId('create-task');
    setFeedback(null);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          period: newPeriod,
          assignedTo: currentTechUser.id,
          actorRole: activeRole,
          idempotencyKey: pendingIdempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Création refusée' });
      } else {
        setNewTitle('');
        setPendingIdempotencyKey(uuidv4());
        setFeedback({
          type: 'ok',
          text: data.idempotentReplay
            ? `Requête idempotente reconnue (${data.task.task_code}) — aucun doublon créé.`
            : `Tâche ${data.task.task_code} ajoutée avec succès.`,
        });
        await loadState();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSessionAction = async (taskId: string, action: 'START' | 'PAUSE' | 'RESUME' | 'FINISH') => {
    setBusyId(taskId);
    setFeedback(null);
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, action, actorRole: activeRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Action refusée' });
      } else {
        setFeedback({ type: 'ok', text: `Action ${action} enregistrée côté serveur.` });
        await loadState();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleR1Decision = async (taskId: string, decision: 'VALIDATED' | 'CORRECTION_REQUESTED' | 'REJECTED') => {
    setBusyId(taskId);
    setFeedback(null);
    try {
      const res = await fetch('/api/validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level: 'R1',
          taskId,
          decision,
          note: notesByTask[taskId] || '',
          actorRole: activeRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Erreur revue Resp 1' });
      } else {
        setFeedback({ type: 'ok', text: `Décision Responsable 1 (${decision}) enregistrée.` });
        await loadState();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleR2Decision = async (reportId: string, decision: 'APPROVED' | 'CORRECTION_REQUESTED') => {
    setBusyId(reportId);
    setFeedback(null);
    try {
      const res = await fetch('/api/validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level: 'R2',
          reportId,
          decision,
          note: r2CommentByReport[reportId] || '',
          actorRole: activeRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Erreur validation Resp 2' });
      } else {
        setFeedback({
          type: 'ok',
          text: decision === 'APPROVED' ? 'Journée validée définitivement par Resp 2.' : 'Correction demandée sur la journée.',
        });
        await loadState();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleResetDemo = async () => {
    setBusyId('reset-demo');
    setFeedback(null);
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Erreur Reset' });
      } else {
        setPendingIdempotencyKey(uuidv4());
        setFeedback({ type: 'ok', text: 'Environnement de démonstration réinitialisé.' });
        await loadState();
      }
    } finally {
      setBusyId(null);
    }
  };

  const getUserName = (id: string) => users.find((u) => u.id === id)?.full_name || 'Utilisateur';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Top Enterprise Header */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center font-semibold text-sm tracking-tight shrink-0">
              LPS
            </div>
            <div className="truncate">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm sm:text-base tracking-tight text-slate-900 truncate">
                  Chantier Workflow MVP
                </span>
                <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Server Time Sync
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">
                Gestion des tâches, chronomètre &amp; double validation chantier
              </p>
            </div>
          </div>

          <button
            onClick={handleResetDemo}
            disabled={busyId === 'reset-demo'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${busyId === 'reset-demo' ? 'animate-spin' : ''}`} />
            Reset Demo
          </button>
        </div>

        {/* Role Switcher Bar */}
        <div className="border-t border-slate-100 bg-slate-50/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mr-2 shrink-0">
              Rôle actif :
            </span>
            {ROLES.map((r) => {
              const active = activeRole === r.key;
              return (
                <button
                  key={r.key}
                  onClick={() => setActiveRole(r.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition shrink-0 cursor-pointer ${active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200/80 hover:border-slate-300 hover:text-slate-900'
                    }`}
                >
                  {r.icon}
                  <span>{r.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm ${feedback.type === 'ok'
              ? 'bg-emerald-50/90 border-emerald-200 text-emerald-800'
              : 'bg-rose-50/90 border-rose-200 text-rose-800'
              }`}
          >
            <div className="flex items-center gap-2.5">
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              onClick={() => setFeedback(null)}
              className="text-xs font-medium opacity-70 hover:opacity-100 cursor-pointer"
            >
              Fermer
            </button>
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            Chargement des données chantier depuis Supabase...
          </div>
        ) : (
          <>
            {/* VUE TECHNICIEN STANDARD & GÉNIE CIVIL */}
            {(activeRole === 'TECH_STANDARD' || activeRole === 'TECH_GENIE_CIVIL') && currentTechUser && (
              <section className="space-y-5">
                <div className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      Espace Terrain • {currentTechUser.specialty_label}
                    </p>
                    <h1 className="text-lg font-semibold text-slate-900 mt-0.5">{currentTechUser.full_name}</h1>
                  </div>
                  <div className="flex items-center gap-6 text-sm">
                    <div>
                      <span className="block text-[11px] text-slate-400">Tâches du jour</span>
                      <span className="font-semibold text-slate-900 tabular-nums">{techTasks.length}</span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400">En cours</span>
                      <span className="font-semibold text-emerald-700 tabular-nums">
                        {techTasks.filter((t) => t.status === 'IN_PROGRESS').length}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Formulaire ajout tâche simple */}
                <form
                  onSubmit={handleCreateTask}
                  className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                >
                  <div className="md:col-span-6">
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Nouvelle tâche chantier
                    </label>
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Ex: Contrôle ferraillage radier Zone C..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:bg-white transition"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Créneau horaire</label>
                    <select
                      value={newPeriod}
                      onChange={(e) => setNewPeriod(e.target.value as 'AVANT_PAUSE' | 'APRES_PAUSE')}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:bg-white transition"
                    >
                      <option value="AVANT_PAUSE">Avant pause</option>
                      <option value="APRES_PAUSE">Après pause</option>
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="submit"
                      disabled={busyId === 'create-task' || !newTitle.trim()}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Ajouter la tâche
                    </button>
                  </div>
                </form>

                {/* Liste des tâches */}
                <div className="grid grid-cols-1 gap-3.5">
                  {techTasks.map((task) => {
                    const live = getLiveTaskSeconds(task);
                    const badge = statusBadge(task.status);
                    const isBusy = busyId === task.id;

                    return (
                      <div
                        key={task.id}
                        className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                              {task.task_code}
                            </span>
                            <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="text-xs text-slate-400">
                              {task.period === 'AVANT_PAUSE' ? 'Avant pause' : 'Après pause'}
                            </span>
                          </div>
                          <h2 className="text-base font-medium text-slate-900">{task.title}</h2>
                          {task.r1_note && (
                            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-1.5 inline-block">
                              Note Resp 1 : {task.r1_note}
                            </p>
                          )}
                        </div>

                        {/* Chronomètre + Contrôles */}
                        <div className="flex flex-wrap items-center gap-4 shrink-0">
                          <div className="flex items-center gap-4 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2">
                            <div>
                              <span className="block text-[10px] uppercase tracking-wider text-slate-400">Travail</span>
                              <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                                {formatDuration(live.work)}
                              </span>
                            </div>
                            <div className="h-7 w-px bg-slate-200" />
                            <div>
                              <span className="block text-[10px] uppercase tracking-wider text-slate-400">Pause</span>
                              <span className="font-mono text-sm font-medium text-slate-600 tabular-nums">
                                {formatDuration(live.pause)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {(task.status === 'ASSIGNED' || task.status === 'CORRECTION_REQUESTED') && (
                              <button
                                disabled={isBusy}
                                onClick={() => handleSessionAction(task.id, 'START')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition disabled:opacity-50 cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5" />
                                Start
                              </button>
                            )}

                            {task.status === 'IN_PROGRESS' && (
                              <button
                                disabled={isBusy}
                                onClick={() => handleSessionAction(task.id, 'PAUSE')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium transition disabled:opacity-50 cursor-pointer"
                              >
                                <Pause className="w-3.5 h-3.5" />
                                Pause
                              </button>
                            )}

                            {task.status === 'PAUSED' && (
                              <button
                                disabled={isBusy}
                                onClick={() => handleSessionAction(task.id, 'RESUME')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition disabled:opacity-50 cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5" />
                                Resume
                              </button>
                            )}

                            {(task.status === 'IN_PROGRESS' || task.status === 'PAUSED') && (
                              <button
                                disabled={isBusy}
                                onClick={() => handleSessionAction(task.id, 'FINISH')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition disabled:opacity-50 cursor-pointer"
                              >
                                <SquareCheck className="w-3.5 h-3.5" />
                                Soumettre
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* VUE RESPONSABLE 1 (REVUE TECHNIQUE DES TÂCHES) */}
            {activeRole === 'RESP_1' && (
              <section className="space-y-4">
                <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Contrôle Niveau 1</p>
                  <h1 className="text-lg font-semibold text-slate-900 mt-0.5">
                    Revue des tâches soumises par les techniciens
                  </h1>
                </div>

                <div className="grid grid-cols-1 gap-3.5">
                  {tasks.map((task) => {
                    const badge = statusBadge(task.status);
                    const live = getLiveTaskSeconds(task);
                    return (
                      <div
                        key={task.id}
                        className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                              {task.task_code}
                            </span>
                            <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="text-xs text-slate-500">{getUserName(task.assigned_to)}</span>
                            <span className="font-mono text-xs text-slate-400 tabular-nums">
                              • Temps effectif: {formatDuration(live.work)}
                            </span>
                          </div>
                          <h2 className="text-base font-medium text-slate-900">{task.title}</h2>
                        </div>

                        {task.status === 'SUBMITTED' ? (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={notesByTask[task.id] || ''}
                              onChange={(e) => setNotesByTask((prev) => ({ ...prev, [task.id]: e.target.value }))}
                              placeholder="Commentaire / motif..."
                              className="px-3 py-2 rounded-xl border border-slate-200 text-xs w-full sm:w-52"
                            />
                            <button
                              disabled={busyId === task.id}
                              onClick={() => handleR1Decision(task.id, 'VALIDATED')}
                              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                            >
                              Valider
                            </button>
                            <button
                              disabled={busyId === task.id}
                              onClick={() => handleR1Decision(task.id, 'CORRECTION_REQUESTED')}
                              className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium cursor-pointer"
                            >
                              Correction
                            </button>
                            <button
                              disabled={busyId === task.id}
                              onClick={() => handleR1Decision(task.id, 'REJECTED')}
                              className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer"
                            >
                              Rejeter
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {task.r1_note ? `Note: ${task.r1_note}` : 'Aucune action requise'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* VUE RESPONSABLE 2 (VALIDATION FINALE DE LA JOURNÉE) */}
            {activeRole === 'RESP_2' && (
              <section className="space-y-4">
                <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Validation Niveau 2</p>
                  <h1 className="text-lg font-semibold text-slate-900 mt-0.5">
                    Approbation finale des journées chantier
                  </h1>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {reports.map((rep) => {
                    const rBadge = reportBadge(rep.status);
                    const repTasks = tasks.filter((t) => t.daily_report_id === rep.id);
                    return (
                      <div key={rep.id} className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h2 className="font-semibold text-slate-900">{getUserName(rep.technicien_id)}</h2>
                            <p className="text-xs text-slate-500">Date : {rep.work_date}</p>
                          </div>
                          <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${rBadge.cls}`}>
                            {rBadge.label}
                          </span>
                        </div>

                        <div className="space-y-1.5 border-t border-slate-100 pt-3">
                          {repTasks.map((t) => (
                            <div key={t.id} className="flex items-center justify-between text-xs py-1">
                              <span className="text-slate-700 truncate pr-2">
                                <strong className="font-mono">{t.task_code}</strong> — {t.title}
                              </span>
                              <span className="font-medium text-slate-500 shrink-0">{t.status}</span>
                            </div>
                          ))}
                        </div>

                        {rep.status !== 'APPROVED' ? (
                          <div className="space-y-2 pt-2 border-t border-slate-100">
                            <input
                              type="text"
                              value={r2CommentByReport[rep.id] || ''}
                              onChange={(e) =>
                                setR2CommentByReport((prev) => ({ ...prev, [rep.id]: e.target.value }))
                              }
                              placeholder="Commentaire de validation finale..."
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                disabled={busyId === rep.id}
                                onClick={() => handleR2Decision(rep.id, 'APPROVED')}
                                className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
                              >
                                Approuver la journée
                              </button>
                              <button
                                disabled={busyId === rep.id}
                                onClick={() => handleR2Decision(rep.id, 'CORRECTION_REQUESTED')}
                                className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
                              >
                                Demander correction
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                            Approuvée • {rep.r2_comment || 'OK'}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* VUE ADMIN & AUDIT LOGS */}
            {activeRole === 'ADMIN' && (
              <section className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
                    <span className="text-xs text-slate-400">Total tâches</span>
                    <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{tasks.length}</p>
                  </div>
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
                    <span className="text-xs text-slate-400">Tâches validées</span>
                    <p className="text-2xl font-semibold text-emerald-700 mt-1 tabular-nums">
                      {tasks.filter((t) => t.status === 'VALIDATED').length}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
                    <span className="text-xs text-slate-400">Alertes / Warnings</span>
                    <p className="text-2xl font-semibold text-amber-600 mt-1 tabular-nums">
                      {logs.filter((l) => l.level === 'WARN').length}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
                    <span className="text-xs text-slate-400">Erreurs système</span>
                    <p className="text-2xl font-semibold text-rose-600 mt-1 tabular-nums">
                      {logs.filter((l) => l.level === 'ERROR').length}
                    </p>
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-slate-500" />
                      <h2 className="text-sm font-semibold text-slate-900">Journal d&apos;audit &amp; événements système</h2>
                    </div>
                    <span className="text-xs text-slate-400">{logs.length} entrées récentes</span>
                  </div>

                  <div className="divide-y divide-slate-100 max-h-[440px] overflow-y-auto">
                    {logs.map((log) => (
                      <div key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                          {log.level === 'ERROR' ? (
                            <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
                          ) : log.level === 'WARN' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
                          )}
                          <div className="truncate">
                            <span className="font-mono font-semibold text-slate-800 mr-2">{log.action}</span>
                            <span className="text-slate-600">{log.details}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 text-slate-400 shrink-0 font-mono">
                          <span>{log.actor_role || 'SYSTEM'}</span>
                          <span>{new Date(log.created_at).toLocaleTimeString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}