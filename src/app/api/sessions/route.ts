import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logSystemEvent } from '@/lib/logger';
import { getVerifiedDemoActor } from '@/lib/demo-auth';

async function fallbackSessionTransition(
    taskId: string,
    assignedTo: string,
    taskCode: string,
    currentStatus: string,
    dailyReportId: string,
    action: 'START' | 'PAUSE' | 'RESUME' | 'FINISH',
    nowIso: string
): Promise<{ ok: true; status: string } | { ok: false; httpStatus: number; error: string }> {
    if (['VALIDATED', 'REJECTED'].includes(currentStatus)) {
        return { ok: false, httpStatus: 409, error: 'Cette tâche est déjà clôturée.' };
    }

    const { data: openSessions, error: openErr } = await supabaseAdmin
        .from('work_sessions')
        .select('id')
        .eq('task_id', taskId)
        .is('ended_at', null);

    if (openErr) {
        return { ok: false, httpStatus: 500, error: 'Erreur lors de la lecture des sessions.' };
    }

    const closeOpenSessions = async () => {
        if (openSessions && openSessions.length > 0) {
            const { error: closeErr } = await supabaseAdmin
                .from('work_sessions')
                .update({ ended_at: nowIso })
                .in('id', openSessions.map((s) => s.id));
            if (closeErr) throw new Error(closeErr.message);
        }
    };

    if (action === 'START' || action === 'RESUME') {
        if (action === 'START' && !['ASSIGNED', 'CORRECTION_REQUESTED'].includes(currentStatus)) {
            return { ok: false, httpStatus: 409, error: `Impossible de démarrer une tâche en état ${currentStatus}.` };
        }
        if (action === 'RESUME' && currentStatus !== 'PAUSED') {
            return { ok: false, httpStatus: 409, error: 'La tâche doit être en pause pour reprendre.' };
        }

        const { data: otherTasks, error: otherErr } = await supabaseAdmin
            .from('tasks')
            .select('id, task_code')
            .eq('assigned_to', assignedTo)
            .eq('status', 'IN_PROGRESS')
            .neq('id', taskId)
            .limit(1);

        if (otherErr) {
            return { ok: false, httpStatus: 500, error: 'Erreur lors de la vérification des tâches actives.' };
        }
        if (otherTasks && otherTasks.length > 0) {
            return {
                ok: false,
                httpStatus: 409,
                error: `Vous avez déjà la tâche ${otherTasks[0].task_code} en cours. Mettez-la en pause ou terminez-la d'abord.`,
            };
        }

        await closeOpenSessions();

        const { error: insErr } = await supabaseAdmin.from('work_sessions').insert({
            task_id: taskId,
            session_type: 'WORK',
            started_at: nowIso,
        });
        if (insErr) return { ok: false, httpStatus: 500, error: 'Erreur création session WORK.' };

        const { error: updErr } = await supabaseAdmin
            .from('tasks')
            .update({ status: 'IN_PROGRESS', updated_at: nowIso })
            .eq('id', taskId);
        if (updErr) return { ok: false, httpStatus: 500, error: 'Erreur mise à jour tâche.' };

        return { ok: true, status: 'IN_PROGRESS' };
    }

    if (action === 'PAUSE') {
        if (currentStatus !== 'IN_PROGRESS') {
            return { ok: false, httpStatus: 409, error: 'Seule une tâche en cours peut être mise en pause.' };
        }

        await closeOpenSessions();

        const { error: insErr } = await supabaseAdmin.from('work_sessions').insert({
            task_id: taskId,
            session_type: 'PAUSE',
            started_at: nowIso,
        });
        if (insErr) return { ok: false, httpStatus: 500, error: 'Erreur création session PAUSE.' };

        const { error: updErr } = await supabaseAdmin
            .from('tasks')
            .update({ status: 'PAUSED', updated_at: nowIso })
            .eq('id', taskId);
        if (updErr) return { ok: false, httpStatus: 500, error: 'Erreur mise à jour tâche.' };

        return { ok: true, status: 'PAUSED' };
    }

    // FINISH
    if (!['IN_PROGRESS', 'PAUSED'].includes(currentStatus)) {
        return { ok: false, httpStatus: 409, error: 'La tâche doit être démarrée pour être soumise.' };
    }

    await closeOpenSessions();

    const { error: updErr } = await supabaseAdmin
        .from('tasks')
        .update({ status: 'SUBMITTED', updated_at: nowIso })
        .eq('id', taskId);
    if (updErr) return { ok: false, httpStatus: 500, error: 'Erreur soumission tâche.' };

    const { data: reportTasks } = await supabaseAdmin
        .from('tasks')
        .select('status')
        .eq('daily_report_id', dailyReportId);

    if (reportTasks && reportTasks.every((t) => ['SUBMITTED', 'VALIDATED', 'REJECTED'].includes(t.status))) {
        await supabaseAdmin
            .from('daily_reports')
            .update({ status: 'PENDING_REVIEW' })
            .eq('id', dailyReportId)
            .in('status', ['OPEN', 'CORRECTION_REQUESTED']);
    }

    return { ok: true, status: 'SUBMITTED' };
}

