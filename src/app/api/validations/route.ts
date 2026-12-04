import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { logSystemEvent } from '@/lib/logger';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { level, taskId, reportId, decision, note, actorRole } = body;
        const nowIso = new Date().toISOString();

        if (level === 'R1') {
            if (!taskId || !['VALIDATED', 'CORRECTION_REQUESTED', 'REJECTED'].includes(decision)) {
                return NextResponse.json({ error: 'Décision Responsable 1 invalide.' }, { status: 400 });
            }

            const { data: task } = await supabaseAdmin.from('tasks').select('*').eq('id', taskId).single();
            if (!task) {
                return NextResponse.json({ error: 'Tâche introuvable.' }, { status: 404 });
            }

            if (task.status !== 'SUBMITTED') {
                await logSystemEvent('WARN', 'R1_INVALID_STATE', `Tentative R1 sur ${task.task_code} en état ${task.status}`, actorRole);
                return NextResponse.json({ error: 'La tâche doit être soumise (SUBMITTED) avant la revue Responsable 1.' }, { status: 409 });
            }

            await supabaseAdmin
                .from('tasks')
                .update({
                    status: decision,
                    r1_decision: decision,
                    r1_note: note?.trim() || null,
                    updated_at: nowIso,
                })
                .eq('id', task.id);

            // تحديث حالة التقرير اليومي إلى PENDING_REVIEW إلا كان مازال OPEN
            await supabaseAdmin
                .from('daily_reports')
                .update({ status: 'PENDING_REVIEW' })
                .eq('id', task.daily_report_id)
                .eq('status', 'OPEN');

            await logSystemEvent(
                'INFO',
                `R1_${decision}`,
                `Resp 1 (${decision}) sur ${task.task_code}${note ? ` — Note: ${note}` : ''}`,
                actorRole || 'RESP_1'
            );

            return NextResponse.json({ ok: true });
        }

        if (level === 'R2') {
            if (!reportId || !['APPROVED', 'CORRECTION_REQUESTED'].includes(decision)) {
                return NextResponse.json({ error: 'Décision Responsable 2 invalide.' }, { status: 400 });
            }

            const { data: reportTasks } = await supabaseAdmin
                .from('tasks')
                .select('id, task_code, status')
                .eq('daily_report_id', reportId);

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
                        actorRole || 'RESP_2'
                    );
                    return NextResponse.json(
                        { error: `Impossible d'approuver la journée : certaines tâches n'ont pas encore reçu la décision Resp 1 (${pendingOrUnreviewed.map((t) => t.task_code).join(', ')}).` },
                        { status: 409 }
                    );
                }

                const { data: r2User } = await supabaseAdmin.from('users').select('id').eq('role', 'RESP_2').maybeSingle();

                await supabaseAdmin
                    .from('daily_reports')
                    .update({
                        status: 'APPROVED',
                        r2_comment: note?.trim() || 'Validation finale confirmée.',
                        approved_by: r2User?.id || null,
                        approved_at: nowIso,
                    })
                    .eq('id', reportId);

                await logSystemEvent('INFO', 'R2_DAY_APPROVED', `Journée ${reportId} approuvée par Resp 2.`, actorRole || 'RESP_2');
            } else {
                await supabaseAdmin
                    .from('daily_reports')
                    .update({
                        status: 'CORRECTION_REQUESTED',
                        r2_comment: note?.trim() || 'Correction demandée par Responsable 2.',
                    })
                    .eq('id', reportId);

                await logSystemEvent('WARN', 'R2_CORRECTION_REQUESTED', `Correction demandée sur journée ${reportId}.`, actorRole || 'RESP_2');
            }

            return NextResponse.json({ ok: true });
        }

        return NextResponse.json({ error: 'Niveau de validation inconnu.' }, { status: 400 });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur validation';
        await logSystemEvent('ERROR', 'VALIDATION_POST_ERROR', message);
        return NextResponse.json({ error: message }, { status: 500 });
    }
}