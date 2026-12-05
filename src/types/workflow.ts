export type RoleType = 'TECH_STANDARD' | 'TECH_GENIE_CIVIL' | 'RESP_1' | 'RESP_2' | 'ADMIN';

export interface UserRecord {
  id: string;
  full_name: string;
  role: RoleType;
  specialty_label: string;
}

export interface DailyReport {
  id: string;
  technicien_id: string;
  work_date: string;
  status: 'OPEN' | 'PENDING_REVIEW' | 'CORRECTION_REQUESTED' | 'APPROVED';
  r2_comment: string | null;
  approved_at: string | null;
}

export interface TaskMetrics {
  workSeconds: number;
  pauseSeconds: number;
  totalElapsedSeconds: number;
}

export interface TaskItem {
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

export interface SystemLog {
  id: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  actor_role: string | null;
  action: string;
  details: string | null;
  created_at: string;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function statusBadge(status: TaskItem['status']) {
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

export function reportBadge(status: DailyReport['status']) {
  const map: Record<DailyReport['status'], { label: string; cls: string }> = {
    OPEN: { label: 'Journée ouverte', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
    PENDING_REVIEW: { label: 'En revue', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
    CORRECTION_REQUESTED: { label: 'Correction demandée', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    APPROVED: { label: 'Approuvée (R2)', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  };
  return map[status];
}
