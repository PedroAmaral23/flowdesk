# FlowDesk

FlowDesk is a project and task management dashboard that brings project progress, workload, and upcoming deadlines into one workspace. It is being developed as a full-stack portfolio project, starting with a working browser prototype.

## Current prototype

- Overview with active projects, tasks in progress, completed tasks, and deadlines in the next seven days. Charts show project progress against its baseline and how tasks are distributed by status.
- Project list with status and priority filters, team members, and progress calculated from completed tasks. Selecting a project opens its filtered task list.
- Task management with creation, editing, deletion, completion, and reopening. Tasks can be filtered by project, status, and priority.
- Search across projects and tasks, plus sample notifications with read status.
- Responsive layouts and light and dark themes. Task changes, the theme preference, and notification read status are stored in the browser.

The prototype uses HTML, CSS, vanilla JavaScript, and SVG assets. It starts with sample data from `data.js` and stores changes in `localStorage`. The interface is in Brazilian Portuguese.

## Run locally

Open [the prototype entry point](frontend/prototype/index.html) in a browser. There are no dependencies to install and no build step. For reliable browser storage across reloads, serve `frontend/prototype/` over localhost. For example, if Python 3 is installed, run this from the repository root:

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory frontend/prototype
```

Then visit [http://127.0.0.1:8000](http://127.0.0.1:8000).

## Screenshots

### Desktop

![FlowDesk dashboard on desktop](docs/screenshots/flowdesk-desktop.png)

### Dark theme

![FlowDesk dashboard in dark theme](docs/screenshots/flowdesk-escuro.png)

For the responsive layouts, see the [tablet screenshot](docs/screenshots/flowdesk-tablet.png) and the [mobile screenshot](docs/screenshots/flowdesk-celular.png).

## Planned stack

The following technologies are planned for the full-stack implementation and are not yet part of the project.

| Area | Technologies |
| --- | --- |
| Frontend | Angular, TypeScript, SCSS |
| Backend | C#, ASP.NET Core, Entity Framework Core |
| Database | PostgreSQL |
| Testing | xUnit, Playwright |
| Infrastructure and CI | Docker, GitHub Actions |
