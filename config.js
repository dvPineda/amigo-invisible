// Public settings only. The anon/publishable key is public by design: the
// database only exposes the RPC functions in supabase/setup.sql.
// Never put the family code or the admin key here.

export const SUPABASE_URL = 'https://tkbjqwpvhhzaybatyodw.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_mznYQf__jaJ9J8WcMWBf4A_XBrexuO1';

export const YEAR = 2026;          // one round per year; change it next year
export const BUDGET = 15;          // euros
export const ORGANIZER = 'David';  // shown in "Avisa a ..." messages
export const EVENT_DATE = '';      // e.g. '24 de diciembre', empty to hide
export const EVENT_PLACE = '';     // e.g. 'Casa de los abuelos', empty to hide
