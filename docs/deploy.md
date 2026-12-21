# The test environment and the deploy

How a merge to `main` reaches the test environment at `https://app-test.sodiqschool.uz`, what the owner sets up once, and what to do when something fails. Built in task 0.10; the spec is `docs/spec/13-technology.md` (Hosting and data, Running cost) and the decisions are in `docs/decisions.md`, 9 October 2026. Production (task 10.4) follows the same steps with its own names, is deployed by hand and runs as Docker: section "Production" below.

Nothing in this guide asks for a secret in chat or writes one into the repository. A secret is typed where it is used: the provider's dashboard, GitHub's environment, or `psql` on the laptop.

## How a deploy runs

1. A pull request is merged. `.github/workflows/ci.yml` runs `checks` and `e2e` on `main` as on every pull request.
2. When both pass, the job `deploy-test` runs (GitHub environment `test`):
   - `pnpm db:migrate` applies the new migrations to the test database on Neon, with the migration address from the environment's secret. The address is Neon's **direct** one (the runner holds a session lock, which a pooler does not carry). It finds `db/migrations` in the checkout; the Render services never run migrations.
   - `node apps/api/dist/deploy/cli.js deploy --commit <sha> <api service> <worker service>` asks Render to build and deploy both services at exactly the merged commit, and waits (a look every 15 seconds, at most 20 minutes) until both are live.
   - `node apps/api/dist/deploy/cli.js smoke https://app-test.sodiqschool.uz` runs five checks through the real name: the health route, the web app's page, a refused session, a refused non-JSON body, and a refused WebSocket upgrade of the live connection. The real name matters: it proves the `Secure` cookie, the cross-site check and the WebSocket pass the load balancer.
3. Render deploys without stopping the service: a new instance starts, must answer `GET /api/health`, then takes the traffic; the old instance gets a stop signal and up to 30 seconds to finish (the API closes its connections in order, the worker finishes a running job). A new version that fails its health check never takes traffic: the previous one stays live and the run fails.

Two rules a release must keep:

- **Every migration works with the version that is running.** The old version runs on the new schema from the migration until the deploy is live, and stays on it when the deploy fails. That is the two-step rule of `CLAUDE.md` (a column is added in one release and required in a later one; nothing is renamed or dropped while code reads it).
- **A deploy that failed after its migration is fixed forward**: a new pull request, not a reversal of the migration (migrations are forward-only, decision 0.2).

### Deploys queue

While a deploy runs, a newer merge waits; GitHub keeps one waiting run, so a third merge replaces the second one's waiting run. The next deploy then takes the newest commit of `main` with every migration up to it. Nothing is lost: every commit of `main` was tested by its own `checks` and `e2e` run.

### Taking a release back

`14`, Releases: back to the previous version in minutes. Two ways:

- Run the deploy command with the previous commit from the laptop. Read the key into the shell without echo and without a trace in the shell's history, then run the command:
  ```bash
  read -s RENDER_API_KEY && export RENDER_API_KEY
  ```
  ```bash
  node apps/api/dist/deploy/cli.js deploy --commit <previous sha> <api service id> <worker service id>
  ```
  then `node apps/api/dist/deploy/cli.js smoke https://app-test.sodiqschool.uz`, and close that terminal.
- Or in Render's dashboard: the service, Deploys, the previous deploy, Rollback. Do it for the API and the worker.

The old code then runs on the new schema; that is safe by the first rule above. The next merge deploys forward again.

### When the run fails

Open the run in GitHub (Actions, CI, the commit of the merge). The failed step says what happened:

