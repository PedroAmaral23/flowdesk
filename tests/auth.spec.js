import { expect, test } from '@playwright/test';

const fixtureOrigin = 'https://flowdesktestfixturex.supabase.co';
const appOrigin = 'http://127.0.0.1:4174';
const password = 'fixture-pass-123';
const first = { id: '00000000-0000-4000-8000-000000000001', email: 'ana@example.test', name: 'Ana Dias' };
const second = { id: '00000000-0000-4000-8000-000000000002', email: 'rui@example.test', name: 'Rui Luz' };
const firstToken = 'fixture-token-confirm-email';
const recoveryToken = 'fixture-token-reset-password';

function identity({ id, email, name }) {
  return { id, email, aud: 'authenticated', role: 'authenticated', user_metadata: { name }, app_metadata: {} };
}

function session(account, lifetime = 3600) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + lifetime;
  const accessToken = `${encode({ alg: 'HS256' })}.${encode({ sub: account.id, exp })}.YQ`;
  return {
    access_token: accessToken, refresh_token: account.id, token_type: 'bearer',
    expires_in: lifetime, expires_at: exp, user: identity(account),
  };
}

async function setup(context, fixture = {
  accounts: [{ ...first, password }, { ...second, password }],
  verified: [],
  recoveries: [],
  refreshes: 0,
  loginRequests: 0,
  logoutStatus: 204,
  userStatus: 200,
}) {
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === appOrigin) return route.continue();
    if (url.origin !== fixtureOrigin) return route.abort();

    const headers = {
      'access-control-allow-origin': appOrigin,
      'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
      'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
    };
    const reply = (status, json) => route.fulfill({ headers, status, json });
    const fail = (status, errorCode) => reply(status, { error_code: errorCode, msg: 'Fixture response' });
    if (request.method() === 'OPTIONS') return reply(200, {});

    const body = request.postDataJSON() ?? {};
    const payload = request.headers().authorization?.split('.')[1];
    const subject = payload ? JSON.parse(Buffer.from(payload, 'base64url').toString()).sub : null;
    const account = fixture.accounts.find(({ id }) => id === subject);
    switch (url.pathname) {
      case '/auth/v1/token': {
        if (url.searchParams.get('grant_type') === 'refresh_token') {
          fixture.refreshes += 1;
          const refreshed = fixture.accounts.find(({ id }) => id === body.refresh_token);
          return refreshed ? reply(200, session(refreshed)) : fail(400, 'refresh_token_not_found');
        }
        fixture.loginRequests += 1;
        if (fixture.loginPending) await fixture.loginPending;
        const matched = fixture.accounts.find((item) => item.email === body.email && item.password === body.password);
        if (!matched) return fail(400, 'invalid_credentials');
        return matched.pending ? fail(400, 'email_not_confirmed') : reply(200, session(matched));
      }
      case '/auth/v1/user':
        if (fixture.userStatus !== 200) return fail(fixture.userStatus, 'session_check_failed');
        if (!account) return fail(401, 'bad_jwt');
        if (request.method() === 'PUT') account.password = body.password;
        return reply(200, identity(account));
      case '/auth/v1/signup': {
        if (fixture.weakPasswordReasons) {
          return reply(422, { error_code: 'weak_password', msg: 'Fixture response',
            weak_password: { reasons: fixture.weakPasswordReasons } });
        }
        const pending = { id: '00000000-0000-4000-8000-000000000003', email: body.email,
          password: body.password, name: body.data.name, pending: !fixture.autoConfirm };
        fixture.signupRedirect = url.searchParams.get('redirect_to');
        fixture.accounts.push(pending);
        return reply(200, fixture.autoConfirm ? session(pending) : identity(pending));
      }
      case '/auth/v1/recover':
        fixture.recoveries.push(url.searchParams.get('redirect_to'));
        return fixture.accounts.some(({ email }) => email === body.email) ? reply(200, {}) : fail(404, 'user_not_found');
      case '/auth/v1/verify': {
        const matched = body.type === 'email' && body.token_hash === firstToken
          ? fixture.accounts.find((item) => item.pending)
          : body.type === 'recovery' && body.token_hash === recoveryToken ? fixture.accounts[0] : null;
        if (!matched || fixture.verified.includes(body.token_hash)) return fail(403, 'otp_expired');
        fixture.verified.push(body.token_hash);
        matched.pending = false;
        return reply(200, session(matched));
      }
      case '/auth/v1/logout':
        fixture.logoutScope = url.searchParams.get('scope');
        if (fixture.logoutStatus !== 204) return fail(fixture.logoutStatus, 'unexpected_failure');
        return route.fulfill({ headers, status: 204 });
      default:
        return fail(404, 'unknown_fixture_request');
    }
  });
  return fixture;
}