export async function POST(req: NextRequest) {
    try {
        const actor = await getVerifiedDemoActor(req);
        if (!['TECH_STANDARD', 'TECH_GENIE_CIVIL', 'ADMIN'].includes(actor.role)) {
            return NextResponse.json({ error: 'Action réservée aux techniciens.' }, { status: 403 });
        }

        const body = await req.json();
        const { taskId, action } = body;

        if (!taskId || !['START', 'PAUSE', 'RESUME', 'FINISH'].includes(action)) {
            return NextResponse.json({ error: 'Paramètres de session invalides.' }, { status: 400 });
        }

        const { data: task, error: tErr } = await supabaseAdmin
            .from('tasks')
            .select('id, assigned_to, task_code, status, daily_report_id')
            .eq('id', taskId)
            .maybeSingle();

        if (tErr) {
            return NextResponse.json({ error: 'Erreur lors de la récupération de la tâche.' }, { status: 500 });
        }
        if (!task) {
            return NextResponse.json({ error: 'Tâche introuvable.' }, { status: 404 });
        }

        if (actor.role !== 'ADMIN' && actor.user && task.assigned_to !== actor.user.id) {
            await logSystemEvent('WARN', 'SESSION_UNAUTHORIZED_TASK', `Accès refusé à ${task.task_code} pour ${actor.role}`, actor.role);
            return NextResponse.json({ error: 'Vous ne pouvez agir que sur vos propres tâches.' }, { status: 403 });
        }

        const nowIso = new Date().toISOString();
        const { data: rpcResult, error: rpcErr } = await supabaseAdmin.rpc('handle_task_session', {
            p_task_id: taskId,
            p_action: action,
            p_now: nowIso,
        });

        if (rpcErr) {
            const isMissingRpc =
                rpcErr.code === 'PGRST202' ||
                (rpcErr.message && rpcErr.message.includes('handle_task_session'));

            if (isMissingRpc) {
                const fb = await fallbackSessionTransition(
                    task.id,
                    task.assigned_to,
                    task.task_code,
                    task.status,
                    task.daily_report_id,
                    action,
                    nowIso
                );
                if (!fb.ok) {
                    await logSystemEvent('WARN', `SESSION_${action}_BLOCKED`, `${task.task_code}: ${fb.error}`, actor.role);
                    return NextResponse.json({ error: fb.error }, { status: fb.httpStatus });
                }
                await logSystemEvent('INFO', `TASK_${action}`, `Action ${action} exécutée sur ${task.task_code}`, actor.role);
                return NextResponse.json({ ok: true, status: fb.status });
            }

            await logSystemEvent('ERROR', 'SESSION_RPC_ERROR', rpcErr.message, actor.role);
            return NextResponse.json({ error: 'Erreur serveur lors de la mise à jour de la session.' }, { status: 500 });
        }

        if (!rpcResult || rpcResult.ok !== true) {
            const status = typeof rpcResult?.status === 'number' ? rpcResult.status : 409;
            const errMsg = typeof rpcResult?.error === 'string' ? rpcResult.error : 'Transition de session refusée.';
            await logSystemEvent('WARN', `SESSION_${action}_BLOCKED`, `${task.task_code}: ${errMsg}`, actor.role);
            return NextResponse.json({ error: errMsg }, { status });
        }

        await logSystemEvent('INFO', `TASK_${action}`, `Action ${action} exécutée sur ${task.task_code}`, actor.role);
        return NextResponse.json({ ok: true, status: rpcResult.new_status });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur gestion session';
        await logSystemEvent('ERROR', 'SESSION_POST_ERROR', message);
        return NextResponse.json({ error: 'Erreur serveur lors de la gestion de session.' }, { status: 500 });
    }
}
