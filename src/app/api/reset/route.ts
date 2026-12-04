import { NextResponse } from 'next/server';
import { resetAndSeedDemo } from '@/lib/seed';
import { logSystemEvent } from '@/lib/logger';

export async function POST() {
    try {
        await resetAndSeedDemo();
        return NextResponse.json({ ok: true });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur reset démo';
        await logSystemEvent('ERROR', 'DEMO_RESET_FAILED', message, 'ADMIN');
        return NextResponse.json({ error: message }, { status: 500 });
    }
}