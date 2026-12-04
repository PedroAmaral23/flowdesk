import { canPersistSession, configured, createAuth, currentUser, loginUrl, setupMessage, storageMessage } from './auth-client.js';
import { flowData } from './data.js';
import { applyTheme, legacyPreferences, systemTheme, toggleTheme } from './preferences.js';

const icons = {
  home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  tasks: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  bell: '<path d="M10 20a2 2 0 0 0 4 0M4 17h16l-2.5-4V9a5.5 5.5 0 0 0-11 0v4z"/>',
  moon: '<path d="M20.3 14A8.6 8.6 0 0 1 10 3.7 8.5 8.5 0 1 0 20.3 14Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12 2.3 2.5 4.7-5"/>',
  circle: '<circle cx="12" cy="12" r="8.5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3 1.5"/>',
  window: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18M7 7h.01M10 7h.01"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17.5h2"/>',
  megaphone: '<path d="m4 10 14-5v14l-14-5zM7 15l1.5 5h3l-1.5-4M21 10v4"/>',
  edit: '<path d="m14 6 4 4M5 19l4-.8 10-10a2.8 2.8 0 0 0-4-4l-10 10z"/>',
  logout: '<path d="M10 5H5v14h5M9 12h11m-4-4 4 4-4 4"/>',
};

function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

const byId = (id) => document.getElementById(id);
const { projects, statuses, priorities, people, taskSeeds, notifications } = flowData;
const projectById = new Map(projects.map((project) => [project.id, project]));
const views = { 'visao-geral': 'Visão geral', projetos: 'Projetos', tarefas: 'Tarefas' };
const viewTitles = { 'visao-geral': 'overview-title', projetos: 'projects-view-title', tarefas: 'tasks-title' };
const today = new Date();
const fullDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const mobile = matchMedia('(max-width: 720px)');
const compact = matchMedia('(max-width: 980px)');
const app = document.querySelector('.app-shell');
const appContent = document.querySelector('.app-content');
const sidebar = byId('sidebar');
const navToggle = byId('nav-toggle');
const search = byId('search');
const resultsPanel = byId('search-results');
const taskDialog = byId('task-dialog');
const deleteDialog = byId('delete-dialog');
const taskForm = byId('task-form');
const taskTitle = taskForm.elements.namedItem('title');
const taskProject = byId('task-project');
const panelButtons = [...document.querySelectorAll('[data-panel]')];
let currentView;
let editingId = null;
let dialogTrigger;
let toastTimer;

function localDate(offset = 0) {
  const date = new Date(today);
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

function seededTasks() {
  return projects.flatMap((project) => taskSeeds[project.id].map(([title, status, priority, offset], index) => ({
    id: `${project.id}-${index + 1}`, project: project.id,
    title, status, priority, due: localDate(offset), description: '',
  })));
}

function validTask(task) {
  return task && typeof task.id === 'string' && typeof task.title === 'string'
    && projectById.has(task.project) && Object.hasOwn(statuses.task, task.status)
    && Object.hasOwn(priorities, task.priority)
    && typeof task.due === 'string' && typeof task.description === 'string';
}

function loadState(storageKey) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
  } catch {
    saved = null;
  }
  return {
    tasks: Array.isArray(saved?.tasks) ? saved.tasks.filter(validTask) : seededTasks(),
    collapsed: typeof saved?.collapsed === 'boolean' ? saved.collapsed : legacyPreferences().collapsed,
    read: Array.isArray(saved?.read) ? saved.read.filter((id) => typeof id === 'string') : [],
  };
}

let state;
let storageKey;

function commit(changes, message = '') {
  const next = { ...state, ...changes };
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    message = [message, 'Este navegador manteve a alteração apenas nesta sessão.'].filter(Boolean).join(' ');
  }
  state = next;
  if (message) announce(message);
}

