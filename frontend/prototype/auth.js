import { canPersistSession, configured, createAuth, dashboardUrl, loginUrl, setupMessage, storageMessage } from './auth-client.js';
import { applyTheme, systemTheme, toggleTheme } from './preferences.js';

const byId = (id) => document.getElementById(id);
const routes = {
  login: ['Entrar', 'Acesse seu espaço de trabalho.'],
  signup: ['Criar conta', 'Informe seus dados para começar.'],
  recover: ['Recuperar senha', 'Enviaremos um link para você escolher uma nova senha.'],
  confirm: ['Confirmar e-mail', 'Continue para confirmar seu endereço de e-mail.'],
  reset: ['Definir nova senha', 'Continue para verificar seu link de recuperação.'],
};
const params = new URLSearchParams(location.search);
const requestedFlow = params.get('flow');
const flow = Object.hasOwn(routes, requestedFlow) ? requestedFlow : 'login';
const view = params.get('view');
const emailLink = flow === 'confirm' || flow === 'reset';
const partialLogout = flow === 'login' && params.get('notice') === 'logout-partial';
let token = emailLink ? new URLSearchParams(location.hash.slice(1)).get('token_hash') : null;
if (location.hash || params.has('notice')) {
  params.delete('notice');
  const query = params.toString();
  history.replaceState(location.hash ? null : history.state, '', location.pathname + (query ? `?${query}` : ''));
}

const title = byId('auth-title');
const intro = byId('auth-intro');
const feedback = byId('auth-feedback');
const announcement = byId('auth-announcement');
const theme = byId('auth-theme');
const verify = byId('verify-link');
const requestLink = byId('request-link');
const back = byId('back-to-login');
const unavailable = 'Não foi possível concluir. Tente novamente em instantes.';
const recoverySent = 'Se houver uma conta para este e-mail, você receberá um link para redefinir a senha.';
const passwordUpdated = 'Senha atualizada. Entre com sua nova senha.';
const passwordMismatch = 'As senhas precisam ser iguais.';
const emailSessionWarning = 'A revogação da sessão temporária ainda não foi confirmada pelo servidor.';
let auth;
let emailAuth;

function setThemeLabel(dark) {
  byId('auth-theme-label').textContent = dark ? 'Tema claro' : 'Tema escuro';
  theme.querySelector('use').setAttribute('href', dark ? '#auth-icon-sun' : '#auth-icon-moon');
}

function notify(message, error = false) {
  feedback.dataset.error = String(error);
  feedback.textContent = message;
  feedback.hidden = !message;
  announcement.textContent = message;
}

function errorMessage(error, fallback = unavailable) {
  if (error.status === 429) return 'Muitas tentativas. Aguarde alguns instantes e tente novamente.';
  if (error.code === 'weak_password') {
    if (error.reasons?.includes('pwned')) return 'Escolha outra senha. Esta senha aparece em uma lista de senhas vazadas.';
    if (error.reasons?.includes('length')) return 'A senha é curta para a política deste ambiente. Escolha uma senha mais longa.';
    if (error.reasons?.includes('characters')) return 'A senha não atende às regras de caracteres deste ambiente. Escolha uma combinação diferente.';
    return 'Escolha uma senha mais forte e tente novamente.';
  }
  if (error.code === 'same_password') return 'Escolha uma senha diferente da anterior.';
  return fallback;
}

function callbackUrl(kind) {
  const url = new URL('./auth.html', location.href);
  url.searchParams.set('flow', kind);
  return url.href;
}

function authAvailable() {
  if (!configured) {
    notify(setupMessage, true);
    return false;
  }
  if (!canPersistSession()) {
    notify(storageMessage, true);
    return false;
  }
  return true;
}

function beginPending(button, message) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = message;
  button.form?.setAttribute('aria-busy', 'true');
  announcement.textContent = message;
  return () => {
    button.disabled = false;
    button.textContent = label;
    button.form?.removeAttribute('aria-busy');
  };
}

function bindForm(id, action) {
  const form = byId(id);
  const button = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    notify('');
    if (!authAvailable()) return;
    const finishPending = beginPending(button, button.dataset.pending);
    try {
      await action(new FormData(form), form);
    } catch {
      notify(unavailable, true);
    } finally {
      finishPending();
    }
  });
}

