import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logSystemEvent } from '@/lib/logger';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { taskId, action, actorRole } = body; // action: START | PAUSE | RESUME | FINISH

        if (!taskId || !['START', 'PAUSE', 'RESUME', 'FINISH'].includes(action)) {
            return NextResponse.json({ error: 'Paramètres de session invalides.' }, { status: 400 });
        }

        const { data: task, error: tErr } = await supabaseAdmin
            .from('tasks')
            .select('*')
            .eq('id', taskId)
            .single();

        if (tErr || !task) {
            return NextResponse.json({ error: 'Tâche introuvable.' }, { status: 404 });
        }

        if (['VALIDATED', 'REJECTED'].includes(task.status)) {
            await logSystemEvent('WARN', 'SESSION_BLOCKED_FINAL_TASK', `Action ${action} refusée sur tâche ${task.task_code} (${task.status})`, actorRole);
            return NextResponse.json({ error: 'Cette tâche est déjà clôturée.' }, { status: 409 });
        }

        const nowIso = new Date().toISOString();

        // إغلاق أي جلسة مفتوحة حالياً على هاد المهمة
        const { data: openSessions } = await supabaseAdmin
            .from('work_sessions')
            .select('*')
            .eq('task_id', task.id)
            .is('ended_at', null);

        if (action === 'START' || action === 'RESUME') {
            if (action === 'START' && !['ASSIGNED', 'CORRECTION_REQUESTED'].includes(task.status)) {
                return NextResponse.json({ error: `Impossible de démarrer une tâche en état ${task.status}.` }, { status: 409 });
            }
            if (action === 'RESUME' && task.status !== 'PAUSED') {
                return NextResponse.json({ error: 'La tâche doit être en pause pour reprendre.' }, { status: 409 });
            }

            // منع تشغيل مهمة أخرى فـ نفس الوقت لنفس التقني
            const { data: otherTechTasks } = await supabaseAdmin
                .from('tasks')
                .select('id, task_code')
                .eq('assigned_to', task.assigned_to)
                .eq('status', 'IN_PROGRESS')
                .neq('id', task.id);

            if (otherTechTasks && otherTechTasks.length > 0) {
                await logSystemEvent(
                    'WARN',
                    'CONCURRENT_WORK_BLOCKED',
                    `Blocage démarrage ${task.task_code}: ${otherTechTasks[0].task_code} est déjà en cours.`,
                    actorRole
                );
                return NextResponse.json(
                    { error: `Vous avez déjà la tâche ${otherTechTasks[0].task_code} en cours. Mettez-la en pause ou terminez-la d'abord.` },
                    { status: 409 }
                );
            }

            if (openSessions && openSessions.length > 0) {
                await supabaseAdmin
                    .from('work_sessions')
                    .update({ ended_at: nowIso })
                    .in('id', openSessions.map((s) => s.id));
            }

            await supabaseAdmin.from('work_sessions').insert({
                task_id: task.id,
                session_type: 'WORK',
                started_at: nowIso,
            });

            await supabaseAdmin
                .from('tasks')
                .update({ status: 'IN_PROGRESS', updated_at: nowIso })
                .eq('id', task.id);

            await logSystemEvent('INFO', `TASK_${action}`, `Session WORK démarrée sur ${task.task_code}`, actorRole);
        }

        if (action === 'PAUSE') {
            if (task.status !== 'IN_PROGRESS') {
                return NextResponse.json({ error: 'Seule une tâche en cours peut être mise en pause.' }, { status: 409 });
            }

            if (openSessions && openSessions.length > 0) {
                await supabaseAdmin
                    .from('work_sessions')
                    .update({ ended_at: nowIso })
                    .in('id', openSessions.map((s) => s.id));
            }

            await supabaseAdmin.from('work_sessions').insert({
                task_id: task.id,
                session_type: 'PAUSE',
                started_at: nowIso,
            });

            await supabaseAdmin
                .from('tasks')
                .update({ status: 'PAUSED', updated_at: nowIso })
                .eq('id', task.id);

            await logSystemEvent('INFO', 'TASK_PAUSED', `Session PAUSE ouverte sur ${task.task_code}`, actorRole);
        }

        if (action === 'FINISH') {
            if (!['IN_PROGRESS', 'PAUSED'].includes(task.status)) {
                return NextResponse.json({ error: 'La tâche doit être démarrée pour être soumise.' }, { status: 409 });
            }

            if (openSessions && openSessions.length > 0) {
                await supabaseAdmin
                    .from('work_sessions')
                    .update({ ended_at: nowIso })
                    .in('id', openSessions.map((s) => s.id));
            }

            await supabaseAdmin
                .from('tasks')
                .update({ status: 'SUBMITTED', updated_at: nowIso })
                .eq('id', task.id);

            await logSystemEvent('INFO', 'TASK_SUBMITTED', `Tâche ${task.task_code} soumise pour revue Resp 1`, actorRole);
        }

        return NextResponse.json({ ok: true });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur gestion session';
        await logSystemEvent('ERROR', 'SESSION_POST_ERROR', message);
        return NextResponse.json({ error: message }, { status: 500 });
    }
}