function announce(message) {
  byId('toast-text').textContent = message;
  byId('activity-status').textContent = message;
  byId('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { byId('toast').hidden = true; }, 3800);
}

function escapeHTML(value) {
  const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (character) => replacements[character]);
}

function normalize(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

function options(select, entries) {
  for (const [value, label] of entries) select.add(new Option(label, value));
}

function matchesFilter(id, value) {
  const selected = byId(id).value;
  return selected === 'all' || selected === value;
}

function badge(label, tone, className = '') {
  return `<span class="badge tone-${tone} ${className}"><i class="badge-dot" aria-hidden="true"></i>${label}</span>`;
}

const priorityTones = { high: 'peach', medium: 'sand', low: 'blue' };
const statusTones = { active: 'fern', planned: 'blue', pending: 'blue', done: 'violet' };

function projectProgress() {
  const counts = new Map(projects.map(({ id }) => [id, { done: 0, total: 0 }]));
  for (const task of state.tasks) {
    const count = counts.get(task.project);
    count.total += 1;
    if (task.status === 'done') count.done += 1;
  }
  return new Map([...counts].map(([id, { done, total }]) => [id, total ? Math.round(done / total * 100) : 0]));
}

function renderOverview(progress) {
  const count = { done: 0, active: 0, pending: 0 };
  let upcoming = 0;
  for (const task of state.tasks) {
    count[task.status] += 1;
    if (task.status !== 'done' && task.due && task.due >= localDate() && task.due <= localDate(7)) upcoming += 1;
  }
  const activeProjects = projects.filter(({ status }) => status === 'active').length;
  const metrics = [
    ['Projetos ativos', activeProjects, `de ${projects.length} no portfólio`, 'folder', 'fern'],
    ['Em andamento', count.active, 'tarefas iniciadas', 'clock', 'violet'],
    ['Tarefas concluídas', count.done, `de ${state.tasks.length} tarefas`, 'checkCircle', 'blue'],
    ['Próximos prazos', upcoming, 'nos próximos 7 dias', 'calendar', 'sand'],
  ];
  byId('metrics').innerHTML = metrics.map(([label, value, note, symbol, tone]) => `
    <article class="metric"><span class="metric-icon tone-${tone}">${icon(symbol)}</span>
      <div><span class="metric-label">${label}</span><strong>${value}</strong><small>${note}</small></div>
    </article>`).join('');
  renderProgress(progress);
  renderDistribution(count);
}

function renderProgress(progress = projectProgress()) {
  const displayed = byId('chart-filter').value === 'active'
    ? projects.filter((project) => project.status === 'active') : projects;
  const ticks = [100, 75, 50, 25, 0];
  const bars = displayed.map((project) => {
    const current = progress.get(project.id);
    return `<div class="bar-group"><div class="bar" style="--value:${project.baseline}%"><span class="bar-value">${project.baseline}%</span></div>
      <div class="bar bar-current" style="--value:${current}%"><span class="bar-value">${current}%</span></div>
      <span class="bar-group-name">${project.short}</span></div>`;
  }).join('');
  const summary = displayed.map(({ id, title, baseline }) => `<li>${title}. Referência inicial: ${baseline}%. Progresso atual: ${progress.get(id)}%.</li>`).join('');
  byId('progress-chart').innerHTML = `
    <div class="bar-chart" aria-hidden="true">
      <div class="axis">${ticks.map((tick) => `<span style="--tick:${100 - tick}%">${tick}%</span>`).join('')}</div>
      <div class="plot">${ticks.map((tick) => `<span class="gridline" style="--tick:${100 - tick}%"></span>`).join('')}${bars}</div>
    </div><ul class="sr-only" aria-label="Valores do gráfico de progresso">${summary}</ul>`;
}

function renderDistribution(count) {
  const total = state.tasks.length;
  const percent = (value) => total ? value / total * 100 : 0;
  const entries = [['done', 'Concluídas'], ['active', 'Em andamento'], ['pending', 'A fazer']];
  byId('distribution').innerHTML = `
    <div class="donut" aria-hidden="true" style="--done-stop:${percent(count.done)}%;--active-stop:${percent(count.done + count.active)}%">
      <div class="donut-center"><strong>${Math.round(percent(count.done))}%</strong><span>Concluídas</span></div>
    </div>
    <ul class="distribution-key">${entries.map(([key, label]) => `
      <li><i class="swatch ${key}" aria-hidden="true"></i><div><strong>${label} · ${Math.round(percent(count[key]))}%</strong>
      <small>${count[key]} ${count[key] === 1 ? 'tarefa' : 'tarefas'}</small></div></li>`).join('')}</ul>`;
}

function renderProjects(progress = projectProgress()) {
  const filtered = projects.filter(({ status, priority }) =>
    matchesFilter('project-status', status) && matchesFilter('project-priority', priority));
  byId('project-items').innerHTML = filtered.map((project) => {
    const value = progress.get(project.id);
    const avatars = project.team.map((initials) => {
      const [name, tone] = people[initials];
      return `<span class="team-avatar tone-${tone}" title="${name}">${initials}</span>`;
    }).join('');
    return `<tr role="row">
      <td role="cell"><button class="project-link" type="button" data-project="${project.id}">
        <span class="project-icon tone-${project.color}">${icon(project.icon)}</span>
        <span><span class="project-name">${project.title}</span><span class="project-area">${project.area}</span></span></button></td>
      <td role="cell">${badge(statuses.project[project.status], statusTones[project.status])}</td>
      <td role="cell">${badge(priorities[project.priority], priorityTones[project.priority])}</td>
      <td role="cell"><div class="progress-cell"><span aria-hidden="true">${value}%</span><progress value="${value}" max="100" aria-label="Progresso de ${project.title}"></progress></div></td>
      <td role="cell"><div class="team" role="img" aria-label="Equipe: ${project.team.map((initials) => people[initials][0]).join(', ')}">${avatars}</div></td>
    </tr>`;
  }).join('');
  byId('project-count').textContent = `${filtered.length} de ${projects.length} projetos exibidos.`;
  byId('project-empty').hidden = filtered.length > 0;
}

function taskDate(task) {
  if (!task.due) return '<span class="task-due">Sem prazo</span>';
  const date = new Date(`${task.due}T12:00:00`);
  const formatted = Number.isNaN(date.getTime()) ? 'Prazo inválido' : shortDate.format(date);
  const overdue = task.status !== 'done' && task.due < localDate();
  return `<time class="task-due ${overdue ? 'overdue' : ''}" datetime="${escapeHTML(task.due)}">${overdue ? 'Atraso · ' : ''}${formatted}</time>`;
}

function renderTasks() {
  const filtered = state.tasks.filter(({ project, status, priority }) => matchesFilter('task-project', project)
    && matchesFilter('task-status', status) && matchesFilter('task-priority', priority));
  byId('task-items').innerHTML = filtered.map((task) => {
    const title = escapeHTML(task.title);
    const id = escapeHTML(task.id);
    const done = task.status === 'done';
    return `<li class="task-row">
      <button class="task-toggle" type="button" aria-pressed="${done}" aria-label="Tarefa concluída: ${title}" title="${done ? 'Reabrir tarefa' : 'Concluir tarefa'}" data-toggle-task="${id}">${icon(done ? 'checkCircle' : 'circle')}</button>
      <div><button class="task-title" type="button" data-edit-task="${id}">${title}</button><span class="task-meta">${projectById.get(task.project).title}</span></div>
      ${badge(statuses.task[task.status], statusTones[task.status], 'task-status')}
      ${badge(priorities[task.priority], priorityTones[task.priority], 'task-priority')}
      ${taskDate(task)}
      <button class="icon-button edit-task" type="button" aria-label="Editar: ${title}" title="Editar tarefa" data-edit-task="${id}">${icon('edit')}</button>
    </li>`;
  }).join('');
  byId('task-count').textContent = `${filtered.length} de ${state.tasks.length} tarefas`;
  byId('task-empty').hidden = filtered.length > 0;
}

function refreshData() {
  const progress = projectProgress();
  renderOverview(progress);
  renderProjects(progress);
  renderTasks();
  renderNotifications();
}

function updateTheme(dark = applyTheme()) {
  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    const label = dark ? 'Tema claro' : 'Tema escuro';
    button.querySelector('[data-icon]').innerHTML = icon(dark ? 'sun' : 'moon');
    button.querySelector('.nav-text').textContent = label;
    button.setAttribute('aria-label', label);
    button.title = label;
  }
}

