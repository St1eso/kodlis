// Optional Supabase layer. The app remains fully usable offline until the
// public project URL and anon key are supplied in window.KODLIS_SUPABASE.
let client = null;
let user = null;
let pushTimer = 0;
let onRemote = () => {};
const config = () => window.KODLIS_SUPABASE || {};
export const cloudEnabled = () => Boolean(config().url && config().anonKey);
export async function initCloud(callback) {
  onRemote = callback || (() => {});
  if (!cloudEnabled()) return null;
  try {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    client = createClient(config().url, config().anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    const { data } = await client.auth.getSession();
    user = data.session?.user || null;
    client.auth.onAuthStateChange((_event, session) => { user = session?.user || null; window.dispatchEvent(new CustomEvent('kodlis-auth', { detail: user })); if (user) syncDown(); });
    if (user) { await syncDown(); client.channel('kodlis-progress-'+user.id).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'user_progress', filter: 'user_id=eq.'+user.id }, payload => { if (payload.new?.state) onRemote(payload.new.state); }).subscribe(); }
  } catch (error) { console.warn('Supabase unavailable; local mode enabled', error); }
  return user;
}
export const currentUser = () => user;
export async function signUp(email, password) { if (!client) throw new Error('Облачный вход пока не настроен. Добавь URL и anon key Supabase.'); const { data, error } = await client.auth.signUp({ email, password }); if (error) throw error; user = data.user; return user; }
export async function signIn(email, password) { if (!client) throw new Error('Облачный вход пока не настроен. Добавь URL и anon key Supabase.'); const { data, error } = await client.auth.signInWithPassword({ email, password }); if (error) throw error; user = data.user; await syncDown(); return user; }
export async function resetPassword(email) { if (!client) throw new Error('Облачный вход пока не настроен.'); const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname}` }); if (error) throw error; }
export async function signOut() { if (client) { const { error } = await client.auth.signOut(); if (error) throw error; } user = null; }
export function queueSync(state) { if (!client || !user) return; clearTimeout(pushTimer); pushTimer = setTimeout(() => syncUp(state), 500); }
async function syncUp(state) { const { error } = await client.from('user_progress').upsert({ user_id: user.id, state, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }); if (error) console.warn('Cloud save failed', error); }
async function syncDown() { if (!client || !user) return; const { data, error } = await client.from('user_progress').select('state').eq('user_id', user.id).maybeSingle(); if (!error && data?.state) onRemote(data.state); }
