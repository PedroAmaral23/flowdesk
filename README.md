# FlowDesk

FlowDesk is a project and task management dashboard that brings project progress, workload, and upcoming deadlines into one workspace. It is being developed as a full-stack portfolio project, starting with a working browser prototype.

## Current prototype

- Overview with active projects, tasks in progress, completed tasks, and deadlines in the next seven days. Charts show project progress against its baseline and how tasks are distributed by status.
- Project list with status and priority filters, team members, and progress calculated from completed tasks. Selecting a project opens its filtered task list.
- Task management with creation, editing, deletion, completion, and reopening. Tasks can be filtered by project, status, and priority.
- Search across projects and tasks, plus sample notifications with read status.
- Email and password sign-in and sign-up, mandatory email confirmation in development, and password recovery and reset.
- A dashboard that checks the session with Supabase Auth before opening. The profile and greeting show the signed-in user's name and initials.
- Session persistence across reloads, token refresh, and logout for tabs that share the browser session.
- Responsive layouts and light and dark themes. Authentication forms support keyboard navigation, password visibility controls, and accessible status announcements.

## Architecture

The interface is in Brazilian Portuguese and uses HTML, CSS, vanilla JavaScript, and SVG assets. Node.js and esbuild bundle the frontend, `@supabase/supabase-js` handles authentication, and Playwright runs the browser tests. Resend delivers the development project's authentication email through Supabase Auth's custom SMTP configuration.

| Component | Responsibility |
| --- | --- |
| [Authentication screens and flows](frontend/prototype/auth.html) | Sign-in, sign-up, email confirmation, recovery, and password reset. [The page controller](frontend/prototype/auth.js) verifies an email link only after the user clicks **Continuar**. |
| [Supabase client](frontend/prototype/auth-client.js) | Creates the public Auth client, checks the current user, and keeps email verification and recovery sessions in memory. |
| [Dashboard](frontend/prototype/app.js) | Checks the session before showing the workspace and keeps sample task changes, sidebar state, and read notifications scoped to the user's ID in browser storage. |
| [Build and local server](scripts/prototype.mjs) | Bundles public browser configuration, serves the prototype on loopback, and sets Content Security Policy and a no-referrer policy. |

Projects come from the sample data in `data.js`. Tasks start with sample data too, and changes are stored in the browser. The legacy workspace is preserved without automatically assigning tasks or notifications to an account. The theme and sidebar can use legacy visual preferences as a fallback. Remote business data requires its own authorization and row-level security policies.

## Run locally

Use Node.js 22 or newer. Copy [`.env.example`](.env.example) to the ignored `.env` file and set these values for the confirmed development project.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | The Supabase HTTPS project origin, without a trailing slash. The example points to `flowdesk-dev`. |
| `SUPABASE_PUBLISHABLE_KEY` | The project's publishable key, which starts with `sb_publishable_`. Leave the value empty for a visual preview. |

Keep secret keys, service-role keys, SMTP credentials, and database connection strings out of the frontend configuration.

```sh
npm ci --ignore-scripts
npm start
```

Open [the prototype](http://127.0.0.1:4173). Keep the same host and port when using email links. An empty publishable key leaves the sign-in screens available for inspection and keeps the dashboard gated. Run `npm run build` to generate the static files under `dist/prototype`. A future host should reproduce the local security headers and use HTTPS.

### Supabase development settings

Before a real integration test, verify that `flowdesk-dev` has project reference `eufrjezovxraxrmkkqzt`. This development project uses the email/password provider, required email confirmation, and custom SMTP through Resend. Review the password policy, redirect allowlist, and sending limits before creating test accounts.

The local integration was validated with these URLs.

| Setting | Value |
| --- | --- |
| Site URL | `http://127.0.0.1:4173` |
| Confirmation redirect | `http://127.0.0.1:4173/auth.html?flow=confirm` |
| Password recovery redirect | `http://127.0.0.1:4173/auth.html?flow=reset` |

The forms require at least eight characters and report stronger requirements returned by the provider. Both the **Confirm signup** and **Reset password** templates use the following action link.

```html
<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}">Continuar no FlowDesk</a>
```

The requested redirect selects the flow. The application removes the fragment from the visible URL and verifies the one-time link after the user clicks **Continuar**. Preserve the original link and fragment through email delivery. The email recipient should open local links on the machine running the prototype. A verified recovery session lives in the current tab's memory. Reloading the page during reset requires a new link.

### Resend development limit

The current sender is `onboarding@resend.dev` and the project uses it for development. Resend restricts this test domain to delivery to the email address associated with the Resend account. Delivery to other recipients requires a verified domain and a sender on that domain. [Resend test-domain documentation](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)

## Tests and validation

Run `npm test` from the repository root. The suite starts a separate test server on `127.0.0.1:4174` and uses Chromium. If Chromium for the pinned Playwright version is missing, provision it with the Playwright browser installer. The tests use the real SDK with HTTP fixtures and fictional identities. The test build skips `.env` and all real Supabase and Resend calls. Test reports, screenshots, and saved browser state belong in ignored directories.

| Evidence | Approved development checks |
| --- | --- |
| Automated, simulated | All 16 Playwright tests passed. Coverage includes access guards, session refresh and failure, logout propagation and partial revocation, recovery and link reuse, blocked storage, form validation and accessibility, dashboard regressions, and six layouts in both themes. |
| Real Supabase integration | Sign-up returned HTTP 200 without a session. Login before confirmation returned HTTP 400 with `email_not_confirmed`. Login with a wrong password returned HTTP 400 with `invalid_credentials` and the generic UI message. Successful login returned HTTP 200. The dashboard preserved the session across reloads and shared it across tabs. A refresh explicitly triggered through the SDK returned HTTP 200 and rotated the refresh credential. Logout returned HTTP 204, cleared browser authentication state, and sent both tabs back to sign-in. Direct and browser-history access to the dashboard after sign-out also redirected to sign-in. |
| Manual, real integration | Confirmation and recovery mail delivered through Resend. Both links opened the expected screen and remained pending until **Continuar**. Confirmed activation, reset form validation, password visibility, successful password change, login with the new password, and rejection of reused links. The final sign-in after logout was confirmed manually. An independent browser recheck of that last sign-in was inconclusive. |

The rejection of the original test password remains pending because that credential is unavailable. The error-message comparison with an unknown address also remains pending because the real test was limited to the authorized account. The real refresh test used the SDK explicitly, and the simulated suite covers refresh on dashboard startup with an expired session. Refresh after waiting for natural expiry in development remains outside this validation.

## Screenshots

These reference images show the initial dashboard prototype.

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
| Project and task persistence | PostgreSQL with Supabase and per-user row-level security |
| Backend testing | xUnit |
| Infrastructure and CI | Docker, GitHub Actions |