function updateNav() {
  const drawerOpen = mobile.matches && app.classList.contains('mobile-nav-open');
  const collapsed = state.collapsed ?? compact.matches;
  const expanded = mobile.matches ? drawerOpen : !collapsed;
  const label = mobile.matches ? 'Abrir menu' : expanded ? 'Recolher menu' : 'Expandir menu';
  app.classList.toggle('collapsed', collapsed);
  appContent.inert = drawerOpen;
  document.querySelector('.skip-link').inert = drawerOpen;
  sidebar.toggleAttribute('aria-modal', drawerOpen);
  if (drawerOpen) sidebar.setAttribute('role', 'dialog');
  else sidebar.removeAttribute('role');
  byId('nav-scrim').hidden = !drawerOpen;
  navToggle.setAttribute('aria-expanded', String(expanded));
  navToggle.setAttribute('aria-label', label);
  navToggle.title = label;
  navToggle.querySelector('[data-icon]').innerHTML = icon(mobile.matches ? 'menu' : 'sidebar');
}

function setDrawer(open, restoreFocus = false) {
  app.classList.toggle('mobile-nav-open', open);
  updateNav();
  if (open) byId('close-nav').focus();
  else if (restoreFocus) navToggle.focus();
}

function renderView(view, focus = false) {
  currentView = view;
  const standaloneProjects = view === 'projetos';
  const projectSection = byId('projects-section');
  byId('overview').hidden = view !== 'visao-geral';
  projectSection.hidden = view === 'tarefas';
  byId('tasks-section').hidden = view !== 'tarefas';
  projectSection.classList.toggle('standalone', standaloneProjects);
  projectSection.setAttribute('aria-labelledby', standaloneProjects ? 'projects-view-title' : 'projects-title');
  byId('projects-view-title').hidden = !standaloneProjects;
  byId('projects-title').hidden = standaloneProjects;
  byId('breadcrumb-title').textContent = views[view];
  document.title = `FlowDesk · ${views[view]}`;
  for (const link of document.querySelectorAll('[data-view]')) {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (focus) {
    window.scrollTo(0, 0);
    byId(viewTitles[view]).focus({ preventScroll: true });
  }
}

function hashView() {
  const view = location.hash.slice(1);
  return Object.hasOwn(views, view) ? view : 'visao-geral';
}

function goTo(view) {
  if (location.hash !== `#${view}`) history.pushState(null, '', `#${view}`);
  if (app.classList.contains('mobile-nav-open')) setDrawer(false);
  renderView(view, true);
}

function openProject(id) {
  taskProject.value = id;
  byId('task-status').value = 'all';
  byId('task-priority').value = 'all';
  renderTasks();
  goTo('tarefas');
}

function closeSearch(clear = false) {
  resultsPanel.hidden = true;
  byId('search-status').textContent = '';
  if (clear) search.value = '';
}

function renderSearch() {
  const query = normalize(search.value);
  if (!query) {
    closeSearch();
    return;
  }
  closePanels();
  const matchedProjects = projects.filter(({ title, area }) => normalize(`${title} ${area}`).includes(query));
  const matchedTasks = state.tasks.filter(({ title, description }) => normalize(`${title} ${description}`).includes(query));
  const matches = [
    ...matchedProjects.slice(0, 3).map(({ id, title }) => ({ id, title, detail: 'Projeto', type: 'project', symbol: 'folder' })),
    ...matchedTasks.slice(0, 6).map(({ id, title, project }) => ({ id, title, detail: `Tarefa · ${projectById.get(project).title}`, type: 'task', symbol: 'tasks' })),
  ];
  resultsPanel.innerHTML = matches.map(({ id, title, detail, type, symbol }) => `
    <button type="button" class="result-button" data-result-type="${type}" data-result-id="${escapeHTML(id)}">
      <span class="mini-icon tone-fern">${icon(symbol)}</span><span><strong>${escapeHTML(title)}</strong><small>${escapeHTML(detail)}</small></span>
    </button>`).join('') || '<p>Nenhum projeto ou tarefa encontrado.</p>';
  resultsPanel.hidden = false;
  byId('search-status').textContent = matches.length ? `${matches.length} resultados exibidos.` : 'Nenhum resultado encontrado.';
}

function displayNotifications() {
  return notifications.filter(({ id }) => state.tasks.some((task) => task.id === id));
}

function renderNotifications() {
  const items = displayNotifications();
  const unreadCount = items.filter(({ id }) => !state.read.includes(id)).length;
  byId('notification-dot').hidden = unreadCount === 0;
  document.querySelector('.notification-button').setAttribute('aria-label',
    unreadCount ? `Notificações, ${unreadCount} não lidas` : 'Notificações');
  byId('read-all').disabled = unreadCount === 0;
  byId('notification-items').innerHTML = items.map(({ id, title, label, icon: symbol }) => {
    const unread = !state.read.includes(id);
    return `<button type="button" class="notification-item ${unread ? 'unread' : ''}" data-notification="${id}">
      <span class="mini-icon tone-fern">${icon(symbol)}</span><span><strong>${title}</strong>
      <small>${label}</small></span>${unread ? '<i class="badge-dot" aria-hidden="true"></i><span class="sr-only">Não lida</span>' : ''}
    </button>`;
  }).join('') || '<p class="empty-message">Nenhuma notificação.</p>';
}

function closePanels(except) {
  for (const button of panelButtons) {
    if (button === except) continue;
    button.setAttribute('aria-expanded', 'false');
    byId(button.dataset.panel).hidden = true;
  }
}

function openTask(id = null, trigger = document.activeElement) {
  const task = state.tasks.find((item) => item.id === id);
  if (id && !task) return;
  taskForm.reset();
  editingId = id;
  dialogTrigger = trigger;
  byId('dialog-title').textContent = task ? 'Editar tarefa' : 'Nova tarefa';
  byId('save-task').textContent = task ? 'Salvar alterações' : 'Criar tarefa';
  byId('request-delete').hidden = !task;
  taskTitle.setCustomValidity('');
  const selectedProject = currentView === 'tarefas' ? taskProject.value : 'all';
  const defaultProject = selectedProject === 'all' ? projects[0].id : selectedProject;
  const fields = task ?? { project: defaultProject, priority: 'medium', status: 'pending' };
  for (const name of ['title', 'project', 'status', 'priority', 'due', 'description']) {
    taskForm.elements.namedItem(name).value = fields[name] ?? '';
  }
  taskDialog.showModal();
  taskTitle.focus();
}

function taskControl(id, selector) {
  return byId('task-items').querySelector(`[${selector}="${CSS.escape(id)}"]`);
}

function saveTask(event) {
  event.preventDefault();
  const data = new FormData(taskForm);
  const title = data.get('title').trim();
  if (!title) {
    taskTitle.setCustomValidity('Digite um nome para a tarefa.');
    taskTitle.reportValidity();
    return;
  }
  const existing = state.tasks.find(({ id }) => id === editingId);
  const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(36)).join('-');
  const task = {
    id: editingId ?? newId(), title, project: data.get('project'),
    due: data.get('due'), priority: data.get('priority'), status: data.get('status'),
    description: data.get('description').trim(),
  };
  if (!validTask(task)) return;
  const tasks = existing ? state.tasks.map((item) => item.id === task.id ? task : item) : [task, ...state.tasks];
  commit({ tasks }, existing ? 'Tarefa atualizada.' : 'Tarefa criada.');
  taskDialog.close();
  refreshData();
}

