import { NextRequest, NextResponse } from 'next/server';
import { DEMO_COOKIE_NAME, isValidDemoRole } from '@/lib/demo-auth';
import { supabaseAdmin } from '@/lib/supabase';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { role } = body;

        if (!isValidDemoRole(role)) {
            return NextResponse.json({ error: 'Rôle de démonstration invalide.' }, { status: 400 });
        }

        const { data: user, error } = await supabaseAdmin
            .from('users')
            .select('id, role, full_name')
            .eq('role', role)
            .maybeSingle();

        if (error) {
            return NextResponse.json({ error: 'Erreur de vérification du rôle.' }, { status: 500 });
        }

        const res = NextResponse.json({ ok: true, role, user: user || null });
        res.cookies.set(DEMO_COOKIE_NAME, role, {
            httpOnly: true,
            sameSite: 'lax',
            path: '/',
            maxAge: 60 * 60 * 24,
        });
        return res;
    } catch {
        return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 });
    }
}