function finishForm(form, message, warning = false) {
  form.reset();
  form.hidden = true;
  back.hidden = false;
  notify(message, warning);
  back.focus();
}

async function closeEmailSession() {
  try {
    const { error } = await emailAuth.signOut({ scope: 'local' });
    return !error;
  } catch {
    return false;
  } finally {
    emailAuth = null;
  }
}

function rememberRecovery(phase) {
  history.replaceState({ flowdeskRecovery: phase }, '');
}

bindForm('login-form', async (data, form) => {
  const { error } = await (auth ??= createAuth()).signInWithPassword({
    email: data.get('email').trim(),
    password: data.get('password'),
  });
  if (!error) {
    form.reset();
    location.replace(dashboardUrl(view));
    return;
  }
  const message = {
    invalid_credentials: 'E-mail ou senha inválidos.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
  }[error.code];
  notify(errorMessage(error, message), true);
});

bindForm('signup-form', async (data, form) => {
  const name = data.get('name').trim();
  if (!name) {
    notify('Informe seu nome.', true);
    const nameField = form.elements.namedItem('name');
    nameField.setAttribute('aria-invalid', 'true');
    nameField.focus();
    return;
  }
  const { data: result, error } = await (emailAuth ??= createAuth(true)).signUp({
    email: data.get('email').trim(),
    password: data.get('password'),
    options: { data: { name }, emailRedirectTo: callbackUrl('confirm') },
  });
  if (error && !['user_already_exists', 'email_exists'].includes(error.code)) {
    notify(errorMessage(error), true);
    return;
  }
  if (result?.session) {
    const revoked = await closeEmailSession();
    const diagnostic = 'O serviço criou a conta e retornou uma sessão imediata. Verifique a configuração de confirmação de e-mail antes de tentar novamente.';
    finishForm(form, revoked ? diagnostic : `${diagnostic} ${emailSessionWarning}`, true);
    return;
  }
  finishForm(form, 'Verifique sua caixa de entrada. Se o cadastro puder ser concluído, você receberá um link de confirmação.');
});

bindForm('recover-form', async (data, form) => {
  const { error } = await (emailAuth ??= createAuth(true)).resetPasswordForEmail(data.get('email').trim(), {
    redirectTo: callbackUrl('reset'),
  });
  if (error && error.code !== 'user_not_found') {
    notify(errorMessage(error), true);
    return;
  }
  finishForm(form, recoverySent);
});

bindForm('reset-form', async (data, form) => {
  const password = data.get('password');
  if (password !== data.get('confirmation')) {
    notify(passwordMismatch, true);
    form.elements.confirmation.setAttribute('aria-invalid', 'true');
    form.elements.confirmation.focus();
    return;
  }
  const { error } = await emailAuth.updateUser({ password });
  if (error) {
    if (error.code === 'session_not_found' || error.name === 'AuthSessionMissingError' || error.status === 401) {
      form.reset();
      form.hidden = true;
      emailAuth = null;
      requireRecovery('Sua sessão temporária expirou. Solicite um novo link para continuar.');
    } else notify(errorMessage(error), true);
    return;
  }
  rememberRecovery('completed');
  const revoked = await closeEmailSession();
  finishForm(form, revoked ? passwordUpdated : `${passwordUpdated} ${emailSessionWarning}`, !revoked);
});

function requireRecovery(message) {
  verify.hidden = true;
  requestLink.hidden = flow !== 'reset';
  back.hidden = false;
  notify(message, true);
  (requestLink.hidden ? back : requestLink).focus();
}

verify.addEventListener('click', async () => {
  if (verify.disabled || !authAvailable()) return;
  notify('');
  const finishPending = beginPending(verify, 'Verificando link…');
  try {
    emailAuth ??= createAuth(true);
    const { data, error } = await emailAuth.verifyOtp({
      token_hash: token,
      type: flow === 'confirm' ? 'email' : 'recovery',
    });
    if (error?.code === 'otp_expired' || (!error && !data.session)) {
      token = null;
      requireRecovery('Este link está inválido ou expirou.');
      return;
    }
    if (error) {
      notify(errorMessage(error), true);
      return;
    }
    token = null;
    verify.hidden = true;
    if (flow === 'confirm') {
      const revoked = await closeEmailSession();
      intro.hidden = true;
      const confirmed = 'Seu e-mail foi confirmado. Entre para acessar o FlowDesk.';
      notify(revoked ? confirmed : `${confirmed} ${emailSessionWarning}`, !revoked);
      back.focus();
    } else {
      rememberRecovery('verified');
      intro.textContent = 'Conclua nesta aba. Se recarregar a página, você precisará solicitar outro link.';
      byId('reset-form').hidden = false;
      announcement.textContent = 'Link verificado. Defina sua nova senha.';
      byId('new-password').focus();
    }
  } catch {
    notify(unavailable, true);
  } finally {
    finishPending();
  }
});

