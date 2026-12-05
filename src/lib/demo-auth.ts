import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { supabaseAdmin } from './supabase';

export type DemoRole = 'TECH_STANDARD' | 'TECH_GENIE_CIVIL' | 'RESP_1' | 'RESP_2' | 'ADMIN';

export const DEMO_COOKIE_NAME = 'chantier_demo_role';
const ALLOWED_ROLES: DemoRole[] = ['TECH_STANDARD', 'TECH_GENIE_CIVIL', 'RESP_1', 'RESP_2', 'ADMIN'];

export function isValidDemoRole(role: unknown): role is DemoRole {
    return typeof role === 'string' && ALLOWED_ROLES.includes(role as DemoRole);
}

export async function getVerifiedDemoActor(req?: NextRequest): Promise<{
    role: DemoRole;
    user: { id: string; full_name: string; role: DemoRole; specialty_label: string } | null;
}> {
    let cookieRole: string | undefined;
    let headerRole: string | null = null;
    if (req) {
        cookieRole = req.cookies.get(DEMO_COOKIE_NAME)?.value;
        headerRole = req.headers.get('x-demo-role');
    } else {
        const cookieStore = await cookies();
        cookieRole = cookieStore.get(DEMO_COOKIE_NAME)?.value;
    }

    const role: DemoRole = isValidDemoRole(headerRole)
        ? headerRole
        : isValidDemoRole(cookieRole)
        ? cookieRole
        : 'TECH_STANDARD';

    const { data: user, error } = await supabaseAdmin
        .from('users')
        .select('id, full_name, role, specialty_label')
        .eq('role', role)
        .maybeSingle();

    if (error) {
        throw new Error('Failed to verify demo actor');
    }

    return { role, user: user as { id: string; full_name: string; role: DemoRole; specialty_label: string } | null };
}

export function isDemoModeEnabled(): boolean {
    return process.env.DEMO_MODE === 'true';
}
