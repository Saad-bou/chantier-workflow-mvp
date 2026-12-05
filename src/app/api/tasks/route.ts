import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { supabaseAdmin } from '@/lib/supabase';
import { calculateTaskMetrics, getCasablancaWorkDate, WorkSession } from '@/lib/time';
import { logSystemEvent } from '@/lib/logger';
import { resetAndSeedDemo } from '@/lib/seed';
import { getVerifiedDemoActor } from '@/lib/demo-auth';

export async function GET() {
    try {
        const [{ data: users, error: uErr }, { data: reports, error: rErr }, { data: tasks, error: tErr }, { data: sessions, error: sErr }, { data: logs, error: lErr }] =
            await Promise.all([
                supabaseAdmin.from('users').select('*').order('created_at', { ascending: true }),
                supabaseAdmin.from('daily_reports').select('*').order('work_date', { ascending: false }).order('created_at', { ascending: false }),
                supabaseAdmin.from('tasks').select('*').order('created_at', { ascending: false }),
                supabaseAdmin.from('work_sessions').select('*').order('started_at', { ascending: true }),
                supabaseAdmin.from('system_logs').select('*').order('created_at', { ascending: false }).limit(50),
            ]);

        if (uErr || rErr || tErr || sErr || lErr) {
            throw new Error(uErr?.message || rErr?.message || tErr?.message || sErr?.message || lErr?.message);
        }

        if (!users || users.length === 0) {
            await resetAndSeedDemo();
            return GET();
        }

        const sessionsByTask = new Map<string, WorkSession[]>();
        for (const s of (sessions || []) as WorkSession[]) {
            const list = sessionsByTask.get(s.task_id) || [];
            list.push(s);
            sessionsByTask.set(s.task_id, list);
        }

        const enrichedTasks = (tasks || []).map((task) => {
            const taskSessions = sessionsByTask.get(task.id) || [];
            const activeSession = taskSessions.find((s) => s.ended_at === null) || null;
            const metrics = calculateTaskMetrics(taskSessions);
            return {
                ...task,
                sessions: taskSessions,
                activeSession,
                metrics,
            };
        });

        return NextResponse.json({
            users: users || [],
            reports: reports || [],
            tasks: enrichedTasks,
            logs: logs || [],
            serverTime: new Date().toISOString(),
            workDate: getCasablancaWorkDate(),
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur chargement données';
        await logSystemEvent('ERROR', 'GET_STATE_FAILED', message);
        return NextResponse.json({ error: 'Impossible de charger les données du chantier.' }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const actor = await getVerifiedDemoActor(req);
        if (!['TECH_STANDARD', 'TECH_GENIE_CIVIL', 'ADMIN'].includes(actor.role)) {
            return NextResponse.json({ error: 'Seuls les techniciens peuvent créer des tâches.' }, { status: 403 });
        }

        const body = await req.json();
        const { title, period, assignedTo, idempotencyKey } = body;

        if (!title || typeof title !== 'string' || title.trim().length < 3) {
            await logSystemEvent('WARN', 'TASK_CREATE_INVALID', 'Titre de tâche trop court ou manquant.', actor.role);
            return NextResponse.json({ error: 'Le titre de la tâche doit contenir au moins 3 caractères.' }, { status: 400 });
        }

        const cleanTitle = title.trim();
        const targetPeriod = period === 'APRES_PAUSE' ? 'APRES_PAUSE' : 'AVANT_PAUSE';

        if (idempotencyKey && typeof idempotencyKey === 'string') {
            const { data: existingByKey, error: idemErr } = await supabaseAdmin
                .from('tasks')
                .select('*')
                .eq('idempotency_key', idempotencyKey)
                .maybeSingle();

            if (idemErr) {
                return NextResponse.json({ error: 'Erreur lors de la vérification d’idempotence.' }, { status: 500 });
            }
            if (existingByKey) {
                return NextResponse.json({ task: existingByKey, idempotentReplay: true }, { status: 200 });
            }
        }

        let techUser = actor.user;
        if (actor.role === 'ADMIN' && assignedTo) {
            const { data, error } = await supabaseAdmin.from('users').select('*').eq('id', assignedTo).maybeSingle();
            if (error) return NextResponse.json({ error: 'Erreur recherche technicien.' }, { status: 500 });
            techUser = data;
        }

        if (!techUser) {
            return NextResponse.json({ error: 'Technicien introuvable.' }, { status: 404 });
        }

        const workDate = getCasablancaWorkDate();

        // Upsert safe on (technicien_id, work_date) to handle concurrent requests
        const { error: upsertErr } = await supabaseAdmin
            .from('daily_reports')
            .upsert(
                { technicien_id: techUser.id, work_date: workDate, status: 'OPEN' },
                { onConflict: 'technicien_id,work_date', ignoreDuplicates: true }
            );

        if (upsertErr) {
            await logSystemEvent('ERROR', 'REPORT_UPSERT_ERROR', upsertErr.message, actor.role);
            return NextResponse.json({ error: 'Erreur lors de l’initialisation du rapport journalier.' }, { status: 500 });
        }

        const { data: report, error: repErr } = await supabaseAdmin
            .from('daily_reports')
            .select('*')
            .eq('technicien_id', techUser.id)
            .eq('work_date', workDate)
            .single();

        if (repErr || !report) {
            return NextResponse.json({ error: 'Rapport journalier introuvable.' }, { status: 500 });
        }

        if (report.status === 'APPROVED') {
            await logSystemEvent('WARN', 'TASK_CREATE_BLOCKED_APPROVED', `Tentative ajout tâche sur journée approuvée (${workDate})`, actor.role);
            return NextResponse.json({ error: 'La journée est déjà validée (APPROVED). Impossible d’ajouter une tâche.' }, { status: 409 });
        }

        const { data: duplicateTask, error: dupErr } = await supabaseAdmin
            .from('tasks')
            .select('id, title')
            .eq('daily_report_id', report.id)
            .ilike('title', cleanTitle)
            .maybeSingle();

        if (dupErr) {
            return NextResponse.json({ error: 'Erreur lors de la vérification des doublons.' }, { status: 500 });
        }

        if (duplicateTask) {
            await logSystemEvent('WARN', 'DUPLICATE_TASK_PREVENTED', `Doublon bloqué: "${cleanTitle}"`, actor.role);
            return NextResponse.json({ error: `Une tâche similaire ("${duplicateTask.title}") existe déjà sur cette journée.` }, { status: 409 });
        }

        const prefix = techUser.role === 'TECH_GENIE_CIVIL' ? 'GC' : 'STD';

        let createdTask = null;
        let lastError: string | null = null;

        for (let attempt = 0; attempt < 3; attempt++) {
            const suffix = randomBytes(2).toString('hex').toUpperCase();
            const taskCode = `TSK-${prefix}-${suffix}`;

            const { data, error: insErr } = await supabaseAdmin
                .from('tasks')
                .insert({
                    task_code: taskCode,
                    daily_report_id: report.id,
                    assigned_to: techUser.id,
                    title: cleanTitle,
                    period: targetPeriod,
                    status: 'ASSIGNED',
                    idempotency_key: idempotencyKey || null,
                })
                .select()
                .single();

            if (!insErr && data) {
                createdTask = data;
                break;
            }

            if (insErr?.code === '23505') {
                const errText = `${insErr.message || ''} ${insErr.details || ''}`.toLowerCase();

                if (errText.includes('idempotency_key') && idempotencyKey) {
                    const { data: existingByKey, error: fetchErr } = await supabaseAdmin
                        .from('tasks')
                        .select('*')
                        .eq('idempotency_key', idempotencyKey)
                        .maybeSingle();

                    if (fetchErr || !existingByKey) {
                        return NextResponse.json({ error: 'Conflit d’idempotence lors de la création.' }, { status: 409 });
                    }
                    if (existingByKey.assigned_to !== techUser.id) {
                        return NextResponse.json({ error: 'Clé d’idempotence déjà utilisée par un autre technicien.' }, { status: 409 });
                    }
                    return NextResponse.json({ task: existingByKey, idempotentReplay: true }, { status: 200 });
                }

                if (errText.includes('task_code')) {
                    lastError = insErr.message;
                    continue;
                }

                await logSystemEvent('WARN', 'TASK_UNIQUE_CONFLICT', insErr.message, actor.role);
                return NextResponse.json({ error: 'Conflit de données lors de la création de la tâche.' }, { status: 409 });
            }

            await logSystemEvent('ERROR', 'TASK_CREATE_DB_ERROR', insErr?.message || 'Unknown error', actor.role);
            return NextResponse.json({ error: 'Erreur lors de la création de la tâche.' }, { status: 500 });
        }

        if (!createdTask) {
            await logSystemEvent('ERROR', 'TASK_CODE_COLLISION', lastError || 'Max retries exceeded', actor.role);
            return NextResponse.json({ error: 'Impossible de générer un code de tâche unique.' }, { status: 500 });
        }

        await logSystemEvent('INFO', 'TASK_CREATED', `Tâche ${createdTask.task_code} créée: "${cleanTitle}" (${targetPeriod})`, actor.role);
        return NextResponse.json({ task: createdTask }, { status: 201 });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur création tâche';
        await logSystemEvent('ERROR', 'POST_TASK_EXCEPTION', message);
        return NextResponse.json({ error: 'Erreur serveur lors de la création de la tâche.' }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest) {
    try {
        const actor = await getVerifiedDemoActor(req);
        if (!['TECH_STANDARD', 'TECH_GENIE_CIVIL', 'ADMIN'].includes(actor.role)) {
            return NextResponse.json({ error: 'Action réservée aux techniciens.' }, { status: 403 });
        }

        const body = await req.json();
        const { taskId, title, period } = body;

        if (!taskId || !title || typeof title !== 'string' || title.trim().length < 3) {
            return NextResponse.json({ error: 'Paramètres invalides (titre min. 3 caractères).' }, { status: 400 });
        }

        const { data: task, error: tErr } = await supabaseAdmin
            .from('tasks')
            .select('*')
            .eq('id', taskId)
            .maybeSingle();

        if (tErr) return NextResponse.json({ error: 'Erreur lors de la récupération de la tâche.' }, { status: 500 });
        if (!task) return NextResponse.json({ error: 'Tâche introuvable.' }, { status: 404 });

        if (actor.role !== 'ADMIN' && actor.user && task.assigned_to !== actor.user.id) {
            return NextResponse.json({ error: 'Vous ne pouvez modifier que vos propres tâches.' }, { status: 403 });
        }

        if (task.status !== 'ASSIGNED') {
            return NextResponse.json(
                { error: 'Seules les tâches non démarrées (ASSIGNED) peuvent être modifiées.' },
                { status: 409 }
            );
        }

        const cleanTitle = title.trim();
        const targetPeriod = period === 'APRES_PAUSE' ? 'APRES_PAUSE' : 'AVANT_PAUSE';

        const { data: duplicateTask } = await supabaseAdmin
            .from('tasks')
            .select('id, title')
            .eq('daily_report_id', task.daily_report_id)
            .ilike('title', cleanTitle)
            .neq('id', task.id)
            .maybeSingle();

        if (duplicateTask) {
            return NextResponse.json(
                { error: `Une tâche similaire ("${duplicateTask.title}") existe déjà sur cette journée.` },
                { status: 409 }
            );
        }

        const { data: updated, error: updErr } = await supabaseAdmin
            .from('tasks')
            .update({ title: cleanTitle, period: targetPeriod, updated_at: new Date().toISOString() })
            .eq('id', task.id)
            .select()
            .single();

        if (updErr) {
            return NextResponse.json({ error: 'Erreur lors de la modification de la tâche.' }, { status: 500 });
        }

        await logSystemEvent('INFO', 'TASK_UPDATED', `Tâche ${task.task_code} modifiée: "${cleanTitle}" (${targetPeriod})`, actor.role);
        return NextResponse.json({ task: updated });
    } catch {
        return NextResponse.json({ error: 'Erreur serveur lors de la modification.' }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest) {
    try {
        const actor = await getVerifiedDemoActor(req);
        if (!['TECH_STANDARD', 'TECH_GENIE_CIVIL', 'ADMIN'].includes(actor.role)) {
            return NextResponse.json({ error: 'Action réservée aux techniciens.' }, { status: 403 });
        }

        const body = await req.json();
        const { taskId } = body;
        if (!taskId) {
            return NextResponse.json({ error: 'Identifiant de tâche manquant.' }, { status: 400 });
        }

        const { data: task, error: tErr } = await supabaseAdmin
            .from('tasks')
            .select('*')
            .eq('id', taskId)
            .maybeSingle();

        if (tErr) return NextResponse.json({ error: 'Erreur lors de la récupération de la tâche.' }, { status: 500 });
        if (!task) return NextResponse.json({ error: 'Tâche introuvable.' }, { status: 404 });

        if (actor.role !== 'ADMIN' && actor.user && task.assigned_to !== actor.user.id) {
            return NextResponse.json({ error: 'Vous ne pouvez supprimer que vos propres tâches.' }, { status: 403 });
        }

        if (task.status !== 'ASSIGNED') {
            return NextResponse.json(
                { error: 'Seules les tâches non démarrées (ASSIGNED) peuvent être supprimées.' },
                { status: 409 }
            );
        }

        const { error: delErr } = await supabaseAdmin.from('tasks').delete().eq('id', task.id);
        if (delErr) {
            return NextResponse.json({ error: 'Erreur lors de la suppression de la tâche.' }, { status: 500 });
        }

        await logSystemEvent('INFO', 'TASK_DELETED', `Tâche ${task.task_code} supprimée avant démarrage.`, actor.role);
        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ error: 'Erreur serveur lors de la suppression.' }, { status: 500 });
    }
}
