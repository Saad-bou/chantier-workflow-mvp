import { supabaseAdmin } from './supabase';
import { logSystemEvent } from './logger';

export async function resetAndSeedDemo() {
    // مسح البيانات القديمة بالترتيب
    await supabaseAdmin.from('work_sessions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabaseAdmin.from('tasks').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabaseAdmin.from('daily_reports').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabaseAdmin.from('system_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabaseAdmin.from('users').delete().neq('id', '00000000-0000-0000-0000-000000000000');

    // إنشاء المستخدمين الخمسة (الأدوار)
    const { data: users, error: usersErr } = await supabaseAdmin
        .from('users')
        .insert([
            { full_name: 'Youssef (Tech Standard)', role: 'TECH_STANDARD', specialty_label: 'Technicien Standard' },
            { full_name: 'Karim (Génie Civil)', role: 'TECH_GENIE_CIVIL', specialty_label: 'Technicien Génie Civil' },
            { full_name: 'Amine (Responsable N1)', role: 'RESP_1', specialty_label: 'Responsable Révision N1' },
            { full_name: 'Nadia (Responsable N2)', role: 'RESP_2', specialty_label: 'Responsable Validation N2' },
            { full_name: 'Saad (Admin Chantier)', role: 'ADMIN', specialty_label: 'Administrateur Global' },
        ])
        .select();

    if (usersErr || !users) {
        throw new Error(`Seed users error: ${usersErr?.message}`);
    }

    const techStd = users.find((u) => u.role === 'TECH_STANDARD')!;
    const techGc = users.find((u) => u.role === 'TECH_GENIE_CIVIL')!;

    // إنشاء تقارير اليوم لكل تقني
    const { data: reports, error: repErr } = await supabaseAdmin
        .from('daily_reports')
        .insert([
            { technicien_id: techStd.id, status: 'OPEN' },
            { technicien_id: techGc.id, status: 'OPEN' },
        ])
        .select();

    if (repErr || !reports) {
        throw new Error(`Seed reports error: ${repErr?.message}`);
    }

    const repStd = reports.find((r) => r.technicien_id === techStd.id)!;
    const repGc = reports.find((r) => r.technicien_id === techGc.id)!;

    // إنشاء مهام ابتدائية واضحة لكل تقني
    const { error: taskErr } = await supabaseAdmin.from('tasks').insert([
        {
            task_code: 'TSK-STD-001',
            daily_report_id: repStd.id,
            assigned_to: techStd.id,
            title: 'Vérification câblage & coffret électrique Zone A',
            period: 'AVANT_PAUSE',
            status: 'ASSIGNED',
        },
        {
            task_code: 'TSK-STD-002',
            daily_report_id: repStd.id,
            assigned_to: techStd.id,
            title: 'Contrôle pointage matériel & clôture zone',
            period: 'APRES_PAUSE',
            status: 'ASSIGNED',
        },
        {
            task_code: 'TSK-GC-001',
            daily_report_id: repGc.id,
            assigned_to: techGc.id,
            title: 'Contrôle ferraillage & coffrage dalle secteur B',
            period: 'AVANT_PAUSE',
            status: 'ASSIGNED',
        },
        {
            task_code: 'TSK-GC-002',
            daily_report_id: repGc.id,
            assigned_to: techGc.id,
            title: 'Vérification nivellement béton après coulage',
            period: 'APRES_PAUSE',
            status: 'ASSIGNED',
        },
    ]);

    if (taskErr) {
        throw new Error(`Seed tasks error: ${taskErr.message}`);
    }

    await logSystemEvent('INFO', 'DEMO_RESET', 'Environnement réinitialisé avec données de démonstration.', 'ADMIN');
    return { success: true };
}