setThemeLabel(applyTheme());
theme.hidden = false;
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('auth-main').focus();
});
theme.addEventListener('click', () => setThemeLabel(toggleTheme()));
systemTheme.addEventListener('change', () => setThemeLabel(applyTheme()));
window.addEventListener('storage', (event) => {
  if (event.key === 'flowdesk.theme' || event.key === null) setThemeLabel(applyTheme());
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
window.addEventListener('hashchange', () => {
  if (emailLink && location.hash) location.reload();
});
[title.textContent, intro.textContent] = routes[flow];
document.title = `${title.textContent} · FlowDesk`;
back.href = loginUrl(view);
back.hidden = flow === 'login';
if (loginUrl(view).searchParams.has('view')) {
  for (const link of document.querySelectorAll('#login-form a')) {
    const target = new URL(link.href);
    target.searchParams.set('view', view);
    link.href = target;
  }
}
if (!emailLink) {
  byId(`${flow}-form`).hidden = false;
  if (partialLogout) {
    notify('Você saiu neste navegador. O servidor não confirmou a revogação da sessão.', true);
  }
} else if (token && /^[a-zA-Z0-9_-]{16,256}$/.test(token)) {
  verify.hidden = false;
} else if (flow === 'reset' && history.state?.flowdeskRecovery === 'verified') {
  intro.hidden = true;
  requireRecovery('A redefinição foi interrompida ao recarregar a página. Solicite um novo link para continuar.');
} else if (flow === 'reset' && history.state?.flowdeskRecovery === 'completed') {
  intro.hidden = true;
  notify(passwordUpdated);
} else {
  intro.hidden = true;
  requireRecovery('Este link está inválido ou expirou.');
}

for (const button of document.querySelectorAll('.auth-password-toggle')) {
  const input = byId(button.getAttribute('aria-controls'));
  const fieldName = button.getAttribute('aria-label').slice('Mostrar '.length);
  function showPassword(visible) {
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-label', `${visible ? 'Ocultar' : 'Mostrar'} ${fieldName}`);
    button.querySelector('use').setAttribute('href', visible ? '#auth-icon-eye-off' : '#auth-icon-eye');
  }
  button.hidden = false;
  button.addEventListener('click', () => showPassword(input.type === 'password'));
  input.form.addEventListener('reset', () => showPassword(false));
}

function updateRequirement(input, hint, met) {
  const requirement = byId(hint);
  if (input.value) requirement.dataset.met = String(met);
  else delete requirement.dataset.met;
  requirement.querySelector('[data-requirement-result]').textContent = !input.value ? '' : met ? 'Atendido' : 'Pendente';
}

const newPassword = byId('new-password');
const confirmation = byId('confirm-password');
for (const input of [byId('signup-password'), newPassword]) {
  const update = () => updateRequirement(input, input.getAttribute('aria-describedby'), input.value.length >= input.minLength);
  input.addEventListener('input', update);
  input.addEventListener('change', update);
  input.form.addEventListener('reset', () => queueMicrotask(update));
}
function updateMatch() {
  const matches = confirmation.value === newPassword.value;
  updateRequirement(confirmation, 'confirmation-hint', matches);
  if (!matches) return;

  confirmation.removeAttribute('aria-invalid');
  if (feedback.textContent === passwordMismatch) notify('');
}
for (const input of [newPassword, confirmation]) {
  input.addEventListener('input', updateMatch);
  input.addEventListener('change', updateMatch);
}
confirmation.form.addEventListener('reset', () => queueMicrotask(updateMatch));
byId('signup-name').addEventListener('input', (event) => event.currentTarget.removeAttribute('aria-invalid'));