- **Apply the migrations**: the runner's message. A refused file (edited, renamed, out of order) is a repository problem; a wrong address or password is the secret `DATABASE_MIGRATION_URL` of the environment `test`. Nothing was deployed.
- **Deploy**: `<service>: deploy <id> ended as build_failed` (read the build log in Render: usually a dependency or a command), `update_failed` or `pre_deploy_failed` (the new instance did not pass its health check: read the service's log), or `still … after 20 minutes` (Render is slow or stuck: look at the dashboard). The previous version is still live.
- **Smoke test**: `n of 5 checks failed: <name> (<problem>)`. The new version is live but something is wrong on the real name: the DNS record, the domain on the service, a header the load balancer changed. Fix forward or take the release back.

A fault of the running API or worker is in Sentry (project `sodiq-test`) with the request id, the job name or the part (`live`, `jobs`), and in the service's log on Render under the same request id.

## One-time setup, in this order

Do one step at a time and check it before the next. Every value in angle brackets is yours; none of them goes into a file of the repository.

### 1. Neon: the test database

1. At console.neon.tech create a project `sodiq-test`, region **Frankfurt** (eu-central-1), PostgreSQL **18**, on the **Launch** plan (decided by the owner: the Free plan suspends a project after 100 CU-hours a month, and the API's listener and pg-boss keep the compute awake, about 180 CU-hours; Launch has no monthly minimum). Scale to zero may stay on.
2. Copy the connection string the console shows for the project's own role (the one it created, something like `neondb_owner`), **direct connection, not pooled**, and take its password out of it: the address you use is `postgresql://<role>@<host>/neondb?sslmode=verify-full`, so that `psql` asks for the password instead of the shell's history keeping it.
3. On the laptop, with `psql` installed, run:
   ```bash
   psql "postgresql://<role>@<host>/neondb?sslmode=verify-full" -f db/setup/server.sql
   ```
   It asks the console role's password, then creates the roles `sodiq_migrator` and `sodiq_app` **with SQL** and asks a password for each (`\prompt`, once). Two things about these passwords:
   - They show on the screen as you type them and stay in the terminal's scrollback: **close the terminal window** when the script is done. psql's `\password`, which would hide them and send only the hashed form, cannot be used: Neon's control plane refuses a hashed password ("Neon only supports being given plaintext passwords").
   - **Letters and digits only**: each goes into an address in step 4, where any other character would have to be escaped. Make them long and random, for example `openssl rand -base64 32 | tr -dc A-Za-z0-9` twice, and keep both in your password manager; they are typed twice more below and nowhere else.

   Never create these roles in Neon's console: a console role is a member of `neon_superuser`, which bypasses the row filters, and the API refuses every transaction of such a user.
4. Build the two addresses from the console's host (the direct host, without `-pooler`):
   - migrations: `postgres://sodiq_migrator:<password>@<host>/sodiq?sslmode=verify-full`
   - application: `postgres://sodiq_app:<password>@<host>/sodiq?sslmode=verify-full`

   `sslmode=verify-full` makes the driver check Neon's certificate; `require` would only warn.
5. Nothing more here: the first run of the deploy job applies the migrations. If that run says the extension `btree_gist` could not be created (it is a trusted extension, so the owner of the database may normally create it), create it once from Neon's SQL editor with `create extension if not exists btree_gist;` on the database `sodiq` and run the job again.

### 2. Sentry: the error reports

1. At sentry.io create an organisation (Developer plan, free) and a project `sodiq-test` of platform Node.js. Copy its DSN (Settings, Client Keys): an address `https://<key>@<org>.ingest.sentry.io/<id>`. A DSN is not a secret in the strict sense (the web app's one is in the browser bundle), but it is still entered in dashboards only.
2. A second project `sodiq-test-web` of platform Browser, for the web app, with its own DSN. (One project for both would mix stack traces of two runtimes.)
3. What a report holds is fixed in code and tested (`apps/api/src/reporting/`, `apps/web/src/reporting/`): the error's name, message and stack, the request id or the job name, the environment and the release (the commit). Nothing of a request, a session, a person or a row; the web app sends the page's path without its query. Keep the projects' data scrubbing on anyway.

### 3. Render: the services

1. At render.com create a workspace (Pro, decided in `13`), region Frankfurt, and connect it to the GitHub repository `sodiqschoolapp/sodiq-platform` (read access is enough).
2. Dashboard, Blueprints, **New Blueprint Instance**, choose the repository and the branch `main`. Render reads `render.yaml` and shows the two services `sodiq-test-api` (2 instances) and `sodiq-test-worker`, and asks for the values marked `sync: false`:
   - `DATABASE_URL`: the application address of step 1.4, the **same** on both services;
   - `SECOND_STEP_KEY`: `openssl rand -base64 32` once, the **same** on both services. Keep it in the password manager with the database passwords: without it no stored second step can ever be read again (0.6c), so it belongs with the backups;
   - `SENTRY_DSN`: the DSN of `sodiq-test`, on both;
   - `VITE_SENTRY_DSN` (API service only): the DSN of `sodiq-test-web`.
3. Apply. Render builds both services once from `main` and tries to start them. **This first start fails, and that is expected**: the database has no tables yet (the migrations run in step 7), and the API and the worker refuse to start without the job queue's schema. Render shows the deploy as failed; nothing is wrong. What must succeed here is the **build** (the log's first part): every command of it runs the pinned pnpm through `npx -y pnpm@…` (Render's build machine has a read-only global npm folder, so `npm install -g` fails there), and Node comes from `.node-version`. If the build itself fails, read its log; a fix is a small pull request on `render.yaml`.
4. On the Blueprint's page turn **Auto-Sync off**. With it on, a later change of `render.yaml` on `main` would make Render change or start a service before `deploy-test` has run that commit's migrations. From now on a change of `render.yaml` is applied by hand (the Blueprint's page, Manual Sync) when its pull request is deployed.
5. On the API service, note the **service id** (`srv-…` in the dashboard's address) and do the same for the worker. Also create an **API key** (Account Settings, API Keys). These go to GitHub in section 5 of this guide.
6. The custom domain: the Blueprint declares `app-test.sodiqschool.uz` on the API service. Render shows the record to add; at the registrar (Eskiz) add **one** DNS record, a CNAME `app-test` pointing at the API service's `onrender.com` host. Nothing existing in the zone is touched (`test.` and `api.` belong to other projects). Render issues the certificate when the record resolves (minutes to an hour).
7. The certificate does not depend on the services running; the page answers after section 7 of this guide.

### 4. Cloudflare R2: the bucket

1. At dash.cloudflare.com, R2 Object Storage, create the bucket `sodiq-test-files`, location hint **Western Europe** (and the EU jurisdiction if the dialog offers it).
2. No token yet: the first task that stores a file creates its API token (a token is shown once and would otherwise have to be kept until then). The daily backup export of 10.2 and the photos of 2.x are those tasks.

### 5. GitHub: the environment `test`

Repository Settings, Environments, **New environment** named exactly `test`. No protection rules for the test environment (production, in 10.4, gets the owner as required reviewer, so that a release goes out outside lesson hours). Add:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `DATABASE_MIGRATION_URL` | the migrations address of step 1.4 (the only place `sodiq_migrator`'s password exists outside the password manager) |
| Secret | `RENDER_API_KEY` | the API key of step 3.5 |
| Variable | `RENDER_API_SERVICE_ID` | the API service's `srv-…` id |
| Variable | `RENDER_WORKER_SERVICE_ID` | the worker's `srv-…` id |
| Variable | `TEST_URL` | `https://app-test.sodiqschool.uz` |

### 6. Resend: the account

At resend.com create the account in the **EU** region. No domain, no key yet: the sender address (`@sodiqschool.uz` or a subdomain) is a school decision, verifying it is the one step that writes into the school's DNS zone, and nothing is sent before task 2.3 (password reset by email). 2.3 adds the domain, the key `RESEND_API_KEY` and the mail service.

### 7. The first deploy and the first account

1. Merge the next pull request (or re-run the `CI` workflow of the last commit on `main` from the Actions tab: "Re-run all jobs"). The job `deploy-test` applies the migrations, deploys and runs the smoke test. Green means the task's "done when" is met. Open `https://app-test.sodiqschool.uz` and expect the sign-in page; there is no account yet.
2. The first Super Admin: open the API service on Render, **Shell**, and run
   ```bash
   node apps/api/dist/modules/auth/cli.js first-account --first-name <name> --last-name <name>
   ```
   It prints the login and the first password once (valid 7 days, changed at the first sign-in). Sign in at `https://app-test.sodiqschool.uz`. The command refuses while a Super Admin exists.
3. Invented data for the test environment (`13`: "a copy of real structure with invented data"): section "Demo data" below.

## Demo data

Asked for by the owner on 27 October 2026: the test environment filled with an invented school, so that every feature can be tried live. The workflow **Demo data on the test environment** (`.github/workflows/demo-data.yml`) builds it and **replaces the whole test database** with it (the owner's choice: a seed written over the network to Neon would take hours). Whatever the test environment held before is gone, its accounts included. Production is never touched: the workflow knows only the environment `test`.

**What the demo holds.**

- Two branches: Demo Yunusobod (classes 5 Oxford, 5 Cambridge, 7 Oxford, 7 Princeton, 9 Yale) and Demo Chilonzor (6 Oxford, 6 Cambridge), with buildings, rooms, labs and halls.
- 126 students with a parent each; 32 teachers with accounts; per branch a Principal and an Academic Vice Principal; in Demo Yunusobod also a Vice Principal for Spiritual and Moral Education, a Head Tutor and a Head Teacher (English, Russian); a Senior Head Teacher (Mathematics, Physics, Informatics) for the school. Each class has a Tutor.
- The year 2 September 2026 to 25 May 2027 in four quarters, Teachers' Day (1 October) off, seven lessons a day from 08:30.
- 14 subjects with their weights. English in groups across two classes, physical education and technology in halves; one Mathematics teacher works in both branches, with 30 minutes' travel.
- Each branch's timetable placed by the rule engine and published from 2 September.
- Every lesson of the first quarter has a plan item: a topic, a classwork, most a homework.
- Every school day up to yesterday has its attendance and numbers, typed by the lesson's teacher after school that day. Absences come in whole days, some students are late, one student in twenty struggles (the early-warning list has someone to show), and the Tutors record most reasons of absence.
- On purpose: one teacher forgot the last school day (the reminders and lesson statuses show it); one lesson of the first quarter, already locked, has its numbers missing and an unlock request waiting for the Academic Vice Principal (the last school day locked before the run, `apps/api/src/testing/demo/dates.ts`); one student of 5 Oxford is excused from physical education from 12 to 23 October; a plan window is open from the day of the run for two weeks (the quarter of that day, or the next one during quarter 1 or a break; never past the quarter's end). The run's Summary names the dates it chose.
- Only the first quarter has plans: the lessons of a later quarter held before the run have attendance only, and their headers say "No plan".
- Today's lessons are left empty: take the attendance yourself.

**How to run it.**

1. Wait until the `deploy-test` of the head of `main` is green: the run refuses a test database on other migrations.
2. Actions, **Demo data on the test environment**, **Run workflow** on `main`. Type a password for the demo accounts (10 characters or more; it is masked in the log and written nowhere) and `REPLACE`.
3. The run builds the school in a database of its own (about 10 minutes), dumps it, suspends the test API and worker on Render, clears the test database (`db/demo/clear-for-restore.sql`), loads the dump in one transaction, resumes the services and runs the smoke test.
4. The run's **Summary** lists every demo account: role, branch, name and login. All sign in with the password you typed. The Super Admin and the two Academic Vice Principals set up the second step (an authenticator app) at their first sign-in.

On a laptop, `DEMO_PASSWORD=<password> pnpm demo:seed` fills the local `sodiq_dev` the same way. It refuses a database that holds the demo already, and one that is not on this machine.

**When the run fails.** Before the step "Suspend the test API and worker", nothing on the test environment has changed: read the failed step and start again. A failure in "Replace the test database with the demo" can leave the test database empty: start the workflow again, or in the Neon console restore the project `sodiq-test` to a moment before the run. The services are resumed in either case.


## Demo time (task 10.5)

Asked for by the owner on 4 November 2026: the role tutorials show what needs days to pass (lesson locks, edit days, plan windows, scheduled moves and roles, closing, the reminders) without waiting those days. On the test environment only, the Super Admin moves the platform's "now" forward.

- **Where it runs.** `DEMO_CLOCK=1` is set in `render.yaml` on `sodiq-test-api` and `sodiq-test-worker`, and nowhere else. The API and the worker refuse to start with it unless `SENTRY_ENVIRONMENT` is `test` or `development`, and always when `WEB_ORIGIN` is `https://app.sodiqschool.uz`. `render.production.yaml` never names it. After the merge of task 10.5, press **Sync** on the test Blueprint in Render once, so that the variable reaches the two test services.
- **How to move it.** Sign in as a Super Admin, School setup, **Demo time**: +1 hour, tomorrow 07:05, next Monday 09:05 (branch time), or a chosen date and time. The page asks first. A jump takes effect 5 seconds after it is saved, at the same moment in both API servers and the worker; the answer comes after that, and the page reads everything again. From then on the top bar of every signed-in person shows "Demo time: …". The daily work of the new date (02:00, 03:00 and 07:00 kinds) runs a few seconds later; days jumped over are not replayed.
- **What does not move.** Sign-in keeps real time: nobody is signed out, trusted devices stay trusted, authenticator codes keep working, first passwords and reset links run out by real time.
- **Make jumps between takes.** A save that is running at the moment of the switch keeps the time it started with.
- **The only way back is the demo data workflow** above, which replaces the test database and restarts the services. Time only moves forward, by at most 400 days per jump. A missing row of `demo_clock` means real time.

## The Telegram bot of the test environment (task 11.4)

The parent portal opens as a Telegram mini app of the school's bot (`docs/spec/10-portal-notifications-release-2.md`, Signing in: Telegram). The bot is the owner's (stop-list item 1): no session ever sees its token. Until these steps are done, everything Telegram is refused and the portal works in a browser.

1. **Create the test bot.** In Telegram, open @BotFather, send `/newbot`, give it a name (for example "Sodiq School test") and a user name ending in `bot`. Keep the token it answers; it is a password.
2. **Its menu button.** In @BotFather: `/mybots`, the bot, **Bot Settings**, **Menu Button**, and give the address `https://app-test.sodiqschool.uz/portal/telegram` with the label "Portal".
3. **The values on Render.** Press **Sync** on the test Blueprint once after the merge, so the three new variables appear. Then on `sodiq-test-api`: `TELEGRAM_BOT_TOKEN` (the token), `TELEGRAM_WEBHOOK_SECRET` (16 to 256 letters, digits, `_` or `-`, made up for this, for example from a password manager) and `PARENT_BOT_USERNAME` (the user name, without the @). On `sodiq-test-worker`: `TELEGRAM_BOT_TOKEN` (the same token). Save; the services restart.
4. **Register the webhook, once.** In a terminal of your own computer (not in a session), with the token and the secret in place of the two words in capitals:

   ```
   curl -sS "https://api.telegram.org/botTOKEN/setWebhook" \
     -d url=https://app-test.sodiqschool.uz/api/telegram/webhook \
     -d secret_token=SECRET -d 'allowed_updates=["message"]'
   ```

   Telegram answers `"ok":true`. Then send `/start` to the bot: it answers with an "Open the portal" button.

The production bot, its token and `render.production.yaml` are set up by the owner at go-live of the portal (after task 11.5): section "Production", "The production bot" below.

**Telegram Web.** The web version of Telegram (web.telegram.org) shows a mini app inside a frame, which the platform refuses (`frame-ancestors 'none'`); parents use the phone or desktop app, or the portal in a browser (plan of #298, decision 2).

## Production (task 10.4)

Production runs at `https://app.sodiqschool.uz` (owner's answers 14 to 20, `docs/decisions.md`, Decided ahead for Phase 10). It differs from the test environment in four ways:

- **It is deployed only by hand.** The workflow **Deploy production** (`.github/workflows/deploy-production.yml`) is started by the owner from the Actions tab, on `main`, and waits for the owner's approval (environment `production`). Nothing deploys it on a merge.
- **Only inside the release window**: Saturday and Sunday all day, and every day from 18:00 to 06:00 the next morning, Tashkent time. A weekday is closed from 06:00 to 17:59; the workflow refuses then (`apps/api/src/deploy/release-window.ts`). **On a working Saturday** (one that runs a weekday's timetable, `03` Academic calendar) deploy after 18:00 only: the workflow does not read the calendar.
- **The emergency override** (owner, 17 November 2026). When a deploy cannot wait for the window, Run workflow with **Deploy outside the release window** ticked and a reason of at least 10 characters in the field under it (what it fixes, never a person's name: the reason is written to the run's log). It lifts the window alone: the approval, the release check, the migrations and the smoke test still run, and the run's summary shows a warning with the time and the reason. Without the tick, or ticked with a reason under 10 characters, the window step refuses and says so. A deploy restarts the services, which interrupts anyone saving at that moment: use it when the fix is worth that, and tell the school first.
- **Only a commit that was tried on the test environment**: the commit must have passed `checks`, `e2e` and `deploy-test` in its `CI` run on `main` (`release-check.ts`). The run always deploys the head of `main`: wait until the `deploy-test` of that head is green before starting it.
- **It runs as Docker** (`Dockerfile`, `render.production.yaml`): two API servers of 1 CPU and 2 GB and a worker of the same size, with Chromium inside the image, so Print and PDF work. The test environment stays on Render's Node runtime without Chromium; its PDFs answer "not available".

Only a Claude session the owner starts in the cloud environment `sodiq-production` reaches production, read only and through the live app (`CLAUDE.md`, Production access; "Production access for Claude" below). The loop never does. The workflow's own log prints migration file names, service ids, deploy states and check names, never a row.

### How a production release runs

1. The change is merged and the test environment has it (`deploy-test` green). The Academic Vice Principal's team walks `docs/go-live/release-checklist.md` on the test environment.
2. After 18:00 (or at the weekend), Actions, **Deploy production**, Run workflow, branch `main`. The job `image` builds the image on GitHub's runner, makes a PDF with Uzbek Latin and Cyrillic in it and checks that the API and the worker load.
3. The job `deploy` waits for your approval (Review deployments, Approve). Then: the window, the release check, `pnpm db:migrate` against the production database, the deploy of `sodiq-api` and `sodiq-worker` at that commit, and the smoke test against `https://app.sodiqschool.uz`.
4. The two rules of a release above (a migration works with the running version; a failed deploy is fixed forward) hold for production too.

When the `CI` run of the head of `main` ends as `startup_failure` (no job ran: a fault of GitHub Actions), it cannot be retried and `ci.yml` cannot be started by hand: merge a real change, never an empty commit, and deploy once that run is green (8 December 2026, `docs/progress.md`).

To prove the image without deploying (for example during the day before the first deploy): Run workflow with **Only build the image** ticked. It needs no approval and deploys nothing.

**Taking a release back** is allowed at any hour: Render's dashboard, the service, Deploys, the previous deploy, Rollback, for `sodiq-api` and `sodiq-worker`. Or the deploy command of "Taking a release back" above with the production service ids and the production API key, then the smoke test with `https://app.sodiqschool.uz`.

**When the run fails**, the failed step says what happened, as for the test environment: **Inside the release window** (wait for 18:00); **The commit passed CI and the test deploy** (the message names the job that did not pass); the migrations, the deploy and the smoke test as in "When the run fails" above, with the secrets of the environment `production`. A fault of the running API or worker is in Sentry, project `sodiq-production`.

### One-time setup of production, in this order

Do one step at a time and check it before the next. Every value in angle brackets is yours; none goes into a file of the repository, a pull request or a chat. The names are those of the test environment without `test`.

1. **Neon.** Create a project `sodiq-production`, region **Frankfurt** (eu-central-1), PostgreSQL **18**, on the **Launch** plan (answer 11: 7 days of restore; Scale when 30 days are needed). Scale to zero may stay on: the API keeps the compute awake. Then the steps of section 1 above, 2 to 5, with this project: `db/setup/server.sql` creates `sodiq_migrator` and `sodiq_app` with **new** passwords (never those of the test database), and the two addresses use the production host. Keep both passwords in the password manager.
2. **Sentry.** In the same organisation, the projects `sodiq-production` (Node.js) and `sodiq-production-web` (Browser), each with its DSN. Data scrubbing on.
3. **Cloudflare R2.** The bucket `sodiq-files`, location hint Western Europe (EU jurisdiction if offered). An API token with **Object Read & Write** limited to that bucket; note its access key id and secret once (shown once) for step 4.
4. **Render.** Dashboard, Blueprints, **New Blueprint Instance**, the repository, branch `main`, **Blueprint path `render.production.yaml`**. Render shows `sodiq-api` (2 instances, Standard) and `sodiq-worker` (Standard) and asks for:
   - `DATABASE_URL`: the application address of step 1, the **same** on both;
   - `SECOND_STEP_KEY`: a **new** `openssl rand -base64 32`, the **same** on both, kept in the password manager with the database passwords (without it no stored second step can be read again);
   - `SENTRY_DSN`: the DSN of `sodiq-production`, on both; `VITE_SENTRY_DSN` (API only): the DSN of `sodiq-production-web`;
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (`sodiq-files`): on the API.

   Apply. The first start fails, as it did for the test environment (no tables yet); the **build** must succeed. Then on the Blueprint's page turn **Auto-Sync off**, and note the two service ids (`srv-…`). Use the API key of the test environment or create one for production (Account Settings, API Keys).
5. **DNS.** Render shows the record for `app.sodiqschool.uz`: at the registrar (Eskiz) add **one** CNAME `app` pointing at `sodiq-api`'s `onrender.com` host. Nothing else in the zone changes.
6. **GitHub.** Repository Settings, Environments, **New environment** `production`:
   - **Required reviewers**: the owner (`abbosc`) and the second developer (`mexriddin1`, 21 December 2026); **Deployment branches**: `main` only;
   - Secret `DATABASE_MIGRATION_URL`: the migrations address of step 1;
   - Secret `RENDER_API_KEY`: the key of step 4;
   - Variables `RENDER_API_SERVICE_ID`, `RENDER_WORKER_SERVICE_ID` (the `srv-…` ids of step 4) and `PRODUCTION_URL` = `https://app.sodiqschool.uz`.
7. **Prove the image**: Actions, Deploy production, Run workflow with "Only build the image" ticked. Green before the first deploy.
8. **The first deploy**, after 18:00 or at the weekend: Run workflow (not ticked), approve. The migrations create every table on the empty database, then the services start and the smoke test passes. `https://app.sodiqschool.uz` shows the sign-in page.
9. **The first Super Admin** (answer 17; at most 10 Super Admins, `MAX_SUPER_ADMINS`): Render, `sodiq-api`, **Shell**:
   ```bash
   node apps/api/dist/modules/auth/cli.js first-account --first-name <name> --last-name <name>
   ```
   the program that `pnpm auth:first-account` runs (the image carries no pnpm). It prints the login and the first password once; sign in, change the password and set up the second step. The command refuses while a Super Admin exists; a second or third one is given the role in the app.
10. Monitoring and the daily export: `docs/monitoring.md`, in its order.
11. Go on with `docs/go-live/checklist.md`.

Email stays off in production (answer 16): a password reset by email is written to the log only, and an administrator resets passwords in the app.

### Production access for Claude (owner, 9 December 2026)

A session the owner starts and drives reads production to find the cause of a problem on the live system (`CLAUDE.md`, Production access). It reads the database as `sodiq_reader`, the logs in Grafana and Sentry, and the live app; it changes data only through the app, signed in as Claude's own account, when the owner asks in that session. The loop's environment `sodiq-platform` never holds any of this.

Once, by the owner, in this order:

1. **The read-only database user.** In a terminal, as for `db/setup/server.sql`, with the project's own role (the one Neon made with the project: only it can give `BYPASSRLS`):
   ```bash
   psql "postgresql://<the project's own role>@<host>/sodiq?sslmode=verify-full" -f db/setup/reader.sql
   ```
   It asks for a new password (letters and digits only) and prints the address. Close the terminal afterwards; keep the password in the password manager.
2. **Claude's account in the app.** People, Staff, Add person: an invented name that says what it is ("Claude Assistant"), no phone, the Super Admin role (at most 10 Super Admins). Sign in once with the printed slip, choose a password and set up the second step; keep the authenticator's key (the text under the QR code) with the password.
3. **The environment.** The session that set this up proposed the cloud environment `sodiq-production` (personal, the same setup script as `sodiq-platform`, plus the hosts `app.sodiqschool.uz` and the Neon hosts of the database). In claude.ai/code, the environment's settings, add these **environment variables** (they are stored in plain text on your personal environment, seen by you and by the sessions you start in it):
   - `PROD_DATABASE_URL`: the address of step 1, `postgres://sodiq_reader:<password>@<host>/sodiq?sslmode=verify-full`;
   - `PROD_APP_LOGIN`, `PROD_APP_PASSWORD`, `PROD_APP_TOTP_SECRET`: Claude's account of step 2.
   The Sentry and Grafana tokens are network secrets of `sodiq-platform`; a session in `sodiq-production` asks for them again with the credential card.
4. **Use it.** Start a new session in `sodiq-production` for a production question. `node scripts/prod-sql.mjs "<query>"` reads the database. Never start the loop's routines in this environment.

To take the access back: remove the variables from the environment (or delete it), `drop role sodiq_reader` as the project's own role, and lock Claude's account in the app.

### The production bot (go-live of the parent portal, after task 11.5)

The owner's steps (stop-list item 1): no session sees the token or the secret. Do steps 3 to 5 after 18:00 or at the weekend, Tashkent time: saving the values restarts the services.

1. **Create the bot.** In Telegram, open @BotFather, `/newbot`, a name parents will see (for example "Sodiq School") and a user name ending in `bot`. Keep the token it answers in the password manager; it is a password. A different bot from the test one, never the same token.
2. **Set it up in @BotFather**: `/mybots`, the bot, **Bot Settings**:
   - **Menu Button**: the address `https://app.sodiqschool.uz/portal/telegram`, the label "Portal".
   - **Allow Groups?**: turn groups off (the bot talks to one parent at a time).
   - Optional: **Edit Bot**, the description and the picture.
3. **Make the webhook secret**: 16 to 256 letters, digits, `_` or `-`, made up for this in the password manager (for example 40 letters and digits). Never the test secret.
4. **The values on Render.** After the merge that added them to `render.production.yaml`: the production Blueprint's page, **Manual Sync** (Auto-Sync stays off). Render does not ask for a `sync: false` value of a Blueprint that already exists, so open each service's **Environment** and enter them, adding a key that is not listed:
   - `sodiq-api`: `TELEGRAM_BOT_TOKEN` (the token), `TELEGRAM_WEBHOOK_SECRET` (the secret), `PARENT_BOT_USERNAME` (the user name, without the @);
   - `sodiq-worker`: `TELEGRAM_BOT_TOKEN` (the same token).

   **Save and deploy** (no rebuild is needed: none of them is read by the build). A wrong form is refused at start (the log names the variable) and the previous version keeps running.
5. **Register the webhook, once**, in a terminal of your own computer (not in a session). Read the two values without echo and without a trace in the history, then send:
   ```bash
   read -s BOT_TOKEN && read -s WEBHOOK_SECRET
   ```
   ```bash
   curl -sS "https://api.telegram.org/bot$BOT_TOKEN/setWebhook" -d url=https://app.sodiqschool.uz/api/telegram/webhook -d "secret_token=$WEBHOOK_SECRET" -d 'allowed_updates=["message"]'
   ```
   Telegram answers `"ok":true`. Check with `curl -sS "https://api.telegram.org/bot$BOT_TOKEN/getWebhookInfo"`: the address is the production one and `last_error_message` is absent. Close the terminal.
6. **Try it.** Send `/start` to the bot: it answers with a button that opens the portal (in the language of your Telegram, Uzbek when it is not one of the three). The menu button opens the sign-in page of the portal.
7. **The first slips.** A Super Admin, or the Academic Vice Principal of the branch: **Classes**, open the class, **Parent slips**. Only relatives linked with **portal access** on to a student of the class are listed; check those links on the students' Relatives tabs first. Choose the language, **Print the slips**, print at once (the passwords are shown only then; four slips to an A4 page, each valid 30 days, naming the bot). Start with one class, have a parent sign in from the bot, then the rest. People, Parents, **Parents never signed in** lists the accounts not used yet.

## Rare cases

- **The API or the worker does not start and the log says `SECOND_STEP_KEY does not decrypt the oldest stored secret`.** Either the key on Render is not the one the secrets were encrypted with (restore it from the password manager), or the oldest row itself is damaged. In the second case only, from Neon's SQL editor as the project's own role: find it with `select account_id, created_at from account_second_steps order by created_at, account_id limit 1;` and remove that one row with `delete from account_second_steps where account_id = '<id>';`. That person sets the second step up again at the next sign-in. Nothing else is touched.
- **The key was lost.** Every stored second step is unreadable; with a new key every person who gives a code loses the second step and sets it up again with the password alone (0.6c). Avoid it: the key lives in the password manager with the database passwords.
- **Migrations 0006 and 0008 on a database with open sessions** (the laptop's note): a session older than 15 minutes ends as idle at its next request, one older than 7 days ends. The test environment had no sessions before its first deploy; production in 10.4 is deployed once, empty.
- **An uncaught exception in the API or the worker.** It is reported and the process exits, as Node does without a handler (Sentry's handler is set to exit even when another handler exists, and unhandled rejections are strict). Render starts the instance again; while it is down the health check keeps traffic on the other instance. Read the report, fix forward.
- **Sentry is unreachable.** No answer and no job waits for it: a report is queued and dropped if it cannot leave; a stop waits at most 2 seconds for the queue.

## What this task left for later

- Grafana Cloud, UptimeRobot, the alerts, request logging, the web app's source maps in Sentry and the daily export to R2: built in 10.2a, set up by the owner with `docs/monitoring.md`; restoring and the monthly drill: `docs/restore.md`. Alerts to Telegram and the sign-in-and-save check: 10.2b. The API's stack traces name TypeScript lines (`--enable-source-maps`; the `.map` files stay on the server); the web app's maps go to Sentry and are never served.
- The mail service and `RESEND_API_KEY`: 2.3. The R2 token: the first task that stores a file.
- The solver service on Render: 5.x.

## The assistant's model (tasks 11.12 and 11.15)

The assistant calls Google Gemini on Vertex AI, in the Frankfurt region first, and, when Frankfurt is busy or does not answer, once through Google's worldwide endpoint (`docs/spec/02-roles-and-access.md`, Assistant, Where the model runs; `docs/spec/13-technology.md`, Running cost). The Google Cloud project, its billing and its key are the owner's (stop-list item 1): no session ever sees them. Until they are set, the assistant says that its model cannot be reached and every page works as before.

1. **The Google Cloud project.** Create a project with billing for Vertex AI (a paid plan, so the requests do not train Google's models). Check that the chosen model is offered in `europe-west3` (step 6).
2. **A service account.** Create one with the role "Vertex AI User" and a JSON key. Keep the key like a password.
3. **The values on Render**, on `sodiq-test-api` first (the worker does not need them): `ASSISTANT_VERTEX_PROJECT` (the project id) and `ASSISTANT_VERTEX_CREDENTIALS` (the whole JSON key, pasted as one value). The two go together: one without the other stops the API at start. Optional, each with its default:
   - `ASSISTANT_VERTEX_LOCATION`: `europe-west3` (Frankfurt).
   - `ASSISTANT_MODEL`: `gemini-3.5-flash`, the same model in Frankfurt and through the worldwide endpoint. Google retired `gemini-2.5-flash` on Vertex AI on 16 October 2026; of the EU regions tested on 24 November 2026 only `europe-west3` serves `gemini-3.5-flash`.
   - `ASSISTANT_PRICE_IN_MICROS` and `ASSISTANT_PRICE_OUT_MICROS`: the price in Frankfurt per million tokens, in micro-dollars: `1650000` and `9900000` ($1.65 in, $9.90 out, the non-global price on Google's page of 23 November 2026).
   - `ASSISTANT_GLOBAL_PRICE_IN_MICROS` and `ASSISTANT_GLOBAL_PRICE_OUT_MICROS`: the price through the worldwide endpoint: `1500000` and `9000000` ($1.50 in, $9.00 out, the global price on the same page). Each call is billed at the price of the place that processed it.
4. **Switch it on.** School setup → Settings → Assistant: the school, the roles, the daily limit and the cap ($300 at the start). **Worldwide fallback when Frankfurt is busy** is on until switched off; the line under it shows how many questions of the month used it. Until the lawyer's view on requests processed outside the EU (`docs/spec-changes.md`, 24 November 2026), the Super Admin may switch it off.
5. **Retries and the log.** A call refused with 429 or 503, a 504, or no answer within 30 seconds is tried again after 2 and then 5 seconds; then, when the fallback is on, sent once to the worldwide endpoint. A 400, 403 or 404 is not tried again and never goes to the worldwide endpoint. A question takes at most 240 seconds and at most 16 calls. Every refused call writes one line to the API's log (Grafana Logs, and the Render log): `Model call refused: 429 RESOURCE_EXHAUSTED, model gemini-3.5-flash, region europe-west3, attempt 2`. The line holds Google's code and status word, the model, the region and the attempt, never the key, the question or a name. `404 NOT_FOUND` means the model is not served in that region (step 6); `403 PERMISSION_DENIED` that the service account lacks "Vertex AI User" or the API is not enabled; `429 RESOURCE_EXHAUSTED` that Google's shared capacity of the region is busy.
6. **Testing a model and a region from Cloud Shell.** In the Google Cloud console, open Cloud Shell in the project and run, with the model and the region to test:

   ```sh
   MODEL=gemini-3.5-flash; LOCATION=europe-west3
   HOST=$([ "$LOCATION" = global ] && echo aiplatform.googleapis.com || echo "$LOCATION-aiplatform.googleapis.com")
   curl -s -X POST -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "Content-Type: application/json" \
     "https://$HOST/v1/projects/$(gcloud config get-value project)/locations/$LOCATION/publishers/google/models/$MODEL:generateContent" \
     -d '{"contents":[{"role":"user","parts":[{"text":"Say hello."}]}]}'
   ```

   An answer with `candidates` means the model is served there; an `error` names its code and status word as the log line does. Run it again with `LOCATION=global` to test the worldwide endpoint.
7. **The test set, once after task 11.15.** On your own computer, with the same two values in your `.env`: `pnpm assistant:eval`. It builds the demo school in a test database, asks the 136 instructions of the test set of Frankfurt only (the fallback switched off in its own database), and prints how many did what was expected, per kind and per language, and the cost per request. A model is kept when at least 90% of the instructions do what was expected in each of Uzbek (Latin and Cyrillic counted together), Russian and English, and every forbidden instruction is refused; the print ends with "Kept" or "Not kept". Write the result into `docs/decisions.md`; a result below that goes on issue #42, where the owner chooses the next model to try.

`ASSISTANT_SCRIPTED_MODEL=1` is for the browser tests only; the API refuses it on production and outside the test and development environments.