function toggleTask(id) {
  const task = state.tasks.find((item) => item.id === id);
  if (!task) return;
  const complete = task.status !== 'done';
  const updated = {
    ...task, status: complete ? 'done' : task.previousStatus === 'active' ? 'active' : 'pending',
    previousStatus: complete ? task.status : undefined,
  };
  const tasks = state.tasks.map((item) => item.id === id ? updated : item);
  commit({ tasks }, complete ? 'Tarefa concluída.' : 'Tarefa reaberta.');
  refreshData();
  (taskControl(id, 'data-toggle-task') ?? byId('task-status')).focus();
}

function start() {
  for (const place of document.querySelectorAll('[data-icon]')) place.innerHTML = icon(place.dataset.icon);
  byId('today').textContent = fullDate.format(today);
  byId('today').dateTime = localDate();
  const projectOptions = projects.map(({ id, title }) => [id, title]);
  options(byId('project-status'), Object.entries(statuses.project));
  options(byId('project-priority'), Object.entries(priorities));
  options(byId('task-status'), Object.entries(statuses.task));
  options(byId('task-priority'), Object.entries(priorities));
  options(taskProject, projectOptions);
  options(taskForm.elements.namedItem('project'), projectOptions);
  options(taskForm.elements.namedItem('priority'), Object.entries(priorities));
  options(taskForm.elements.namedItem('status'), Object.entries(statuses.task));
  updateTheme();
  updateNav();
  refreshData();
  renderView(hashView());
}