async function submitLogin(page, email = first.email, secret = password) {
  const form = page.locator('#login-form');
  await form.getByLabel('E-mail', { exact: true }).fill(email);
  await form.getByLabel('Senha', { exact: true }).fill(secret);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

test('bloqueia acesso direto e restaura a seção depois do login', async ({ page, context }) => {
  await setup(context);
  await page.goto('/index.html#tarefas');
  await expect(page).toHaveURL(/auth\.html\?view=tarefas$/);
  await expect(page.locator('.app-shell')).toHaveCount(0);
  await submitLogin(page, first.email, 'invalid-fixture-password');
  await expect(page.getByRole('status')).toHaveText('E-mail ou senha inválidos.');
  await submitLogin(page);
  await expect(page).toHaveURL(/#tarefas$/);
  await expect(page.getByRole('heading', { name: 'Tarefas', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tarefas', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Ana!' })).toBeVisible();
});

test('oculta o dashboard quando a verificação da sessão falha e permite retentar', async ({ page, context }) => {
  const fixture = await setup(context);
  await page.goto('/auth.html');
  await submitLogin(page);
  await expect(page.getByRole('heading', { name: 'Olá, Ana!' })).toBeVisible();
  fixture.userStatus = 503;
  await page.reload();
  await expect(page.locator('#session-status')).toHaveText('Não foi possível verificar sua sessão.');
  await expect(page.locator('.app-shell')).toBeHidden();
  fixture.userStatus = 200;
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Ana!' })).toBeVisible();
  fixture.userStatus = 401;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
});

test('renova uma sessão expirada antes de exibir o dashboard', async ({ page, context }) => {
  const fixture = await setup(context);
  await page.addInitScript((data) => {
    localStorage.setItem('sb-flowdesktestfixturex-auth-token', JSON.stringify(data));
  }, session(first, -30));
  await page.goto('/index.html');
  await expect(page.getByRole('heading', { name: 'Olá, Ana!' })).toBeVisible();
  expect(fixture.refreshes).toBeGreaterThan(0);
});

test('confirma o cadastro em outro contexto e exige confirmação antes do login', async ({ page, context, browser }) => {
  const fixture = await setup(context);
  const email = 'new@example.test';
  await page.goto('/auth.html?flow=signup');
  const signup = page.locator('#signup-form');
  await signup.getByLabel('Nome', { exact: true }).fill('Lia Rocha');
  await signup.getByLabel('E-mail').fill(email);
  await signup.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByRole('status')).toContainText('Verifique sua caixa de entrada.');
  expect(fixture.signupRedirect).toBe(`${appOrigin}/auth.html?flow=confirm`);

  await page.getByRole('link', { name: 'Voltar para entrar' }).click();
  await submitLogin(page, email);
  await expect(page.getByRole('status')).toHaveText('Confirme seu e-mail antes de entrar.');
  const emailContext = await browser.newContext({ baseURL: appOrigin });
  try {
    await setup(emailContext, fixture);
    const emailPage = await emailContext.newPage();
    await emailPage.goto(`/auth.html?flow=confirm#token_hash=${firstToken}`);
    await expect(emailPage).toHaveURL(/flow=confirm$/);
    expect(fixture.verified).toHaveLength(0);
    await emailPage.getByRole('button', { name: 'Continuar' }).click();
    await expect(emailPage.locator('#auth-feedback')).toBeVisible();
    await expect(emailPage.getByRole('status')).toContainText('Seu e-mail foi confirmado.');
  } finally {
    await emailContext.close();
  }
  await submitLogin(page, email);
  await expect(page.getByRole('heading', { name: 'Olá, Lia!' })).toBeVisible();
});

test('recupera a senha sem revelar contas e invalida links usados ou expirados', async ({ page, context }) => {
  const fixture = await setup(context);
  const feedback = 'Se houver uma conta para este e-mail, você receberá um link para redefinir a senha.';
  for (const email of ['unknown@example.test', first.email]) {
    await page.goto('/auth.html?flow=recover');
    await page.locator('#recover-form').getByLabel('E-mail').fill(email);
    await page.getByRole('button', { name: 'Enviar link' }).click();
    await expect(page.getByRole('status')).toHaveText(feedback);
  }
  expect(fixture.recoveries).toEqual(Array(2).fill(`${appOrigin}/auth.html?flow=reset`));
  await page.goto('/auth.html?flow=reset#token_hash=fixture-token-expired-value');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('status')).toHaveText('Este link está inválido ou expirou.');
  await expect(page.getByLabel('Nova senha', { exact: true })).toBeHidden();

  const link = `/auth.html?flow=reset#token_hash=${recoveryToken}`;
  await page.goto(link);
  await expect(page).toHaveURL(/flow=reset$/);
  await page.getByRole('button', { name: 'Continuar' }).click();
  const form = page.getByLabel('Nova senha', { exact: true });
  await expect(form).toBeFocused();
  const dashboard = await context.newPage();
  await dashboard.goto('/index.html');
  await expect(dashboard.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  await dashboard.close();

  const updated = 'updated-fixture-password';
  await form.fill('1234567');
  await expect(page.locator('#reset-hint')).toHaveAttribute('data-met', 'false');
  await form.fill(updated);
  await expect(page.locator('#reset-hint')).toHaveAttribute('data-met', 'true');
  await page.getByRole('button', { name: 'Mostrar nova senha', exact: true }).click();
  await expect(form).toHaveAttribute('type', 'text');
  await expect(form).toHaveAttribute('autocomplete', 'new-password');
  await page.getByLabel('Confirmar senha', { exact: true }).fill(password);
  await expect(page.locator('#confirmation-hint')).toHaveAttribute('data-met', 'false');
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page.getByRole('status')).toHaveText('As senhas precisam ser iguais.');
  const confirmation = page.getByLabel('Confirmar senha', { exact: true });
  await expect(confirmation).toBeFocused();
  await confirmation.fill('different-fixture-password');
  await expect(page.getByRole('status')).toHaveText('As senhas precisam ser iguais.');
  await confirmation.fill(updated);
  await expect(page.locator('#confirmation-hint')).toHaveAttribute('data-met', 'true');
  await expect(page.locator('#auth-feedback')).toBeHidden();
  await expect(page.getByRole('status')).toBeEmpty();
  await expect(confirmation).not.toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page.getByRole('status')).toHaveText('Senha atualizada. Entre com sua nova senha.');
  await page.getByRole('link', { name: 'Voltar para entrar' }).click();
  await submitLogin(page);
  await expect(page.getByRole('status')).toHaveText('E-mail ou senha inválidos.');
  await submitLogin(page, first.email, updated);
  await expect(page.getByRole('heading', { name: 'Olá, Ana!' })).toBeVisible();

  await page.goto(link);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('status')).toHaveText('Este link está inválido ou expirou.');
});

