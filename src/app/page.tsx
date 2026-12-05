'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Layers,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import {
  DailyReport,
  RoleType,
  SystemLog,
  TaskItem,
  UserRecord,
} from '@/types/workflow';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Toast, ToastMessage } from '@/components/Toast';
import { TechnicianView } from '@/components/TechnicianView';
import { Resp1View } from '@/components/Resp1View';
import { Resp2View } from '@/components/Resp2View';
import { AdminView } from '@/components/AdminView';

const SESSION_ROLE_KEY = 'chantier_demo_role';
const VALID_ROLES: RoleType[] = ['TECH_STANDARD', 'TECH_GENIE_CIVIL', 'RESP_1', 'RESP_2', 'ADMIN'];

const ROLES: { key: RoleType; label: string; short: string; icon: React.ReactNode }[] = [
  { key: 'TECH_STANDARD', label: 'Technicien Standard', short: 'Tech Std', icon: <Wrench className="h-4 w-4" /> },
  { key: 'TECH_GENIE_CIVIL', label: 'Technicien Génie Civil', short: 'Génie Civil', icon: <Layers className="h-4 w-4" /> },
  { key: 'RESP_1', label: 'Responsable 1 (Revue)', short: 'Resp 1', icon: <UserCheck className="h-4 w-4" /> },
  { key: 'RESP_2', label: 'Responsable 2 (Validation)', short: 'Resp 2', icon: <ShieldCheck className="h-4 w-4" /> },
  { key: 'ADMIN', label: 'Admin & Logs', short: 'Admin', icon: <Activity className="h-4 w-4" /> },
];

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
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState<boolean>(false);
  const [rejectTarget, setRejectTarget] = useState<TaskItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);

  const showToast = useCallback((type: ToastMessage['type'], text: string) => {
    setToast({ id: uuidv4(), type, text });
  }, []);

  const [newTitle, setNewTitle] = useState<string>('');
  const [newPeriod, setNewPeriod] = useState<'AVANT_PAUSE' | 'APRES_PAUSE'>('AVANT_PAUSE');
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string>('');

  const [notesByTask, setNotesByTask] = useState<Record<string, string>>({});
  const [r2CommentByReport, setR2CommentByReport] = useState<Record<string, string>>({});

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/tasks', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Erreur de chargement');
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
      showToast('err', 'Impossible de joindre le serveur API.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = typeof window !== 'undefined' ? window.sessionStorage.getItem(SESSION_ROLE_KEY) : null;
      const initialRole: RoleType =
        saved && VALID_ROLES.includes(saved as RoleType) ? (saved as RoleType) : 'TECH_STANDARD';
      setActiveRole(initialRole);
      void fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: initialRole }),
      }).finally(() => {
        void loadState();
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [loadState]);

  useEffect(() => {
    const interval = setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleRoleSwitch = async (role: RoleType) => {
    setActiveRole(role);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(SESSION_ROLE_KEY, role);
    }
    setToast(null);
    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast('err', data.error || 'Erreur lors du changement de rôle.');
        return;
      }
      await loadState();
    } catch {
      showToast('err', 'Erreur réseau lors du changement de rôle.');
    }
  };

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

  const activeTechUser = useMemo(() => {
    if (activeRole === 'TECH_STANDARD' || activeRole === 'TECH_GENIE_CIVIL') {
      return users.find((u) => u.role === activeRole);
    }
    return undefined;
  }, [users, activeRole]);

  const activeTechReport = useMemo(() => {
    if (!activeTechUser) return undefined;
    return reports.find((r) => r.technicien_id === activeTechUser.id);
  }, [reports, activeTechUser]);

  const activeTechTasks = useMemo(() => {
    if (!activeTechUser) return [];
    return tasks.filter((t) => t.assigned_to === activeTechUser.id);
  }, [tasks, activeTechUser]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || newTitle.trim().length < 3) {
      showToast('err', 'Le titre doit contenir au moins 3 caractères.');
      return;
    }

    const key = pendingIdempotencyKey || uuidv4();
    if (!pendingIdempotencyKey) setPendingIdempotencyKey(key);

    setBusyId('CREATE');
    setToast(null);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-demo-role': activeRole },
        body: JSON.stringify({
          title: newTitle.trim(),
          period: newPeriod,
          idempotencyKey: key,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Erreur création tâche.');
      } else {
        setNewTitle('');
        setPendingIdempotencyKey(uuidv4());
        showToast('ok', `Tâche ${data.task?.task_code || ''} ajoutée.`);
        await loadState();
      }
    } catch {
      showToast('err', 'Erreur réseau lors de la création.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEditTask = async (
    taskId: string,
    title: string,
    period: 'AVANT_PAUSE' | 'APRES_PAUSE'
  ) => {
    setBusyId(taskId);
    setToast(null);
    try {
      const res = await fetch('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-demo-role': activeRole },
        body: JSON.stringify({ taskId, title, period }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Erreur modification tâche.');
      } else {
        showToast('ok', `Tâche ${data.task?.task_code || ''} modifiée.`);
        await loadState();
      }
    } catch {
      showToast('err', 'Erreur réseau lors de la modification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setToast(null);
    try {
      const res = await fetch('/api/tasks', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', 'x-demo-role': activeRole },
        body: JSON.stringify({ taskId: deleteTarget.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Erreur suppression tâche.');
      } else {
        showToast('ok', `Tâche ${deleteTarget.task_code} supprimée.`);
        await loadState();
      }
    } catch {
      showToast('err', 'Erreur réseau lors de la suppression.');
    } finally {
      setBusyId(null);
      setDeleteTarget(null);
    }
  };

  const handleSessionAction = async (
    taskId: string,
    action: 'START' | 'PAUSE' | 'RESUME' | 'FINISH'
  ) => {
    setBusyId(taskId);
    setToast(null);
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-demo-role': activeRole },
        body: JSON.stringify({ taskId, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Action refusée.');
      } else {
        showToast('ok', `Action ${action} enregistrée.`);
        await loadState();
      }
    } catch {
      showToast('err', 'Erreur réseau.');
    } finally {
      setBusyId(null);
    }
  };

  const handleR1Review = async (
    taskId: string,
    decision: 'VALIDATED' | 'CORRECTION_REQUESTED' | 'REJECTED'
  ) => {
    setBusyId(taskId);
    setToast(null);
    try {
      const res = await fetch('/api/validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-demo-role': activeRole },
        body: JSON.stringify({
          level: 'R1',
          taskId,
          decision,
          note: notesByTask[taskId] || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Erreur revue R1.');
      } else {
        showToast('ok', `Décision R1 (${decision}) enregistrée.`);
        await loadState();
      }
    } catch {
      showToast('err', 'Erreur réseau.');
    } finally {
      setBusyId(null);
      setRejectTarget(null);
    }
  };

  const handleRequestReject = (task: TaskItem) => {
    const note = (notesByTask[task.id] || '').trim();
    if (note.length < 3) {
      showToast('err', 'Un commentaire (min. 3 caractères) est obligatoire avant de rejeter une tâche.');
      return;
    }
    setRejectTarget(task);
  };

  const handleR2Decision = async (
    reportId: string,
    decision: 'APPROVED' | 'CORRECTION_REQUESTED'
  ) => {
    setBusyId(reportId);
    setToast(null);
    try {
      const res = await fetch('/api/validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-demo-role': activeRole },
        body: JSON.stringify({
          level: 'R2',
          reportId,
          decision,
          note: r2CommentByReport[reportId] || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Erreur validation R2.');
      } else {
        showToast('ok', decision === 'APPROVED' ? 'Journée approuvée.' : 'Correction demandée.');
        await loadState();
      }
    } catch {
      showToast('err', 'Erreur réseau.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReset = async () => {
    setBusyId('RESET');
    setToast(null);
    try {
      const res = await fetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Erreur réinitialisation.');
      } else {
        showToast('ok', 'Environnement de démonstration réinitialisé.');
        await loadState();
      }
    } catch {
      showToast('err', 'Erreur réseau lors du reset.');
    } finally {
      setBusyId(null);
      setResetModalOpen(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto max-w-6xl px-3 py-3 sm:px-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/logo/logos-LPS-GRUPO.webp"
                  alt="LPS Grupo"
                  className="h-8 w-auto object-contain"
                />
                <div className="hidden h-6 w-px bg-slate-200 sm:block" />
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                      Chantier Workflow
                    </h1>
                    <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-amber-800 uppercase">
                      Démo
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">Suivi Opérationnel • R1 / R2</p>
                </div>
              </div>
            </div>

            {/* Role Switcher */}
            <nav
              aria-label="Sélecteur de rôle"
              className="flex flex-wrap gap-1.5 sm:gap-2"
            >
              {ROLES.map((r) => {
                const active = activeRole === r.key;
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => void handleRoleSwitch(r.key)}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {r.icon}
                    <span className="sm:hidden">{r.short}</span>
                    <span className="hidden sm:inline">{r.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {/* Floating Toast */}
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-3 py-5 sm:px-6 sm:py-8">

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Chargement du workflow chantier...
          </div>
        ) : (
          <>
            {(activeRole === 'TECH_STANDARD' || activeRole === 'TECH_GENIE_CIVIL') && (
              <TechnicianView
                techUser={activeTechUser}
                report={activeTechReport}
                tasks={activeTechTasks}
                newTitle={newTitle}
                newPeriod={newPeriod}
                busyId={busyId}
                onNewTitleChange={setNewTitle}
                onNewPeriodChange={setNewPeriod}
                onCreateTask={handleCreateTask}
                onEditTask={handleEditTask}
                onRequestDeleteTask={(task) => setDeleteTarget(task)}
                onSessionAction={handleSessionAction}
                getLiveTaskSeconds={getLiveTaskSeconds}
              />
            )}

            {activeRole === 'RESP_1' && (
              <Resp1View
                tasks={tasks}
                users={users}
                notesByTask={notesByTask}
                busyId={busyId}
                onNoteChange={(taskId, note) =>
                  setNotesByTask((prev) => ({ ...prev, [taskId]: note }))
                }
                onReview={handleR1Review}
                onRequestReject={handleRequestReject}
                getLiveTaskSeconds={getLiveTaskSeconds}
              />
            )}

            {activeRole === 'RESP_2' && (
              <Resp2View
                reports={reports}
                tasks={tasks}
                users={users}
                r2CommentByReport={r2CommentByReport}
                busyId={busyId}
                onCommentChange={(reportId, comment) =>
                  setR2CommentByReport((prev) => ({ ...prev, [reportId]: comment }))
                }
                onDecision={handleR2Decision}
              />
            )}

            {activeRole === 'ADMIN' && (
              <AdminView
                users={users}
                reports={reports}
                tasks={tasks}
                logs={logs}
                busyReset={busyId === 'RESET'}
                onRequestReset={() => setResetModalOpen(true)}
              />
            )}
          </>
        )}
      </main>

      <ConfirmModal
        open={resetModalOpen}
        title="Réinitialiser la démonstration ?"
        description="Toutes les tâches, sessions et logs actuels seront remplacés par les données de démonstration initiales."
        confirmLabel="Oui, réinitialiser"
        busy={busyId === 'RESET'}
        onConfirm={() => void handleConfirmReset()}
        onCancel={() => setResetModalOpen(false)}
      />

      <ConfirmModal
        open={Boolean(rejectTarget)}
        title={`Rejeter la tâche ${rejectTarget?.task_code || ''} ?`}
        description={`Cette action clôturera définitivement "${rejectTarget?.title || ''}" comme rejetée (REJECTED). Motif : "${rejectTarget ? (notesByTask[rejectTarget.id] || '').trim() : ''}"`}
        confirmLabel="Confirmer le rejet"
        busy={Boolean(rejectTarget && busyId === rejectTarget.id)}
        onConfirm={() => {
          if (rejectTarget) {
            void handleR1Review(rejectTarget.id, 'REJECTED');
          }
        }}
        onCancel={() => setRejectTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Supprimer la tâche ${deleteTarget?.task_code || ''} ?`}
        description={`Voulez-vous supprimer "${deleteTarget?.title || ''}" ? Cette action est possible uniquement avant le démarrage du chronomètre.`}
        confirmLabel="Supprimer"
        busy={Boolean(deleteTarget && busyId === deleteTarget.id)}
        onConfirm={() => void handleConfirmDeleteTask()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
