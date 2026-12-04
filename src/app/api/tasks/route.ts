import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { calculateTaskMetrics, WorkSession } from '@/lib/time';
import { logSystemEvent } from '@/lib/logger';
import { resetAndSeedDemo } from '@/lib/seed';

export async function GET() {
    try {
        const [{ data: users, error: uErr }, { data: reports, error: rErr }, { data: tasks, error: tErr }, { data: sessions, error: sErr }, { data: logs, error: lErr }] =
            await Promise.all([
                supabaseAdmin.from('users').select('*').order('created_at', { ascending: true }),
                supabaseAdmin.from('daily_reports').select('*').order('created_at', { ascending: false }),
                supabaseAdmin.from('tasks').select('*').order('created_at', { ascending: false }),
                supabaseAdmin.from('work_sessions').select('*').order('started_at', { ascending: true }),
                supabaseAdmin.from('system_logs').select('*').order('created_at', { ascending: false }).limit(50),
            ]);

        if (uErr || rErr || tErr || sErr || lErr) {
            throw new Error(uErr?.message || rErr?.message || tErr?.message || sErr?.message || lErr?.message);
        }

        // إلا كانت قاعدة البيانات خاوية أول مرة، زرع بيانات الديمو تلقائياً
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
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur chargement données';
        await logSystemEvent('ERROR', 'GET_STATE_FAILED', message);
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { title, period, assignedTo, actorRole, idempotencyKey } = body;

        if (!title || typeof title !== 'string' || title.trim().length < 3) {
            await logSystemEvent('WARN', 'TASK_CREATE_INVALID', 'Titre de tâche trop court ou manquant.', actorRole);
            return NextResponse.json({ error: 'Le titre de la tâche doit contenir au moins 3 caractères.' }, { status: 400 });
        }

        const cleanTitle = title.trim();
        const targetPeriod = period === 'APRES_PAUSE' ? 'APRES_PAUSE' : 'AVANT_PAUSE';

        // 1. فحص Idempotency Key باش إلا تعاود نفس الطلب بالغلط ما يتكررش
        if (idempotencyKey) {
            const { data: existingByKey } = await supabaseAdmin
                .from('tasks')
                .select('*')
                .eq('idempotency_key', idempotencyKey)
                .maybeSingle();

            if (existingByKey) {
                return NextResponse.json({ task: existingByKey, idempotentReplay: true }, { status: 200 });
            }
        }

        // تحديد التقني المستهدف
        let techUser = null;
        if (assignedTo) {
            const { data } = await supabaseAdmin.from('users').select('*').eq('id', assignedTo).maybeSingle();
            techUser = data;
        } else if (actorRole === 'TECH_GENIE_CIVIL') {
            const { data } = await supabaseAdmin.from('users').select('*').eq('role', 'TECH_GENIE_CIVIL').maybeSingle();
            techUser = data;
        } else {
            const { data } = await supabaseAdmin.from('users').select('*').eq('role', 'TECH_STANDARD').maybeSingle();
            techUser = data;
        }

        if (!techUser) {
            return NextResponse.json({ error: 'Technicien introuvable.' }, { status: 404 });
        }

        // جلب أو إنشاء التقرير اليومي المفتوح ديال هاد التقني
        let { data: report } = await supabaseAdmin
            .from('daily_reports')
            .select('*')
            .eq('technicien_id', techUser.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (!report) {
            const { data: createdReport, error: repErr } = await supabaseAdmin
                .from('daily_reports')
                .insert({ technicien_id: techUser.id, status: 'OPEN' })
                .select()
                .single();
            if (repErr) throw new Error(repErr.message);
            report = createdReport;
        }

        if (report.status === 'APPROVED') {
            await logSystemEvent('WARN', 'TASK_CREATE_BLOCKED_APPROVED', `Tentative ajout tâche sur journée approuvée (${report.id})`, actorRole);
            return NextResponse.json({ error: 'La journée est déjà validée (APPROVED). Impossible d’ajouter une tâche.' }, { status: 409 });
        }

        // 2. منع تكرار نفس المهمة فـ نفس التقرير اليومي
        const { data: duplicateTask } = await supabaseAdmin
            .from('tasks')
            .select('id, title')
            .eq('daily_report_id', report.id)
            .ilike('title', cleanTitle)
            .maybeSingle();

        if (duplicateTask) {
            await logSystemEvent('WARN', 'DUPLICATE_TASK_PREVENTED', `Doublon bloqué: "${cleanTitle}"`, actorRole);
            return NextResponse.json({ error: `Une tâche similaire ("${duplicateTask.title}") existe déjà sur cette journée.` }, { status: 409 });
        }

        const prefix = techUser.role === 'TECH_GENIE_CIVIL' ? 'GC' : 'STD';
        const taskCode = `TSK-${prefix}-${Math.floor(100 + Math.random() * 900)}`;

        const { data: createdTask, error: insErr } = await supabaseAdmin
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

        if (insErr) {
            await logSystemEvent('ERROR', 'TASK_CREATE_DB_ERROR', insErr.message, actorRole);
            return NextResponse.json({ error: insErr.message }, { status: 500 });
        }

        await logSystemEvent('INFO', 'TASK_CREATED', `Tâche ${taskCode} créée: "${cleanTitle}" (${targetPeriod})`, actorRole || techUser.role);
        return NextResponse.json({ task: createdTask }, { status: 201 });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur création tâche';
        await logSystemEvent('ERROR', 'POST_TASK_EXCEPTION', message);
        return NextResponse.json({ error: message }, { status: 500 });
    }
}