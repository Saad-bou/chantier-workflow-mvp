import { NextRequest, NextResponse } from 'next/server';
import { resetAndSeedDemo } from '@/lib/seed';
import { logSystemEvent } from '@/lib/logger';
import { getVerifiedDemoActor, isDemoModeEnabled } from '@/lib/demo-auth';

export async function POST(req: NextRequest) {
    try {
        if (!isDemoModeEnabled()) {
            return NextResponse.json(
                { error: 'La réinitialisation démo est désactivée sur cet environnement.' },
                { status: 403 }
            );
        }

        const actor = await getVerifiedDemoActor(req);
        if (actor.role !== 'ADMIN') {
            await logSystemEvent('WARN', 'DEMO_RESET_UNAUTHORIZED', `Tentative reset refusée pour le rôle ${actor.role}`, actor.role);
            return NextResponse.json(
                { error: 'Seul le rôle Admin peut réinitialiser la démonstration.' },
                { status: 403 }
            );
        }

        const body = await req.json().catch(() => ({}));
        if (body?.confirm !== true) {
            return NextResponse.json(
                { error: 'Confirmation explicite requise pour réinitialiser la démonstration.' },
                { status: 400 }
            );
        }

        await resetAndSeedDemo();
        return NextResponse.json({ ok: true });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erreur reset démo';
        await logSystemEvent('ERROR', 'DEMO_RESET_FAILED', message, 'ADMIN');
        return NextResponse.json({ error: 'Erreur lors de la réinitialisation de la démonstration.' }, { status: 500 });
    }
}