function hideDashboard() {
  app.hidden = true;
  document.querySelector('.skip-link').hidden = true;
  if (deleteDialog.open) deleteDialog.close('cancel');
  if (taskDialog.open) taskDialog.close();
}

function leaveDashboard(view, revocationFailed = false) {
  hideDashboard();
  location.replace(loginUrl(view, revocationFailed));
}

function waitForUser(verifySession) {
  const status = byId('session-status');
  const retry = byId('retry-session');
  const login = byId('session-login');
  return new Promise((resolve) => {
    async function check() {
      status.textContent = 'Verificando sua sessão…';
      retry.disabled = true;
      try {
        if (!canPersistSession()) {
          status.textContent = storageMessage;
          retry.hidden = false;
          retry.disabled = false;
          login.hidden = false;
          return;
        }
        const user = await verifySession();
        if (user) {
          retry.removeEventListener('click', check);
          resolve(user);
        } else {
          leaveDashboard(hashView());
        }
      } catch {
        status.textContent = 'Não foi possível verificar sua sessão.';
        retry.hidden = false;
        retry.disabled = false;
        login.hidden = false;
      }
    }

    retry.addEventListener('click', check);
    login.href = loginUrl(hashView());
    if (configured) void check();
    else {
      status.textContent = setupMessage;
      login.hidden = false;
    }
  });
}

