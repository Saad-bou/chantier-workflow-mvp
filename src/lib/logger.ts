import { supabaseAdmin } from './supabase';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export async function logSystemEvent(
    level: LogLevel,
    action: string,
    details?: string,
    actorRole?: string
) {
    try {
        await supabaseAdmin.from('system_logs').insert({
            level,
            action,
            details: details || null,
            actor_role: actorRole || 'SYSTEM',
        });
    } catch (err) {
        console.error('Failed to write system log:', err);
    }
}