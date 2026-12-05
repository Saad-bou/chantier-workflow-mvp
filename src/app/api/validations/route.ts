import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logSystemEvent } from '@/lib/logger';
import { getVerifiedDemoActor } from '@/lib/demo-auth';

export async function POST(req: NextRequest) {
    try {
        const actor = await getVerifiedDemoActor(req);
        const body = await req.json();
        const { level, taskId, reportId, decision, note } = body;
        const nowIso = new Date().toISOString();

        if (level === 'R1') {
            if (actor.role !== 'RESP_1') {
                return NextResponse.json({ error: 'Action réservée au Responsable 1.' }, { status: 403 });
            }

            if (!taskId || !['VALIDATED', 'CORRECTION_REQUESTED', 'REJECTED'].includes(decision)) {
                return NextResponse.json({ error: 'Décision Responsable 1 invalide.' }, { status: 400 });
            }

            if (decision !== 'VALIDATED' && (!note || typeof note !== 'string' || note.trim().length < 3)) {
                return NextResponse.json(
                    { error: 'Un commentaire (min. 3 caractères) est obligatoire pour demander une correction ou rejeter.' },
                    { status: 400 }
                );
            }

            const { data: task, error: tErr } = await supabaseAdmin
                .from('tasks')
                .select('*')
                .eq('id', taskId)
                .maybeSingle();

            if (tErr) {
                return NextResponse.json({ error: 'Erreur lors de la récupération de la tâche.' }, { status: 500 });
            }
            if (!task) {
                return NextResponse.json({ error: 'Tâche introuvable.' }, { status: 404 });
            }

            if (task.status !== 'SUBMITTED') {
                await logSystemEvent('WARN', 'R1_INVALID_STATE', `Tentative R1 sur ${task.task_code} en état ${task.status}`, actor.role);
                return NextResponse.json({ error: 'La tâche doit être soumise (SUBMITTED) avant la revue Responsable 1.' }, { status: 409 });
            }

            const { error: updErr } = await supabaseAdmin
                .from('tasks')
                .update({
                    status: decision,
                    r1_decision: decision,
                    r1_note: note?.trim() || null,
                    updated_at: nowIso,
                })
                .eq('id', task.id);

            if (updErr) {
                await logSystemEvent('ERROR', 'R1_UPDATE_ERROR', updErr.message, actor.role);
                return NextResponse.json({ error: 'Erreur lors de l’enregistrement de la décision R1.' }, { status: 500 });
            }

            // Check if all tasks in the report are now SUBMITTED, VALIDATED, or REJECTED
            const { data: reportTasks, error: rtErr } = await supabaseAdmin
                .from('tasks')
                .select('status')
                .eq('daily_report_id', task.daily_report_id);

            if (!rtErr && reportTasks && reportTasks.length > 0) {
                const allReady = reportTasks.every((t) => ['SUBMITTED', 'VALIDATED', 'REJECTED'].includes(t.status));
                if (allReady) {
                    await supabaseAdmin
                        .from('daily_reports')
                        .update({ status: 'PENDING_REVIEW' })
                        .eq('id', task.daily_report_id)
                        .in('status', ['OPEN', 'CORRECTION_REQUESTED']);
                }
            }

            await logSystemEvent(
                'INFO',
                `R1_${decision}`,
                `Resp 1 (${decision}) sur ${task.task_code}${note ? ` — Note: ${note}` : ''}`,
                actor.role
            );

            return NextResponse.json({ ok: true });
        }

        if (level === 'R2') {
            if (actor.role !== 'RESP_2') {
                return NextResponse.json({ error: 'Action réservée au Responsable 2.' }, { status: 403 });
            }

            if (!reportId || !['APPROVED', 'CORRECTION_REQUESTED'].includes(decision)) {
                return NextResponse.json({ error: 'Décision Responsable 2 invalide.' }, { status: 400 });
            }

            const { data: report, error: repErr } = await supabaseAdmin
                .from('daily_reports')
                .select('*')
                .eq('id', reportId)
                .maybeSingle();

            if (repErr) {
                return NextResponse.json({ error: 'Erreur lors de la récupération du rapport.' }, { status: 500 });
            }
            if (!report) {
                return NextResponse.json({ error: 'Rapport journalier introuvable.' }, { status: 404 });
            }

            const { data: reportTasks, error: rtErr } = await supabaseAdmin
                .from('tasks')
                .select('id, task_code, status')
                .eq('daily_report_id', reportId);

            if (rtErr) {
                return NextResponse.json({ error: 'Erreur lors de la vérification des tâches.' }, { status: 500 });
            }
            if (!reportTasks || reportTasks.length === 0) {
                return NextResponse.json({ error: 'Aucune tâche trouvée pour cette journée.' }, { status: 404 });
            }

            if (decision === 'APPROVED') {
                const pendingOrUnreviewed = reportTasks.filter(
                    (t) => !['VALIDATED', 'REJECTED'].includes(t.status)
                );
                if (pendingOrUnreviewed.length > 0) {
                    await logSystemEvent(
                        'WARN',
                        'R2_APPROVE_BLOCKED',
                        `Validation journée refusée: tâches non traitées par R1 (${pendingOrUnreviewed.map((t) => t.task_code).join(', ')})`,
                        actor.role
                    );
                    return NextResponse.json(
                        { error: `Impossible d'approuver la journée : certaines tâches n'ont pas encore reçu la décision Resp 1 (${pendingOrUnreviewed.map((t) => t.task_code).join(', ')}).` },
                        { status: 409 }
                    );
                }

                const { error: appErr } = await supabaseAdmin
                    .from('daily_reports')
                    .update({
                        status: 'APPROVED',
                        r2_comment: note?.trim() || 'Validation finale confirmée.',
                        approved_by: actor.user?.id || null,
                        approved_at: nowIso,
                    })
                    .eq('id', reportId);

                if (appErr) {
                    await logSystemEvent('ERROR', 'R2_APPROVE_ERROR', appErr.message, actor.role);
                    return NextResponse.json({ error: 'Erreur lors de l’approbation de la journée.' }, { status: 500 });
                }

                await logSystemEvent('INFO', 'R2_DAY_APPROVED', `Journée ${reportId} approuvée par Resp 2.`, actor.role);
            } else {
                const { error: corrErr } = await supabaseAdmin
                    .from('daily_reports')
                    .update({
                        status: 'CORRECTION_REQUESTED',
                        r2_comment: note?.trim() || 'Correction demandée par Responsable 2.',
                    })
                    .eq('id', reportId);

                if (corrErr) {
                    await logSystemEvent('ERROR', 'R2_CORRECTION_ERROR', corrErr.message, actor.role);
                    return NextResponse.json({ error: 'Erreur lors de la demande de correction.' }, { status: 500 });
                }

                // Reopen VALIDATED tasks on this report to CORRECTION_REQUESTED so the technician & R1 can re-process
                await supabaseAdmin
                    .from('tasks')
                    .update({ status: 'CORRECTION_REQUESTED', updated_at: nowIso })
                    .eq('daily_report_id', reportId)
                    .eq('status', 'VALIDATED');

                await logSystemEvent('WARN', 'R2_CORRECTION_REQUESTED', `Correction demandée sur journée ${reportId}.`, actor.role);
            }

            return NextResponse.json({ ok: true });
        }

        return NextResponse.json({ error: 'Niveau de validation inconnu.' }, { status: 400 });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur validation';
        await logSystemEvent('ERROR', 'VALIDATION_POST_ERROR', message);
        return NextResponse.json({ error: 'Erreur serveur lors de la validation.' }, { status: 500 });
    }
}