function renderProfile(user) {
  const rawName = user.user_metadata?.name;
  const name = typeof rawName === 'string' ? rawName.trim().slice(0, 80) : '';
  const [first, ...rest] = name.split(/\s+/u);
  const last = rest.at(-1);
  byId('overview-title').textContent = name ? `Olá, ${first}!` : 'Olá!';
  byId('profile-name').textContent = last ? `${first} ${Array.from(last)[0]}.` : first || 'Minha conta';
  byId('profile-full-name').textContent = name || 'Minha conta';
  byId('profile-avatar').textContent = [first, last].filter(Boolean)
    .map((part) => Array.from(part)[0].toLocaleUpperCase('pt-BR')).join('') || '•';
  if (name) document.querySelector('.profile-button').setAttribute('aria-label', `Perfil de ${name}`);
}

applyTheme();
let auth;
const user = await waitForUser(() => currentUser(auth ??= createAuth()));
storageKey = `flowdesk.workspace.v2.${user.id}`;
state = loadState(storageKey);
renderProfile(user);

let signingOut = false;
let signedOutLocally = false;
auth.onAuthStateChange((_event, session) => {
  if (session?.user.id !== user.id) {
    if (signingOut) {
      signedOutLocally = true;
      hideDashboard();
      byId('session-status').textContent = 'Encerrando sua sessão…';
      byId('session-gate').hidden = false;
    } else leaveDashboard(currentView ?? hashView());
  }
});
byId('sign-out').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  signingOut = true;
  signedOutLocally = false;
  button.disabled = true;
  try {
    const { error } = await auth.signOut({ scope: 'local' });
    if (error && !signedOutLocally) {
      const { data } = await auth.getSession();
      if (data.session) {
        announce('Não foi possível encerrar a sessão. Tente novamente.');
        return;
      }
    }
    leaveDashboard(undefined, Boolean(error));
  } catch {
    if (signedOutLocally) leaveDashboard(undefined, true);
    else announce('Não foi possível encerrar a sessão. Tente novamente.');
  } finally {
    signingOut = false;
    button.disabled = false;
  }
});
window.addEventListener('pagehide', (event) => {
  if (event.persisted) hideDashboard();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('main-content').focus();
});

