export function getCasablancaWorkDate(date: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Casablanca',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date);
}

export interface WorkSession {
    id: string;
    task_id: string;
    session_type: 'WORK' | 'PAUSE';
    started_at: string;
    ended_at: string | null;
}

export function calculateTaskMetrics(sessions: WorkSession[]) {
    const now = Date.now();
    let workSeconds = 0;
    let pauseSeconds = 0;

    for (const s of sessions) {
        const start = new Date(s.started_at).getTime();
        const end = s.ended_at ? new Date(s.ended_at).getTime() : now;
        const diffSec = Math.max(0, Math.floor((end - start) / 1000));

        if (s.session_type === 'WORK') {
            workSeconds += diffSec;
        } else if (s.session_type === 'PAUSE') {
            pauseSeconds += diffSec;
        }
    }

    return {
        workSeconds,
        pauseSeconds,
        totalElapsedSeconds: workSeconds + pauseSeconds,
    };
}