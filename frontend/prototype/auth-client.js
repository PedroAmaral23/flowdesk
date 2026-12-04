import { createClient, isAuthSessionMissingError } from '@supabase/supabase-js';

const { url, publishableKey } = __FLOWDESK_AUTH_CONFIG__;
const views = ['visao-geral', 'projetos', 'tarefas'];
export const configured = Boolean(url && publishableKey);
export const setupMessage = 'A autenticação ainda não está configurada neste ambiente.';
export const storageMessage = 'Permita o armazenamento local neste navegador para usar sua conta e tente novamente.';

export function canPersistSession() {
  try {
    const storage = window.localStorage;
    const key = `flowdesk.auth-probe.${crypto.randomUUID()}`;
    storage.setItem(key, '1');
    try {
      return storage.getItem(key) === '1';
    } finally {
      storage.removeItem(key);
    }
  } catch {
    return false;
  }
}

export function createAuth(temporary = false) {
  return createClient(url, publishableKey, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: false,
      persistSession: !temporary,
      autoRefreshToken: !temporary,
      ...(temporary && { storageKey: 'flowdesk.email-verification' }),
    },
  }).auth;
}

export async function currentUser(auth) {
  const { data, error } = await auth.getSession();
  if (error) {
    if (isAuthSessionMissingError(error)
        || ['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found'].includes(error.code)) {
      return null;
    }
    throw error;
  }
  if (!data.session) return null;

  const result = await auth.getUser();
  if (!result.error) return result.data.user;
  if (isAuthSessionMissingError(result.error) || [401, 403].includes(result.error.status)
      || ['bad_jwt', 'session_not_found', 'user_not_found'].includes(result.error.code)) {
    await auth.signOut({ scope: 'local' });
    return null;
  }
  throw result.error;
}

export function loginUrl(view, revocationFailed = false) {
  const target = new URL('./auth.html', location.href);
  if (views.includes(view)) target.searchParams.set('view', view);
  if (revocationFailed) target.searchParams.set('notice', 'logout-partial');
  return target;
}

export function dashboardUrl(view) {
  const target = new URL('./index.html', location.href);
  if (views.includes(view)) target.hash = view;
  return target;
}