sidebar.addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goTo(link.hash.slice(1));
});

navToggle.addEventListener('click', () => {
  if (mobile.matches) {
    closeSearch();
    closePanels();
    setDrawer(true);
  } else {
    commit({ collapsed: !(state.collapsed ?? compact.matches) });
    updateNav();
  }
});
byId('close-nav').addEventListener('click', () => setDrawer(false, true));
byId('nav-scrim').addEventListener('click', () => setDrawer(false, true));
mobile.addEventListener('change', () => setDrawer(false, sidebar.contains(document.activeElement) && mobile.matches));
compact.addEventListener('change', updateNav);
systemTheme.addEventListener('change', () => updateTheme());
window.addEventListener('storage', (event) => {
  if (event.key === 'flowdesk.theme' || event.key === null) updateTheme();
});
window.addEventListener('hashchange', () => {
  if (hashView() !== currentView) renderView(hashView(), true);
});

for (const button of panelButtons) {
  button.addEventListener('click', () => {
    const panel = byId(button.dataset.panel);
    closeSearch();
    closePanels(button);
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  });
}

for (const button of document.querySelectorAll('[data-theme-toggle]')) {
  button.addEventListener('click', () => {
    updateTheme(toggleTheme());
  });
}

search.addEventListener('input', renderSearch);
search.addEventListener('focus', renderSearch);
search.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
  const first = resultsPanel.querySelector('button');
  if (!first || resultsPanel.hidden) return;
  event.preventDefault();
  if (event.key === 'Enter') first.click();
  else first.focus();
});
resultsPanel.addEventListener('click', (event) => {
  const button = event.target.closest('[data-result-id]');
  if (!button) return;
  closeSearch(true);
  if (button.dataset.resultType === 'project') openProject(button.dataset.resultId);
  else openTask(button.dataset.resultId, search);
});