test('propaga logout e separa tarefas por conta sem importar o estado legado', async ({ page, context }) => {
  const fixture = await setup(context);
  await page.goto('/auth.html');
  const legacy = JSON.stringify({ tasks: [], theme: 'dark', read: [], collapsed: true });
  await page.evaluate((data) => localStorage.setItem('flowdesk.workspace.v1', data), legacy);
  await submitLogin(page);
  await expect(page.locator('.app-shell')).toHaveClass(/\bcollapsed\b/);
  const task = '<em>Tarefa de Ana</em>';
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  await page.locator('#task-form input[name="title"]').fill(task);
  await page.getByRole('button', { name: 'Criar tarefa' }).click();
  await page.getByRole('link', { name: 'Tarefas', exact: true }).click();
  await expect(page.getByRole('button', { name: task, exact: true })).toBeVisible();
  await expect(page.locator('.task-title em')).toHaveCount(0);
  await page.getByRole('button', { name: /Notificações,/ }).click();
  await page.getByRole('button', { name: 'Marcar como lidas' }).click();
  await expect(page.getByRole('button', { name: 'Notificações', exact: true })).toBeVisible();

  const secondTab = await context.newPage();
  await secondTab.goto('/index.html');
  await expect(secondTab.getByRole('heading', { name: 'Olá, Ana!' })).toBeVisible();
  await page.getByRole('button', { name: 'Perfil de Ana Dias' }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(secondTab.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  expect(fixture.logoutScope).toBe('local');

  await submitLogin(page, second.email);
  await expect(page.getByRole('heading', { name: 'Olá, Rui!' })).toBeVisible();
  await expect(page.locator('.app-shell')).toHaveClass(/\bcollapsed\b/);
  await expect(page.getByRole('button', { name: /Notificações,.*não lidas/ })).toBeVisible();
  await page.getByRole('link', { name: 'Tarefas', exact: true }).click();
  await expect(page.getByRole('button', { name: task, exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('flowdesk.workspace.v1'))).toBe(legacy);
  expect(await page.evaluate((id) => Boolean(localStorage.getItem(`flowdesk.workspace.v2.${id}`)), first.id)).toBe(true);
});

test('renderiza o nome como texto e mantém tema e navegação por teclado no celular', async ({ page, context }) => {
  const fixture = await setup(context);
  fixture.accounts[0].name = '<em>Ana</em>';
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/auth.html');
  await page.getByRole('button', { name: 'Tema escuro' }).click();
  await page.keyboard.press('Tab');
  await expect(page.locator('#login-form').getByLabel('E-mail')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await submitLogin(page);
  const heading = page.getByRole('heading', { name: 'Olá, <em>Ana</em>!' });
  await expect(heading).toBeVisible();
  await expect(heading.locator('em')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('bloqueia a autenticação antes de enviar credenciais quando o armazenamento está indisponível', async ({ page, context }) => {
  const fixture = await setup(context);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Fixture de armazenamento bloqueado.', 'SecurityError'); },
    });
  });
  await page.goto('/auth.html');
  await submitLogin(page);
  await expect(page.getByRole('status')).toContainText('Permita o armazenamento local');
  expect(fixture.loginRequests).toBe(0);
  await expect(page.locator('#login-password')).toHaveAttribute('type', 'password');

  await page.goto('/index.html');
  await expect(page.locator('#session-status')).toContainText('Permita o armazenamento local');
  await expect(page.locator('.app-shell')).toBeHidden();
});

test('mantém a saída local e comunica uma falha de revogação remota', async ({ page, context }) => {
  const fixture = await setup(context);
  fixture.logoutStatus = 503;
  await page.goto('/auth.html');
  await submitLogin(page);
  const secondTab = await context.newPage();
  await secondTab.goto('/index.html');
  await expect(secondTab.locator('#overview-title')).toBeVisible();

  await page.getByRole('button', { name: 'Perfil de Ana Dias' }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.locator('#auth-announcement')).toHaveText('Você saiu neste navegador. O servidor não confirmou a revogação da sessão.');
  await expect(secondTab.locator('#login-form')).toBeVisible();
  expect(fixture.logoutScope).toBe('local');
  await page.goto('/index.html');
  await expect(page.locator('#login-form')).toBeVisible();
});

test('orienta a solicitar outro link ao recarregar a redefinição', async ({ page, context }) => {
  const fixture = await setup(context);
  await page.goto(`/auth.html?flow=reset#token_hash=${recoveryToken}`);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.locator('#reset-form')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('status')).toContainText('A redefinição foi interrompida');
  await expect(page.locator('#reset-form')).toBeHidden();
  expect(fixture.verified).toHaveLength(1);
  await page.getByRole('link', { name: 'Solicitar novo link' }).click();
  await expect(page.locator('#recover-form')).toBeVisible();
});

test('permite alternar a visibilidade pelo teclado e anuncia o envio do login', async ({ page, context }) => {
  const fixture = await setup(context);
  let finishLogin;
  fixture.loginPending = new Promise((resolve) => { finishLogin = resolve; });
  try {
    await page.goto('/auth.html');
    const field = page.locator('#login-password');
    await field.fill(password);
    const toggle = page.getByRole('button', { name: 'Mostrar senha', exact: true });
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(field).toHaveAttribute('type', 'text');
    await expect(field).toHaveAttribute('autocomplete', 'current-password');
    const hide = page.getByRole('button', { name: 'Ocultar senha', exact: true });
    await expect(hide).toBeFocused();
    await hide.click();
    await expect(field).toHaveAttribute('type', 'password');
    await submitLogin(page);
    await expect(page.getByRole('button', { name: 'Entrando…' })).toBeDisabled();
    await expect(page.getByRole('status')).toHaveText('Entrando…');
    await expect(page.locator('#login-form')).toHaveAttribute('aria-busy', 'true');
  } finally {
    finishLogin();
  }
  await expect(page.locator('#overview-title')).toHaveText('Olá, Ana!');
});

test('indica a regra de comprimento e diagnostica a sessão imediata no cadastro', async ({ page, context }) => {
  const fixture = await setup(context);
  fixture.autoConfirm = true;
  await page.goto('/auth.html?flow=signup');
  const field = page.locator('#signup-password');
  await field.fill('1234567');
  await expect(page.locator('#signup-hint')).toHaveAttribute('data-met', 'false');
  await field.fill(password);
  await expect(page.locator('#signup-hint')).toHaveAttribute('data-met', 'true');
  await page.getByRole('button', { name: 'Mostrar senha', exact: true }).click();
  await expect(field).toHaveAttribute('type', 'text');
  await expect(field).toHaveAttribute('autocomplete', 'new-password');
  await page.locator('#signup-name').fill('Lia Rocha');
  await page.locator('#signup-email').fill('new@example.test');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('O serviço criou a conta e retornou uma sessão imediata.');
  await expect(page.locator('#signup-form')).toBeHidden();
  expect(fixture.logoutScope).toBe('local');
  await page.goto('/index.html');
  await expect(page.locator('#login-form')).toBeVisible();
});

test('comunica a exigência de senha retornada pelo provedor', async ({ page, context }) => {
  const fixture = await setup(context);
  fixture.weakPasswordReasons = ['characters'];
  await page.goto('/auth.html?flow=signup');
  await page.locator('#signup-name').fill('Lia Rocha');
  await page.locator('#signup-email').fill('new@example.test');
  await page.locator('#signup-password').fill(password);
  await expect(page.locator('#signup-hint')).toHaveAttribute('data-met', 'true');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('não atende às regras de caracteres deste ambiente');
  await expect(page.locator('#signup-form')).toBeVisible();
});

test('preserva gráficos, filtros, busca, tarefas e navegação móvel do dashboard', async ({ page, context }) => {
  await setup(context);
  await page.goto('/auth.html');
  await submitLogin(page);
  await expect(page.locator('#progress-chart .bar-group')).toHaveCount(5);
  await page.locator('#chart-filter').selectOption('active');
  await expect(page.locator('#progress-chart .bar-group')).toHaveCount(4);
  await page.locator('#project-status').selectOption('planned');
  await expect(page.locator('#project-items tr')).toHaveCount(1);
  await page.locator('#project-priority').selectOption('high');
  await expect(page.locator('#project-empty')).toBeVisible();
  await page.locator('#search').fill('Portal de parceiros');
  await page.locator('#search-results button').filter({ hasText: 'Portal de parceiros' }).click();
  await expect(page.locator('#task-project')).not.toHaveValue('all');

  await page.getByRole('button', { name: 'Nova tarefa', exact: true }).click();
  await page.locator('#task-form input[name="title"]').fill('Tarefa de regressão');
  await page.locator('#save-task').click();
  await page.locator('.task-title').filter({ hasText: 'Tarefa de regressão' }).click();
  await page.locator('#task-form input[name="title"]').fill('Tarefa editada');
  await page.locator('#save-task').click();
  const row = page.locator('.task-row').filter({ hasText: 'Tarefa editada' });
  const toggle = row.locator('[data-toggle-task]');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await row.locator('.task-title').click();
  await page.locator('#request-delete').click();
  await page.locator('#delete-dialog button[value="delete"]').click();
  await expect(row).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#nav-toggle').click();
  await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'false');
});

for (const colorScheme of ['light', 'dark']) {
  test(`valida as seis telas em seis larguras no tema ${colorScheme}`, async ({ page, context }, testInfo) => {
    test.setTimeout(45_000);
    await setup(context);
    const screens = [
      { name: 'login', path: '/auth.html', ready: '#login-form' },
      { name: 'cadastro', path: '/auth.html?flow=signup', ready: '#signup-form' },
      { name: 'recuperacao', path: '/auth.html?flow=recover', ready: '#recover-form' },
      { name: 'confirmacao', path: `/auth.html?flow=confirm#token_hash=${firstToken}`, ready: '#verify-link' },
      { name: 'redefinicao', path: `/auth.html?flow=reset#token_hash=${recoveryToken}`, ready: '#reset-form' },
      { name: 'acesso-protegido', path: '/index.html', ready: '#session-login' },
    ];
    const gate = await context.newPage();
    await gate.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('Fixture de armazenamento bloqueado.', 'SecurityError'); },
      });
    });
    for (const screen of screens) {
      await test.step(screen.name, async () => {
        const target = screen.name === 'acesso-protegido' ? gate : page;
        await target.setViewportSize({ width: 390, height: 844 });
        await target.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await target.goto(screen.path);
        if (screen.name === 'redefinicao') await target.locator('#verify-link').click();
        await expect(target.locator(screen.ready)).toBeVisible();
        for (const width of [320, 390, 768, 1024, 1440, 1920]) {
          await target.setViewportSize({ width, height: width < 768 ? 844 : 900 });
          await expect(target.locator('html')).toHaveAttribute('data-theme', colorScheme);
          const measured = await target.evaluate(() => {
            const root = document.documentElement;
            const card = document.querySelector('.auth-card');
            const input = card.querySelector('form:not([hidden]) input');
            const button = [...card.querySelectorAll('.auth-primary')].find((element) => element.offsetWidth);
            const panel = getComputedStyle(card);
            function luminance(color) {
              const values = color.match(/[\d.]+/g).slice(0, 3).map((value) => Number(value) / 255);
              const linear = values.map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
              return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
            }
            function ratio(first, second) {
              const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
              return (values[0] + .05) / (values[1] + .05);
            }
            const mainButton = button && getComputedStyle(button);
            return {
              overflow: root.scrollWidth > root.clientWidth,
              border: input && ratio(getComputedStyle(input).borderColor, panel.backgroundColor),
              intro: ratio(getComputedStyle(card.querySelector('.auth-intro')).color, panel.backgroundColor),
              button: mainButton && ratio(mainButton.color, mainButton.backgroundColor),
              motion: mainButton?.transitionDuration.split(', ').every((duration) => duration === '0s'),
            };
          });
          expect(measured.overflow, String(width)).toBe(false);
          expect(measured.intro, String(width)).toBeGreaterThanOrEqual(4.5);
          if (measured.border !== null) expect(measured.border, String(width)).toBeGreaterThanOrEqual(3);
          if (measured.button !== undefined) {
            expect(measured.button, String(width)).toBeGreaterThanOrEqual(4.5);
            expect(measured.motion, String(width)).toBe(true);
          }
          if (width === 390 || width === 1440) {
            await target.screenshot({ path: testInfo.outputPath(`${screen.name}-${width}.png`), fullPage: true });
          }
        }
      });
    }
  });
}