byId('read-all').addEventListener('click', () => {
  const read = [...new Set([...state.read, ...displayNotifications().map(({ id }) => id)])];
  commit({ read }, 'Notificações marcadas como lidas.');
  renderNotifications();
  byId('notification-items').querySelector('button')?.focus();
});
byId('notification-items').addEventListener('click', (event) => {
  const button = event.target.closest('[data-notification]');
  if (!button) return;
  const id = button.dataset.notification;
  if (!state.read.includes(id)) commit({ read: [...state.read, id] });
  renderNotifications();
  closePanels();
  openTask(id, document.querySelector('.notification-button'));
});

document.addEventListener('click', (event) => {
  if (!event.target.closest('.search-wrap')) closeSearch();
  if (!event.target.closest('.header-menu')) closePanels();
});
document.addEventListener('keydown', (event) => {
  if (taskDialog.open || deleteDialog.open) return;
  if (event.key === 'Tab' && appContent.inert) {
    const controls = [...sidebar.querySelectorAll('a, button')];
    const first = controls[0];
    const last = controls.at(-1);
    const boundary = event.shiftKey ? first : last;
    if (document.activeElement === boundary) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey
    && !event.target.closest('input, textarea, select, [contenteditable]') && !appContent.inert) {
    event.preventDefault();
    search.focus();
  }
  if (event.key !== 'Escape') return;
  if (app.classList.contains('mobile-nav-open')) setDrawer(false, true);
  else if (!resultsPanel.hidden) {
    search.focus();
    closeSearch();
  } else {
    const expanded = panelButtons.find((button) => button.getAttribute('aria-expanded') === 'true');
    closePanels();
    expanded?.focus();
  }
});
document.addEventListener('focusin', (event) => {
  if (!event.target.closest('.search-wrap')) closeSearch();
  const panelButton = event.target.closest('.header-menu')?.querySelector('[data-panel]');
  closePanels(panelButton);
});

byId('chart-filter').addEventListener('change', () => renderProgress());
for (const id of ['project-status', 'project-priority']) byId(id).addEventListener('change', () => renderProjects());
for (const id of ['task-project', 'task-status', 'task-priority']) byId(id).addEventListener('change', renderTasks);
byId('project-items').addEventListener('click', (event) => {
  const button = event.target.closest('[data-project]');
  if (button) openProject(button.dataset.project);
});
byId('task-items').addEventListener('click', (event) => {
  const toggle = event.target.closest('[data-toggle-task]');
  const edit = event.target.closest('[data-edit-task]');
  if (toggle) toggleTask(toggle.dataset.toggleTask);
  else if (edit) openTask(edit.dataset.editTask, edit);
});
for (const button of document.querySelectorAll('[data-new-task]')) {
  button.addEventListener('click', () => openTask(null, button));
}

taskTitle.addEventListener('input', () => taskTitle.setCustomValidity(''));
taskForm.addEventListener('submit', saveTask);
byId('cancel-task').addEventListener('click', () => taskDialog.close());
byId('close-dialog').addEventListener('click', () => taskDialog.close());
taskDialog.addEventListener('close', () => {
  const fallback = byId(viewTitles[currentView]);
  const trigger = dialogTrigger?.isConnected ? dialogTrigger : taskControl(editingId ?? '', 'data-edit-task');
  (trigger || fallback).focus({ preventScroll: true });
  // Focusing the search input synchronously can reopen its results.
  closeSearch();
  editingId = null;
});
byId('request-delete').addEventListener('click', () => {
  byId('delete-message').textContent = `“${state.tasks.find(({ id }) => id === editingId).title}” será removida da lista de tarefas.`;
  deleteDialog.returnValue = 'cancel';
  deleteDialog.showModal();
});
deleteDialog.addEventListener('close', () => {
  if (deleteDialog.returnValue !== 'delete') return;
  const tasks = state.tasks.filter(({ id }) => id !== editingId);
  commit({ tasks }, 'Tarefa excluída.');
  taskDialog.close();
  refreshData();
});

start();
byId('session-gate').hidden = true;
document.querySelector('.skip-link').hidden = false;
app.hidden = false;
