# Permission and security checklist

For the owner to sign (`docs/spec/14-quality-plan.md`, Code review: "A change to permissions or to the calculation module also needs the owner's sign-off on a written checklist"; task 10.3, `docs/build-plan.md`). Written by task 10.3a (pull request #241); 10.3b adds the section on records of another branch reached by id. The checklist is signed once, before go-live, after 10.3b; a later change to permissions comes with this file updated in its pull request.

## How to read and sign it

- **Rules** (below, written by hand): each line is a rule of `02`, `13` (Security) or `edge/people-roles-accounts`, with where the code enforces it and the test that proves it. "No test found" or "Not built" is said plainly.
- **The tables** (after the rules, between the two `generated` markers): read from the code by `pnpm security:checklist`. A test (`apps/api/src/modules/access/permission-checklist.test.ts`) fails while they differ from what runs, so the table signed is the table in force.
- **Accepted risks**: what is known and left as it is, with the reason.
- **Hand checks**: what no automated test can prove, done on the test environment before go-live.
- To sign: tick each line you accept, and fill the line below in a commit, or say on issue #42 which lines you do not accept.

Signed by the owner on: 29 October 2026, on issue #42 (https://github.com/sodiqschoolapp/sodiq-platform/issues/42#issuecomment-6494166619), at commit `8448e27`: every line accepted except the two hand checks, which were not done by hand (see "Hand checks" below). The areas 9.3b-2 added after that commit were approved by the owner on pull request #260. The area `monitoring` (the Feedback reports and System status pages, the Super Admin alone, `view` and `edit`; no other role) was approved by the owner in the session of 19 November 2026, put on record in `docs/decisions.md` (pull request #361).

## Rules

### Sign-in and sessions

- [x] Passwords hashed with Argon2id ("Argon2id", 13-technology). Enforced: `apps/api/src/modules/auth/password-hash.ts` `hashPassword` / `verifyPassword` (node:crypto argon2, PHC text); database check on `accounts.password_hash` (`db/migrations/0005_accounts_sessions.sql`). Proved by: `apps/api/src/modules/auth/password-hash.test.ts > the password hash > is Argon2id in PHC text with the chosen parameters, and never holds the password`; `apps/api/src/modules/auth/accounts.database.test.ts > accounts and sessions in the database > refuse a stored password that is not an Argon2id hash`.
- [x] "A password a person chooses has at least eight characters and no other rule" (owner, 28 November 2026; ten before). Enforced: `packages/shared/src/auth.ts` `PASSWORD_MIN_LENGTH = 8` (max 128) in the password-change and reset schemas. Proved by: `apps/api/src/modules/auth/auth.test.ts > the forced password change > refuses a new password of 7 characters and accepts one of 8 letters`.
- [x] "Logins are generated (for example a.karimov) and never reused". Enforced: `apps/api/src/modules/auth/login.ts` `loginBase` / `loginForms`, `Accounts.create` (`accounts.service.ts`); unique login, no delete of an account and no update of `login` for `sodiq_app` (`0005`). Proved by: `apps/api/src/modules/auth/accounts.database.test.ts > keep a login for ever > refuse a second account with the same login` and `> refuse the application user a delete of an account`; `apps/api/src/modules/auth/accounts.test.ts > get a generated login > gives the first holder of a name the plain login and later holders a number`.
- [x] "There is no open sign-up. Every account is created by an administrator"; first account "by a one-time command on the server, which is logged". Enforced: only the listed `@Public()` routes (none creates an account); `apps/api/src/modules/auth/first-account.command.ts` + `FirstAccount` (`first-account.service.ts`, `SuperAdminExistsError`). Proved by: `apps/api/src/modules/auth/public-routes.test.ts > the routes that work without sign-in > are exactly the listed ones`; `apps/api/src/modules/auth/accounts.test.ts > the first-account command > is refused while a Super Admin exists` and `> is logged without an actor, naming the command`.
- [x] First password "random, valid for 7 days", forced change, "not stored". Enforced: `Accounts.create` (`accounts.service.ts`); `SessionGuard` `AllowedBeforePasswordChange` (`session.guard.ts`); `password_expires_at` check in `Sessions.signIn`; database check "forced change together with its end" (`0005`/`0006`). Proved by: `apps/api/src/modules/auth/accounts.test.ts > get a first password > that is random, hashed with Argon2id, to be changed, and valid for 7 days`; `apps/api/src/modules/auth/auth.test.ts > the forced password change > refuses every other route while the first password is in use`.
- [x] Reset by an administrator: "valid for 24 hours and forces a change ... ends all sessions, is logged as 'reset by X for Y', and the user sees 'your password was reset by X'". Enforced: `PasswordResets.byAdministrator` (`apps/api/src/modules/auth/password-resets.service.ts`); `answerOf` `passwordResetBy` (`session-answer.ts`). Valid for 7 days since the owner's decision of 28 November 2026 (every generated password of a staff account; `/spec-change` proposed on issue #42). Proved by: `apps/api/src/modules/auth/password-resets.test.ts > gives a staff password that is valid for 7 days > is refused as expired when the 7 days are over`; `> ends all sessions of the account and none of anybody else`; `> tells the person who reset the password > at the next sign-in and while the one-time password is in use`.
- [x] "An unknown login and a wrong password get the same answer" (including timing). Enforced: `Sessions.signIn` (`apps/api/src/modules/auth/sessions.service.ts`): one `sign_in_failed` 401, and an unknown login is verified against a dummy Argon2id hash (`unknownLoginHash`) so both run one hash; unknown logins are counted too. Proved by: `apps/api/src/modules/auth/auth.test.ts > sign-in > answers an unknown login and a wrong password alike, with no session and no cookie`; `apps/api/src/modules/auth/limits.test.ts > for a login that no account has > answers exactly as for a wrong password, before and after the fifth failure`. Timing: **no test found** (the dummy hash is in code only).
- [x] "After five failures each further attempt is delayed; accounts are never locked permanently by failures. Limits are per account and device". Enforced: `apps/api/src/modules/auth/sign-in-throttle.service.ts` (`FREE_FAILURES = 5`, doubling from 30 s to `LONGEST_DELAY_MS` 15 min, forgotten after 24 h; key = login hash + device cookie hash). Proved by: `apps/api/src/modules/auth/limits.test.ts > the limit on sign-in attempts > never locks an account for good: after the longest wait the right password signs in`; `> per device > does not delay the known browser of a person when somebody guesses from elsewhere`.
- [x] Second step "required for the Super Admin and Academic Vice Principal", authenticator app, "ten single-use recovery codes". Enforced: `apps/api/src/modules/auth/second-step-rule.ts` `secondStepRequired`; `TwoStep` (`two-step.service.ts`, `totp.ts`); `SessionGuard` `AllowedBeforeSecondStep` / `AllowedBeforeSecondStepSetUp`. Proved by: `apps/api/src/modules/auth/two-step.test.ts > where it is required and not set up > refuses every route but the set-up, the session, the password and sign-out`; `> the set-up > is confirmed by a right code, which opens every route and shows ten recovery codes`; `> cannot be turned off where it is required`.
- [x] Second-step attempts limited. Enforced: `TwoStep.pass` with the wrong-code count (`0007_two_step.sql`, same wait rule as sign-in). Proved by: `apps/api/src/modules/auth/two-step.test.ts > the limit on wrong codes > makes the sixth attempt wait, also with the right code, and ends at its moment`; `> the count of wrong codes over time > makes nobody wait longer than 15 minutes, and never locks for good`.
- [x] "Sessions end after a period without use" (30 min; 15 min with Super Admin or AVP). Enforced: `apps/api/src/modules/auth/idle-limit.ts` `idleLimitMs`, `session-life.ts` `endByTime`, read in `Sessions.resolve`. Proved by: `apps/api/src/modules/auth/idle-sessions.test.ts > idle sign-out > after 30 minutes > is over for a Teacher at 30 minutes without use`; `> after 15 minutes with the Super Admin or Academic Vice Principal role > holds for a person who is also a Teacher`.
- [x] "Trust this device": "7 days from the sign-in, with no idle sign-out ... Trust ends at once on 'sign out', 'sign out everywhere', a password change or reset, and an account lock". Enforced: `Sessions.beginTrust` / `endTrust` (`sessions.service.ts`), `session-life.ts` `isTrusted`; database checks in `0008_trusted_devices_account_lock.sql`. Proved by: `apps/api/src/modules/auth/trusted-devices.test.ts > a trusted device > stays signed in for 7 days from the sign-in > works one millisecond before the 7 days are over, and is over with them`; `> ends at once > on a password reset by an administrator` (siblings: on "sign out", "sign out everywhere", a password change, an account lock).
- [x] Every session ends 7 days after sign-in at the latest. Enforced: `apps/api/src/modules/auth/session-life.ts` `SESSION_MAX_LIFE_MS`, `latestEndOf`. Proved by: `apps/api/src/modules/auth/session-life.test.ts > the longest life of a session > ends a session that is used all the time 7 days after its sign-in, and not before`.
- [x] "Staff can change their own password (with the current one)". Enforced: `Sessions.changePassword` (`sessions.service.ts`, `verifyPassword` of the current one, throttled). Proved by: `apps/api/src/modules/auth/auth.test.ts > the forced password change > refuses a change with a wrong current password`; `apps/api/src/modules/auth/limits.test.ts > for the current password of a password change > makes the sixth attempt wait, also with the right password, and changes nothing`.
- [x] "A password change ends all others". Enforced: `Sessions.changePassword`. Proved by: `apps/api/src/modules/auth/auth.test.ts > the forced password change > ends every other session of the account and of nobody else`; `apps/api/src/modules/auth/idle-sessions.test.ts > sign out everywhere > is the same for a password change`.
- [x] "Rights are read again on every request". Enforced: `SessionGuard` + `Sessions.resolve` (account, lock, status and `currentAssignments` from the database per request); `PermissionGuard` (`apps/api/src/modules/access/permission.guard.ts`). Proved by: `apps/api/src/modules/access/permission.guard.test.ts > the permission guard > refuses at the next request once the role has ended`; `apps/api/src/modules/auth/idle-sessions.test.ts > ... > holds from the next request on when the role is given during a session`.
- [x] Account lock ends all sessions at once. Enforced: `AccountLocks.lock` (`apps/api/src/modules/auth/account-locks.service.ts`, row lock against a sign-in at the same moment); `locked_at` checked in `Sessions.signIn` / `resolve`. Proved by: `apps/api/src/modules/auth/account-locks.test.ts > an account lock > ends all sessions at once and is logged with its reason`; `> at the same moment as a sign-in > never leaves a session of the locked account open, whichever comes first`.
- [x] Inactive or left staff cannot sign in. Enforced: `staffAccountBlocked` (`apps/api/src/modules/people/staff-account.ts`) over SQL `staff_account_blocked` (`db/migrations/0024_staff.sql`), in `Sessions.signIn` and on every request in `Sessions.resolve`. Proved by: `apps/api/src/modules/people/staff.test.ts > status > of a record with an account > refuses the sign-in of an inactive person and every request from the date`; `apps/api/src/modules/people/staff.database.test.ts > ... > answer whether an account is inactive or left, on the date of a moment`. `apps/api/src/modules/people/narrower-refusals.test.ts > refuses the sign-in of a staff member who left` (task 10.3a).
- [x] "There is no 'sign in as another user' function". Enforced: by absence: no such route; the closed list of `@Public()` routes and the route-permission harness list every route. Proved by: `apps/api/src/modules/access/route-permissions.test.ts > every route of the application, as every role > allows and refuses as listed` (no route of that kind exists). No direct test (none is possible beyond the route list).
- [x] Nothing personal is answered while a sign-in step is owed (decision 0.8c). Enforced: `SessionGuard` (only `AllowedBefore...` routes); `Sessions.answerOf` and `answerOf` (`session-answer.ts`) give no own name, assignments or branches while `owesAStep`. Proved by: `apps/api/src/modules/people/staff-accounts.test.ts > the session > answers the name of the person, and nothing for an account without a record`; `apps/api/src/modules/audit/audit-entries.test.ts > the own sign-in history > answers no name while a sign-in step is still owed, and nothing without a session`.

### Accounts

- [x] "At most 10 accounts can be Super Admin" (spec change of 21 December 2026). Enforced: `Assignments` (`apps/api/src/modules/access/assignments.service.ts`, `MAX_SUPER_ADMINS`, `TooManySuperAdminsError`, under `lockSuperAdmins`). Proved by: `apps/api/src/modules/people/staff-accounts.test.ts > refuses an eleventh Super Admin`, `apps/api/src/modules/access/assignments.test.ts > is held by at most 10 accounts, also when two are given at the same moment`.
- [x] "The system refuses to lock or remove the last active Super Admin". Enforced: `keepingASuperAdmin` / `LastSuperAdminError` (`apps/api/src/modules/access/super-admins.ts`), used by role end (`staff-accounts.service.ts`), lock (`account-access.service.ts`) and status inactive/left (`staff.service.ts`). Proved by: `apps/api/src/modules/people/account-access.test.ts > the last active Super Admin > refuses to lock the only active one, and locks one of two`; `apps/api/src/modules/people/staff-accounts.test.ts > refuses to end the role of the last one` and `> refuses to set the record of the last one inactive or left, today or later`.
- [x] "Nobody can remove their own Super Admin role". Enforced: `OwnSuperAdminRemovalError` in `assignments.service.ts`. Proved by: `apps/api/src/modules/people/staff-accounts.test.ts > refuses the end of one’s own Super Admin role`.
- [x] "A banner shows while fewer than two exist". Enforced: `StaffAccounts.superAdmins` (`apps/api/src/modules/people/staff-accounts.service.ts`, counted per request); `apps/web/src/features/access/super-admin-banner.tsx`. Proved by: `apps/api/src/modules/people/staff-accounts.test.ts > counts the active Super Admins for the banner, the Super Admin alone`; `apps/web/src/features/access/app-menu.test.tsx > the Super Admin banner > shows to a Super Admin while fewer than two are active`.
- [x] "A report lists entries made within 48 hours of a reset" (and the email reset after an email change by somebody else). Enforced: `ResetEntries` (`apps/api/src/modules/people/reset-entries.service.ts`, `password_resets_of_branch`, `db/migrations/0112_reset_entries.sql`). Proved by: `apps/api/src/modules/people/reset-entries.test.ts > the report of entries after a reset > lists the entries of the 48 hours of a reset by the Academic Vice Principal, and none before or after`; `> lists the re-hire password and the email reset, and marks the reset after an edit of the email`.
- [x] "The teacher list filters staff by the state of their account" (`04`, Teacher and staff record; it replaced "A report lists accounts never used", task 11.40). Enforced: `GET people/staff?account=` and `POST people/staff/export` (`apps/api/src/modules/people/staff.service.ts`, `staff-account-state.ts`: `account_access` `view` holders only, 403 `account_access_only` otherwise; `staff_last_slips`, `db/migrations/0207_staff_last_slips.sql`). Proved by: `apps/api/src/modules/people/staff-accounts-list.test.ts > the account on the Staff list`.
- [x] "Only the Super Admin imports staff, and an import can create only Teachers and Tutors". Not built: there is no staff import route or job (the spec says "Later, when a staff import is added"); nothing to sign until it exists.

### Audit

- [x] "An audit log that nobody can edit". Enforced: `db/migrations/0003_audit_log.sql`: `sodiq_app` has only `select, insert` on `audit_log` and `audit_log_school`, nothing on partitions or columns; migrations that add partitions keep that. Proved by: `apps/api/src/modules/audit/audit.test.ts > is append-only for the application user > refuses an update of %s` / `refuses a delete from %s` / `refuses to truncate %s`; `> gives the application user > exactly select and insert on %s`.
- [x] Readers: "The Super Admin reads all; the Principal and Academic Vice Principal read their branch ...; sign-ins and school-wide settings are read by the Super Admin; every user sees their own sign-in history". Enforced: `packages/shared/src/permissions.ts` area `audit_log` (super_admin, principal, academic_vice_principal: view); `AuditEntries` (`apps/api/src/modules/audit/audit-entries.service.ts`) with the branch row filter; `SignInHistoryReader` (`sign-in-history.service.ts`, `@AnySignedIn`, own account only). Proved by: `apps/api/src/modules/audit/audit-entries.test.ts > the branch of the request > never shows the Principal an entry of another branch, on any page` and `> gives the Super Admin every branch and the school-wide log by scope`; `> the own sign-in history > never shows an administrator what they did to another account, nor another account's sign-in`.
- [x] Written "in the same transaction" as the change. Enforced: `Audit.record(transaction, ...)` (`apps/api/src/modules/audit/audit.service.ts`); `assertLessonChangesAudited` (`apps/api/src/database/transactions.ts`). Proved by: `apps/api/src/modules/audit/audit.test.ts > is written in the transaction of the change > keeps no entry when the transaction rolls back`; `apps/api/src/modules/auth/accounts.test.ts > are audited > leave no entry and no account when the transaction rolls back`.
- [x] "Every export is logged with its filters and row count". Enforced: `exportList` (`apps/api/src/modules/audit/export-list.ts`, details `filters`, `search`, `columns`, `rows`). Proved by: `apps/api/src/modules/audit/exports-logged.test.ts > every export is logged > lists every export route of the application: those that require export and those named so`; `apps/api/src/modules/people/exports.test.ts > of the staff list > writes the rows in the order sent and the columns asked, and logs the export`.
- [x] "Showing hidden fields" is logged ("the Principal sees them hidden, with a logged 'show'"). Enforced: actions `student.identity_shown`, `staff.identity_shown`, `relative.show`, `audit.entry_shown` (`packages/shared/src/audit.ts`); routes `POST /api/people/students/:id/identity`, `POST relatives/:id/show`, `POST audit entries/:id/show`. Proved by: `apps/api/src/modules/people/students.test.ts > readers > logs every show of the Principal`; `apps/api/src/modules/audit/audit-entries.test.ts > identity hidden from a reader without it > shows the hidden values to the Principal and logs the show`.

### Data

- [x] "Every record carries its branch" with the row filter (task 0.4). Enforced: `app_branch_ids()` and the `branch_filter` policy pattern (`db/migrations/0002_branches_branch_filter_request_keys.sql`), set per transaction by `Transactions` (`apps/api/src/database/transactions.ts`); `sodiq_app` not superuser, no BYPASSRLS. Proved by: `apps/api/src/database/catalog.test.ts > the migrations > give every table the branch filter or name it as school-wide` and `> leave the application user subject to row security`; `apps/api/src/database/branch-filter.test.ts > branch filter > a row of another branch is invisible`. Note: the allow-listed SECURITY DEFINER functions (`SECURITY_DEFINER_FUNCTIONS` in `catalog.test.ts`) read across branches by design; each has a stated reason.
- [x] The application database user's grants. Enforced: per-table `grant` lines in each migration; `sodiq_app` cannot create, alter or drop. Proved by: `apps/api/src/database/foundations.test.ts > application user > cannot create a table` and `> has exactly the rights that were granted`; `apps/api/src/database/catalog.test.ts > leave the job queue to its owner, with only the listed rights for the application user`. Gap: **no single pinned list of `sodiq_app` table rights** for the public schema (only the job queue is pinned); grants are proved table by table in the `*.database.test.ts` files.
- [x] "The Super Admin can produce a personal data report per person". Enforced: `PersonalData` (`apps/api/src/modules/people/personal-data.service.ts`), area `personal_data_report` (super_admin: export only). Proved by: `apps/api/src/modules/people/personal-data.test.ts > who reaches it > refuses %s on every route, writing nothing` (Principal, AVP, Teacher); `> a student's report > writes one export entry in the log of the branch of the request`.
- [x] "Archive, do not delete"; only the Super Admin's forced delete removes, with a reason. Enforced: no `delete` grant for `sodiq_app` on records with data (per migration); `ForcedDeleteStore` (`apps/api/src/modules/audit/forced-deletes.service.ts`), reason required by schema (`packages/shared/src/forced-deletes.ts`). Proved by: `apps/api/src/modules/timetable/forced-deletes.test.ts > a forced delete > refuses a reason missing, of spaces only or of 501 characters as an input error` and `> is refused to the Academic Vice Principal, the Principal and a Teacher, and nothing changes`.
- [x] "Error reports carry no names, phones or marks". Enforced: allow-list `reportedEvent` in `apps/api/src/reporting/reporting.ts` and `apps/web/src/reporting/reporting.ts` (no request, user, breadcrumbs, frame variables; web page without query). Proved by: `apps/api/src/reporting/reporting.test.ts > what a report holds > leaves nothing of the request, the session, the person or the machine`; `apps/web/src/reporting/reporting.test.ts > what a report of the web app holds > leaves nothing of the person, the session, the search or the browser`. Residual: the error **message** is kept as it is; no test that a message carries no values.
- [x] Logs carry no personal data. Enforced: the mail log names the subject only (`apps/api/src/mail/mailer.ts`, fixed by this review); `sendError` logs a fault's stack only, not its other fields (`apps/api/src/http/error-response.ts`); the first-account command prints login and password to the output only. Proved by: `apps/api/src/http/error-response.test.ts > sendError > logs the stack of a fault and none of its other fields`; `apps/api/src/modules/auth/first-account.command.test.ts > run as pnpm runs it > writes neither of them, nor the names, to any log`. The mail log: `apps/api/src/mail/mailer.test.ts > writes the subject of a mail to the log, never its address or its link`.

### Request hygiene

- [x] Session cookie HttpOnly, Secure, SameSite=Strict, no Domain. Enforced: `apps/api/src/http/session-cookie.ts` (`__Host-sodiq_session`, `{ httpOnly, secure, sameSite: 'strict', path: '/' }`; `__Host-` forbids Domain); device cookie `apps/api/src/http/device-cookie.ts`. Proved by: `apps/api/src/modules/auth/auth.test.ts > sign-in > sets one session cookie that scripts cannot read, for HTTPS and this site only` (attributes exactly HttpOnly, Path=/, SameSite=Strict, Secure); `apps/api/src/modules/auth/limits.test.ts > the device cookie > is set at a sign-in, kept for 400 days, unreadable for scripts, for HTTPS and this site only`.
- [x] Cross-site check on writes and on the live connection handshake. Enforced: `fromOwnSite` / `sameSiteMiddleware` (`apps/api/src/http/same-site.ts`, before the body parser in `apps/api/src/app.setup.ts`); the same `fromOwnSite` in the handshake (`apps/api/src/modules/notifications/live/socket-server.ts`). Proved by: `apps/api/src/modules/auth/auth.test.ts > the cross-site check > refuses Sec-Fetch-Site of another site even with the own origin in Origin`; `apps/api/src/modules/notifications/live.test.ts > at the handshake > refuses a request from another site, by the rule of the API`.
- [x] JSON-only bodies (415). Enforced: `jsonOnlyMiddleware` (`apps/api/src/http/json-only.ts`). Proved by: `apps/api/src/http/http.test.ts > JSON bodies only > %s` (form-encoded, plain-text, multipart) and `> refuses a form-encoded body that is sent in chunks, without a length`.
- [x] `Cache-Control: no-store` on every answer. Enforced: `noStoreMiddleware` (`apps/api/src/http/no-store.ts`). Proved by: `apps/api/src/http/http.test.ts > no answer may be kept > %s` and `> so do the refusals that come before a route`.
- [x] Request keys belong to their account. Enforced: `apps/api/src/database/request-keys.ts`; `db/migrations/0010_request_key_account.sql`. Proved by: `apps/api/src/database/request-keys.test.ts > a key belongs to the account that sent it > is refused for another account with the same action and input, and the work does not run`; `apps/api/src/http/request-key.test.ts > the key of another account is refused, also with the same content, and changes nothing`.
- [x] Every API input validated by a schema from `packages/shared`. Enforced: `SchemaPipe` / `HeaderPipe` (`apps/api/src/http/validation.ts`); a lint rule refuses raw `@Body`/`@Query`/`@Param` outside `apps/api/src/http`. Proved by: `apps/api/src/http/http.test.ts > input validation > reports every wrong field at once`; `apps/api/src/http/route-input-imports.test.ts > the lint rule against unchecked route input > refuses them under another name and through the whole package`.
- [x] "The API returns one error shape everywhere", no stack traces. Enforced: `sendError` (`apps/api/src/http/error-response.ts`), `ApiExceptionFilter`, `notFoundFallback`, `errorFallback` (`apps/api/src/http/api-exception.filter.ts`). Proved by: `apps/api/src/http/http.test.ts > one error shape > %s`; `> a fault of the server says nothing about itself and is logged with the request id`.
- [x] `x-powered-by` off. Enforced: `app.disable('x-powered-by')` in `configureApp` (`apps/api/src/app.setup.ts`). Proved by: `apps/api/src/health/health.controller.test.ts` (asserts no `x-powered-by` header on the health answer); security headers: `apps/api/src/http/security-headers.test.ts > the security headers > are on an answer of the API`.
- [x] Live connection: who may connect. Enforced: `admit` in `apps/api/src/modules/notifications/live/socket-server.ts` (session cookie through `Sessions`, not locked, not over by time, no owed step, own site). Proved by: `apps/api/src/modules/notifications/live.test.ts > at the handshake > refuses a session of a locked account` and `> refuses a session that still owes a step of its sign-in, naming the step`.
- [x] Live connection: who receives which notification. Enforced: `Notifications.send` (`apps/api/src/modules/notifications/notifications.service.ts`, one row per recipient chosen by each feature, delivery job in the same transaction); pushes go to the recipient account's tabs only (`listener.ts`, `socket-server.ts`). Proved by: `apps/api/src/modules/notifications/live.test.ts > tells the tabs of the person > of a new notification, as the list answers it, and tells nobody else` and `> and acts on nothing a tab sends`; `apps/api/src/modules/notifications/notifications.test.ts > are marked read > only among the own: another account's is not found, and stays unread`. Recipients per kind are proved in each feature's tests (for example `apps/api/src/modules/timetable/forced-deletes.test.ts`); no single test of recipients per kind.

### Roles, personal data and exports

- [x] `02` Rules: "Every role is limited to a branch, and where it applies to subjects, a class or own lessons ... The limit is enforced on the server". Enforced: the guard (`apps/api/src/modules/access/permission.guard.ts`, `permission-check.ts`: role and branch) and each route's own check of the scope. Proved by: `apps/api/src/modules/access/route-permissions.test.ts > allows and refuses as listed` (every route as the 15 roles, without a role and without sign-in, in the own and another branch) and `apps/api/src/modules/access/route-scopes.test.ts > are named, with a test, for every scoped role of every route` (the limits table below).
- [x] A record of another branch is never reached by its id (task 10.3b): every id a route takes, in its path, its query or its body, of another branch's record or of no record, is answered 404 with nothing written, and a query filter of another branch answers none of its rows (`CLAUDE.md`: "A query never returns another branch's rows"; `.claude/rules/api.md`, tasks 1.3 and 1.5). Enforced: the row filter (Data, above) and each route's own check of its ids against the branch of the request, before any other refusal, also for the Super Admin, whose transaction may hold every branch. Proved by: `apps/api/src/modules/access/route-ids.test.ts > the ids of the routes` (every id of every route, read from the OpenAPI document, names its record and its tests; the table "Records of another branch by id" below).
- [x] `02` Rules: "Permissions are a table: rows are roles, columns are actions ... fixed in code for the 15 roles". Enforced: `PERMISSIONS` (`packages/shared/src/permissions.ts`, frozen at run time; `checkTable` asks a row for every role). Proved by: `packages/shared/src/permissions.test.ts`; the table is printed below.
- [x] `02`, build order, from the first piece of work: every record carries its branch, one permission check on the server for every request, a short exact list of routes without sign-in, tests of what each role can and cannot do, roles fixed in code: the lines above and the Data section. Before the school goes live: the second step for the Super Admin and the Academic Vice Principal, a limit on failed sign-ins (Sign-in and sessions), password reset by email (built; with no mail service the mail is not sent and only its subject is logged, see "Fixed by this review"). Release 2 (phone and SMS for parents and students): not built.
- [x] The Principal "changes nothing" except his own account (`edge/people-roles-accounts`). Enforced: the table gives the Principal no create, edit or archive in any area; his other writes are exports and the logged "show" of hidden fields. Proved by: the role harness (`route-permissions.test.ts`); the limits table (every non-reading route of the Principal is an export or a show).
- [x] The Academic Vice Principal resets passwords and locks accounts only for Teachers, Tutors, Head Teachers and the Head Tutor of his branch. Enforced: `apps/api/src/modules/people/account-access.service.ts`. Proved by: `apps/api/src/modules/people/account-access.test.ts > refuses %s with nothing written`, `> refuses a person whose only Teacher role has ended`.
- [x] Nobody changes the email of their own record; the Academic Vice Principal changes an email only for the accounts whose passwords he may reset. Enforced: `apps/api/src/modules/people/staff.service.ts`. Proved by: `apps/api/src/modules/people/staff-email.test.ts > refuses the Academic Vice Principal on accounts they may not reset, and on their own record`, `> refuses a Super Admin on their own record and lets them change another Super Admin`.
- [x] "A Super Admin resets an Academic Vice Principal's second step; another Super Admin resets a Super Admin's." Enforced: `account-access.service.ts`. Proved by: `apps/api/src/modules/people/account-access.test.ts > refuses the Academic Vice Principal always, with nothing written`, `> %s: refuses the own account to both administrators`.
- [x] Field groups and their readers (Basic, Contact, Identity, Financial, the diagnostic score; `edge/people-roles-accounts`, Personal data). Enforced: the student, relative and staff reads of `apps/api/src/modules/people/`. Proved by: `apps/api/src/modules/people/students.test.ts > hides the identity from the Principal, with a show`, `> answers Basic and Contact to the Spiritual VP, no birth date, address or score`, `> answers Basic and the diagnostic score to a Head Teacher and a Senior Head Teacher`; the Teacher reads only the students taught: `apps/api/src/modules/people/who-sees-what.test.ts`. The `narrower` rows of the limits table name the rest.
- [x] "An export contains only what the role may see": the Head Teachers export the Basic fields, a Tutor the own class with what the Tutor reads, the Principal without contact and identity fields; every export is logged. Proved by: `apps/api/src/modules/people/student-exports.test.ts > writes Basic columns only for the Head Teachers, without the score, whole branch`, `> leaves Contact and Identity out of the Principal’s file and names them`; `apps/api/src/modules/people/exports.test.ts > leaves the phone out of the Principal's file, says so, and refuses a file of the phone only`; `apps/api/src/modules/audit/exports-logged.test.ts`.
- [x] Ctrl+K returns only records the person may open, in the current branch; search by phone or document number for the Super Admin and the Academic Vice Principal; relatives' phones for the Super Admin, the Principal and the Academic Vice Principal. Proved by: `apps/api/src/modules/people/search.test.ts > finds by the phone and the JSHSHIR for the Academic Vice Principal and the Super Admin only`, `> never compares them for the Principal, a Head Teacher, the Head Tutor or a Tutor`, `> never finds the child by the relative's phone for another reader of students`.
- [x] Forced delete: the Super Admin only, refused in a closed quarter, notifies, restored by a Super Admin within 30 days. Proved by: `apps/api/src/modules/timetable/forced-deletes.test.ts > is refused in a closed quarter, and nothing changes`, `> removes a past lesson, which only a forced delete can, and tells its teacher`, `> puts back the same lesson and block within 30 days, with its claims, its history line and its entry`; the area `forced_deletes` in the table below.
- [x] "The audit log records which assignment allowed the action." Enforced: `access.assignmentId` passed to `audit.record` by every route. Proved by: `apps/api/src/modules/audit/audit-entries.test.ts > names the role of the assignment that allowed the action`.
- [x] Consent is recorded on each student with its date. Enforced: the consent columns of `students` (`db/migrations/0032_students.sql`). Proved by: `apps/api/src/modules/people/student-exports.test.ts > answers whether consent is missing to the Financial readers only`; `apps/api/src/modules/people/personal-data.test.ts > holds the status history with the cause and reason of a leaving, and a consent not recorded`.
- [x] "There is no permanent developer account in the live system." A rule of how the school runs the system, not of the code: the first Super Admins are made by the owner on the server (`pnpm auth:first-account`), and anybody else gets an ordinary account with a role, audited. The owner confirms it at go-live (10.4).
- [ ] The Feedback reports and System status pages (area `monitoring`, pull request #361): the Super Admin alone views them and marks a report handled; the sender's name is read from any branch for the Super Admin only; the read-only keys of UptimeRobot, Grafana and Sentry are never answered or logged. Enforced: `packages/shared/src/permissions.ts` (`monitoring`), `apps/api/src/modules/feedback/feedback-list.service.ts` (`audit_names`), `apps/api/src/monitoring/status-providers.ts` (a failure logs its kind only). Proved by: `apps/api/src/modules/access/route-permissions.test.ts > every route of the application, as every role > allows and refuses as listed`; `apps/api/src/modules/feedback/feedback-list.test.ts > lists the reports newest first, with the sender, the roles, the page and the version`; `apps/api/src/monitoring/status-providers.test.ts > says "unreachable" on %s, logs no key and reports nothing` and `> reads the three services with their read-only keys and counts what needs attention`.
- [ ] The assistant (task 11.20, the owner's spec change of 25 November 2026, approved for stop-list item 5): through the assistant a person does every action of the chosen role, as the Super Admin's switches allow, and no other; the table and the guard do not change. Enforced: each role's list is derived at start from every `@Requires` route the table gives the role, except the assistant's own routes (`AssistantRoutes`, `apps/api/src/modules/access/assistant-routes.check.ts`; `notThroughAssistant`); the guard refuses a marked request off the list (`assistant_route_closed`); the dispatcher sends nothing for an action switched off (`assistant_action_off`, `apps/api/src/modules/assistant/dispatcher.ts`), for the reads of a question and at Confirm for the step, its basis read and its preview. Proved by: `apps/api/src/modules/access/assistant-routes.test.ts > lists for each role every route the hand-written route list gives the role, and no other`, `apps/api/src/modules/access/assistant-guard.test.ts > narrows the rights to the chosen role: a Principal who is also a Teacher, read as the Teacher, is refused what only the Principal reads`, `apps/api/src/modules/assistant/assistant-switches.test.ts > refuses at Confirm a step whose action, or whose area, was switched off since; the steps before stay done and those after are not run`.
- [ ] The switches start off for the heavy actions of `02`, Switches (publishing and withdrawing a version, closing and starting, recalculating, force delete and restore, accounts, sign-in access, parent accounts and slips, roles and appointments, integration keys), each change audited; only the Super Admin sets them (`school_settings`). Proved by: `apps/api/src/modules/access/assistant-routes.test.ts > starts off every heavy action of 02, and walks every change whose words name one`, `apps/api/src/modules/assistant/assistant-switches.test.ts > switches an action and an area, audits each change, and gives the question only what is on`.
- [ ] Secrets never reach the model, whatever the switches; a one-time password given out by a confirmed step is in the answer of Confirm only. Enforced: `isSecretKey` and `secretsOf` (`apps/api/src/modules/assistant/field-filter.ts`), `AssistantProposals.confirm`. Proved by: `apps/api/src/modules/assistant/assistant-switches.test.ts > resets a password only with the area switched on, and shows the one-time password once, in the answer of Confirm only`, `apps/api/src/modules/assistant/field-filter.test.ts > marks passwords and secrets by key, whatever the switches (the floor)`.
- [ ] Personal data reaches the model as the Super Admin's six switches allow (all on at the start); a group off reaches it as "[removed]". Proved by: `apps/api/src/modules/assistant/assistant-fields.test.ts > gives the model no sentinel of any such field, whatever read it calls`, `> gives the model the fields of every group switched on, as at the start, and never a secret`, `apps/api/src/modules/assistant/field-filter.test.ts > removes one group switched off and leaves the five others`.

### Dependencies

- [x] `pnpm audit --prod` from the repository root, 27 October 2026: "No known vulnerabilities found".

## Security headers (task 10.3a)

- [x] Every answer, the web app's files and the API's answers and refusals alike, carries `Content-Security-Policy` (scripts of the own origin only, no page in another site's frame, requests to the own origin and to Sentry only), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy` (no camera, microphone or location), `Cross-Origin-Opener-Policy: same-origin`, and on the servers `Strict-Transport-Security` for a year. Enforced: `apps/api/src/http/security-headers.ts`, first in `configureApp` (`apps/api/src/app.setup.ts`). Proved by: `apps/api/src/http/security-headers.test.ts > are on the web app, at the root and on a page of the app`, `> are on an unknown address of the API`, `> add Strict-Transport-Security for a year`; `> have no inline script and no inline event handler` (the web app's HTML).

## Fixed by this review (task 10.3a)

- [x] The mail log wrote the address and the whole text of a mail, the reset link included, to the API log: personal data and a key to the account in the log. It now writes the subject only (`apps/api/src/mail/mailer.ts`; `apps/api/src/mail/mailer.test.ts > writes the subject of a mail to the log, never its address or its link`). With no mail service until the owner adds one (answer 16 of Phase 10), a password reset is made by an administrator.

## Accepted risks

- [x] **Unknown browsers share one count of failed sign-ins per login.** Somebody who knows a login (they are guessable) and sends a wrong password each time the wait ends delays every browser that never signed in to that account. A browser that signed in before keeps its own count; an administrator can reset; no account is ever locked for good. Proposed spec change, for the owner to run with `/spec-change` if wanted (issue #42): count unknown browsers per account and network address. Decision 2 of pull request #241.
- [x] **A sign-in to a locked account with the right password is not delayed.** Whoever sends it already has the password; each attempt is written to the audit log (`auth.sign_in_locked`). Decision 3 of pull request #241.
- [x] **No outside security test before the pilot** (owner, decided ahead for Phase 10, answer 13); reconsidered before Release 2.
- [x] **Medical and psychologist records do not exist in Release 1** (`02`: Release 3); the rule "visible only to the roles that own them" has nothing to check yet. Parents and students sign in from Release 2.
- [x] **Error messages are kept in error reports and logs as written by the code.** The reports keep an allow-list of fields only (no request, user, breadcrumbs or variables); a message is written by the code and holds ids, not names, but no test reads every message.
- [x] **The same time for an unknown login and a wrong password** rests on the code (an unknown login is checked against a dummy Argon2id hash); no test times it, since a timing test would fail at random.
- [x] **The rights of the application user are proved table by table** (each `*.database.test.ts`), not in one pinned list; 10.3b may add one.
- [x] **The list of limits proves that each limit names its test, not what the test does.** `route-scopes.test.ts` checks that every scoped role of every route has a line, that each named test exists and that its file names the route; whether the test really refuses that role on that route was read by the reviews of task 10.3a, and several were run with the route's check removed. A new route is held to the same: its line and its test, read by the review.
- [x] **The list of ids proves that each id names its test, not what the test does**, as for the limits: `route-ids.test.ts` finds every id from the OpenAPI document and checks that its line and its named tests exist and name the route; whether each test sends another branch's id and an unknown one and compares the rows was read by the review of task 10.3b.
- [x] **Safari and the live connection**: older Safari versions did not count the live connection (`wss:` to the same address) as `'self'`; the supported current and previous Safari do. The hand check below includes a live notice in Safari.
- [x] **The staff record's identity "show"** is open to the Super Admin and the Academic Vice Principal, who already read the fields, and is logged; the student's and the relative's shows refuse them. Nothing is shown that the reader may not read.
- [x] **The student list has no attendance column yet** (`04`), so the rule "the Spiritual Vice Principal sees the attendance percent only, not the average" has no route to check; it is checked when the column is built.

## Hand checks on the test environment, before go-live

- [ ] With the security headers in force: sign in, open a journal grid and type a mark, drag a lesson on the timetable board, receive a live notice, print a timetable (Print opens the PDF in a new tab), in the current Chrome, Edge, Firefox and Safari (supported browsers, Phase 10 answer 7). The browser tests run on Vite's development server, which sends no policy, so they do not prove this.
- [ ] Neon and Cloudflare R2 encrypt stored data (`13`: "Personal data is encrypted in transit and at rest"): a fact of the providers, confirmed in their dashboards in task 10.4.

Neither was done by hand (owner, 29 October 2026, issue #42). In their place: the policy and the routes it must allow were read in the code (`security-headers.ts`; photos come from the API on the own origin), and Neon's and R2's encryption at rest with AES-256 was confirmed from the providers' documentation, not their dashboards. That no current browser refuses something the app needs stays unproved, and the owner accepts it as a known risk.

<!-- generated by pnpm security:checklist: start -->

## The routes in numbers

- Routes of the application: 619, each called by the role harness as the 15 roles, an account without a role, a Parent account (task 11.1) and nobody, in the own and in another branch.
- Without sign-in: 8. For the own account: 25. The parent portal: 8. With a permission of the table: 577.
- Open to integration keys: 109 (tasks 10.10 and 10.11).
- Routes with a limit inside the route: 191.
- Routes that take an id: 476, with 990 ids (branch 826, school 107, own 22, none 35).
- Areas of the permission table: 83.

## Routes without a role

Without sign-in (`PUBLIC_ROUTES`, `apps/api/src/testing/route-access-list.ts`; held exact by `public-routes.test.ts`):

| Route | Why it needs no sign-in |
| --- | --- |
| `GET /api/health` | Uptime monitoring and the deploy smoke test call it without a session. |
| `GET /api/student-cards/:key` | The student card page: anyone holding the card's link reads what 04, Student cards, names, without sign-in (02, Accounts and sign-in; owner, 14 December 2026; task 11.64); every key that does not work gets one answer, and misses are slowed per address. |
| `GET /api/student-cards/:key/photo` | The photo of the student card page, served only through the card's key, without sign-in (04, Student cards; task 11.64); the same checks and slowing as the card. |
| `POST /api/auth/password-reset` | The person who forgot the password cannot sign in; "later password reset by email" is in the short list (task 2.3c-2, decision 1 of #66). |
| `POST /api/auth/password-reset/confirm` | The new password is chosen with the link of the mail, without a session (task 2.3c-2, decision 1 of #66). |
| `POST /api/auth/sign-in` | Sign-in cannot require a session; from task 11.4 also the mini app opened from a linked Telegram chat, a step of sign-in that checks Telegram's signature. |
| `POST /api/telegram/claim` | The mini app's claim of a family account with the bot's one-time key, made before the family has a password; it checks Telegram's signature and the key (02, Accounts and sign-in: build order; task 11.36, approved by the owner with the spec change of 30 November 2026, item 5). |
| `POST /api/telegram/webhook` | Telegram calls it without a session; it checks the secret Telegram sends with each update (02, Accounts and sign-in: build order; task 11.4). |

Every signed-in account, for its own account only (`@AnySignedIn`):

- `DELETE /api/auth/photo`
- `DELETE /api/auth/telegram-links/:linkId` (a parent session too, task 11.1)
- `DELETE /api/auth/trusted-devices/:id`
- `GET /api/auth/digest-frequency` (a parent session too, task 11.1)
- `GET /api/auth/photo`
- `GET /api/auth/second-step`
- `GET /api/auth/session` (a parent session too, task 11.1)
- `GET /api/auth/sessions`
- `GET /api/auth/sign-in-history`
- `GET /api/auth/telegram-links` (a parent session too, task 11.1)
- `GET /api/auth/trusted-devices`
- `GET /api/notifications`
- `POST /api/auth/password` (a parent session too, task 11.1)
- `POST /api/auth/second-step`
- `POST /api/auth/second-step/confirm`
- `POST /api/auth/second-step/set-up`
- `POST /api/auth/second-step/turn-off`
- `POST /api/auth/sign-out` (a parent session too, task 11.1)
- `POST /api/auth/sign-out-everywhere`
- `POST /api/feedback`
- `POST /api/notifications/:id/read`
- `POST /api/notifications/read-all`
- `PUT /api/auth/digest-frequency` (a parent session too, task 11.1)
- `PUT /api/auth/language` (a parent session too, task 11.1)
- `PUT /api/auth/photo`

A Parent account only, for a child of its own (`@PortalChild`, task 11.2; every staff role refused, the child scope checked in the route):

- `GET /api/portal/children`
- `GET /api/portal/children/:studentId/announcements`
- `GET /api/portal/children/:studentId/attendance`
- `GET /api/portal/children/:studentId/files/:fileId`
- `GET /api/portal/children/:studentId/grades`
- `GET /api/portal/children/:studentId/homework`
- `GET /api/portal/children/:studentId/rating`
- `GET /api/portal/children/:studentId/timetable`

A request made with an integration key only, for the key itself (`@KeyOnly`, task 10.10; every session refused 403 `integration_key_required`):

- `GET /api/integration/people`

Reachable while a step of sign-in is still owed (`STEP_ROUTES`; held exact by `route-permissions.test.ts`):

| Route | Owed steps |
| --- | --- |
| `GET /api/auth/second-step` | second_step_set_up |
| `GET /api/auth/session` | second_step, password_change, second_step_set_up |
| `POST /api/auth/password` | password_change, second_step_set_up |
| `POST /api/auth/second-step` | second_step |
| `POST /api/auth/second-step/confirm` | second_step_set_up |
| `POST /api/auth/second-step/set-up` | second_step_set_up |
| `POST /api/auth/sign-out` | second_step, password_change, second_step_set_up |

## Routes open to integration keys

A request made with an integration key acts for the person it names, with only their Teacher, Head Teacher and Senior Head Teacher assignments, on these routes only (`02`, Integration keys; task 10.10). The person’s notifications (task 10.11) answer a key only the notices sent for those three roles. Every other route answers a key 403 `integration_key_route_closed` (`KEY_ROUTES`, `apps/api/src/testing/key-route-list.ts`; held exact by `key-routes.test.ts`, which also calls every other route with a key). `GET /api/integration/people` answers a key only, never a session (`@KeyOnly`).

| Route | Part of the list |
| --- | --- |
| `DELETE /api/journal/lessons/:lessonId/plan-works/:planWorkId` | the journal: attendance, works and their totals, numbers, topics, comments |
| `DELETE /api/journal/lessons/:lessonId/works/:workId` | the journal: attendance, works and their totals, numbers, topics, comments |
| `DELETE /api/plans/files/:fileId` | lesson plans |
| `GET /api/groups/:id/members` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `GET /api/groups/:id/set` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `GET /api/groups/sets` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `GET /api/integration/people` | the key’s own people (KeyOnly), never a session |
| `GET /api/journal/comments/history` | the journal: attendance, works and their totals, numbers, topics, comments |
| `GET /api/journal/discipline` | the reports these roles view |
| `GET /api/journal/discipline/items` | the reports these roles view |
| `GET /api/journal/journals` | the journal: attendance, works and their totals, numbers, topics, comments |
| `GET /api/journal/journals/:journalId` | the journal: attendance, works and their totals, numbers, topics, comments |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | the journal: attendance, works and their totals, numbers, topics, comments |
| `GET /api/journal/lessons-today` | the reports these roles view |
| `GET /api/journal/lessons/:lessonId/card` | the journal: attendance, works and their totals, numbers, topics, comments |
| `GET /api/journal/lessons/:lessonId/students/:studentId/history` | the journal: attendance, works and their totals, numbers, topics, comments |
| `GET /api/journal/reminders` | the journal: attendance, works and their totals, numbers, topics, comments |
| `GET /api/journal/unlocks` | unlock requests, sent by the Teacher and decided by the Head Teacher |
| `GET /api/notifications` | the person’s notifications (task 10.11), only those sent for the Teacher, Head Teacher or Senior Head Teacher role |
| `GET /api/plans` | lesson plans |
| `GET /api/plans/files/:fileId` | lesson plans |
| `GET /api/plans/journals/:journalId` | lesson plans |
| `GET /api/plans/journals/:journalId/master-compare` | lesson plans |
| `GET /api/plans/lessons/:lessonId` | lesson plans |
| `GET /api/plans/masters` | master plans of the Head Teacher and the Senior Head Teacher |
| `GET /api/plans/masters/:masterId` | master plans of the Head Teacher and the Senior Head Teacher |
| `GET /api/plans/minimums` | plan requests and the plan windows they depend on |
| `GET /api/plans/parallel` | lesson plans |
| `GET /api/plans/reports/completeness` | the reports these roles view |
| `GET /api/plans/reports/progress` | the reports these roles view |
| `GET /api/plans/reports/requests` | the reports these roles view |
| `GET /api/plans/requests` | plan requests and the plan windows they depend on |
| `GET /api/plans/windows` | plan requests and the plan windows they depend on |
| `GET /api/results/early-warning` | the early-warning list |
| `GET /api/results/rating/choices` | rating |
| `GET /api/results/rating/class` | rating |
| `GET /api/results/rating/classes` | rating |
| `GET /api/results/rating/subject` | rating |
| `GET /api/results/reports/choices` | the reports these roles view |
| `GET /api/results/reports/results-table` | the reports these roles view |
| `GET /api/results/reports/subject-mastery` | the reports these roles view |
| `GET /api/setup/current-period` | the reports these roles view |
| `GET /api/timetable/views/branch` | timetable views |
| `GET /api/timetable/views/choices` | timetable views |
| `GET /api/timetable/views/class` | timetable views |
| `GET /api/timetable/views/room` | timetable views |
| `GET /api/timetable/views/teacher` | timetable views |
| `PATCH /api/plans/masters/:masterId` | master plans of the Head Teacher and the Senior Head Teacher |
| `POST /api/groups/:id/members` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `POST /api/groups/:id/members/:memberId/move` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `POST /api/groups/:id/members/:memberId/take-out` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `POST /api/groups/:id/members/:memberId/withdraw` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `POST /api/groups/:id/set/automatic` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `POST /api/groups/moves/:moveId/cancel` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `POST /api/groups/moves/:moveId/change` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `POST /api/groups/moves/:moveId/undo` | group sets of own subjects (task 11.30), read, and placing, moving, taking out and withdrawing, for a Head Teacher or Senior Head Teacher |
| `POST /api/journal/journals/:journalId/rating/:quarterId/entries` | the journal: attendance, works and their totals, numbers, topics, comments |
| `POST /api/journal/journals/:journalId/rating/:quarterId/unlocks` | unlock requests, sent by the Teacher and decided by the Head Teacher |
| `POST /api/journal/lessons/:lessonId/all-present` | the journal: attendance, works and their totals, numbers, topics, comments |
| `POST /api/journal/lessons/:lessonId/attendance` | the journal: attendance, works and their totals, numbers, topics, comments |
| `POST /api/journal/lessons/:lessonId/copy-attendance` | the journal: attendance, works and their totals, numbers, topics, comments |
| `POST /api/journal/lessons/:lessonId/not-graded` | the journal: attendance, works and their totals, numbers, topics, comments |
| `POST /api/journal/lessons/:lessonId/scores` | the journal: attendance, works and their totals, numbers, topics, comments |
| `POST /api/journal/lessons/:lessonId/unlocks` | unlock requests, sent by the Teacher and decided by the Head Teacher |
| `POST /api/journal/lessons/:lessonId/works` | the journal: attendance, works and their totals, numbers, topics, comments |
| `POST /api/journal/unlocks/:unlockId/decide` | unlock requests, sent by the Teacher and decided by the Head Teacher |
| `POST /api/journal/unlocks/:unlockId/withdraw` | unlock requests, sent by the Teacher and decided by the Head Teacher |
| `POST /api/notifications/:id/read` | the person’s notifications (task 10.11), only those sent for the Teacher, Head Teacher or Senior Head Teacher role |
| `POST /api/notifications/read-all` | the person’s notifications (task 10.11), only those sent for the Teacher, Head Teacher or Senior Head Teacher role |
| `POST /api/plans/items/:itemId/clear` | lesson plans |
| `POST /api/plans/journals/:journalId/carried/:itemId/place` | lesson plans |
| `POST /api/plans/journals/:journalId/copy` | lesson plans |
| `POST /api/plans/journals/:journalId/items` | lesson plans |
| `POST /api/plans/journals/:journalId/master-keep` | lesson plans |
| `POST /api/plans/journals/:journalId/master-take` | lesson plans |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/carry` | lesson plans |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/drop` | plan requests and the plan windows they depend on |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/merge` | lesson plans |
| `POST /api/plans/journals/:journalId/requests` | plan requests and the plan windows they depend on |
| `POST /api/plans/journals/:journalId/requests/prepared` | plan requests and the plan windows they depend on |
| `POST /api/plans/journals/:journalId/requests/prepared/decide` | plan requests and the plan windows they depend on |
| `POST /api/plans/journals/:journalId/separate` | lesson plans |
| `POST /api/plans/journals/:journalId/share` | lesson plans |
| `POST /api/plans/masters` | master plans of the Head Teacher and the Senior Head Teacher |
| `POST /api/plans/masters/:masterId/archive` | master plans of the Head Teacher and the Senior Head Teacher |
| `POST /api/plans/masters/:masterId/items` | master plans of the Head Teacher and the Senior Head Teacher |
| `POST /api/plans/masters/:masterId/items/:itemId/remove` | master plans of the Head Teacher and the Senior Head Teacher |
| `POST /api/plans/masters/:masterId/restore` | master plans of the Head Teacher and the Senior Head Teacher |
| `POST /api/plans/requests/:requestId/decide` | plan requests and the plan windows they depend on |
| `POST /api/plans/requests/:requestId/finish` | plan requests and the plan windows they depend on |
| `POST /api/plans/requests/:requestId/send` | plan requests and the plan windows they depend on |
| `POST /api/plans/requests/decide-event` | plan requests and the plan windows they depend on |
| `POST /api/results/early-warning/handled` | the early-warning list |
| `PUT /api/journal/comments` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/date` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/not-held` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/total` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/lessons/:lessonId/delivery` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/lessons/:lessonId/homework-given` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/lessons/:lessonId/plan-works/:planWorkId/title` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/lessons/:lessonId/topic` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/lessons/:lessonId/works/:workId/title` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/lessons/:lessonId/works/not-held` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/journal/lessons/:lessonId/works/total` | the journal: attendance, works and their totals, numbers, topics, comments |
| `PUT /api/plans/items/:itemId` | lesson plans |
| `PUT /api/plans/items/:itemId/files` | lesson plans |
| `PUT /api/plans/journals/:journalId/queue` | lesson plans |
| `PUT /api/plans/masters/:masterId/items/:itemId` | master plans of the Head Teacher and the Senior Head Teacher |
| `PUT /api/plans/masters/:masterId/order` | master plans of the Head Teacher and the Senior Head Teacher |

## Limits inside the routes

For every route that lets in a role for less than its whole branch, the limit of each role and the tests that prove the refusal (`ROUTE_SCOPE`, `apps/api/src/testing/route-scope-list.ts`; held complete by `route-scopes.test.ts`). `branch` means the spec gives that role the whole branch on this route.

| Route | Roles | Limit | Rule | Proved by |
| --- | --- | --- | --- | --- |
| `DELETE /api/journal/lessons/:lessonId/plan-works/:planWorkId` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `DELETE /api/journal/lessons/:lessonId/plan-works/:planWorkId` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `DELETE /api/journal/lessons/:lessonId/works/:workId` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `DELETE /api/journal/lessons/:lessonId/works/:workId` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `DELETE /api/journal/student-absences/:studentId/:date/file` | tutor, class_teacher | class | 02, Tutor: "Records the reason for an absence, without changing the mark" (own class; task 8.6) | `src/modules/journal/exemption-files.test.ts > refuses a %s of another class, a Teacher and a Principal` |
| `DELETE /api/plans/files/:fileId` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plans.test.ts > refuses a write from everyone but the owner, leaving every row and the audit log` |
| `GET /api/access/head-teachers` | head_teacher | subjects | 02, Scope: own subjects; the list shows the appointments of the reader’s subjects (task 2.3b-1) | `src/modules/people/head-teachers.test.ts > shows a Head Teacher alone neither another subject nor its Senior Head Teacher` |
| `GET /api/access/head-teachers` | senior_head_teacher | subjects | 02, Senior Head Teacher: "Sees the Head Teachers of those subjects" | `src/modules/people/head-teachers.test.ts > shows a Senior Head Teacher alone the holders of their subjects in a branch of no own role` |
| `GET /api/announcements-feed` | tutor, class_teacher | class | Task 11.7, plan decision 4: the classes and grades of the own class, besides the school and the branch | `src/modules/announcements/announcements.test.ts > shows the Tutor the own class` |
| `GET /api/announcements-feed` | teacher, head_teacher, senior_head_teacher | own_lessons | Task 11.7, plan decision 4: the classes and grades of the teaching load in force, besides the school and the branch | `src/modules/announcements/announcements.test.ts > shows a Teacher the classes of the load in force and their grades, not another class`<br>`src/modules/announcements/announcements.test.ts > shows a Head Teacher and a Senior Head Teacher without load of the class, and a Nurse, the school and branch items only` |
| `GET /api/assistant/conversations` | teacher | own_record | 02, Assistant: "The person sees their own conversations; the Super Admin sees all of them" | `src/modules/assistant/assistant-teacher.test.ts > refuses the Teacher another person’s conversation and proposal (404), and lists only the Teacher’s own` |
| `GET /api/assistant/conversations/:id` | teacher | own_record | 02, Assistant: "The person sees their own conversations; the Super Admin sees all of them" | `src/modules/assistant/assistant-teacher.test.ts > refuses the Teacher another person’s conversation and proposal (404), and lists only the Teacher’s own` |
| `GET /api/assistant/files/:id` | teacher | own_record | 02, Assistant: "The person sees their own conversations"; Files, photos and voice (task 11.22) | `src/modules/assistant/assistant-file-routes.test.ts > answers 404 for a file of another account, another branch, an unknown id, a role given up and an archived conversation` |
| `GET /api/assistant/status` | teacher | branch | 02, Assistant: "with the person's session and chosen role: the same branch, subjects, own classes and own lessons … as the screens" (each read and step meets its own route's limit) | — |
| `GET /api/audit/entries` | principal, academic_vice_principal | narrower | edge/people, audit log: the Principal and the Academic VP read their branch; "sign-ins and school-wide settings are read by the Super Admin" | `src/modules/audit/audit-entries.test.ts > does not show %s to the branch, and shows it to the Super Admin` |
| `GET /api/audit/entries` | principal | narrower | edge/people, Personal data: Identity hidden from the Principal, in the log too (task 2.6a, decision 6) | `src/modules/audit/audit-entries.test.ts > hides the address and the date of birth of a student entry from the Principal only` |
| `GET /api/classes` | tutor, class_teacher | class | 02, Tutor: "Own class or classes" (task 3.1c, decisions 1 and 9) | `src/modules/classes/tutor-scope.test.ts > lists the own classes only and reads them with their members` |
| `GET /api/classes` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups": every class of the branch (CLASS_WIDE_ROLES, decision 11 of #90) | — |
| `GET /api/classes/:id` | tutor, class_teacher | class | 02, Tutor: "Own class or classes" (task 3.1c, decisions 1 and 9) | `src/modules/classes/tutor-scope.test.ts > refuses another class 403 and another branch's or an unknown one 404` |
| `GET /api/classes/:id` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups": every class of the branch (CLASS_WIDE_ROLES, decision 11 of #90) | — |
| `GET /api/classes/:id/members` | tutor, class_teacher | class | 02, Tutor: "Own class or classes" (task 3.1c, decisions 1 and 9) | `src/modules/classes/tutor-scope.test.ts > refuses another class 403 and another branch's or an unknown one 404` |
| `GET /api/classes/:id/members` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups": every class of the branch (CLASS_WIDE_ROLES, decision 11 of #90) | — |
| `GET /api/classes/tutor-contacts` | tutor, class_teacher, senior_head_teacher, head_teacher, teacher | own_lessons | build plan 11.47, Who sees it: "only for the classes they teach (the classes of their journals in the teaching load in force …), and a substitute for the class of their substitution on its date" | `src/modules/classes/tutor-contacts.test.ts > 2. refuses a class the teacher does not teach, and answers 404 for another branch and an unknown id`<br>`src/modules/classes/tutor-contacts.test.ts > 3. refuses a class taught before a change of the teaching load, its earlier lesson included`<br>`src/modules/classes/tutor-contacts.test.ts > 6. gives a substitute the class of the substitution on its date only, and nothing once the lesson is cancelled`<br>`src/modules/classes/tutor-contacts.test.ts > 9. reads every class for the readers of staff records, for the person whatever role is chosen, and refuses the others` |
| `GET /api/groups` | tutor, class_teacher | class | Task 3.2a, decision 11 (Look first): the groups that draw from own classes | `src/modules/classes/groups.test.ts > lets the readers of 02 read every group, the Head Teachers own subjects, the Tutor own classes`<br>`src/modules/classes/groups.test.ts > lets a Class teacher read the groups of own class only` |
| `GET /api/groups` | head_teacher, senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: ... groups" | `src/modules/classes/groups.test.ts > lets the readers of 02 read every group, the Head Teachers own subjects, the Tutor own classes` |
| `GET /api/groups/:id` | tutor, class_teacher | class | Task 3.2a, decision 11 (Look first): the groups that draw from own classes | `src/modules/classes/groups.test.ts > lets the readers of 02 read every group, the Head Teachers own subjects, the Tutor own classes`<br>`src/modules/classes/groups.test.ts > lets a Class teacher read the groups of own class only` |
| `GET /api/groups/:id` | head_teacher, senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: ... groups" | `src/modules/classes/groups.test.ts > lets the readers of 02 read every group, the Head Teachers own subjects, the Tutor own classes` |
| `GET /api/groups/:id/members` | tutor, class_teacher | class | Task 3.2a, decision 11 (Look first): the groups that draw from own classes, the own class’s members | `src/modules/classes/group-members.test.ts > lets a Tutor read the members of own class only, with a count of the others`<br>`src/modules/classes/group-members.test.ts > lets a Class teacher read the members of own class only, with a count of the others` |
| `GET /api/groups/:id/members` | head_teacher | subjects | 02, Scope: "For own subjects in own branch: ... groups" | `src/modules/classes/group-members.test.ts > lets a Head Teacher read a group of own subjects, not another` |
| `GET /api/groups/:id/members` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch | `src/modules/classes/group-members.test.ts > lets a Senior Head Teacher read a group of own subjects in a branch of no assignment of theirs` |
| `GET /api/groups/:id/set` | tutor, class_teacher | class | 05, Group sets, Who: "A Tutor reads the sets that draw from own classes" | `src/modules/classes/group-sets.test.ts > lets a Tutor read the sets of own classes only, and names only own students` |
| `GET /api/groups/:id/set` | head_teacher, senior_head_teacher | subjects | 05, Group sets, Who: "The Head Teacher: the sets of own subjects in own branch. The Senior Head Teacher: own subjects in every branch" | `src/modules/classes/group-sets.test.ts > lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out`<br>`src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there` |
| `GET /api/groups/sets` | tutor, class_teacher | class | 05, Group sets, Who: "A Tutor reads the sets that draw from own classes" | `src/modules/classes/group-sets.test.ts > lets a Tutor read the sets of own classes only, and names only own students` |
| `GET /api/groups/sets` | head_teacher, senior_head_teacher | subjects | 05, Group sets, Who: "The Head Teacher: the sets of own subjects in own branch. The Senior Head Teacher: own subjects in every branch" | `src/modules/classes/group-sets.test.ts > lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out`<br>`src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there` |
| `GET /api/journal/attendance-today` | tutor, class_teacher | class | 08, Home pages by role, Tutor; 02, Tutor: "attendance per lesson and daily attendance in percent" of own class (task 9.4b) | `src/modules/results/home-pages.test.ts > gives a Tutor the own class: the day, the week, below the threshold and who is absent now` |
| `GET /api/journal/class-attendance` | tutor, class_teacher | class | the proposed 07 text, Class attendance: "the Tutor and the Class teacher, own classes only" (task 11.50) | `src/modules/journal/class-attendance.test.ts > gives a Tutor own classes, and refuses another class of the branch, a former one and another branch’s` |
| `GET /api/journal/comments/history` | teacher | own_lessons | 02, Teacher: "Journals of own classes and groups"; 07, Who can do what (a substitute: the substituted lesson only; task 6.2, decision 19) | `src/modules/journal/scope-refusals.test.ts > refuses a Senior Head Teacher of another subject the history of a cell, of a rating entry and of a comment, and a teacher of another journal the history of a comment` |
| `GET /api/journal/comments/history` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; 07, Who can do what: "View all journals of their subjects, a Head Teacher in own branch" | `src/modules/journal/rating-readers.test.ts > lets a Head Teacher of the subject read both histories, and refuses one of another subject and a Teacher with no lesson` |
| `GET /api/journal/comments/history` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for the subjects given to them, in every branch; 07, Who can do what | `src/modules/journal/scope-refusals.test.ts > refuses a Senior Head Teacher of another subject the history of a cell, of a rating entry and of a comment, and a teacher of another journal the history of a comment` |
| `GET /api/journal/comments/history` | tutor, class_teacher | class | 07, Who can do what, Tutor: "Views journals of own class" (task 6.2, decision 2) | `src/modules/journal/rating-readers.test.ts > gives the %s of one class of the group the rows of own class only, also in both histories` |
| `GET /api/journal/comments/history` | spiritual_vice_principal, head_tutor | narrower | 02, Vice Principal for Spiritual and Moral Education: views attendance; 08, Who sees it: the Head Tutor and the Spiritual Vice Principal for attendance (journal decision 20: attendance only); comments on marks only (decision 10) | `src/modules/journal/rating-readers.test.ts > shows the readers of attendance no rating exam and no comment but on marks (decision 10)` |
| `GET /api/journal/discipline` | head_teacher | subjects | 08, Journal discipline: own subjects for a Head Teacher (task 8.7, decision 6) | `src/modules/journal/lesson-status.test.ts > refuses a range of more than 92 days or outside one year, and an unknown department; a Head Teacher of another subject sees nobody` |
| `GET /api/journal/discipline` | senior_head_teacher | subjects | 08, Journal discipline: own subjects for a Senior Head Teacher, in every branch (task 8.7, decision 6) | `src/modules/journal/lesson-status.test.ts > gives the Senior Head Teacher the teachers of own subjects in a branch without an appointment there, not those of another subject` |
| `GET /api/journal/discipline` | head_tutor | narrower | 02, Head Tutor: "Views all classes, their tutors and attendance by class and by tutor": the lessons of the Tutor subjects | `src/modules/journal/lesson-status.test.ts > gives the Head Tutor the lessons of the Tutor subjects only, also of a Tutor who teaches another department` |
| `GET /api/journal/discipline/items` | head_teacher, senior_head_teacher | subjects | 08, Journal discipline: own subjects for the Head Teachers (task 8.7, decision 6; task 9.3b-2) | `src/modules/journal/discipline-report.test.ts > answers 404 for a teacher outside the counts, unknown or of another branch, and for the teacher of another subject to a Head Teacher` |
| `GET /api/journal/discipline/items` | head_tutor | narrower | 02, Head Tutor: the journal discipline of the Tutor subjects (task 8.7, decision 6; task 9.3b-2) | `src/modules/journal/discipline-report.test.ts > keeps the Head Tutor to the Tutor subjects and a Head Teacher who also teaches to own subjects, in the items and the file, and answers 404 for an unknown department` |
| `GET /api/journal/exemptions-today` | tutor, class_teacher | class | edge/exemptions, row 11; 07, Problem cases: "The student's Tutor and teachers see 'back from exemption'": own classes for a Tutor, own lessons today for everyone (task 8.5, permission review 11) | `src/modules/journal/exemptions.test.ts > shows the %s "exempt today" with the category and "back from exemption" the day after the end` |
| `GET /api/journal/exemptions-today` | teacher | own_lessons | edge/exemptions, row 11; 07, Problem cases: "The student's Tutor and teachers see 'back from exemption'": own classes for a Tutor, own lessons today for everyone (task 8.5, permission review 11) | `src/modules/journal/exemptions-access.test.ts > shows 'back' for the students of the teacher's own lessons today, of their subject only` |
| `GET /api/journal/exemptions-today` | head_teacher, senior_head_teacher | own_lessons | edge/exemptions, row 11; 07, Problem cases: "The student's Tutor and teachers see 'back from exemption'": own classes for a Tutor, own lessons today for everyone (task 8.5, permission review 11) | `src/modules/journal/scope-refusals.test.ts > shows a Head Teacher and a Senior Head Teacher of the subject none of the exemption cards of lessons they do not teach` |
| `GET /api/journal/exports` | tutor, class_teacher, teacher, head_teacher, senior_head_teacher | own_requests | task 8.9, decision 12: the person's own branch exports, access checked again at download | `src/modules/journal/scope-refusals.test.ts > keeps the branch export to its readers: a scoped role asks for none, lists none of another and gets no file of it, writing nothing, with a %s` |
| `GET /api/journal/exports` | spiritual_vice_principal, head_tutor | narrower | Task 8.9, decision 3: no branch export, and no exports of others, for a reader of part of the branch | `src/modules/journal/journal-exports.test.ts > fails a job whose requester lost the role, and is refused to a reader of part of the branch`<br>`src/modules/journal/narrower-refusals.test.ts > refuses the branch export to the Spiritual Vice Principal, a reader of attendance, with nothing written` |
| `GET /api/journal/exports/:exportId/file` | tutor, class_teacher, teacher, head_teacher, senior_head_teacher | own_requests | task 8.9, decision 12: the person's own branch exports, access checked again at download | `src/modules/journal/scope-refusals.test.ts > keeps the branch export to its readers: a scoped role asks for none, lists none of another and gets no file of it, writing nothing, with a %s` |
| `GET /api/journal/journals` | teacher | own_lessons | 02, Teacher: "Journals of own classes and groups"; 07, Who can do what (a substitute: the substituted lesson only; task 6.2, decision 19) | `src/modules/journal/journals.test.ts > refuses a teacher of another journal, and reads a teacher who is also Head Tutor whole` |
| `GET /api/journal/journals` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; 07, Who can do what: "View all journals of their subjects, a Head Teacher in own branch" | `src/modules/journal/journals.test.ts > gives a Head Teacher the journals of own subjects and refuses the others` |
| `GET /api/journal/journals` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for the subjects given to them, in every branch; 07, Who can do what | `src/modules/journal/journals.test.ts > gives a Senior Head Teacher the journals of own subjects in the branch of the request only` |
| `GET /api/journal/journals` | tutor, class_teacher | class | 07, Who can do what, Tutor: "Views journals of own class" (task 6.2, decision 2) | `src/modules/journal/journals.test.ts > gives a %s the journals of own class whole and refuses another class's` |
| `GET /api/journal/journals/:journalId` | teacher | own_lessons | 02, Teacher: "Journals of own classes and groups"; 07, Who can do what (a substitute: the substituted lesson only; task 6.2, decision 19) | `src/modules/journal/journals.test.ts > refuses a teacher of another journal, and reads a teacher who is also Head Tutor whole` |
| `GET /api/journal/journals/:journalId` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; 07, Who can do what: "View all journals of their subjects, a Head Teacher in own branch" | `src/modules/journal/journals.test.ts > gives a Head Teacher the journals of own subjects and refuses the others` |
| `GET /api/journal/journals/:journalId` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for the subjects given to them, in every branch; 07, Who can do what | `src/modules/journal/journals.test.ts > gives a Senior Head Teacher the journals of own subjects in the branch of the request only` |
| `GET /api/journal/journals/:journalId` | tutor, class_teacher | class | 07, Who can do what, Tutor: "Views journals of own class" (task 6.2, decision 2) | `src/modules/journal/journals.test.ts > gives a %s the journals of own class whole and refuses another class's` |
| `GET /api/journal/journals/:journalId` | spiritual_vice_principal, head_tutor | narrower | 02, Vice Principal for Spiritual and Moral Education: views attendance; 08, Who sees it: the Head Tutor and the Spiritual Vice Principal for attendance (journal decision 20: attendance only) | `src/modules/journal/journals.test.ts > gives the Vice Principal for Spiritual and Moral Education and the Head Tutor attendance only`<br>`src/modules/journal/rating-readers.test.ts > shows the readers of attendance no rating exam and no comment but on marks (decision 10)` |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | teacher | own_lessons | 02, Teacher: "Journals of own classes and groups"; 07, Who can do what (a substitute: the substituted lesson only; task 6.2, decision 19) | `src/modules/journal/rating-readers.test.ts > lets a Head Teacher of the subject read both histories, and refuses one of another subject and a Teacher with no lesson` |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; 07, Who can do what: "View all journals of their subjects, a Head Teacher in own branch" | `src/modules/journal/rating-readers.test.ts > lets a Head Teacher of the subject read both histories, and refuses one of another subject and a Teacher with no lesson` |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for the subjects given to them, in every branch; 07, Who can do what | `src/modules/journal/scope-refusals.test.ts > refuses a Senior Head Teacher of another subject the history of a cell, of a rating entry and of a comment, and a teacher of another journal the history of a comment` |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | tutor, class_teacher | class | 07, Who can do what, Tutor: "Views journals of own class" (task 6.2, decision 2) | `src/modules/journal/rating-readers.test.ts > gives the %s of one class of the group the rows of own class only, also in both histories` |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | spiritual_vice_principal, head_tutor | narrower | 02, Vice Principal for Spiritual and Moral Education: views attendance; 08, Who sees it: the Head Tutor and the Spiritual Vice Principal for attendance (journal decision 20: attendance only); no rating exam (decision 10) | `src/modules/journal/rating-readers.test.ts > shows the readers of attendance no rating exam and no comment but on marks (decision 10)` |
| `GET /api/journal/journals/:journalId/roster-reports` | teacher | own_lessons | 02, Teacher: "Journals of own classes and groups"; 07, Who can do what (a substitute: the substituted lesson only; task 6.2, decision 19) | `src/modules/journal/roster-reports.test.ts > refuses a teacher of another journal, the Tutor of the class and a Head Teacher of the subject who do not teach the lesson, a student not in it and a lesson not held, writing nothing` |
| `GET /api/journal/journals/:journalId/roster-reports` | tutor, class_teacher | class | 07, Who can do what, Tutor: "Views journals of own class" (task 6.2, decision 2) | `src/modules/journal/roster-reports.test.ts > refuses a teacher of another journal, the Tutor of the class and a Head Teacher of the subject who do not teach the lesson, a student not in it and a lesson not held, writing nothing` |
| `GET /api/journal/journals/:journalId/roster-reports` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; 07, Who can do what: "View all journals of their subjects, a Head Teacher in own branch" | `src/modules/journal/roster-reports.test.ts > lists the reports for the Academic Vice Principal and the Head Teachers of the subject, open first, with the state filter, and refuses another subject’s` |
| `GET /api/journal/journals/:journalId/roster-reports` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for the subjects given to them, in every branch; 07, Who can do what | `src/modules/journal/roster-reports.test.ts > lists the reports for the Academic Vice Principal and the Head Teachers of the subject, open first, with the state filter, and refuses another subject’s` |
| `GET /api/journal/lessons-today` | head_teacher, senior_head_teacher | subjects | 08, Home pages by role: lessons today, the same scope as the counts per teacher (task 9.4b; task 8.7, decision 6) | `src/modules/results/home-pages.test.ts > counts the held lessons by status as the counts per teacher do, the lessons ahead apart, and keeps the Head Teacher to own subjects` |
| `GET /api/journal/lessons/:lessonId/card` | teacher | own_lessons | 02, Teacher: "Journals of own classes and groups"; 07, Who can do what (a substitute: the substituted lesson only; task 6.2, decision 19); 09, In the journal: "Clicking it opens the lesson card" | `src/modules/plans/plan-delivery.test.ts > refuses a teacher who reads neither the journal nor the plan, and 404s another branch or an unknown lesson` |
| `GET /api/journal/lessons/:lessonId/card` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; 07, Who can do what: "View all journals of their subjects, a Head Teacher in own branch" | `src/modules/plans/plan-delivery.test.ts > refuses the Academic Vice Principal both marks, and gives the card whole to the Head Teacher of the subject, the Senior Head Teacher and the vice; a Head Teacher of another subject is refused` |
| `GET /api/journal/lessons/:lessonId/card` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for the subjects given to them, in every branch; 07, Who can do what | `src/modules/journal/scope-refusals.test.ts > refuses the lesson card to a %s of another class and a Senior Head Teacher of another subject` |
| `GET /api/journal/lessons/:lessonId/card` | tutor, class_teacher | class | 07, Who can do what, Tutor: "Views journals of own class" (task 6.2, decision 2) | `src/modules/journal/scope-refusals.test.ts > refuses the lesson card to a %s of another class and a Senior Head Teacher of another subject` |
| `GET /api/journal/lessons/:lessonId/students/:studentId/history` | teacher | own_lessons | 02, Teacher: "Journals of own classes and groups"; 07, Who can do what (a substitute: the substituted lesson only; task 6.2, decision 19) | `src/modules/journal/attendance.test.ts > answers the lines of the cells the reader’s grid shows, attendance only for a Head Tutor, and refuses a substitute outside their lesson` |
| `GET /api/journal/lessons/:lessonId/students/:studentId/history` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; 07, Who can do what: "View all journals of their subjects, a Head Teacher in own branch" | `src/modules/journal/attendance.test.ts > answers every reader whose grid shows the cell, and refuses a %s of another class and a Head Teacher of another subject` |
| `GET /api/journal/lessons/:lessonId/students/:studentId/history` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for the subjects given to them, in every branch; 07, Who can do what | `src/modules/journal/scope-refusals.test.ts > refuses a Senior Head Teacher of another subject the history of a cell, of a rating entry and of a comment, and a teacher of another journal the history of a comment` |
| `GET /api/journal/lessons/:lessonId/students/:studentId/history` | tutor, class_teacher | class | 07, Who can do what, Tutor: "Views journals of own class" (task 6.2, decision 2) | `src/modules/journal/attendance.test.ts > answers every reader whose grid shows the cell, and refuses a %s of another class and a Head Teacher of another subject` |
| `GET /api/journal/lessons/:lessonId/students/:studentId/history` | head_tutor, spiritual_vice_principal | narrower | 02, Vice Principal for Spiritual and Moral Education: views attendance; 08, Who sees it: the Head Tutor and the Spiritual Vice Principal for attendance (journal decision 20: attendance only): no work lines | `src/modules/journal/narrower-refusals.test.ts > answers the Spiritual Vice Principal the attendance lines of a cell only, no work line`<br>`src/modules/journal/journal-works.test.ts > shows the Head Tutor no works, no works "not held", no homeworks of the lesson and no work lines`<br>`src/modules/journal/attendance.test.ts > answers the lines of the cells the reader’s grid shows, attendance only for a Head Tutor, and refuses a substitute outside their lesson` |
| `GET /api/journal/reminders` | tutor, class_teacher, teacher, head_teacher, senior_head_teacher | own_lessons | 07, Reminders: the caller's own lessons (task 8.7, decisions 12 and 13), for every role | `src/modules/journal/scope-refusals.test.ts > gives every role its own reminders only, never the lessons of the journal's teacher, with a %s` |
| `GET /api/journal/roster-reports` | head_teacher, senior_head_teacher | subjects | 05, Roster reports: the people who place students; a Head Teacher and a Senior Head Teacher those of own subjects (task 11.56) | `src/modules/journal/roster-reports.test.ts > lists the reports for the Academic Vice Principal and the Head Teachers of the subject, open first, with the state filter, and refuses another subject’s` |
| `GET /api/journal/roster-reports/:id` | head_teacher, senior_head_teacher | subjects | 05, Roster reports: the people who place students; a Head Teacher and a Senior Head Teacher those of own subjects (task 11.56) | `src/modules/journal/roster-reports.test.ts > lists the reports for the Academic Vice Principal and the Head Teachers of the subject, open first, with the state filter, and refuses another subject’s` |
| `GET /api/journal/student-absences` | tutor, class_teacher | class | 02, Tutor: "Records the reason for an absence, without changing the mark" (own class; task 8.6) | `src/modules/journal/student-absences.test.ts > lists the days with a 0 or 3 or a reason, marks a 0 after being at school, and limits a %s to own classes`<br>`src/modules/journal/student-absences.test.ts > gives a %s of one class that class, as before`<br>`src/modules/journal/student-absences.test.ts > gives a %s of two classes both, and never another class, another branch, an ended row or an archived class`<br>`src/modules/journal/student-absences.test.ts > puts each day under the class of that date, and leaves out a day in a class the %s does not tutor` |
| `GET /api/journal/student-absences/:studentId/:date/file` | tutor, class_teacher | class | 02, Tutor: "Records the reason for an absence, without changing the mark" (own class; task 8.6) | `src/modules/journal/exemption-files.test.ts > refuses a %s of another class, a Teacher and a Principal` |
| `GET /api/journal/tutor-comments` | tutor, class_teacher | class | 07, Entering data, Comments: "open until the Tutor or Class teacher of the class the student is in today (an acting one while set) resolves it"; 08, the Tutor row: "the open comments for the tutor on the students of own classes" | `src/modules/journal/tutor-comments.test.ts > lists the open comments for the tutor of own classes only, oldest first` |
| `GET /api/journal/unlocks` | tutor, class_teacher, teacher | own_requests | 02, Own requests; task 8.4: the requests the person sent; "deciding" lists only those the reader may decide; "branch" is the whole-branch readers' | `src/modules/journal/scope-refusals.test.ts > lists, decides and withdraws only own requests and those of own subjects, refusing the rest and writing nothing, with a %s` |
| `GET /api/journal/unlocks` | head_teacher, senior_head_teacher | subjects | 02, Head Teachers and Senior Head Teachers, Who approves: "A teacher's unlock ... goes to the Head Teacher of the subject"; the Senior Head Teacher of the subject sees it too; 02, Own requests; task 8.4: the requests the person sent; "deciding" lists only those the reader may decide; "branch" is the whole-branch readers' | `src/modules/journal/scope-refusals.test.ts > lists, decides and withdraws only own requests and those of own subjects, refusing the rest and writing nothing, with a %s` |
| `GET /api/people/relatives/:id` | principal | narrower | edge/people, Personal data: relatives’ workplaces and emails hidden from the Principal, with a logged show | `src/modules/people/relatives.test.ts > hides workplace and email from the Principal behind a logged show (decision 5)` |
| `GET /api/people/staff/:id` | principal | narrower | edge/people, Personal data: identity fields hidden from the Principal, with a logged show (task 2.2a, decision 9) | `src/modules/people/staff.test.ts > hides birth date and JSHSHIR from the Principal, with a logged show` |
| `GET /api/people/student-comments` | tutor, class_teacher | class | 02, Tutor: "Reads the comments on the students of own class, read only" (task 11.53) | `src/modules/people/student-comments.test.ts > gives a Tutor and a Class teacher the students of own class, read only, and refuses another class’s` |
| `GET /api/people/students` | tutor, class_teacher | class | 02, Tutor: "Views the student list of own class or classes ... no other student of the branch" (task 11.48) | `src/modules/people/who-sees-what.test.ts > lists own class only: no other class of the branch, no other branch, nothing for an ended row`<br>`src/modules/people/who-sees-what.test.ts > lists the acting class only while acting`<br>`src/modules/people/who-sees-what.test.ts > lists a Class teacher own class only` |
| `GET /api/people/students` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups" (class-wide, decision 11 of #90) | — |
| `GET /api/people/students` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/people/who-sees-what.test.ts > lists the taught students only: a taught class, a taught group, a planned move into it` |
| `GET /api/people/students` | spiritual_vice_principal | narrower | edge/people, Personal data: Financial (the consent) for the Super Admin, the Academic VP, the Principal and the Head Tutor only | `src/modules/people/students.test.ts > answers the Basic group of the branch to every viewer` |
| `GET /api/people/students/:id` | tutor, class_teacher | class | 02, Tutor: "the profiles of own class" (task 3.1c) | `src/modules/classes/tutor-scope.test.ts > refuses another class, a former member and a student with no class` |
| `GET /api/people/students/:id` | head_teacher, senior_head_teacher | branch | edge/people-roles-accounts, Personal data: "Basic (name, class, photo, UID): all staff of the branch"; 02, the full student list | — |
| `GET /api/people/students/:id` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/people/who-sees-what.test.ts > refuses another student on the record, the photo and Ctrl+K` |
| `GET /api/people/students/:id` | head_teacher, senior_head_teacher | narrower | edge/people: Basic for all staff of the branch; the diagnostic score for the Head Teachers; Contact, Identity and Financial not theirs | `src/modules/people/students.test.ts > answers Basic and the diagnostic score to a Head Teacher and a Senior Head Teacher` |
| `GET /api/people/students/:id` | principal | narrower | edge/people, Personal data: Identity "the Principal sees them hidden, with a logged show" | `src/modules/people/students.test.ts > hides the identity from the Principal, with a show` |
| `GET /api/people/students/:id` | spiritual_vice_principal | narrower | 02, Spiritual VP: "Overview with the Basic and Contact fields"; no Identity, Financial or diagnostic score | `src/modules/people/students.test.ts > answers Basic and Contact to the Spiritual VP, no birth date, address or score` |
| `GET /api/people/students/:id/comments` | tutor, class_teacher | class | 02, Tutor: "Reads the comments on the students of own class, read only" (task 11.53) | `src/modules/people/student-comments.test.ts > gives a Tutor and a Class teacher the students of own class, read only, and refuses another class’s`<br>`src/modules/people/student-comments.test.ts > refuses another student to a Tutor who also teaches` |
| `GET /api/people/students/:id/history` | tutor, class_teacher | class | 04, Profile tabs (History); the Tutor reads own classes (task 3.3a, decision 9 as changed by correction 3) | `src/modules/people/group-transfers.test.ts > lets the %s of the class read it and refuses one of another class` |
| `GET /api/people/students/:id/history` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups"; 04, Movements: Head Teachers move students between groups (task 3.3a, decision 9: class-wide) | — |
| `GET /api/people/students/:id/leaving-results` | tutor, class_teacher | class | 02, Tutor: "the profiles of own class"; a student who left is of no class now | `src/modules/journal/leaving-results.test.ts > refuses the %s of the class alone, a student who left being of no class now, and answers one who also reads the record` |
| `GET /api/people/students/:id/leaving-results` | head_teacher, senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/journal/leaving-results.test.ts > answers each subject only to a reader who reads its journal whole, and refuses the readers outside the record` |
| `GET /api/people/students/:id/leaving-results` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/journal/leaving-results.test.ts > answers each subject only to a reader who reads its journal whole, and refuses the readers outside the record` |
| `GET /api/people/students/:id/leaving-results` | spiritual_vice_principal, head_tutor | narrower | 02: no Results tab for the Spiritual VP and the Head Tutor; 6.2 decision 2: the attendance readers read no result | `src/modules/journal/leaving-results.test.ts > answers each subject only to a reader who reads its journal whole, and refuses the readers outside the record` |
| `GET /api/people/students/:id/photo` | head_teacher, senior_head_teacher | branch | edge/people-roles-accounts, Personal data: "Basic (name, class, photo, UID): all staff of the branch"; 02, the full student list | — |
| `GET /api/people/students/:id/photo` | tutor, class_teacher | class | 02, Tutor: "no other student of the branch, except the students the Tutor teaches" (task 11.48) | `src/modules/people/who-sees-what.test.ts > refuses the counter of the branch and the photo of another class`<br>`src/modules/people/who-sees-what.test.ts > opens the photo of own class and of a taught student, refuses any other` |
| `GET /api/people/students/:id/photo` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/people/who-sees-what.test.ts > refuses another student on the record, the photo and Ctrl+K` |
| `GET /api/people/students/:id/relatives` | tutor, class_teacher | class | 02, Tutor: "the profiles of own class"; Contact: "the class Tutor" (task 3.1c, decision 2) | `src/modules/classes/tutor-scope.test.ts > is refused for another class and a former member, 404 for another branch and unknown` |
| `GET /api/people/students/:id/relatives` | principal | narrower | edge/people, Personal data: relatives’ workplaces and emails are Identity, hidden from the Principal | `src/modules/people/relatives.test.ts > gives each reader what its group allows (02; decision 5)` |
| `GET /api/people/students/:id/relatives` | spiritual_vice_principal | narrower | 02, Spiritual VP: Relatives tab "name, relationship and phones of a relative" | `src/modules/people/relatives.test.ts > gives each reader what its group allows (02; decision 5)` |
| `GET /api/people/students/no-class` | tutor, class_teacher | class | 02, Tutor: "Views the student list of own class or classes ... no other student of the branch" (task 11.48): the counter of the whole branch is not theirs | `src/modules/people/who-sees-what.test.ts > refuses the counter of the branch and the photo of another class` |
| `GET /api/people/students/no-class` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups" (class-wide, decision 11 of #90) | — |
| `GET /api/people/students/no-class` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/people/who-sees-what.test.ts > refuses the History and Relatives tabs, the export, the counter and the show` |
| `GET /api/plans` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": the owner; the owner, 5 December 2026: a teacher reads own plans only, of a journal owned on some day of the quarter (plan-scope.ts) | `src/modules/plans/plans.test.ts > lets the readers of edge/lesson-plans read a plan, and only its owner edit it; a teacher reads no colleague's plan` |
| `GET /api/plans` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/plans.test.ts > lets the readers of edge/lesson-plans read a plan, and only its owner edit it; a teacher reads no colleague's plan`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the plan list, the item of a lesson, a plan file and the plan export, logging nothing` |
| `GET /api/plans` | senior_head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the plan list, the item of a lesson, a plan file and the plan export, logging nothing` |
| `GET /api/plans/files/:fileId` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": the owner; the owner, 5 December 2026: a teacher reads own plans only, of a journal owned on some day of the quarter (plan-scope.ts) | `src/modules/plans/plans.test.ts > adds, reads and removes files within the limits` |
| `GET /api/plans/files/:fileId` | head_teacher, senior_head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the plan list, the item of a lesson, a plan file and the plan export, logging nothing` |
| `GET /api/plans/journals/:journalId` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": the owner; the owner, 5 December 2026: a teacher reads own plans only, of a journal owned on some day of the quarter (plan-scope.ts) | `src/modules/plans/plans.test.ts > lets the readers of edge/lesson-plans read a plan, and only its owner edit it; a teacher reads no colleague's plan` |
| `GET /api/plans/journals/:journalId` | head_teacher, senior_head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/plans.test.ts > lets the readers of edge/lesson-plans read a plan, and only its owner edit it; a teacher reads no colleague's plan` |
| `GET /api/plans/journals/:journalId/master-compare` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": the owner; the owner, 5 December 2026: a teacher reads own plans only, of a journal owned on some day of the quarter (plan-scope.ts) | `src/modules/plans/plan-masters.test.ts > refuses take and keep to anyone but the owner, the comparison and the parallel classes to another subject, and the list shows another subject nothing (permission review, must-fixes 3 and 4)` |
| `GET /api/plans/journals/:journalId/master-compare` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/plan-masters.test.ts > refuses take and keep to anyone but the owner, the comparison and the parallel classes to another subject, and the list shows another subject nothing (permission review, must-fixes 3 and 4)`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `GET /api/plans/journals/:journalId/master-compare` | senior_head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `GET /api/plans/lessons/:lessonId` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": the owner; the owner, 5 December 2026: a teacher reads own plans only, of a journal owned on some day of the quarter (plan-scope.ts); 09: the substitute sees the item of that lesson | `src/modules/plans/plan-follow.test.ts > lets every reader of the plan read it (edge/lesson-plans, "Who may read a plan?") and refuses the others` |
| `GET /api/plans/lessons/:lessonId` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/plan-follow.test.ts > lets every reader of the plan read it (edge/lesson-plans, "Who may read a plan?") and refuses the others`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the plan list, the item of a lesson, a plan file and the plan export, logging nothing` |
| `GET /api/plans/lessons/:lessonId` | senior_head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the plan list, the item of a lesson, a plan file and the plan export, logging nothing` |
| `GET /api/plans/masters` | teacher | own_lessons | Task 7.3, decision 2: the masters are read as plans are (whole-branch roles, the Head Teachers of the subject, the profile) | `src/modules/plans/plan-masters.test.ts > lets every reader of plans read the masters, and a teacher only those of the subject and grade in the profile` |
| `GET /api/plans/masters` | head_teacher | subjects | Task 7.3, decision 2: the masters are read as plans are (whole-branch roles, the Head Teachers of the subject, the profile) | `src/modules/plans/plan-masters.test.ts > refuses take and keep to anyone but the owner, the comparison and the parallel classes to another subject, and the list shows another subject nothing (permission review, must-fixes 3 and 4)`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `GET /api/plans/masters` | senior_head_teacher | subjects | Task 7.3, decision 2: the masters are read as plans are (whole-branch roles, the Head Teachers of the subject, the profile) | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `GET /api/plans/masters/:masterId` | teacher | own_lessons | Task 7.3, decision 2: the masters are read as plans are (whole-branch roles, the Head Teachers of the subject, the profile) | `src/modules/plans/plan-masters.test.ts > lets every reader of plans read the masters, and a teacher only those of the subject and grade in the profile` |
| `GET /api/plans/masters/:masterId` | head_teacher, senior_head_teacher | subjects | Task 7.3, decision 2: the masters are read as plans are (whole-branch roles, the Head Teachers of the subject, the profile) | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `GET /api/plans/minimums` | senior_head_teacher, head_teacher, teacher | branch | edge/lesson-plans: "Each subject can have a minimum number of classworks and homeworks per quarter"; task 8.8, decision 11 (a setting of subjects, read by the readers of plans) | — |
| `GET /api/plans/parallel` | teacher | own_lessons | 09, Master plans: "The Head Teacher sees all classes of a grade side by side"; task 7.3, decision 13: a Teacher reads no parallel classes | `src/modules/plans/plan-masters.test.ts > shows each class of the grade with the item it has reached, and a group of two grades under both (09, Parallel classes)` |
| `GET /api/plans/parallel` | head_teacher | subjects | 09, "Parallel classes": the Head Teacher, of own subjects | `src/modules/plans/plan-masters.test.ts > refuses take and keep to anyone but the owner, the comparison and the parallel classes to another subject, and the list shows another subject nothing (permission review, must-fixes 3 and 4)`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `GET /api/plans/parallel` | senior_head_teacher | subjects | 09, "Parallel classes": the Head Teacher, of own subjects | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `GET /api/plans/reports/completeness` | head_teacher, senior_head_teacher | subjects | Task 8.8, decision 1: the plan reports of own subjects, the rest counted | `src/modules/plans/plan-delivery.test.ts > gives a Head Teacher who also teaches another subject the plans of the own subject only, counting the other, in every report and the file; a Senior Head Teacher the same` |
| `GET /api/plans/reports/progress` | head_teacher | subjects | Task 8.8, decision 1: the plan reports of own subjects, the rest counted | `src/modules/plans/plan-delivery.test.ts > gives a Head Teacher who also teaches another subject the plans of the own subject only, counting the other, in every report and the file; a Senior Head Teacher the same`<br>`src/modules/plans/scope-refusals.test.ts > gives the owner of the plan, as the Head Teacher and then also the Senior Head Teacher of another subject, none of its progress, its requests or its report files` |
| `GET /api/plans/reports/progress` | senior_head_teacher | subjects | Task 8.8, decision 1: the plan reports of own subjects, the rest counted | `src/modules/plans/scope-refusals.test.ts > gives the owner of the plan, as the Head Teacher and then also the Senior Head Teacher of another subject, none of its progress, its requests or its report files` |
| `GET /api/plans/reports/requests` | head_teacher, senior_head_teacher | subjects | Task 8.8, decision 1: the plan reports of own subjects, the rest counted | `src/modules/plans/scope-refusals.test.ts > gives the owner of the plan, as the Head Teacher and then also the Senior Head Teacher of another subject, none of its progress, its requests or its report files` |
| `GET /api/plans/requests` | teacher | own_requests | 02, "Own requests"; task 7.2 build decision: the requests of a plan are shown to its owner | `src/modules/plans/plan-requests.test.ts > shows the requests to those who decide or oversee them, the Principal read only, and to nobody else`<br>`src/modules/plans/scope-refusals.test.ts > shows a teacher who does not own the plan none of its requests under "mine", and a Senior Head Teacher of another subject none under "deciding"` |
| `GET /api/plans/requests` | head_teacher | subjects | 02, Head Teacher: "Approves ... requests to edit a lesson plan after the window, for those subjects"; "Who approves"; "sees it too" | `src/modules/plans/plan-requests.test.ts > shows the requests to those who decide or oversee them, the Principal read only, and to nobody else` |
| `GET /api/plans/requests` | senior_head_teacher | subjects | 02, Head Teacher: "Approves ... requests to edit a lesson plan after the window, for those subjects"; "Who approves"; "sees it too" | `src/modules/plans/scope-refusals.test.ts > shows a teacher who does not own the plan none of its requests under "mine", and a Senior Head Teacher of another subject none under "deciding"` |
| `GET /api/plans/windows` | senior_head_teacher, head_teacher, teacher | own_record | edge/lesson-plans: "There is one window per quarter and branch"; 09: the Academic Vice Principal "can extend the window for one teacher, for example after illness"; decided in task 10.3a (pull request #241): an extension is shown to that teacher and the whole-branch readers only | `src/modules/plans/scope-refusals.test.ts > shows an extension of the window to its teacher and the whole-branch readers only` |
| `GET /api/results/early-warning` | tutor, class_teacher | class | 08, Early-warning list: the Tutor, the students of own classes on the reference date (task 9.4a, decision 1) | `src/modules/results/early-warning.test.ts > shows each reader their own scope, the attendance reasons only to the Head Tutor and the Spiritual Vice Principal, with a %s` |
| `GET /api/results/early-warning` | head_teacher | subjects | 02, Scope: "For own subjects in own branch: ... the early-warning list" | `src/modules/results/early-warning.test.ts > shows each reader their own scope, the attendance reasons only to the Head Tutor and the Spiritual Vice Principal, with a %s` |
| `GET /api/results/early-warning` | senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: ... the early-warning list"; Senior Head Teacher in every branch | `src/modules/results/scope-refusals.test.ts > leaves every entry out for a Senior Head Teacher of another subject` |
| `GET /api/results/early-warning` | teacher | own_lessons | 08, Early-warning list: the Teacher, own journals (task 9.4a, decision 1) | `src/modules/results/early-warning.test.ts > shows each reader their own scope, the attendance reasons only to the Head Tutor and the Spiritual Vice Principal, with a %s` |
| `GET /api/results/early-warning` | spiritual_vice_principal, head_tutor | narrower | 08, Early warning, Who sees it: "the Head Tutor and the Vice Principal for Spiritual and Moral Education for attendance" | `src/modules/results/early-warning.test.ts > shows each reader their own scope, the attendance reasons only to the Head Tutor and the Spiritual Vice Principal, with a %s` |
| `GET /api/results/rating/choices` | tutor, class_teacher | class | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Tutor, own classes | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/choices` | head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Head Teacher, own subjects, one subject at a time | `src/modules/results/scope-refusals.test.ts > leaves the journals of another subject out of the choices of a Head Teacher and a Senior Head Teacher` |
| `GET /api/results/rating/choices` | senior_head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Senior Head Teacher, own subjects, one subject at a time | `src/modules/results/scope-refusals.test.ts > leaves the journals of another subject out of the choices of a Head Teacher and a Senior Head Teacher` |
| `GET /api/results/rating/choices` | teacher | own_lessons | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Teacher, the owner of the journal on the reference date | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/class` | tutor, class_teacher | class | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Tutor, own classes | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/class` | head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Head Teacher, own subjects, one subject at a time | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/class` | senior_head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Senior Head Teacher, own subjects, one subject at a time | `src/modules/results/scope-refusals.test.ts > refuses a Senior Head Teacher of another subject the subject list, and every Senior Head Teacher the class list` |
| `GET /api/results/rating/class` | teacher | own_lessons | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Teacher, the owner of the journal on the reference date | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/classes` | tutor, class_teacher | class | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Tutor, own classes | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/classes` | head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Head Teacher, own subjects, one subject at a time | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/classes` | senior_head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Senior Head Teacher, own subjects, one subject at a time | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/classes` | teacher | own_lessons | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Teacher, the owner of the journal on the reference date | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/classes` | head_tutor | narrower | 08, Rating: the ranking of the classes of the branch is for management | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/subject` | tutor, class_teacher | class | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Tutor, own classes | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/subject` | head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Head Teacher, own subjects, one subject at a time | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/subject` | senior_head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Senior Head Teacher, own subjects, one subject at a time | `src/modules/results/scope-refusals.test.ts > refuses a Senior Head Teacher of another subject the subject list, and every Senior Head Teacher the class list` |
| `GET /api/results/rating/subject` | teacher | own_lessons | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Teacher, the owner of the journal on the reference date | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/rating/subject` | head_tutor | narrower | 08, Rating: the Head Tutor ranks the students of a class across subjects, not a journal in one subject | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s` |
| `GET /api/results/reports/attendance` | tutor, class_teacher | class | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Tutor, the students of own classes | `src/modules/results/reports.test.ts > gives the %s own classes only, refuses another class (403), and answers 404 for a class, subject or teacher unknown or of another branch` |
| `GET /api/results/reports/choices` | tutor, class_teacher | class | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Tutor, own classes; subject mastery of own class journals and groups wholly of own classes | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/reports/choices` | head_teacher | subjects | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Head Teacher, own-subject columns and own subjects | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/reports/choices` | senior_head_teacher | subjects | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Senior Head Teacher, own-subject columns and own subjects | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/reports/results-table` | tutor, class_teacher | class | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Tutor, own classes; subject mastery of own class journals and groups wholly of own classes | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/reports/results-table` | head_teacher | subjects | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Head Teacher, own-subject columns and own subjects | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/reports/results-table` | senior_head_teacher | subjects | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Senior Head Teacher, own-subject columns and own subjects | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/reports/subject-mastery` | tutor, class_teacher | class | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Tutor, own classes; subject mastery of own class journals and groups wholly of own classes | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/reports/subject-mastery` | head_teacher | subjects | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Head Teacher, own-subject columns and own subjects | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/reports/subject-mastery` | senior_head_teacher | subjects | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Senior Head Teacher, own-subject columns and own subjects | `src/modules/results/reports.test.ts > opens the results table and subject mastery only to their readers: own-subject columns for a Head Teacher, own classes for a %s, no mastery for the Head Tutor` |
| `GET /api/results/students/:id` | tutor, class_teacher | class | 02, Tutor: "the profiles of own class"; 07: "Views journals of own class" (task 9.1, decision 4) | `src/modules/results/student-results.test.ts > answers a Teacher who teaches the student another subject only that subject, and the class %s every subject of the class`<br>`src/modules/results/scope-refusals.test.ts > refuses the Tutor of another class the results, tabs, attendance and lessons of the student` |
| `GET /api/results/students/:id` | head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/results/student-results.test.ts > answers each subject only to a reader of its journal, and refuses the readers outside the record` |
| `GET /api/results/students/:id` | senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/results/scope-refusals.test.ts > leaves every subject out for a Senior Head Teacher of another subject, and refuses its lessons` |
| `GET /api/results/students/:id` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/results/student-results.test.ts > answers each subject only to a reader of its journal, and refuses the readers outside the record` |
| `GET /api/results/students/:id` | spiritual_vice_principal, head_tutor | narrower | 02: the profile of the Spiritual VP and of the Head Tutor has the Attendance tab, no Results tab | `src/modules/results/student-results.test.ts > answers each subject only to a reader of its journal, and refuses the readers outside the record` |
| `GET /api/results/students/:id/attendance` | tutor, class_teacher | class | 02, Tutor: "the profiles of own class"; 07: "Views journals of own class" (task 9.1, decision 4) | `src/modules/results/scope-refusals.test.ts > refuses the Tutor of another class the results, tabs, attendance and lessons of the student` |
| `GET /api/results/students/:id/attendance` | head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/results/student-results.test.ts > answers each subject only to a reader of its journal, and refuses the readers outside the record` |
| `GET /api/results/students/:id/attendance` | senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/results/scope-refusals.test.ts > leaves every subject out for a Senior Head Teacher of another subject, and refuses its lessons` |
| `GET /api/results/students/:id/attendance` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/results/student-results.test.ts > answers each subject only to a reader of its journal, and refuses the readers outside the record` |
| `GET /api/results/students/:id/lessons` | tutor, class_teacher | class | 02, Tutor: "the profiles of own class"; 07: "Views journals of own class" (task 9.1, decision 4) | `src/modules/results/scope-refusals.test.ts > refuses the Tutor of another class the results, tabs, attendance and lessons of the student` |
| `GET /api/results/students/:id/lessons` | head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/results/students/:id/lessons` | senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/results/scope-refusals.test.ts > leaves every subject out for a Senior Head Teacher of another subject, and refuses its lessons` |
| `GET /api/results/students/:id/lessons` | teacher | own_lessons | 02, Teacher: journals of own classes and groups (task 9.1, decision 4) | `src/modules/results/student-results.test.ts > answers a Teacher who teaches the student another subject only that subject, and the class %s every subject of the class` |
| `GET /api/results/students/:id/lessons` | head_tutor, spiritual_vice_principal | narrower | 02, Vice Principal for Spiritual and Moral Education: views attendance; 08, Who sees it: the Head Tutor and the Spiritual Vice Principal for attendance (journal decision 20: attendance only): the marks behind a figure, never the works | `src/modules/results/student-results.test.ts > opens the lessons behind a figure: the counted lessons with their marks, values and works`<br>`src/modules/results/narrower-refusals.test.ts > answers the Spiritual Vice Principal the marks behind a figure, never the works` |
| `GET /api/results/students/:id/tabs` | tutor, class_teacher | class | 02, Tutor: "the profiles of own class"; 07: "Views journals of own class" (task 9.1, decision 4) | `src/modules/results/scope-refusals.test.ts > refuses the Tutor of another class the results, tabs, attendance and lessons of the student` |
| `GET /api/results/students/:id/tabs` | head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/results/student-results.test.ts > answers each subject only to a reader of its journal, and refuses the readers outside the record` |
| `GET /api/results/students/:id/tabs` | senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: journals" (task 9.1, decision 4) | `src/modules/results/scope-refusals.test.ts > leaves every subject out for a Senior Head Teacher of another subject, and refuses its lessons` |
| `GET /api/results/students/:id/tabs` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/results/student-results.test.ts > answers each subject only to a reader of its journal, and refuses the readers outside the record` |
| `GET /api/results/students/:id/tabs` | spiritual_vice_principal, head_tutor | narrower | 02: the profile of the Spiritual VP and of the Head Tutor has the Attendance tab, no Results tab | `src/modules/results/student-results.test.ts > answers each subject only to a reader of its journal, and refuses the readers outside the record` |
| `GET /api/search/classes` | tutor, class_teacher | class | edge/people-roles-accounts: "Search returns only records the person may open" (the Tutor: own class) | `src/modules/classes/search.test.ts > finds own class and no other, by name and by a Cyrillic look-alike spelling`<br>`src/modules/classes/search.test.ts > finds for a Class teacher own class and the groups drawing from it, and no other` |
| `GET /api/search/classes` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups": every class of the branch (CLASS_WIDE_ROLES, decision 11 of #90) | — |
| `GET /api/search/groups` | tutor, class_teacher | class | Task 3.2a, decision 11 (Look first): the groups that draw from own classes | `src/modules/classes/search.test.ts > finds the groups drawing from own class, and not one drawing from another class only`<br>`src/modules/classes/search.test.ts > finds for a Class teacher own class and the groups drawing from it, and no other` |
| `GET /api/search/groups` | head_teacher, senior_head_teacher | subjects | 02, Scope: "For own subjects in own branch: ... groups" | `src/modules/classes/search.test.ts > a Head Teacher and the Senior Head Teacher find the groups of own subjects only` |
| `GET /api/search/staff` | principal | narrower | edge/people, Ctrl+K: "Search by phone or document number is for the Super Admin and Academic Vice Principal" | `src/modules/people/search.test.ts > finds by the phone and the JSHSHIR for the Academic Vice Principal and the Super Admin only` |
| `GET /api/search/students` | tutor, class_teacher | class | edge/people-roles-accounts: "Search returns only records the person may open" (the Tutor: own class) | `src/modules/people/search.test.ts > lists for the Tutor the students of own class, in force and planned, and no other`<br>`src/modules/people/search.test.ts > lists for a Class teacher the students of own class and no other` |
| `GET /api/search/students` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups" (class-wide, decision 11 of #90) | — |
| `GET /api/search/students` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/people/who-sees-what.test.ts > refuses another student on the record, the photo and Ctrl+K` |
| `GET /api/search/students` | principal, head_tutor, spiritual_vice_principal | narrower | edge/people, Ctrl+K: "Search by phone or document number is for the Super Admin and Academic Vice Principal" | `src/modules/people/search.test.ts > never compares them for the Principal, a Head Teacher, the Head Tutor or a Tutor` |
| `GET /api/search/students` | head_tutor, spiritual_vice_principal | narrower | edge/people, Ctrl+K: "Relatives’ phones are searched too, for the Super Admin, the Principal and the Academic Vice Principal" | `src/modules/people/search.test.ts > never finds the child by the relative's phone for another reader of students` |
| `GET /api/setup/current-period` | tutor, class_teacher, senior_head_teacher, head_teacher, teacher | branch | 12, Context: "The branch, academic year and quarter in use are always shown in the top bar" (every role) | — |
| `GET /api/timetable/home` | tutor, class_teacher, head_teacher, senior_head_teacher | own_lessons | Task 5.9b: the caller’s own lessons and exams of the week; the query takes no field | `src/modules/timetable/scope-refusals.test.ts > lists only the own lessons on the home page of a Tutor, a Class teacher, a Head Teacher and a Senior Head Teacher` |
| `GET /api/timetable/home` | teacher | own_lessons | Task 5.9b: the caller’s own lessons and exams of the week; the query takes no field | `src/modules/timetable/teaching-home.test.ts > refuses a query that names a person (spec review should-fix 4)` |
| `GET /api/timetable/views/branch` | tutor, class_teacher | class | 06: "Tutors and Class teachers see the timetable of their own class, not the whole school" (task 11.48) | `src/modules/timetable/views.test.ts > gives the Tutor own class only, not the school by day or by week, no room`<br>`src/modules/timetable/views.test.ts > gives a Class teacher own class only, not the school, no room, and lists them as her choices`<br>`src/modules/timetable/views.test.ts > refuses the school to a Tutor who is also a Head Teacher, and gives it to one who is also Head Tutor`<br>`src/modules/timetable/views.test.ts > gives an acting Tutor the acting class only while acting` |
| `GET /api/timetable/views/branch` | head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views.test.ts > gives a Head Teacher the teachers of own subjects, in those subjects only` |
| `GET /api/timetable/views/branch` | senior_head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views.test.ts > gives a Senior Head Teacher the teachers of own subjects in every branch, nothing else` |
| `GET /api/timetable/views/branch` | teacher | own_lessons | 02, Teacher: "Own timetable" (5.9a decision 3) | `src/modules/timetable/views.test.ts > gives a teacher their own timetable and nobody else’s` |
| `GET /api/timetable/views/choices` | tutor, class_teacher | class | 02, Tutor: "Sees the timetable of own class, not the whole school's" (task 11.48) | `src/modules/timetable/views.test.ts > lists what each role may open`<br>`src/modules/timetable/views.test.ts > gives a Class teacher own class only, not the school, no room, and lists them as her choices`<br>`src/modules/timetable/views.test.ts > refuses the school to a Tutor who is also a Head Teacher, and gives it to one who is also Head Tutor` |
| `GET /api/timetable/views/choices` | head_teacher, senior_head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/scope-refusals.test.ts > leaves the teachers of another subject, the school, the classes and the rooms out of the choices of a Head Teacher and a Senior Head Teacher` |
| `GET /api/timetable/views/choices` | teacher | own_lessons | 02, Teacher: "Own timetable" (5.9a decision 3) | `src/modules/timetable/views.test.ts > lists what each role may open`<br>`src/modules/timetable/views.test.ts > gives a Class teacher own class only, not the school, no room, and lists them as her choices` |
| `GET /api/timetable/views/class` | tutor, class_teacher | class | 02, Tutor: "the timetable of own class" (5.9a decision 3) | `src/modules/timetable/views.test.ts > gives the Tutor own class only, not the school by day or by week, no room`<br>`src/modules/timetable/views.test.ts > gives a Class teacher own class only, not the school, no room, and lists them as her choices`<br>`src/modules/timetable/views.test.ts > gives an acting Tutor the acting class only while acting` |
| `GET /api/timetable/views/class` | head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views.test.ts > gives a Head Teacher the teachers of own subjects, in those subjects only` |
| `GET /api/timetable/views/class` | senior_head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views.test.ts > gives a Senior Head Teacher the teachers of own subjects in every branch, nothing else` |
| `GET /api/timetable/views/class` | teacher | own_lessons | 02, Teacher: "Own timetable" (5.9a decision 3) | `src/modules/timetable/views.test.ts > gives a teacher their own timetable and nobody else’s` |
| `GET /api/timetable/views/room` | tutor, class_teacher | class | 06, Views and outputs: the Tutor own class, no room (5.9a decision 3; task 11.48) | `src/modules/timetable/views.test.ts > gives the Tutor own class only, not the school by day or by week, no room`<br>`src/modules/timetable/views.test.ts > gives a Class teacher own class only, not the school, no room, and lists them as her choices` |
| `GET /api/timetable/views/room` | head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views.test.ts > gives a Head Teacher the teachers of own subjects, in those subjects only` |
| `GET /api/timetable/views/room` | senior_head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views.test.ts > gives a Senior Head Teacher the teachers of own subjects in every branch, nothing else` |
| `GET /api/timetable/views/room` | teacher | own_lessons | 02, Teacher: "Own timetable" (5.9a decision 3) | `src/modules/timetable/views.test.ts > gives a teacher their own timetable and nobody else’s` |
| `GET /api/timetable/views/room` | head_tutor | narrower | 02, Head Tutor: the school and every class; no room (task 5.9a) | `src/modules/timetable/views.test.ts > gives the Head Tutor the school and every class, no teacher and no room` |
| `GET /api/timetable/views/teacher` | tutor, class_teacher | own_lessons | 5.9a decision 3: the Tutor reads the own teacher view only | `src/modules/timetable/views.test.ts > gives the Tutor own class only, not the school by day or by week, no room`<br>`src/modules/timetable/views.test.ts > gives a Class teacher own class only, not the school, no room, and lists them as her choices` |
| `GET /api/timetable/views/teacher` | head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views.test.ts > gives a Head Teacher the teachers of own subjects, in those subjects only` |
| `GET /api/timetable/views/teacher` | senior_head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views.test.ts > gives a Senior Head Teacher the teachers of own subjects in every branch, nothing else` |
| `GET /api/timetable/views/teacher` | teacher | own_lessons | 02, Teacher: "Own timetable" (5.9a decision 3) | `src/modules/timetable/views.test.ts > gives a teacher their own timetable and nobody else’s` |
| `GET /api/timetable/views/teacher` | head_tutor | narrower | 02, Head Tutor: "Sees the school timetable and the timetable of every class of the branch"; no other teacher (task 5.9a) | `src/modules/timetable/views.test.ts > gives the Head Tutor the school and every class, no teacher and no room` |
| `PATCH /api/plans/masters/:masterId` | head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > refuses the writes of a master to every role but its keepers, and changes nothing` |
| `PATCH /api/plans/masters/:masterId` | senior_head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > is kept by the Senior Head Teacher, read and copied in every branch, and refused to the others who keep branch masters` |
| `POST /api/assistant/proposals/:id/confirm` | teacher | own_record | 02, Assistant: "The person sees their own conversations; the Super Admin sees all of them" | `src/modules/assistant/assistant-teacher.test.ts > refuses the Teacher another person’s conversation and proposal (404), and lists only the Teacher’s own` |
| `POST /api/assistant/proposals/:id/decline` | teacher | own_record | 02, Assistant: "The person sees their own conversations; the Super Admin sees all of them" | `src/modules/assistant/assistant-teacher.test.ts > refuses the Teacher another person’s conversation and proposal (404), and lists only the Teacher’s own` |
| `POST /api/assistant/proposals/:id/undo` | teacher | own_record | 02, Assistant: "The person sees their own conversations"; Reading and proposing: "A confirmed proposal can be undone" | `src/modules/assistant/assistant-undo.test.ts > answers 404 for an unknown proposal, another person’s and the own one in another branch, with every row unchanged`<br>`src/modules/assistant/assistant-teacher.test.ts > sends an unlock of an own locked lesson at Confirm, and refuses one of another teacher’s lesson; the Teacher’s Undo of it answers, another Teacher’s is 404 (task 11.21)` |
| `POST /api/assistant/questions` | teacher | branch | 02, Assistant: "with the person's session and chosen role: the same branch, subjects, own classes and own lessons … as the screens" (each read and step meets its own route's limit) | — |
| `POST /api/audit/entries/:id/show` | principal | narrower | edge/people, audit log: sign-ins and entries of another branch are not the Principal’s | `src/modules/audit/audit-entries.test.ts > answers 404 to an entry the reader may not read, and logs nothing` |
| `POST /api/classes/transfers` | head_tutor | narrower | 04, Movements: the Head Tutor moves on a transfer date, today or later, to the same grade, at most twice per student in a year, and changes or cancels a Head Tutor move only (task 11.62) | `src/modules/people/head-tutor-transfers.test.ts > refuses the Head Tutor a date that is not a transfer date, a removed one, one of another branch and a past date, writing nothing`<br>`src/modules/people/head-tutor-transfers.test.ts > refuses the Head Tutor a class of another grade, a student with no class and one who left`<br>`src/modules/people/head-tutor-transfers.test.ts > refuses a third move in the year naming both earlier moves, counts no cancelled move and lets a Head Tutor change a move at the limit`<br>`src/modules/people/head-tutor-transfers.test.ts > refuses the Head Tutor the change, the cancel and the undo of a move the Academic Vice Principal made` |
| `POST /api/classes/transfers/:id/cancel` | head_tutor | narrower | 04, Movements: the Head Tutor moves on a transfer date, today or later, to the same grade, at most twice per student in a year, and changes or cancels a Head Tutor move only (task 11.62) | `src/modules/people/head-tutor-transfers.test.ts > refuses the Head Tutor the change, the cancel and the undo of a move the Academic Vice Principal made` |
| `POST /api/classes/transfers/:id/change` | head_tutor | narrower | 04, Movements: the Head Tutor moves on a transfer date, today or later, to the same grade, at most twice per student in a year, and changes or cancels a Head Tutor move only (task 11.62) | `src/modules/people/head-tutor-transfers.test.ts > refuses the Head Tutor a date that is not a transfer date, a removed one, one of another branch and a past date, writing nothing`<br>`src/modules/people/head-tutor-transfers.test.ts > refuses the Head Tutor a class of another grade, a student with no class and one who left`<br>`src/modules/people/head-tutor-transfers.test.ts > refuses a third move in the year naming both earlier moves, counts no cancelled move and lets a Head Tutor change a move at the limit`<br>`src/modules/people/head-tutor-transfers.test.ts > refuses the Head Tutor the change, the cancel and the undo of a move the Academic Vice Principal made` |
| `POST /api/groups/:id/members` | head_teacher | subjects | 05, Group sets, Who: the Head Teacher places, moves, takes out and withdraws in the sets of own subjects (task 11.29, decision 7) | `src/modules/classes/group-sets.test.ts > lets a Head Teacher of English place, withdraw and take out in an English set, and refuses mathematics`<br>`src/modules/classes/group-sets.test.ts > lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out` |
| `POST /api/groups/:id/members` | senior_head_teacher | subjects | 05, Group sets, Who: the Senior Head Teacher, own subjects in every branch | `src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher place in own subjects in another branch, and refuses another subject`<br>`src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there` |
| `POST /api/groups/:id/members/:memberId/move` | head_teacher | subjects | 05, Group sets, Who: the Head Teacher moves in the sets of own subjects; 02, Integration keys (task 11.30) | `src/modules/people/group-transfers.test.ts > refuses as the record’s group transfer: another subject, a group not of the class, a full group, a past date for a Head Teacher`<br>`src/modules/classes/group-set-keys.test.ts > refuses a Head Teacher of English every route in a mathematics set` |
| `POST /api/groups/:id/members/:memberId/move` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch | `src/modules/classes/group-set-keys.test.ts > lets a Senior Head Teacher of English place, move, take out and withdraw in every branch, and refuses mathematics` |
| `POST /api/groups/:id/members/:memberId/take-out` | head_teacher | subjects | 05, Group sets, Who: the Head Teacher places, moves, takes out and withdraws in the sets of own subjects (task 11.29, decision 7) | `src/modules/classes/group-sets.test.ts > lets a Head Teacher of English place, withdraw and take out in an English set, and refuses mathematics`<br>`src/modules/classes/group-sets.test.ts > lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out` |
| `POST /api/groups/:id/members/:memberId/take-out` | senior_head_teacher | subjects | 05, Group sets, Who: the Senior Head Teacher, own subjects in every branch | `src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher place in own subjects in another branch, and refuses another subject`<br>`src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there` |
| `POST /api/groups/:id/members/:memberId/withdraw` | head_teacher | subjects | 05, Group sets, Who: the Head Teacher places, moves, takes out and withdraws in the sets of own subjects (task 11.29, decision 7) | `src/modules/classes/group-sets.test.ts > lets a Head Teacher of English place, withdraw and take out in an English set, and refuses mathematics`<br>`src/modules/classes/group-sets.test.ts > lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out` |
| `POST /api/groups/:id/members/:memberId/withdraw` | senior_head_teacher | subjects | 05, Group sets, Who: the Senior Head Teacher, own subjects in every branch | `src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher place in own subjects in another branch, and refuses another subject`<br>`src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there` |
| `POST /api/groups/:id/set/automatic` | head_teacher | subjects | 05, Group sets, Who: the Head Teacher places, moves, takes out and withdraws in the sets of own subjects (task 11.29, decision 7) | `src/modules/classes/group-sets.test.ts > lets a Head Teacher of English place, withdraw and take out in an English set, and refuses mathematics`<br>`src/modules/classes/group-sets.test.ts > lets a Head Teacher of English read only English sets, and refuses a maths set, its withdraw and take-out` |
| `POST /api/groups/:id/set/automatic` | senior_head_teacher | subjects | 05, Group sets, Who: the Senior Head Teacher, own subjects in every branch | `src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher place in own subjects in another branch, and refuses another subject`<br>`src/modules/classes/group-sets.test.ts > lets the Senior Head Teacher read, place automatically, take out and withdraw in own subjects in another branch, and refuses mathematics there` |
| `POST /api/groups/moves/:moveId/cancel` | head_teacher | subjects | 05, Group sets, Who: the Head Teacher moves in the sets of own subjects; 02, Integration keys (task 11.30) | `src/modules/people/group-transfers.test.ts > refuses as the record’s group transfer: another subject, a group not of the class, a full group, a past date for a Head Teacher`<br>`src/modules/classes/group-set-keys.test.ts > refuses a Head Teacher of English every route in a mathematics set` |
| `POST /api/groups/moves/:moveId/cancel` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch | `src/modules/classes/group-set-keys.test.ts > lets a Senior Head Teacher of English place, move, take out and withdraw in every branch, and refuses mathematics` |
| `POST /api/groups/moves/:moveId/change` | head_teacher | subjects | 05, Group sets, Who: the Head Teacher moves in the sets of own subjects; 02, Integration keys (task 11.30) | `src/modules/people/group-transfers.test.ts > refuses as the record’s group transfer: another subject, a group not of the class, a full group, a past date for a Head Teacher`<br>`src/modules/classes/group-set-keys.test.ts > refuses a Head Teacher of English every route in a mathematics set` |
| `POST /api/groups/moves/:moveId/change` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch | `src/modules/classes/group-set-keys.test.ts > lets a Senior Head Teacher of English place, move, take out and withdraw in every branch, and refuses mathematics` |
| `POST /api/groups/moves/:moveId/undo` | head_teacher | subjects | 05, Group sets, Who: the Head Teacher moves in the sets of own subjects; 02, Integration keys (task 11.30) | `src/modules/people/group-transfers.test.ts > refuses as the record’s group transfer: another subject, a group not of the class, a full group, a past date for a Head Teacher`<br>`src/modules/classes/group-set-keys.test.ts > refuses a Head Teacher of English every route in a mathematics set` |
| `POST /api/groups/moves/:moveId/undo` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch | `src/modules/classes/group-set-keys.test.ts > lets a Senior Head Teacher of English place, move, take out and withdraw in every branch, and refuses mathematics` |
| `POST /api/groups/transfers` | head_teacher, senior_head_teacher | subjects | 02, Head Teacher: "Moves students between groups of those subjects" (task 3.3a, decision 2) | `src/modules/people/scope-refusals.test.ts > is refused to a Head Teacher and a Senior Head Teacher of another subject, writing nothing`<br>`src/modules/people/group-transfers.test.ts > refuses a Head Teacher another subject, and a date in the past`<br>`src/modules/people/group-transfers.test.ts > lets a Senior Head Teacher move own subjects in a second branch and refuses another subject` |
| `POST /api/groups/transfers/:id/cancel` | head_teacher | subjects | 02, Head Teacher: "Moves students between groups of those subjects" (task 3.3a, decision 2) | `src/modules/people/group-transfers.test.ts > lets a Head Teacher change, cancel and undo moves of own subjects only, naming the assignment` |
| `POST /api/groups/transfers/:id/cancel` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch | `src/modules/people/scope-refusals.test.ts > is refused to a Senior Head Teacher of another subject on change, cancel and undo, writing nothing` |
| `POST /api/groups/transfers/:id/change` | head_teacher | subjects | 02, Head Teacher: "Moves students between groups of those subjects" (task 3.3a, decision 2) | `src/modules/people/group-transfers.test.ts > lets a Head Teacher change, cancel and undo moves of own subjects only, naming the assignment` |
| `POST /api/groups/transfers/:id/change` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch | `src/modules/people/scope-refusals.test.ts > is refused to a Senior Head Teacher of another subject on change, cancel and undo, writing nothing` |
| `POST /api/groups/transfers/:id/undo` | head_teacher | subjects | 02, Head Teacher: "Moves students between groups of those subjects" (task 3.3a, decision 2) | `src/modules/people/group-transfers.test.ts > lets a Head Teacher change, cancel and undo moves of own subjects only, naming the assignment` |
| `POST /api/groups/transfers/:id/undo` | senior_head_teacher | subjects | 02, Senior Head Teacher: everything a Head Teacher can do, for own subjects, in every branch | `src/modules/people/scope-refusals.test.ts > is refused to a Senior Head Teacher of another subject on change, cancel and undo, writing nothing` |
| `POST /api/journal/discipline/export` | head_teacher, senior_head_teacher | subjects | 08, Journal discipline: own subjects for the Head Teachers (task 8.7, decision 6; task 9.3b-2) | `src/modules/journal/discipline-report.test.ts > exports the counts per teacher as Excel with the range and the moment, one audit entry, only the reader’s teachers, and refuses a range over 92 days` |
| `POST /api/journal/discipline/export` | head_tutor | narrower | 02, Head Tutor: the journal discipline of the Tutor subjects (task 8.7, decision 6; task 9.3b-2) | `src/modules/journal/discipline-report.test.ts > keeps the Head Tutor to the Tutor subjects and a Head Teacher who also teaches to own subjects, in the items and the file, and answers 404 for an unknown department` |
| `POST /api/journal/exports` | teacher | own_lessons | task 8.9, decision 3: the branch export is the whole-branch readers' (Super Admin, Principal, Academic Vice Principal); others export their own journals | `src/modules/journal/scope-refusals.test.ts > keeps the branch export to its readers: a scoped role asks for none, lists none of another and gets no file of it, writing nothing, with a %s` |
| `POST /api/journal/exports` | tutor, class_teacher | class | task 8.9, decision 3: the branch export is the whole-branch readers' (Super Admin, Principal, Academic Vice Principal); others export their own journals | `src/modules/journal/scope-refusals.test.ts > keeps the branch export to its readers: a scoped role asks for none, lists none of another and gets no file of it, writing nothing, with a %s` |
| `POST /api/journal/exports` | head_teacher, senior_head_teacher | subjects | task 8.9, decision 3: the branch export is the whole-branch readers' (Super Admin, Principal, Academic Vice Principal); others export their own journals | `src/modules/journal/scope-refusals.test.ts > keeps the branch export to its readers: a scoped role asks for none, lists none of another and gets no file of it, writing nothing, with a %s` |
| `POST /api/journal/exports` | spiritual_vice_principal, head_tutor | narrower | Task 8.9, decision 3: the export of the whole branch is for the readers of every journal whole (Super Admin, Principal, Academic VP) | `src/modules/journal/journal-exports.test.ts > fails a job whose requester lost the role, and is refused to a reader of part of the branch`<br>`src/modules/journal/narrower-refusals.test.ts > refuses the branch export to the Spiritual Vice Principal, a reader of attendance, with nothing written` |
| `POST /api/journal/journals/:journalId/export` | teacher | own_lessons | 07: "Export to Excel and PDF"; task 8.9, decision 1: "teachers export their own journals" | `src/modules/journal/journal-exports.test.ts > writes attendance only for a reader of attendance, and refuses a month outside the quarter, a lesson reader, another branch and an unknown quarter` |
| `POST /api/journal/journals/:journalId/export` | head_teacher, senior_head_teacher | subjects | task 8.9: the export follows the scope of the grid (subjects for a Head Teacher and a Senior Head Teacher) | `src/modules/journal/journal-exports.test.ts > follows the scope of the grid: a Head Teacher of the subject, a Senior Head Teacher in another branch and the %s of the class are let in; the same roles outside their scope are refused` |
| `POST /api/journal/journals/:journalId/export` | tutor, class_teacher | class | task 8.9: the export follows the scope of the grid (own class for a Tutor) | `src/modules/journal/journal-exports.test.ts > follows the scope of the grid: a Head Teacher of the subject, a Senior Head Teacher in another branch and the %s of the class are let in; the same roles outside their scope are refused` |
| `POST /api/journal/journals/:journalId/export` | spiritual_vice_principal | narrower | 02, Vice Principal for Spiritual and Moral Education: views attendance; 08, Who sees it: the Head Tutor and the Spiritual Vice Principal for attendance (journal decision 20: attendance only); an export holds what the role may see (edge/people) | `src/modules/journal/journal-exports.test.ts > writes attendance only for a reader of attendance, and refuses a month outside the quarter, a lesson reader, another branch and an unknown quarter` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/entries` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/entries` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/entries` | head_teacher, senior_head_teacher | subjects | 07, Entering data, Rating exam: "The Head Teacher of the subject in the branch and its Senior Head Teacher oversee the exam as the Academic Vice Principal does" | `src/modules/journal/journal-locks.test.ts > lets the subject's Head Teacher and Senior Head Teacher set the date and total and correct entries after the lock, and refuses a Head Teacher of another subject or branch` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/unlocks` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/unlocks` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/unlocks` | head_teacher, senior_head_teacher | own_lessons | 02, Head Teacher / Senior Head Teacher: "Also works as a Teacher"; an unlock is asked for a lesson or rating exam the person enters (task 8.4, decision 8) | `src/modules/journal/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of the subject an unlock of a lesson and of a rating exam they do not teach, writing nothing` |
| `POST /api/journal/lessons/:lessonId/all-present` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/all-present` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/attendance` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/attendance` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/copy-attendance` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/copy-attendance` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/not-graded` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/not-graded` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/scores` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/scores` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/undo` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/undo` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/unlocks` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/unlocks` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/unlocks` | head_teacher, senior_head_teacher | own_lessons | 02, Head Teacher / Senior Head Teacher: "Also works as a Teacher"; an unlock is asked for a lesson or rating exam the person enters (task 8.4, decision 8) | `src/modules/journal/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of the subject an unlock of a lesson and of a rating exam they do not teach, writing nothing` |
| `POST /api/journal/lessons/:lessonId/works` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `POST /api/journal/lessons/:lessonId/works` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `POST /api/journal/roster-reports` | tutor, class_teacher, teacher | own_lessons | 07, Entering data, Not in this group: "Whoever may enter the lesson may send it, also after the edit period" (task 11.56) | `src/modules/journal/roster-reports.test.ts > refuses a teacher of another journal, the Tutor of the class and a Head Teacher of the subject who do not teach the lesson, a student not in it and a lesson not held, writing nothing` |
| `POST /api/journal/roster-reports` | academic_vice_principal, super_admin | narrower | 07, Entering data, Not in this group: a report from a lesson of their own; they read and handle every report of the branch (task 11.56) | `src/modules/journal/roster-reports.test.ts > refuses a teacher of another journal, the Tutor of the class and a Head Teacher of the subject who do not teach the lesson, a student not in it and a lesson not held, writing nothing` |
| `POST /api/journal/roster-reports/:id/handled` | head_teacher, senior_head_teacher | subjects | 05, Roster reports: the people who place students; a Head Teacher and a Senior Head Teacher those of own subjects (task 11.56) | `src/modules/journal/roster-reports.test.ts > lists the reports for the Academic Vice Principal and the Head Teachers of the subject, open first, with the state filter, and refuses another subject’s` |
| `POST /api/journal/tutor-comments/:id/resolve` | tutor, class_teacher | class | 07, Entering data, Comments: "open until the Tutor or Class teacher of the class the student is in today (an acting one while set) resolves it"; 08, the Tutor row: "the open comments for the tutor on the students of own classes" | `src/modules/journal/tutor-comments.test.ts > resolves for the Tutor or Class teacher of the student’s class today only` |
| `POST /api/journal/unlocks/:unlockId/decide` | head_teacher, senior_head_teacher | subjects | 02, Head Teachers and Senior Head Teachers, Who approves: "A teacher's unlock ... goes to the Head Teacher of the subject"; the Senior Head Teacher of the subject sees it too | `src/modules/journal/scope-refusals.test.ts > lists, decides and withdraws only own requests and those of own subjects, refusing the rest and writing nothing, with a %s` |
| `POST /api/journal/unlocks/:unlockId/withdraw` | tutor, class_teacher, teacher, head_teacher, senior_head_teacher | own_requests | 02, Own requests; task 8.4: only the person who sent a request withdraws it | `src/modules/journal/scope-refusals.test.ts > lists, decides and withdraws only own requests and those of own subjects, refusing the rest and writing nothing, with a %s` |
| `POST /api/people/relatives/:id/show` | academic_vice_principal | narrower | edge/people, Personal data: the logged show is the Principal’s; a reader who sees the fields is refused it | `src/modules/people/relatives.test.ts > hides workplace and email from the Principal behind a logged show (decision 5)` |
| `POST /api/people/staff/:id/account/lock` | academic_vice_principal | narrower | edge/people, "Every account is created by an administrator": the Academic Vice Principal resets passwords and locks accounts only for Teachers, Tutors, Head Teachers and the Head Tutor of his branch | `src/modules/people/account-access.test.ts > refuses %s with nothing written`<br>`src/modules/people/account-access.test.ts > refuses a person whose only Teacher role has ended`<br>`src/modules/people/account-access.test.ts > %s: refuses the own account to both administrators` |
| `POST /api/people/staff/:id/account/lock` | super_admin | narrower | edge/people: "The system refuses to lock or remove the last active Super Admin"; not the own account (task 2.3c-1, decision 11) | `src/modules/people/account-access.test.ts > refuses to lock the only active one, and locks one of two`<br>`src/modules/people/account-access.test.ts > %s: refuses the own account to both administrators` |
| `POST /api/people/staff/:id/account/password-reset` | academic_vice_principal | narrower | edge/people, "Every account is created by an administrator": the Academic Vice Principal resets passwords and locks accounts only for Teachers, Tutors, Head Teachers and the Head Tutor of his branch | `src/modules/people/account-access.test.ts > refuses %s with nothing written`<br>`src/modules/people/account-access.test.ts > refuses a person whose only Teacher role has ended`<br>`src/modules/people/account-access.test.ts > %s: refuses the own account to both administrators` |
| `POST /api/people/staff/:id/account/password-reset` | super_admin | narrower | Task 2.3c-1, decision 11: not the own account | `src/modules/people/account-access.test.ts > %s: refuses the own account to both administrators` |
| `POST /api/people/staff/:id/account/second-step-reset` | academic_vice_principal | narrower | edge/people, two-step sign-in: "A Super Admin resets an Academic Vice Principal’s second step; another Super Admin resets a Super Admin’s" | `src/modules/people/account-access.test.ts > refuses the Academic Vice Principal always, with nothing written` |
| `POST /api/people/staff/:id/account/second-step-reset` | super_admin | narrower | edge/people: "another Super Admin resets a Super Admin’s" second step, never the own | `src/modules/people/account-access.test.ts > %s: refuses the own account to both administrators` |
| `POST /api/people/staff/:id/account/unlock` | academic_vice_principal | narrower | edge/people, "Every account is created by an administrator": the Academic Vice Principal resets passwords and locks accounts only for Teachers, Tutors, Head Teachers and the Head Tutor of his branch; not a lock of the Super Admin | `src/modules/people/account-access.test.ts > refuses %s with nothing written`<br>`src/modules/people/account-access.test.ts > refuses the Academic Vice Principal the undo of a Super Admin’s lock`<br>`src/modules/people/account-access.test.ts > %s: refuses the own account to both administrators` |
| `POST /api/people/staff/:id/account/unlock` | super_admin | narrower | Task 2.3c-1, decision 11: not the own account | `src/modules/people/account-access.test.ts > %s: refuses the own account to both administrators` |
| `POST /api/people/staff/:id/roles/:assignmentId/end` | super_admin | narrower | edge/people: "nobody can remove their own Super Admin role"; the last active Super Admin is not removed | `src/modules/people/staff-accounts.test.ts > refuses the end of one’s own Super Admin role`<br>`src/modules/people/staff-accounts.test.ts > refuses to end the role of the last one`<br>`src/modules/access/narrower-refusals.test.ts > refuses the Super Admin the end of their own Super Admin role while another is active, with nothing written` |
| `POST /api/people/staff/:id/status` | academic_vice_principal | narrower | Task 2.2a, decision 2 of pull request #53: the status of a staff record is the Super Admin’s | `src/modules/people/staff.test.ts > is the Super Admin's only` |
| `POST /api/people/staff/:id/status` | super_admin | narrower | edge/people: "The system refuses to lock or remove the last active Super Admin"; not the own record (task 2.2b, correction 5) | `src/modules/people/staff.test.ts > refuses the Super Admin setting their own record to inactive or left`<br>`src/modules/people/staff-accounts.test.ts > refuses to set the record of the last one inactive or left, today or later` |
| `POST /api/people/staff/export` | principal | narrower | edge/people: the Principal’s exports are "without contact and identity fields" (task 2.2c-1, decision 4) | `src/modules/people/exports.test.ts > leaves the phone out of the Principal's file, says so, and refuses a file of the phone only` |
| `POST /api/people/students/:id/identity` | tutor, class_teacher | class | edge/people-roles-accounts, Identity: Super Admin, Academic Vice Principal, Head Tutor; the Principal by a logged show; not the Tutor | `src/modules/classes/tutor-scope.test.ts > refuses the identity show to a Tutor`<br>`src/modules/people/students.test.ts > refuses the show to a reader who sees the identity or may not see it` |
| `POST /api/people/students/:id/identity` | head_teacher | subjects | edge/people-roles-accounts, Identity: not a reader; the show is the Principal’s | `src/modules/people/students.test.ts > refuses the show to a reader who sees the identity or may not see it` |
| `POST /api/people/students/:id/identity` | senior_head_teacher | subjects | edge/people-roles-accounts, Identity: not a reader; the show is the Principal’s | `src/modules/people/scope-refusals.test.ts > refuses the identity show to a Senior Head Teacher who reads the record, writing nothing` |
| `POST /api/people/students/:id/identity` | teacher | taught_students | 02, Teacher: "The students they teach ... and no other student" (task 3.6a, L48) | `src/modules/people/who-sees-what.test.ts > refuses the History and Relatives tabs, the export, the counter and the show` |
| `POST /api/people/students/:id/identity` | super_admin, academic_vice_principal, head_tutor, spiritual_vice_principal | narrower | edge/people, Personal data: the logged show is the Principal’s; the readers of Identity see it unhidden, the Spiritual VP may not see it | `src/modules/people/students.test.ts > refuses the show to a reader who sees the identity or may not see it` |
| `POST /api/people/students/export` | tutor, class_teacher | class | edge/people-roles-accounts: "A Tutor exports the students of own class with every field the Tutor reads about them, and no other class" | `src/modules/classes/tutor-scope.test.ts > refuses a file with no row of the own class, and the consent filter`<br>`src/modules/classes/tutor-scope.test.ts > writes the own class only, with every group the Tutor reads, and counts the rows left out`<br>`src/modules/people/who-sees-what.test.ts > exports own class only, all rows or ticked, never a taught student`<br>`src/modules/people/who-sees-what.test.ts > exports own class only, all rows or ticked` |
| `POST /api/people/students/export` | head_teacher, senior_head_teacher | branch | 02, Head Teacher: "Full student list across classes and groups; exports it with the Basic fields" | — |
| `POST /api/people/students/export` | principal | narrower | edge/people: the Principal’s exports are "without contact and identity fields", relatives included | `src/modules/people/student-exports.test.ts > leaves Contact and Identity out of the Principal’s file and names them`<br>`src/modules/people/student-exports.test.ts > leaves the relatives out of the Principal’s file and names them` |
| `POST /api/people/students/export` | head_teacher, senior_head_teacher | narrower | 02, Head Teacher: "Full student list across classes and groups; exports it with the Basic fields" | `src/modules/people/student-exports.test.ts > writes Basic columns only for the Head Teachers, without the score, whole branch` |
| `POST /api/plans/items/:itemId/clear` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plans.test.ts > refuses a write from everyone but the owner, leaving every row and the audit log` |
| `POST /api/plans/journals/:journalId/carried/:itemId/place` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plan-outcomes.test.ts > refuses a reader who does not own the plan the merge, the carry and the place (plan_scope), changing nothing` |
| `POST /api/plans/journals/:journalId/copy` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plans.test.ts > refuses a write from everyone but the owner, leaving every row and the audit log` |
| `POST /api/plans/journals/:journalId/export` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": the owner; the owner, 5 December 2026: a teacher reads own plans only, of a journal owned on some day of the quarter (plan-scope.ts); edge: "Plans export to PDF and Excel" | `src/modules/plans/plan-delivery.test.ts > exports a plan with its marks, and refuses a teacher who does not read it` |
| `POST /api/plans/journals/:journalId/export` | head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for the plan file of another branch’s journal or quarter and unknown ids, and refuses a Head Teacher of another subject`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the plan list, the item of a lesson, a plan file and the plan export, logging nothing` |
| `POST /api/plans/journals/:journalId/export` | senior_head_teacher | subjects | 02, Head Teacher: "Views journals and lesson plans of those subjects"; Senior Head Teacher: the same for own subjects in every branch | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the plan list, the item of a lesson, a plan file and the plan export, logging nothing` |
| `POST /api/plans/journals/:journalId/items` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plans.test.ts > refuses a write from everyone but the owner, leaving every row and the audit log` |
| `POST /api/plans/journals/:journalId/master-keep` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plan-masters.test.ts > refuses take and keep to anyone but the owner, the comparison and the parallel classes to another subject, and the list shows another subject nothing (permission review, must-fixes 3 and 4)` |
| `POST /api/plans/journals/:journalId/master-take` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plan-masters.test.ts > refuses take and keep to anyone but the owner, the comparison and the parallel classes to another subject, and the list shows another subject nothing (permission review, must-fixes 3 and 4)` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/carry` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plan-outcomes.test.ts > refuses a reader who does not own the plan the merge, the carry and the place (plan_scope), changing nothing` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/drop` | head_teacher | subjects | 02, Head Teacher: "Approves ... requests to edit a lesson plan after the window, for those subjects"; "Who approves" | `src/modules/plans/plan-outcomes.test.ts > lets the Head Teacher of the subject drop with a reason; the owner, another Head Teacher and a Teacher are refused`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the decision of a request, of the prepared request, by event and the drop of a not-covered item, changing nothing` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/drop` | senior_head_teacher | subjects | 02, Head Teacher: "Approves ... requests to edit a lesson plan after the window, for those subjects"; "Who approves" | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the decision of a request, of the prepared request, by event and the drop of a not-covered item, changing nothing` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/merge` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plan-outcomes.test.ts > refuses a reader who does not own the plan the merge, the carry and the place (plan_scope), changing nothing` |
| `POST /api/plans/journals/:journalId/requests` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plan-requests.test.ts > refuses a teacher of the subject and grade who does not own the plan every owner's route: ask, send, send prepared, finish, queue` |
| `POST /api/plans/journals/:journalId/requests/prepared` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plan-requests.test.ts > refuses a teacher of the subject and grade who does not own the plan every owner's route: ask, send, send prepared, finish, queue` |
| `POST /api/plans/journals/:journalId/requests/prepared/decide` | head_teacher, senior_head_teacher | subjects | 02, Head Teacher: "Approves ... requests to edit a lesson plan after the window, for those subjects"; "Who approves" | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the decision of a request, of the prepared request, by event and the drop of a not-covered item, changing nothing` |
| `POST /api/plans/journals/:journalId/separate` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plans.test.ts > refuses a write from everyone but the owner, leaving every row and the audit log` |
| `POST /api/plans/journals/:journalId/share` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plans.test.ts > refuses a write from everyone but the owner, leaving every row and the audit log` |
| `POST /api/plans/masters` | head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > refuses the writes of a master to every role but its keepers, and changes nothing`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `POST /api/plans/masters` | senior_head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject a master, the masters list, a new master of the subject, the comparison and the parallel classes` |
| `POST /api/plans/masters/:masterId/archive` | head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > refuses the writes of a master to every role but its keepers, and changes nothing` |
| `POST /api/plans/masters/:masterId/archive` | senior_head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > is kept by the Senior Head Teacher, read and copied in every branch, and refused to the others who keep branch masters` |
| `POST /api/plans/masters/:masterId/items` | head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > refuses the writes of a master to every role but its keepers, and changes nothing` |
| `POST /api/plans/masters/:masterId/items` | senior_head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > is kept by the Senior Head Teacher, read and copied in every branch, and refused to the others who keep branch masters` |
| `POST /api/plans/masters/:masterId/items/:itemId/remove` | head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > refuses the writes of a master to every role but its keepers, and changes nothing` |
| `POST /api/plans/masters/:masterId/items/:itemId/remove` | senior_head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > is kept by the Senior Head Teacher, read and copied in every branch, and refused to the others who keep branch masters` |
| `POST /api/plans/masters/:masterId/restore` | head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > refuses the writes of a master to every role but its keepers, and changes nothing` |
| `POST /api/plans/masters/:masterId/restore` | senior_head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > is kept by the Senior Head Teacher, read and copied in every branch, and refused to the others who keep branch masters` |
| `POST /api/plans/reports/export` | head_teacher | subjects | Task 8.8, decision 1: the plan reports of own subjects, the rest counted | `src/modules/plans/plan-delivery.test.ts > gives a Head Teacher who also teaches another subject the plans of the own subject only, counting the other, in every report and the file; a Senior Head Teacher the same`<br>`src/modules/plans/scope-refusals.test.ts > gives the owner of the plan, as the Head Teacher and then also the Senior Head Teacher of another subject, none of its progress, its requests or its report files` |
| `POST /api/plans/reports/export` | senior_head_teacher | subjects | Task 8.8, decision 1: the plan reports of own subjects, the rest counted | `src/modules/plans/scope-refusals.test.ts > gives the owner of the plan, as the Head Teacher and then also the Senior Head Teacher of another subject, none of its progress, its requests or its report files` |
| `POST /api/plans/requests/:requestId/decide` | head_teacher | subjects | 02, Head Teacher: "Approves ... requests to edit a lesson plan after the window, for those subjects"; "Who approves" | `src/modules/plans/plan-requests.test.ts > refuses the Head Teacher of another subject, and lets a new Head Teacher of the subject decide what waited for the earlier one`<br>`src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the decision of a request, of the prepared request, by event and the drop of a not-covered item, changing nothing` |
| `POST /api/plans/requests/:requestId/decide` | senior_head_teacher | subjects | 02, Head Teacher: "Approves ... requests to edit a lesson plan after the window, for those subjects"; "Who approves" | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the decision of a request, of the prepared request, by event and the drop of a not-covered item, changing nothing` |
| `POST /api/plans/requests/:requestId/finish` | teacher | own_requests | edge/lesson-plans: "The teacher can press \"finished\" to lock early" (the owner of the plan) | `src/modules/plans/plan-requests.test.ts > refuses a teacher of the subject and grade who does not own the plan every owner's route: ask, send, send prepared, finish, queue` |
| `POST /api/plans/requests/:requestId/send` | teacher | own_requests | 09: "The teacher only sends it" (the owner of the plan) | `src/modules/plans/plan-requests.test.ts > refuses a teacher of the subject and grade who does not own the plan every owner's route: ask, send, send prepared, finish, queue` |
| `POST /api/plans/requests/decide-event` | head_teacher, senior_head_teacher | subjects | 02, Head Teacher: "Approves ... requests to edit a lesson plan after the window, for those subjects"; "Who approves"; 09, Approving together (others counted, never named) | `src/modules/plans/scope-refusals.test.ts > refuses a Head Teacher and a Senior Head Teacher of another subject the decision of a request, of the prepared request, by event and the drop of a not-covered item, changing nothing` |
| `POST /api/results/early-warning/handled` | tutor, class_teacher | class | Task 9.4a: the Tutor marks the students of own classes handled (permission review, must-fix 1) | `src/modules/results/scope-refusals.test.ts > refuses the Tutor of another class the mark handled, writing nothing` |
| `POST /api/results/early-warning/handled` | teacher | own_lessons | Task 9.4a: the Teacher marks the entries of own journals handled | `src/modules/results/early-warning.test.ts > marks a reason handled with a note, audited, hides it, and refuses in order: 404 for each body id, 403 out of scope, 409 not listed` |
| `POST /api/results/rating/export` | tutor, class_teacher | class | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Tutor, own classes | `src/modules/results/rating.test.ts > opens each list only to its readers, decided in the route, and refuses the roles outside the area, with a %s`<br>`src/modules/results/scope-refusals.test.ts > refuses an export outside the scope of the Tutor, the Teacher and both Head Teachers, logging nothing` |
| `POST /api/results/rating/export` | head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Head Teacher, own subjects, one subject at a time | `src/modules/results/scope-refusals.test.ts > refuses an export outside the scope of the Tutor, the Teacher and both Head Teachers, logging nothing` |
| `POST /api/results/rating/export` | senior_head_teacher | subjects | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Senior Head Teacher, own subjects, one subject at a time | `src/modules/results/scope-refusals.test.ts > refuses an export outside the scope of the Tutor, the Teacher and both Head Teachers, logging nothing` |
| `POST /api/results/rating/export` | teacher | own_lessons | 08, Rating; rating.service.ts readers (task 9.3a, decisions 1 and 4): Teacher, the owner of the journal on the reference date | `src/modules/results/scope-refusals.test.ts > refuses an export outside the scope of the Tutor, the Teacher and both Head Teachers, logging nothing` |
| `POST /api/results/rating/export` | head_tutor | narrower | 08, Rating: the Head Tutor ranks the students of a class, not a journal in one subject nor the classes of the branch; an export holds only what the role may see (edge/people) | `src/modules/results/narrower-refusals.test.ts > refuses the Head Tutor the export of a subject list and of the classes list, with nothing logged` |
| `POST /api/results/reports/attendance/export` | tutor, class_teacher | class | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Tutor, the students of own classes | `src/modules/results/reports.test.ts > refuses an export outside the scope of the %s and both Head Teachers, logging nothing` |
| `POST /api/results/reports/export` | tutor, class_teacher | class | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Tutor, own classes; subject mastery of own class journals and groups wholly of own classes | `src/modules/results/reports.test.ts > refuses an export outside the scope of the %s and both Head Teachers, logging nothing` |
| `POST /api/results/reports/export` | head_teacher | subjects | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Head Teacher, own-subject columns and own subjects | `src/modules/results/reports.test.ts > refuses an export outside the scope of the %s and both Head Teachers, logging nothing` |
| `POST /api/results/reports/export` | senior_head_teacher | subjects | 08, Analytics in Release 1; reports.service.ts readers (task 9.3b-2, decision 1): Senior Head Teacher, own-subject columns and own subjects | `src/modules/results/reports.test.ts > refuses an export outside the scope of the %s and both Head Teachers, logging nothing` |
| `POST /api/timetable/views/export` | tutor, class_teacher | class | 06, Views and outputs, with the 5.9a scope: the Tutor prints own class, never the school (task 11.48) | `src/modules/timetable/views-export.test.ts > lets the Tutor print own class only, never the school, writing nothing for a refusal`<br>`src/modules/timetable/views-export.test.ts > lets a Class teacher print own class only, never the school, writing nothing for a refusal`<br>`src/modules/timetable/views-export.test.ts > writes none for a refusal or a PDF that could not be made, and sends no file` |
| `POST /api/timetable/views/export` | head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views-export.test.ts > refuses a Head Teacher of another subject the teachers of this one`<br>`src/modules/timetable/views-export.test.ts > writes none for a refusal or a PDF that could not be made, and sends no file` |
| `POST /api/timetable/views/export` | senior_head_teacher | subjects | 06, Views and outputs: "Head Teachers and Senior Head Teachers the teachers of their subjects" (5.9a decisions 3 and 4) | `src/modules/timetable/views-export.test.ts > lets a Senior Head Teacher print a teacher of own subject in the branch, nothing else`<br>`src/modules/timetable/scope-refusals.test.ts > refuses a Senior Head Teacher of another subject and a Teacher the file of another teacher, logging nothing` |
| `POST /api/timetable/views/export` | teacher | own_lessons | 02, Teacher: "Own timetable" (5.9a decision 3) | `src/modules/timetable/views-export.test.ts > lets a teacher print their own timetable and nobody else’s`<br>`src/modules/timetable/scope-refusals.test.ts > refuses a Senior Head Teacher of another subject and a Teacher the file of another teacher, logging nothing` |
| `POST /api/timetable/views/export` | head_tutor | narrower | 02, Head Tutor: the school and every class; no room, no other teacher (task 5.9a) | `src/modules/timetable/views-export.test.ts > lets the Head Tutor print the school and every class, no room and no other teacher` |
| `PUT /api/assistant/files` | teacher | branch | 02, Assistant: "with the person's session and chosen role: the same branch, subjects, own classes and own lessons … as the screens" (each read and step meets its own route's limit) | — |
| `PUT /api/journal/comments` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/comments` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/date` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/date` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/date` | head_teacher, senior_head_teacher | subjects | 07, Entering data, Rating exam: "The Head Teacher of the subject in the branch and its Senior Head Teacher oversee the exam as the Academic Vice Principal does" | `src/modules/journal/journal-locks.test.ts > lets the subject's Head Teacher and Senior Head Teacher set the date and total and correct entries after the lock, and refuses a Head Teacher of another subject or branch` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/not-held` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/not-held` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/not-held` | head_teacher, senior_head_teacher | subjects | 07, Entering data, Rating exam: "The Head Teacher of the subject in the branch and its Senior Head Teacher oversee the exam as the Academic Vice Principal does" | `src/modules/journal/journal-locks.test.ts > lets the subject's Head Teacher and Senior Head Teacher set the date and total and correct entries after the lock, and refuses a Head Teacher of another subject or branch` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/total` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/total` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/total` | head_teacher, senior_head_teacher | subjects | 07, Entering data, Rating exam: "The Head Teacher of the subject in the branch and its Senior Head Teacher oversee the exam as the Academic Vice Principal does" | `src/modules/journal/journal-locks.test.ts > lets the subject's Head Teacher and Senior Head Teacher set the date and total and correct entries after the lock, and refuses a Head Teacher of another subject or branch` |
| `PUT /api/journal/lessons/:lessonId/delivery` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/delivery` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/homework-given` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/homework-given` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/plan-works/:planWorkId/title` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/plan-works/:planWorkId/title` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/topic` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/topic` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/works/:workId/title` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/works/:workId/title` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/works/not-held` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/works/not-held` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/works/total` | tutor, class_teacher | own_lessons | 07, Who can do what, Tutor: "Enters attendance in own Maʼnaviyat soati and Homework slot journals"; 02, Tutor: holds those lessons of own class | `src/modules/journal/scope-refusals.test.ts > refuses the %s of the class every write of a graded lesson of the class, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/lessons/:lessonId/works/total` | teacher | own_lessons | 07, Who can do what, Teacher: "Enters and edits in own journals inside the edit period"; Substitute teacher: "Enters for the substituted lesson only" | `src/modules/journal/scope-refusals.test.ts > refuses a teacher of another journal every write of the lesson, its rating exam and its comments, writing nothing` |
| `PUT /api/journal/student-absences/:studentId/:date` | tutor, class_teacher | class | 02, Tutor: "Records the reason for an absence, without changing the mark" (own class; task 8.6) | `src/modules/journal/student-absences.test.ts > lets the Academic Vice Principal and the Super Admin write any class, and refuses a %s of another class and every other role` |
| `PUT /api/journal/student-absences/:studentId/:date/file` | tutor, class_teacher | class | 02, Tutor: "Records the reason for an absence, without changing the mark" (own class; task 8.6) | `src/modules/journal/exemption-files.test.ts > refuses a %s of another class, a Teacher and a Principal` |
| `PUT /api/people/staff/:id` | academic_vice_principal | narrower | edge/people, "A teacher changes their own email": phone, email and name by the Academic VP, the email only for the accounts whose passwords he may reset, never of the own record; every other field the Super Admin’s (task 2.2a, decision 2) | `src/modules/people/staff.test.ts > keeps every other field to the Super Admin`<br>`src/modules/people/staff-email.test.ts > refuses the Academic Vice Principal on accounts they may not reset, and on their own record`<br>`src/modules/people/staff-email.test.ts > is refused across branches: the Academic Vice Principal of another branch, and a person whose role is in another branch` |
| `PUT /api/people/staff/:id` | super_admin | narrower | edge/people: "nobody changes the email of their own record" | `src/modules/people/staff-email.test.ts > refuses a Super Admin on their own record and lets them change another Super Admin` |
| `PUT /api/people/staff/:id/branches` | academic_vice_principal | narrower | Task 2.2a, decision 2 of pull request #53: the branches of a staff record are the Super Admin’s | `src/modules/people/staff.test.ts > keeps them to the Super Admin and refuses an unknown branch` |
| `PUT /api/plans/items/:itemId` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plans.test.ts > refuses a write from everyone but the owner, leaving every row and the audit log` |
| `PUT /api/plans/items/:itemId/files` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plans.test.ts > refuses a write from everyone but the owner, leaving every row and the audit log` |
| `PUT /api/plans/journals/:journalId/queue` | teacher | own_lessons | edge/lesson-plans, "Who may read a plan?": "Only the owner edits" | `src/modules/plans/plan-requests.test.ts > refuses a teacher of the subject and grade who does not own the plan every owner's route: ask, send, send prepared, finish, queue` |
| `PUT /api/plans/masters/:masterId/items/:itemId` | head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > refuses the writes of a master to every role but its keepers, and changes nothing` |
| `PUT /api/plans/masters/:masterId/items/:itemId` | senior_head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > is kept by the Senior Head Teacher, read and copied in every branch, and refused to the others who keep branch masters` |
| `PUT /api/plans/masters/:masterId/order` | head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > refuses the writes of a master to every role but its keepers, and changes nothing` |
| `PUT /api/plans/masters/:masterId/order` | senior_head_teacher | subjects | 09, Master plans: "A Head Teacher can keep a master plan for one of their subjects"; "A Senior Head Teacher can keep one master for all branches" | `src/modules/plans/plan-masters.test.ts > is kept by the Senior Head Teacher, read and copied in every branch, and refused to the others who keep branch masters` |

## Records of another branch by id

For every id a route takes, in its path, its query or its body, the record it names and the tests that send another branch's id and an unknown one and see 404, with the rows of both branches and the audit log unchanged, or for a query filter none of the other branch's matching rows answered (`ROUTE_IDS`, `apps/api/src/testing/route-id-list.ts`; held complete by `route-ids.test.ts`, which reads the ids from the OpenAPI document). `school`: a record of the whole school; `own`: a record of the signed-in account, refused for another account; `none`: no record. A route with a request key also names the tests that repeat a used key with another branch's id.

| Route | Id | Record | Kind | Proved by |
| --- | --- | --- | --- | --- |
| `DELETE /api/auth/telegram-links/:linkId` | `path:linkId` | Telegram link | own | `src/modules/auth/telegram.test.ts > refuses without a session, another account’s chat, an unknown one, one already ended and a staff account` |
| `DELETE /api/auth/trusted-devices/:id` | `path:id` | trusted device (session) | own | `src/modules/auth/trusted-devices.test.ts > but not by another account: its id is answered as not found and stays signed in` |
| `DELETE /api/exemptions/:id/document` | `path:id` | exemption | branch | `src/modules/journal/exemption-files.test.ts > answers 404 for another branch’s and an unknown exemption, and 409 for a voided one` |
| `DELETE /api/feedback-reports/:id/handled` | `path:id` | feedback report | school | `src/modules/feedback/feedback-list.test.ts > answers 404 for an unknown report, and writes nothing` |
| `DELETE /api/journal/lessons/:lessonId/plan-works/:planWorkId` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `DELETE /api/journal/lessons/:lessonId/plan-works/:planWorkId` | `path:planWorkId` | plan work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `DELETE /api/journal/lessons/:lessonId/works/:workId` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `DELETE /api/journal/lessons/:lessonId/works/:workId` | `path:workId` | journal work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `DELETE /api/journal/student-absences/:studentId/:date/file` | `path:studentId` | student | branch | `src/modules/journal/exemption-files.test.ts > answers 404 for another branch’s student, an unknown student or date, a day with no reason or no category, and a file not there` |
| `DELETE /api/journal/student-absences/:studentId/:date/file` | `path:date` | school date | none | a school date in the path, with the student: it names no record of its own |
| `DELETE /api/people/staff/:id/photo` | `path:id` | staff | branch | `src/modules/people/staff-photos.test.ts > answers 404 for a vacancy, an unknown id and a person of another branch, also with no store` |
| `DELETE /api/people/students/:id/photo` | `path:id` | student | branch | `src/modules/people/student-photos.test.ts > answers 404 for a student of another branch and an unknown id on each route, also with no store` |
| `DELETE /api/plans/files/:fileId` | `path:fileId` | plan file | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `DELETE /api/timetable/versions/:id/load/:rowId` | `path:id` | timetable_version | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `DELETE /api/timetable/versions/:id/load/:rowId` | `path:rowId` | teaching_load_row | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing`<br>`src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown id of the teachers' query and of a row edit 404, also as the Super Admin` |
| `DELETE /api/timetable/versions/:id/locks/:lockId` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch’s, another version’s and an unknown id of the path and the body, changing nothing` |
| `DELETE /api/timetable/versions/:id/locks/:lockId` | `path:lockId` | timetable_lock | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch’s, another version’s and an unknown id of the path and the body, changing nothing` |
| `DELETE /api/timetable/versions/:id/pattern/:blockId` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, row and block, changing nothing` |
| `DELETE /api/timetable/versions/:id/pattern/:blockId` | `path:blockId` | pattern_block | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, row and block, changing nothing`<br>`src/modules/timetable/pattern.test.ts > answers 404 to a double of another branch's, another version's and an unknown row, and to a half of their pairs; the Principal is refused; nothing changes` |
| `DELETE /api/timetable/versions/:id/pins/:pinId` | `path:id` | timetable_version | branch | `src/modules/timetable/pins.test.ts > answers 404 for another branch's, another version's and an unknown version, row and pin, changing nothing` |
| `DELETE /api/timetable/versions/:id/pins/:pinId` | `path:pinId` | timetable_pin | branch | `src/modules/timetable/pins.test.ts > answers 404 for another branch's, another version's and an unknown version, row and pin, changing nothing` |
| `GET /api/assistant/all-conversations/:id` | `path:id` | assistant conversation | none | 02, Assistant, Audit: the Super Admin sees all of them, of every branch, by design, and can restore one; an unknown id is 404 (assistant-conversations.test.ts: "answers 404 for an unknown conversation on the Super Admin’s read", "refuses a restore of a conversation that is not archived (409) and of an unknown one (404)") |
| `GET /api/assistant/all-conversations/:id/files/:fileId` | `path:id` | assistant conversation | none | 02, Assistant, Audit: the Super Admin sees all of them, of every branch, by design, and can restore one; an unknown id is 404 (assistant-conversations.test.ts: "answers 404 for an unknown conversation on the Super Admin’s read", "refuses a restore of a conversation that is not archived (409) and of an unknown one (404)") |
| `GET /api/assistant/all-conversations/:id/files/:fileId` | `path:fileId` | assistant file | none | 02, Assistant, Audit: the Super Admin sees all of them, of every branch, by design, and can restore one; an unknown id is 404 (assistant-conversations.test.ts: "answers 404 for an unknown conversation on the Super Admin’s read", "refuses a restore of a conversation that is not archived (409) and of an unknown one (404)") |
| `GET /api/assistant/conversations/:id` | `path:id` | assistant conversation | own | `src/modules/assistant/assistant-conversations.test.ts > lists the person’s own conversations of every branch, and no other person’s (plan decision 9)` |
| `GET /api/assistant/files/:id` | `path:id` | assistant file | own | `src/modules/assistant/assistant-file-routes.test.ts > answers 404 for a file of another account, another branch, an unknown id, a role given up and an archived conversation` |
| `GET /api/audit/entries` | `query:recordId` | any record an entry names | branch | `src/modules/audit/audit-entries.test.ts > shows %s the entries of the branch and none of another`<br>`src/modules/audit/audit-entries.test.ts > does not show a relative linked only in another branch` |
| `GET /api/classes/:id` | `path:id` | class | branch | `src/modules/classes/classes.test.ts > answers 404 for another branch's class and an unknown one, with nothing changed` |
| `GET /api/classes/:id/members` | `path:id` | class | branch | `src/modules/classes/class-members.test.ts > answers 404 for a class or a student of another branch or unknown, changing nothing` |
| `GET /api/classes/tutor-contacts` | `query:journalId` | journal | branch | `src/modules/classes/tutor-contacts.test.ts > 2. refuses a class the teacher does not teach, and answers 404 for another branch and an unknown id` |
| `GET /api/classes/tutor-contacts` | `query:lessonId` | lesson | branch | `src/modules/classes/tutor-contacts.test.ts > 2. refuses a class the teacher does not teach, and answers 404 for another branch and an unknown id` |
| `GET /api/exemptions` | `query:classId` | class | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers no exemption of another branch to the filters of GET /api/exemptions` |
| `GET /api/exemptions` | `query:subjectId` | subject | school | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers no exemption of another branch to the filters of GET /api/exemptions` |
| `GET /api/exemptions` | `query:studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers no exemption of another branch to the filters of GET /api/exemptions` |
| `GET /api/exemptions` | `query:batchId` | exemption batch | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers no exemption of another branch to the filters of GET /api/exemptions` |
| `GET /api/exemptions/:id` | `path:id` | exemption | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an exemption of another branch on GET /api/exemptions/:id and its reason` |
| `GET /api/exemptions/:id/document` | `path:id` | exemption | branch | `src/modules/journal/exemption-files.test.ts > answers 404 for another branch’s and an unknown exemption, and 409 for a voided one` |
| `GET /api/exemptions/:id/reason` | `path:id` | exemption | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an exemption of another branch on GET /api/exemptions/:id and its reason` |
| `GET /api/exemptions/move-offers/:id/reason` | `path:id` | exemption move offer | branch | `src/modules/journal/exemption-files.test.ts > answers 404 for another branch’s and an unknown offer, writing nothing` |
| `GET /api/groups/:id` | `path:id` | group | branch | `src/modules/classes/groups.test.ts > answers another branch’s and an unknown group 404 on every path, changing nothing` |
| `GET /api/groups/:id/members` | `path:id` | group | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to the Students tab of another branch’s or an unknown group` |
| `GET /api/groups/:id/set` | `path:id` | group | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 for another branch’s or an unknown group, and names none of another branch’s groups or students`<br>`src/modules/classes/group-sets.test.ts > answers 404 for a set of an unknown group or another branch's` |
| `GET /api/groups/sets` | `query:subjectId` | subject | school | `src/modules/classes/other-branch-ids.test.ts > answers none of another branch’s sets for its year, a person of it, an unknown subject or year` |
| `GET /api/groups/sets` | `query:teacherId` | staff | branch | `src/modules/classes/other-branch-ids.test.ts > answers none of another branch’s sets for its year, a person of it, an unknown subject or year` |
| `GET /api/groups/sets` | `query:academicYearId` | academic year | branch | `src/modules/classes/other-branch-ids.test.ts > answers none of another branch’s sets for its year, a person of it, an unknown subject or year` |
| `GET /api/groups/slot-check` | `query:classIds` | class | branch | `src/modules/classes/groups.test.ts > lets the form ask for the shared slots before the save, and refuses an id outside the branch` |
| `GET /api/journal/class-attendance` | `query:classId` | class | branch | `src/modules/journal/class-attendance.test.ts > gives the Head Tutor, the Academic Vice Principal, the Principal and the Super Admin every class of the branch, never another branch’s or an unknown one` |
| `GET /api/journal/comments/history` | `query:studentId` | student | branch | `src/modules/journal/rating-readers.test.ts > answers 404 for every id of the comment history that the branch does not hold, and for a work of another lesson` |
| `GET /api/journal/comments/history` | `query:lessonId` | lesson | branch | `src/modules/journal/rating-readers.test.ts > answers 404 for every id of the comment history that the branch does not hold, and for a work of another lesson` |
| `GET /api/journal/comments/history` | `query:workId` | journal work | branch | `src/modules/journal/rating-readers.test.ts > answers 404 for every id of the comment history that the branch does not hold, and for a work of another lesson` |
| `GET /api/journal/comments/history` | `query:journalId` | journal | branch | `src/modules/journal/rating-readers.test.ts > answers 404 for every id of the comment history that the branch does not hold, and for a work of another lesson` |
| `GET /api/journal/comments/history` | `query:quarterId` | quarter | branch | `src/modules/journal/rating-readers.test.ts > answers 404 for every id of the comment history that the branch does not hold, and for a work of another lesson` |
| `GET /api/journal/discipline` | `query:departmentId` | department | school | 03: departments are of the whole school; the report keeps the teachers of the branch of the request |
| `GET /api/journal/discipline/items` | `query:departmentId` | department | school | `src/modules/journal/discipline-report.test.ts > keeps the Head Tutor to the Tutor subjects and a Head Teacher who also teaches to own subjects, in the items and the file, and answers 404 for an unknown department` |
| `GET /api/journal/discipline/items` | `query:teacherId` | staff | branch | `src/modules/journal/discipline-report.test.ts > answers 404 for a teacher outside the counts, unknown or of another branch, and for the teacher of another subject to a Head Teacher` |
| `GET /api/journal/exports/:exportId/file` | `path:exportId` | journal export | branch | `src/modules/journal/journal-exports.test.ts > is a job from one snapshot, one queued per person, with a link that works for 24 hours and access checked again at download` |
| `GET /api/journal/journals` | `query:yearId` | academic year | branch | `src/modules/journal/journals.test.ts > answers 404 for an unknown journal and for one of another branch` |
| `GET /api/journal/journals/:journalId` | `query:quarterId` | quarter | branch | `src/modules/journal/journals.test.ts > answers 404 for an unknown journal and for one of another branch` |
| `GET /api/journal/journals/:journalId` | `path:journalId` | journal | branch | `src/modules/journal/journals.test.ts > answers 404 for an unknown journal and for one of another branch` |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | `path:journalId` | journal | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | `path:quarterId` | quarter | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `GET /api/journal/journals/:journalId/rating/:quarterId/students/:studentId/history` | `path:studentId` | student | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `GET /api/journal/journals/:journalId/roster-reports` | `path:journalId` | journal | branch | `src/modules/journal/roster-reports.test.ts > answers 404 for another branch’s or an unknown lesson, student, journal and report, writing nothing` |
| `GET /api/journal/lessons/:lessonId/card` | `path:lessonId` | lesson | branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for the delivery of another branch’s or an unknown lesson, leaving every row of both branches` |
| `GET /api/journal/lessons/:lessonId/students/:studentId/history` | `path:lessonId` | lesson | branch | `src/modules/journal/attendance.test.ts > answers the lines of the cells the reader’s grid shows, attendance only for a Head Tutor, and refuses a substitute outside their lesson` |
| `GET /api/journal/lessons/:lessonId/students/:studentId/history` | `path:studentId` | student | branch | `src/modules/journal/attendance.test.ts > answers the lines of the cells the reader’s grid shows, attendance only for a Head Tutor, and refuses a substitute outside their lesson` |
| `GET /api/journal/roster-reports/:id` | `path:id` | roster report | branch | `src/modules/journal/roster-reports.test.ts > answers 404 for another branch’s or an unknown lesson, student, journal and report, writing nothing` |
| `GET /api/journal/student-absences` | `query:classId` | class | branch | `src/modules/journal/student-absences.test.ts > lists the days with a 0 or 3 or a reason, marks a 0 after being at school, and limits a %s to own classes` |
| `GET /api/journal/student-absences` | `query:quarter` | quarter | branch | `src/modules/journal/student-absences.test.ts > reads a quarter by id, a later one as nothing yet; another branch’s and an unknown one are 404` |
| `GET /api/journal/student-absences/:studentId/:date/file` | `path:studentId` | student | branch | `src/modules/journal/exemption-files.test.ts > answers 404 for another branch’s student, an unknown student or date, a day with no reason or no category, and a file not there` |
| `GET /api/journal/student-absences/:studentId/:date/file` | `path:date` | school date | none | a school date in the path, with the student: it names no record of its own |
| `GET /api/journal/support` | `query:studentId` | student | branch | `src/modules/journal/support-view.test.ts > lists a total and "not held" of the date’s works, and refuses another branch’s journal, a student with no membership and a date outside the year` |
| `GET /api/journal/support` | `query:journalId` | journal | branch | `src/modules/journal/support-view.test.ts > lists a total and "not held" of the date’s works, and refuses another branch’s journal, a student with no membership and a date outside the year` |
| `GET /api/people/branch-moves/:id/groups` | `query:classId` | class | branch | `src/modules/people/branch-moves.test.ts > answers 404 for a class of the sending branch, an unknown class, an unknown release and a release to another branch` |
| `GET /api/people/branch-moves/:id/groups` | `path:id` | branch move | branch | `src/modules/people/branch-moves.test.ts > answers 404 for a class of the sending branch, an unknown class, an unknown release and a release to another branch` |
| `GET /api/people/classes/:classId/parent-slips` | `path:classId` | class | branch | `src/modules/people/parent-accounts.test.ts > answers 404 for a class of another branch or unknown` |
| `GET /api/people/parents/:relativeId/account` | `path:relativeId` | relative | branch | `src/modules/people/parent-accounts.test.ts > answers 404 for a relative of another branch or unknown` |
| `GET /api/people/relatives/:id` | `path:id` | relative | branch | `src/modules/people/relatives.test.ts > answers 404 for a relative of another branch only and an unknown one` |
| `GET /api/people/staff/:id` | `path:id` | staff | branch | `src/modules/people/staff.test.ts > answers 404 for a record of another branch and for an unknown one, and changes nothing` |
| `GET /api/people/staff/:id/account` | `path:id` | staff | branch | `src/modules/people/staff-accounts.test.ts > answers 404 for a record of another branch and an unknown one` |
| `GET /api/people/staff/:id/account/access` | `path:id` | staff | branch | `src/modules/people/account-access.test.ts > answers 404 for another branch’s record, an unknown id and a vacancy` |
| `GET /api/people/staff/:id/account/suggestion` | `path:id` | staff | branch | `src/modules/people/staff-accounts.test.ts > answers 404 for a record of another branch and an unknown one` |
| `GET /api/people/staff/:id/availability` | `path:id` | staff | branch | `src/modules/people/availability-vacancies.test.ts > answers 404 for a record of another branch or an unknown one, changing nothing` |
| `GET /api/people/staff/:id/photo` | `path:id` | staff | branch | `src/modules/people/staff-photos.test.ts > answers 404 for a vacancy, an unknown id and a person of another branch, also with no store` |
| `GET /api/people/student-comments` | `query:classId` | class | branch | `src/modules/people/student-comments.test.ts > answers 404 for a class of another branch or an unknown one on the page, also as the Super Admin` |
| `GET /api/people/students/:id` | `path:id` | student | branch | `src/modules/people/students.test.ts > answers 404 for a student of another branch or an unknown id on every record route` |
| `GET /api/people/students/:id/card-link` | `path:id` | student | branch | `src/modules/people/student-cards.test.ts > answers 404 for a student of another branch and an unknown one on every route, with nothing written` |
| `GET /api/people/students/:id/comments` | `path:id` | student | branch | `src/modules/people/student-comments.test.ts > answers 404 for a student of another branch or an unknown one on every route, also as the Super Admin, with nothing written` |
| `GET /api/people/students/:id/history` | `path:id` | student | branch | `src/modules/people/other-branch-ids.test.ts > answers 404 to the History of a student of another branch or an unknown one`<br>`src/modules/people/branch-moves.test.ts > answers 404 to the History of a student of another branch, for the Super Admin too` |
| `GET /api/people/students/:id/leaving-results` | `path:id` | student | branch | `src/modules/journal/leaving-results.test.ts > answers 404 for another branch’s student and an unknown one` |
| `GET /api/people/students/:id/merge` | `path:id` | student | branch | `src/modules/people/student-merges.test.ts > answers 404 for another branch's path record and an unknown one on both routes, as the Super Admin, with nothing written` |
| `GET /api/people/students/:id/photo` | `path:id` | student | branch | `src/modules/people/student-photos.test.ts > answers 404 for a student of another branch and an unknown id on each route, also with no store` |
| `GET /api/people/students/:id/relatives` | `path:id` | student | branch | `src/modules/people/relatives.test.ts > answers 404 for a student of another branch and an unknown one` |
| `GET /api/people/vacancies/:id` | `path:id` | vacancy | branch | `src/modules/people/availability-vacancies.test.ts > answer 404 for a vacancy of another branch, an unknown id and a person, changing nothing` |
| `GET /api/plans` | `query:yearId` | academic year | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `GET /api/plans/files/:fileId` | `path:fileId` | plan file | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `GET /api/plans/journals/:journalId` | `query:quarterId` | quarter | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `GET /api/plans/journals/:journalId` | `path:journalId` | journal | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `GET /api/plans/journals/:journalId/master-compare` | `query:quarterId` | quarter | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/journals/:journalId/master-compare` | `path:journalId` | journal | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/lessons/:lessonId` | `path:lessonId` | lesson | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown lesson, and writes nothing` |
| `GET /api/plans/masters` | `query:yearId` | academic year | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/masters` | `query:subjectId` | subject | school | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/masters` | `query:journalId` | journal | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/masters` | `query:quarterId` | quarter | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/masters/:masterId` | `path:masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/parallel` | `query:subjectId` | subject | school | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/parallel` | `query:quarterId` | quarter | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `GET /api/plans/reports/completeness` | `query:quarterId` | quarter | branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for a quarter of another branch or an unknown one, in every report and the file, logging nothing` |
| `GET /api/plans/reports/completeness` | `query:departmentId` | department | school | 03: departments are of the whole school; the filter keeps the plans of the branch of the request |
| `GET /api/plans/reports/completeness` | `query:teacherId` | staff | branch | `src/modules/plans/plan-delivery.test.ts > answers none of another branch’s plans to a teacher filter of another branch or an unknown one, in every report and the file` |
| `GET /api/plans/reports/progress` | `query:quarterId` | quarter | branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for a quarter of another branch or an unknown one, in every report and the file, logging nothing` |
| `GET /api/plans/reports/progress` | `query:departmentId` | department | school | 03: departments are of the whole school; the filter keeps the plans of the branch of the request |
| `GET /api/plans/reports/progress` | `query:teacherId` | staff | branch | `src/modules/plans/plan-delivery.test.ts > answers none of another branch’s plans to a teacher filter of another branch or an unknown one, in every report and the file` |
| `GET /api/plans/reports/requests` | `query:quarterId` | quarter | branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for a quarter of another branch or an unknown one, in every report and the file, logging nothing` |
| `GET /api/plans/reports/requests` | `query:departmentId` | department | school | 03: departments are of the whole school; the filter keeps the plans of the branch of the request |
| `GET /api/plans/reports/requests` | `query:teacherId` | staff | branch | `src/modules/plans/plan-delivery.test.ts > answers none of another branch’s plans to a teacher filter of another branch or an unknown one, in every report and the file` |
| `GET /api/plans/requests` | `query:yearId` | academic year | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `GET /api/plans/windows` | `query:yearId` | academic year | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown quarter on open and extend, and writes nothing` |
| `GET /api/portal/children/:studentId/announcements` | `path:studentId` | child of the own family | own | `src/modules/announcements/announcements.test.ts > answers 404 for another family’s child, a link off, an unlinked relative and a child who left` |
| `GET /api/portal/children/:studentId/attendance` | `path:studentId` | child of the own family | own | `src/modules/portal/portal.test.ts > every route of a child refuses a child out of scope with 404` |
| `GET /api/portal/children/:studentId/files/:fileId` | `path:studentId` | child of the own family | own | `src/modules/portal/portal.test.ts > every route of a child refuses a child out of scope with 404`<br>`src/modules/portal/portal.test.ts > the files of homework` |
| `GET /api/portal/children/:studentId/files/:fileId` | `path:fileId` | file of a homework the child’s page lists | own | `src/modules/portal/portal.test.ts > the files of homework` |
| `GET /api/portal/children/:studentId/grades` | `path:studentId` | child of the own family | own | `src/modules/portal/portal.test.ts > every route of a child refuses a child out of scope with 404` |
| `GET /api/portal/children/:studentId/grades` | `query:quarter` | quarter of the child’s year | own | `src/modules/portal/portal-grades.test.ts > answers 404 for a quarter of another year or branch, and 400 for an unknown field` |
| `GET /api/portal/children/:studentId/homework` | `path:studentId` | child of the own family | own | `src/modules/portal/portal.test.ts > every route of a child refuses a child out of scope with 404` |
| `GET /api/portal/children/:studentId/rating` | `path:studentId` | child of the own family | own | `src/modules/portal/portal.test.ts > every route of a child refuses a child out of scope with 404` |
| `GET /api/portal/children/:studentId/rating` | `query:quarter` | started quarter of the child’s year | own | `src/modules/portal/portal-rating.test.ts > answers 404 for a quarter not started, of another year or of another branch, and 400 for an unknown field` |
| `GET /api/portal/children/:studentId/timetable` | `path:studentId` | child of the own family | own | `src/modules/portal/portal.test.ts > every route of a child refuses a child out of scope with 404` |
| `GET /api/results/branch-summary` | `query:quarterId` | quarter | branch | `src/modules/results/home-pages.test.ts > refuses the Academic Vice Principal and a Teacher (403), and answers 404 for another branch's or an unknown quarter` |
| `GET /api/results/closing` | `query:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row` |
| `GET /api/results/closing/:quarterId/recalculation` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's and an unknown quarter and journal, the rows and the audit log unchanged` |
| `GET /api/results/early-warning` | `query:quarterId` | quarter | branch | `src/modules/results/early-warning.test.ts > marks a reason handled with a note, audited, hides it, and refuses in order: 404 for each body id, 403 out of scope, 409 not listed` |
| `GET /api/results/early-warning` | `query:classId` | class | branch | `src/modules/results/early-warning.test.ts > cuts the list to one own class of a Tutor, refuses another class, and answers 404 for another branch's` |
| `GET /api/results/rating/choices` | `query:yearId` | academic year | branch | `src/modules/results/rating.test.ts > answers 404 for a quarter, journal or class unknown or of another branch, and for an attendance-only journal` |
| `GET /api/results/rating/class` | `query:quarterId` | quarter | branch | `src/modules/results/rating.test.ts > answers 404 for a quarter, journal or class unknown or of another branch, and for an attendance-only journal` |
| `GET /api/results/rating/class` | `query:classId` | class | branch | `src/modules/results/rating.test.ts > answers 404 for a quarter, journal or class unknown or of another branch, and for an attendance-only journal` |
| `GET /api/results/rating/classes` | `query:quarterId` | quarter | branch | `src/modules/results/rating.test.ts > answers 404 for a quarter, journal or class unknown or of another branch, and for an attendance-only journal` |
| `GET /api/results/rating/subject` | `query:quarterId` | quarter | branch | `src/modules/results/rating.test.ts > answers 404 for a quarter, journal or class unknown or of another branch, and for an attendance-only journal` |
| `GET /api/results/rating/subject` | `query:journalId` | journal | branch | `src/modules/results/rating.test.ts > answers 404 for a quarter, journal or class unknown or of another branch, and for an attendance-only journal` |
| `GET /api/results/reports/attendance` | `query:classId` | class | branch | `src/modules/results/reports.test.ts > gives the %s own classes only, refuses another class (403), and answers 404 for a class, subject or teacher unknown or of another branch` |
| `GET /api/results/reports/attendance` | `query:subjectId` | subject | school | `src/modules/results/reports.test.ts > gives the %s own classes only, refuses another class (403), and answers 404 for a class, subject or teacher unknown or of another branch` |
| `GET /api/results/reports/attendance` | `query:teacherId` | staff | branch | `src/modules/results/reports.test.ts > gives the %s own classes only, refuses another class (403), and answers 404 for a class, subject or teacher unknown or of another branch` |
| `GET /api/results/reports/choices` | `query:yearId` | academic year | branch | `src/modules/results/reports.test.ts > answers 404 for a quarter, class or subject unknown or of another branch, and for an attendance-only subject in mastery` |
| `GET /api/results/reports/results-table` | `query:quarterId` | quarter | branch | `src/modules/results/reports.test.ts > answers 404 for a quarter, class or subject unknown or of another branch, and for an attendance-only subject in mastery` |
| `GET /api/results/reports/results-table` | `query:classId` | class | branch | `src/modules/results/reports.test.ts > answers 404 for a quarter, class or subject unknown or of another branch, and for an attendance-only subject in mastery` |
| `GET /api/results/reports/subject-mastery` | `query:quarterId` | quarter | branch | `src/modules/results/reports.test.ts > answers 404 for a quarter, class or subject unknown or of another branch, and for an attendance-only subject in mastery` |
| `GET /api/results/reports/subject-mastery` | `query:subjectId` | subject | school | `src/modules/results/reports.test.ts > answers 404 for a quarter, class or subject unknown or of another branch, and for an attendance-only subject in mastery` |
| `GET /api/results/reports/subject-mastery` | `query:classId` | class | branch | `src/modules/results/reports.test.ts > answers 404 for a quarter, class or subject unknown or of another branch, and for an attendance-only subject in mastery` |
| `GET /api/results/reports/subject-mastery` | `query:teacherId` | staff | branch | `src/modules/results/reports.test.ts > answers 404 for a quarter, class or subject unknown or of another branch, and for an attendance-only subject in mastery` |
| `GET /api/results/students/:id` | `query:yearId` | academic year | branch | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/results/students/:id` | `path:id` | student | branch | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/results/students/:id/attendance` | `query:yearId` | academic year | branch | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/results/students/:id/attendance` | `path:id` | student | branch | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/results/students/:id/lessons` | `query:subjectId` | subject | school | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/results/students/:id/lessons` | `query:quarterId` | quarter | branch | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/results/students/:id/lessons` | `path:id` | student | branch | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/results/students/:id/tabs` | `path:id` | student | branch | `src/modules/results/student-results.test.ts > refuses the lessons of a subject the reader does not read, and answers 404 for another branch’s or an unknown id` |
| `GET /api/setup/day-templates/:id` | `path:id` | day template | branch | `src/modules/setup/day-templates.test.ts > answer 404 for a template of another branch or an unknown one, and change nothing` |
| `GET /api/setup/subjects/:id/quarter-weights` | `path:id` | subject | school | `src/modules/setup/subjects.test.ts > of another branch's quarter or year, or an unknown one, are not found; nothing is written` |
| `GET /api/setup/subjects/:id/quarter-weights` | `query:yearId` | academic year | branch | `src/modules/setup/subjects.test.ts > of another branch's quarter or year, or an unknown one, are not found; nothing is written` |
| `GET /api/setup/transfer-dates` | `query:academicYearId` | academic year | branch | `src/modules/setup/transfer-dates.test.ts > answers 404 for a year or a date of another branch and an unknown one, writing nothing` |
| `GET /api/student-cards/:key` | `path:key` | student card key | none | 04, Student cards: "the same answer as a key that never existed"; plan decision 3 of #482; refused in student-card-page.test.ts |
| `GET /api/student-cards/:key/photo` | `path:key` | student card key | none | 04, Student cards: "the same answer as a key that never existed"; plan decision 3 of #482; refused in student-card-page.test.ts |
| `GET /api/timetable/absences/:id/journals/:journalId/substitutes` | `path:id` | absence | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing` |
| `GET /api/timetable/absences/:id/journals/:journalId/substitutes` | `path:journalId` | journal | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing` |
| `GET /api/timetable/absences/:id/lessons` | `path:id` | absence | branch | `src/modules/timetable/absences.test.ts > answers 404 for another branch’s absence, an unknown one and a person not of the branch, and 422 for a vacancy` |
| `GET /api/timetable/day` | `query:classId` | class | branch | `src/modules/timetable/day-changes.test.ts > answers 404 for a class of another branch and an unknown one, as the Academic Vice Principal and the Super Admin` |
| `GET /api/timetable/exams/:id` | `path:id` | exam | branch | `src/modules/timetable/exams.test.ts > lists the branch’s exams of a range, a cancelled one marked, for the Principal; another branch’s exam is 404` |
| `GET /api/timetable/history` | `query:academicYearId` | academic_year | branch | `src/modules/timetable/versions-history.test.ts > answers 404 for another branch's year and an unknown one` |
| `GET /api/timetable/lessons/:id/correction-teachers` | `path:id` | lesson | branch | `src/modules/timetable/day-changes.test.ts > is refused to the Principal, and answers 404 for another branch’s or an unknown lesson, teacher and room, as the Academic Vice Principal and the Super Admin; nothing changes` |
| `GET /api/timetable/lessons/:id/history` | `path:id` | lesson | branch | `src/modules/timetable/forced-deletes.test.ts > is refused to a Teacher and answers 404 for another branch’s and an unknown lesson` |
| `GET /api/timetable/lessons/:id/substitutes` | `path:id` | lesson | branch | `src/modules/timetable/substitutions.test.ts > answers 404 for another branch's or an unknown lesson and teacher, as the Academic Vice Principal and the Super Admin, and changes nothing` |
| `GET /api/timetable/reports/load` | `query:departmentId` | department | school | `src/modules/timetable/load-report.test.ts > lists the invigilations of the week apart, counting for no lesson, answers 404 for an unknown department, and exports the report once logged` |
| `GET /api/timetable/room-closures/:id/lessons` | `path:id` | room_closure | branch | `src/modules/timetable/room-closures.test.ts > answers 404 for another branch’s closure and an unknown one, and for a room of another branch or unknown, with nothing written` |
| `GET /api/timetable/vacancies/:id/journals/:journalId/substitutes` | `path:id` | staff | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing` |
| `GET /api/timetable/vacancies/:id/journals/:journalId/substitutes` | `path:journalId` | journal | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing` |
| `GET /api/timetable/versions/:id/compare` | `path:id` | timetable_version | branch | `src/modules/timetable/versions-history.test.ts > answers 404 for another branch's and an unknown version, in the path and in `with`` |
| `GET /api/timetable/versions/:id/compare` | `query:with` | timetable_version | branch | `src/modules/timetable/versions-history.test.ts > answers 404 for another branch's and an unknown version, in the path and in `with`` |
| `GET /api/timetable/versions/:id/grid` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, row and block, changing nothing` |
| `GET /api/timetable/versions/:id/load` | `path:id` | timetable_version | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `GET /api/timetable/versions/:id/load/import-template` | `path:id` | timetable_version | branch | `src/modules/timetable/load-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `GET /api/timetable/versions/:id/load/teachers` | `path:id` | timetable_version | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `GET /api/timetable/versions/:id/load/teachers` | `query:classId` | class | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown id of the teachers' query and of a row edit 404, also as the Super Admin` |
| `GET /api/timetable/versions/:id/load/teachers` | `query:groupId` | group | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown id of the teachers' query and of a row edit 404, also as the Super Admin` |
| `GET /api/timetable/versions/:id/load/teachers` | `query:subjectId` | subject | school | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown id of the teachers' query and of a row edit 404, also as the Super Admin` |
| `GET /api/timetable/versions/:id/out-of-date` | `path:id` | timetable_version | branch | `src/modules/timetable/out-of-date.test.ts > answers 404 for a version of another branch or an unknown one, and changes nothing` |
| `GET /api/timetable/versions/:id/pattern/import-template` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `GET /api/timetable/versions/:id/publish-check` | `path:id` | timetable_version | branch | `src/modules/timetable/publish.test.ts > answers 404 for another branch's version and an unknown one, and changes nothing` |
| `GET /api/timetable/versions/:id/readiness` | `path:id` | timetable_version | branch | `src/modules/timetable/readiness.test.ts > answers 404 for another branch's version and an unknown one, changing nothing, and 403 to a Teacher` |
| `GET /api/timetable/versions/:id/totals` | `path:id` | timetable_version | branch | `src/modules/timetable/load-blocks.test.ts > answers 404 for another branch's version and an unknown one, also to the Super Admin, and nothing to a Teacher` |
| `GET /api/timetable/versions/:id/withdraw-check` | `path:id` | timetable_version | branch | `src/modules/timetable/day-changes.test.ts > refuses the check as the withdraw: a draft, another branch’s and an unknown id; the Principal reads it` |
| `GET /api/timetable/views/class` | `query:classId` | class | branch | `src/modules/timetable/views.test.ts > answers 404 for another branch’s and an unknown class, teacher and room` |
| `GET /api/timetable/views/room` | `query:roomId` | room | branch | `src/modules/timetable/views.test.ts > answers 404 for another branch’s and an unknown class, teacher and room` |
| `GET /api/timetable/views/teacher` | `query:staffId` | staff | branch | `src/modules/timetable/views.test.ts > answers 404 for another branch’s and an unknown class, teacher and room`<br>`src/modules/timetable/views.test.ts > answers 404 for another branch’s vacancy and shows a vacancy of the branch` |
| `PATCH /api/exemptions/:id` | `path:id` | exemption | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an exemption of another branch on every change of /api/exemptions/:id` |
| `PATCH /api/exemptions/:id` | `body:subjectIds` | subject | school | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of PATCH /api/exemptions/:id and its edit/preview` |
| `PATCH /api/exemptions/:id` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of PATCH /api/exemptions/:id and its edit/preview` |
| `PATCH /api/exemptions/:id` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of PATCH /api/exemptions/:id and its edit/preview` |
| `PATCH /api/exemptions/:id` | `body:groupAnswers.groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `PATCH /api/exemptions/:id` | `body:groupAnswers.groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `PATCH /api/exemptions/:id` | `body:groupAnswers.notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `PATCH /api/people/relatives/:id` | `path:id` | relative | branch | `src/modules/people/relatives.test.ts > is refused to the Principal, and answers 404 for another branch`<br>`src/modules/people/relative-owners.test.ts > answers 404 to a new owner on a relative or a student of another branch and an unknown one` |
| `PATCH /api/people/relatives/:id` | `body:newOwner.previousId` | relative | none | 04, Close relatives, and edge/close-relatives: the holder of a phone found by the phone match, in any branch; checked against the phone sent (relative_phone_changed), never read for the request |
| `PATCH /api/people/students/:id/relatives/:relativeId` | `path:id` | student | branch | `src/modules/people/relatives.test.ts > answers 404 for the links of another branch, and refuses the readers` |
| `PATCH /api/people/students/:id/relatives/:relativeId` | `path:relativeId` | relative | branch | `src/modules/people/relatives.test.ts > answers 404 for the links of another branch, and refuses the readers` |
| `PATCH /api/plans/masters/:masterId` | `path:masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `PATCH /api/setup/calendar-entries/:id` | `path:id` | calendar entry | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `PATCH /api/setup/calendar-entries/:id` | `body:dayTemplateId` | day template | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `PATCH /api/setup/calendar-entries/:id` | `body:dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `PATCH /api/setup/calendar-entries/:id` | `body:dayDecisions[].blockId` | pattern block | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `PATCH /api/setup/calendar-entries/:id` | `body:dayKeeps[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `PATCH /api/setup/calendar-entries/:id` | `body:examBlocks[].examId` | exam | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `PATCH /api/setup/calendar-entries/:id` | `body:examBlocks[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `PATCH /api/setup/calendar-entries/:id` | `body:groupBlocks[].groupIds` | group | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `PATCH /api/setup/day-templates/:id` | `path:id` | day template | branch | `src/modules/setup/day-templates.test.ts > answer 404 for a template of another branch or an unknown one, and change nothing` |
| `PATCH /api/setup/slot-types/:id` | `path:id` | slot type | branch | `src/modules/setup/slot-types.test.ts > answer 404 for a slot type of another branch or an unknown one, and change nothing in either branch` |
| `PATCH /api/timetable/absences/:id` | `path:id` | absence | branch | `src/modules/timetable/absences.test.ts > answers 404 for another branch’s absence, an unknown one and a person not of the branch, and 422 for a vacancy` |
| `PATCH /api/timetable/room-closures/:id` | `path:id` | room_closure | branch | `src/modules/timetable/room-closures.test.ts > answers 404 for another branch’s closure and an unknown one, and for a room of another branch or unknown, with nothing written` |
| `PATCH /api/timetable/versions/:id` | `path:id` | timetable_version | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing`<br>`src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown id of the teachers' query and of a row edit 404, also as the Super Admin` |
| `PATCH /api/timetable/versions/:id/load/:rowId` | `path:id` | timetable_version | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `PATCH /api/timetable/versions/:id/load/:rowId` | `path:rowId` | teaching_load_row | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `PATCH /api/timetable/versions/:id/load/:rowId` | `body:teacherId` | staff | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing`<br>`src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown id of the teachers' query and of a row edit 404, also as the Super Admin` |
| `PATCH /api/timetable/versions/:id/load/:rowId` | `body:roomId` | room | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing`<br>`src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown id of the teachers' query and of a row edit 404, also as the Super Admin` |
| `POST /api/announcements` | `body:audience<kind=classes>.classIds` | class of the audience | branch | `src/modules/announcements/announcements.test.ts > writes for grades and classes of the branch; another branch’s or an unknown class is 404`<br>`repeat: src/modules/announcements/announcements.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/announcements/:id/archive` | `path:id` | announcement | branch | `src/modules/announcements/announcements.test.ts > answers 404 for another branch’s and an unknown id, the Super Admin included` |
| `POST /api/announcements/:id/restore` | `path:id` | announcement | branch | `src/modules/announcements/announcements.test.ts > answers 404 for another branch’s and an unknown id, the Super Admin included` |
| `POST /api/assistant/all-conversations/:id/restore` | `path:id` | assistant conversation | none | 02, Assistant, Audit: the Super Admin sees all of them, of every branch, by design, and can restore one; an unknown id is 404 (assistant-conversations.test.ts: "answers 404 for an unknown conversation on the Super Admin’s read", "refuses a restore of a conversation that is not archived (409) and of an unknown one (404)") |
| `POST /api/assistant/proposals/:id/confirm` | `path:id` | assistant proposal | own | `src/modules/assistant/assistant-confirm-refusals.test.ts > answers 404 for an unknown proposal, another person’s and the own one in another branch, to Confirm and Decline alike, with every row unchanged` |
| `POST /api/assistant/proposals/:id/decline` | `path:id` | assistant proposal | own | `src/modules/assistant/assistant-confirm-refusals.test.ts > answers 404 for an unknown proposal, another person’s and the own one in another branch, to Confirm and Decline alike, with every row unchanged` |
| `POST /api/assistant/proposals/:id/undo` | `path:id` | assistant proposal | own | `src/modules/assistant/assistant-undo.test.ts > answers 404 for an unknown proposal, another person’s and the own one in another branch, with every row unchanged` |
| `POST /api/assistant/questions` | `body:conversationId` | assistant conversation | own | `src/modules/assistant/assistant-conversations.test.ts > refuses a question on a conversation of another branch, of another person and an unknown one (404): nothing stored, nothing counted` |
| `POST /api/assistant/questions` | `body:files` | assistant file | own | `src/modules/assistant/assistant-file-routes.test.ts > refuses a question with a file of another branch, another account, one already sent, an old one and an unknown one (404): nothing stored` |
| `POST /api/assistant/questions` | `body:voice` | assistant file | own | `src/modules/assistant/assistant-file-routes.test.ts > refuses a question with a file of another branch, another account, one already sent, an old one and an unknown one (404): nothing stored` |
| `POST /api/audit/entries/:id/show` | `path:id` | audit entry | branch | `src/modules/audit/audit-entries.test.ts > answers 404 to an entry the reader may not read, and logs nothing` |
| `POST /api/classes` | `body:mainRoomId` | room | branch | `src/modules/classes/classes.test.ts > answers 404 for a year or a room of another branch or unknown, with nothing written` |
| `POST /api/classes` | `body:academicYearId` | academic year | branch | `src/modules/classes/classes.test.ts > answers 404 for a year or a room of another branch or unknown, with nothing written` |
| `POST /api/classes/:id/archive` | `path:id` | class | branch | `src/modules/classes/classes.test.ts > answers 404 for another branch's class and an unknown one, with nothing changed` |
| `POST /api/classes/:id/members` | `path:id` | class | branch | `src/modules/classes/class-members.test.ts > answers 404 for a class or a student of another branch or unknown, changing nothing`<br>`src/modules/classes/class-groups.test.ts > answers 404 to "Put into a class" for a class or a student of another branch or unknown, changing nothing` |
| `POST /api/classes/:id/members` | `body:students[].id` | student | branch | `src/modules/classes/class-members.test.ts > answers 404 for a class or a student of another branch or unknown, changing nothing`<br>`src/modules/classes/class-groups.test.ts > answers 404 to "Put into a class" for a class or a student of another branch or unknown, changing nothing` |
| `POST /api/classes/:id/members` | `body:groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/:id/members` | `body:groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/:id/members` | `body:notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/:id/members/:memberId/withdraw` | `path:id` | class | branch | `src/modules/classes/class-members.test.ts > answers 404 for a member of another class, of another branch or unknown` |
| `POST /api/classes/:id/members/:memberId/withdraw` | `path:memberId` | class membership | branch | `src/modules/classes/class-members.test.ts > answers 404 for a member of another class, of another branch or unknown` |
| `POST /api/classes/:id/restore` | `path:id` | class | branch | `src/modules/classes/classes.test.ts > answers 404 for another branch's class and an unknown one, with nothing changed` |
| `POST /api/classes/:id/tutors` | `path:id` | class | branch | `src/modules/classes/class-tutors.test.ts > answers 404 for another branch's class or assignment and unknown ones, with nothing written` |
| `POST /api/classes/:id/tutors` | `body:assignmentId` | assignment | branch | `src/modules/classes/class-tutors.test.ts > answers 404 for another branch's class or assignment and unknown ones, with nothing written` |
| `POST /api/classes/:id/tutors/:tutorId/end` | `path:id` | class | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to the end of a Tutor for another branch’s or an unknown class, changing nothing` |
| `POST /api/classes/:id/tutors/:tutorId/end` | `path:tutorId` | class tutor | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to the end of another branch’s or an unknown Tutor row, changing nothing` |
| `POST /api/classes/:id/tutors/preview` | `path:id` | class | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to the preview of a Tutor for another branch’s or an unknown class, changing nothing` |
| `POST /api/classes/:id/tutors/preview` | `body:assignmentId` | assignment | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to the preview of a Tutor for another branch’s or an unknown assignment, changing nothing` |
| `POST /api/classes/export` | `body:ids` | class | branch | `src/modules/classes/classes.test.ts > answers 404 for a class of another branch or an unknown one, with nothing written` |
| `POST /api/classes/transfers` | `body:studentId` | student | branch | `src/modules/people/class-transfers.test.ts > answers 404 for a student, a class or a move it cannot see, and changes nothing` |
| `POST /api/classes/transfers` | `body:toClassId` | class | branch | `src/modules/people/class-transfers.test.ts > answers 404 for a student, a class or a move it cannot see, and changes nothing` |
| `POST /api/classes/transfers` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > answers 404 for a seen entry of another branch or an unknown one, and changes nothing` |
| `POST /api/classes/transfers` | `body:groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/transfers` | `body:groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/transfers` | `body:notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/transfers/:id/cancel` | `path:id` | student move | branch | `src/modules/people/class-transfers.test.ts > answers 404 for a student, a class or a move it cannot see, and changes nothing`<br>`src/modules/journal/journal-transfers.test.ts > on the cancel and undo of class and group moves and of a leaving, with journal rows in both branches` |
| `POST /api/classes/transfers/:id/change` | `path:id` | student move | branch | `src/modules/people/class-transfers.test.ts > answers 404 for a student, a class or a move it cannot see, and changes nothing` |
| `POST /api/classes/transfers/:id/change` | `body:toClassId` | class | branch | `src/modules/people/class-transfers.test.ts > answers 404 for a student, a class or a move it cannot see, and changes nothing` |
| `POST /api/classes/transfers/:id/change` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on the change of a scheduled class move` |
| `POST /api/classes/transfers/:id/change` | `body:groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/transfers/:id/change` | `body:groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/transfers/:id/change` | `body:notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/classes/transfers/:id/undo` | `path:id` | student move | branch | `src/modules/people/class-transfers.test.ts > answers 404 for a student, a class or a move it cannot see, and changes nothing`<br>`src/modules/journal/journal-transfers.test.ts > on the cancel and undo of class and group moves and of a leaving, with journal rows in both branches` |
| `POST /api/exemptions` | `body:studentIds` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of POST /api/exemptions and its preview`<br>`repeat: src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a repeat of a used key of POST /api/exemptions with an id of another branch, never the stored answer` |
| `POST /api/exemptions` | `body:subjectIds` | subject | school | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of POST /api/exemptions and its preview` |
| `POST /api/exemptions` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of POST /api/exemptions and its preview`<br>`repeat: src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a repeat of a used key of POST /api/exemptions with an id of another branch, never the stored answer` |
| `POST /api/exemptions` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of POST /api/exemptions and its preview`<br>`repeat: src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a repeat of a used key of POST /api/exemptions with an id of another branch, never the stored answer` |
| `POST /api/exemptions/:id/edit/preview` | `path:id` | exemption | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an exemption of another branch on every change of /api/exemptions/:id` |
| `POST /api/exemptions/:id/edit/preview` | `body:subjectIds` | subject | school | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of PATCH /api/exemptions/:id and its edit/preview` |
| `POST /api/exemptions/:id/edit/preview` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of PATCH /api/exemptions/:id and its edit/preview` |
| `POST /api/exemptions/:id/edit/preview` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of PATCH /api/exemptions/:id and its edit/preview` |
| `POST /api/exemptions/:id/end` | `path:id` | exemption | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an exemption of another branch on every change of /api/exemptions/:id` |
| `POST /api/exemptions/:id/end` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of /api/exemptions/:id/end and its preview` |
| `POST /api/exemptions/:id/end` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of /api/exemptions/:id/end and its preview` |
| `POST /api/exemptions/:id/end` | `body:groupAnswers.groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/:id/end` | `body:groupAnswers.groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/:id/end` | `body:groupAnswers.notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/:id/end/preview` | `path:id` | exemption | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an exemption of another branch on every change of /api/exemptions/:id` |
| `POST /api/exemptions/:id/end/preview` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of /api/exemptions/:id/end and its preview` |
| `POST /api/exemptions/:id/end/preview` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of /api/exemptions/:id/end and its preview` |
| `POST /api/exemptions/:id/void` | `path:id` | exemption | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an exemption of another branch on every change of /api/exemptions/:id` |
| `POST /api/exemptions/:id/void` | `body:groupAnswers.groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/:id/void` | `body:groupAnswers.groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/:id/void` | `body:groupAnswers.notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/:id/void/preview` | `path:id` | exemption | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an exemption of another branch on every change of /api/exemptions/:id` |
| `POST /api/exemptions/batches/:batchId/end` | `path:batchId` | exemption batch | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a batch of another branch on every change of /api/exemptions/batches/:batchId` |
| `POST /api/exemptions/batches/:batchId/end` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of /api/exemptions/batches/:batchId/end and its preview` |
| `POST /api/exemptions/batches/:batchId/end` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of /api/exemptions/batches/:batchId/end and its preview` |
| `POST /api/exemptions/batches/:batchId/end` | `body:groupAnswers.groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/batches/:batchId/end` | `body:groupAnswers.groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/batches/:batchId/end` | `body:groupAnswers.notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/batches/:batchId/end/preview` | `path:batchId` | exemption batch | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a batch of another branch on every change of /api/exemptions/batches/:batchId` |
| `POST /api/exemptions/batches/:batchId/end/preview` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of /api/exemptions/batches/:batchId/end and its preview` |
| `POST /api/exemptions/batches/:batchId/end/preview` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of /api/exemptions/batches/:batchId/end and its preview` |
| `POST /api/exemptions/batches/:batchId/void` | `path:batchId` | exemption batch | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a batch of another branch on every change of /api/exemptions/batches/:batchId` |
| `POST /api/exemptions/batches/:batchId/void` | `body:groupAnswers.groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/batches/:batchId/void` | `body:groupAnswers.groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/batches/:batchId/void` | `body:groupAnswers.notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/exemptions/batches/:batchId/void/preview` | `path:batchId` | exemption batch | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a batch of another branch on every change of /api/exemptions/batches/:batchId` |
| `POST /api/exemptions/move-offers/:id/confirm` | `path:id` | exemption move offer | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an offer of another branch on /api/exemptions/move-offers/:id confirm, its preview and drop` |
| `POST /api/exemptions/move-offers/:id/confirm` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a student and a lesson of another branch in the choices of /api/exemptions/move-offers/:id/confirm` |
| `POST /api/exemptions/move-offers/:id/confirm` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for a student and a lesson of another branch in the choices of /api/exemptions/move-offers/:id/confirm` |
| `POST /api/exemptions/move-offers/:id/confirm/preview` | `path:id` | exemption move offer | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an offer of another branch on /api/exemptions/move-offers/:id confirm, its preview and drop` |
| `POST /api/exemptions/move-offers/:id/drop` | `path:id` | exemption move offer | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for an offer of another branch on /api/exemptions/move-offers/:id confirm, its preview and drop` |
| `POST /api/exemptions/preview` | `body:studentIds` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of POST /api/exemptions and its preview` |
| `POST /api/exemptions/preview` | `body:subjectIds` | subject | school | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of POST /api/exemptions and its preview` |
| `POST /api/exemptions/preview` | `body:choices[].studentId` | student | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of POST /api/exemptions and its preview` |
| `POST /api/exemptions/preview` | `body:choices[].lessonId` | lesson | branch | `src/modules/journal/exemptions-other-branch-ids.test.ts > answers 404 for every id of another branch in the body of POST /api/exemptions and its preview` |
| `POST /api/feedback-reports/:id/handled` | `path:id` | feedback report | school | `src/modules/feedback/feedback-list.test.ts > answers 404 for an unknown report, and writes nothing` |
| `POST /api/forced-deletes/:id/restore` | `path:id` | forced delete store row | branch | `src/modules/timetable/forced-deletes.test.ts > is refused to the Academic Vice Principal, the Principal and a Teacher (the harness tries every role), and answers 404 for another branch’s and an unknown id`<br>`src/modules/setup/place-forced-deletes.test.ts > is refused to the Academic Vice Principal, the Principal and a Teacher, and answers 404 for another branch’s and an unknown id`<br>`repeat: src/modules/timetable/forced-deletes.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/groups` | `body:classIds` | class | branch | `src/modules/classes/groups.test.ts > answers a class, a subject or a year of another branch or unknown in the body 404, changing nothing` |
| `POST /api/groups` | `body:academicYearId` | academic year | branch | `src/modules/classes/groups.test.ts > answers a class, a subject or a year of another branch or unknown in the body 404, changing nothing` |
| `POST /api/groups` | `body:subjectId` | subject | school | `src/modules/classes/groups.test.ts > answers a class, a subject or a year of another branch or unknown in the body 404, changing nothing` |
| `POST /api/groups/:id/archive` | `path:id` | group | branch | `src/modules/classes/groups.test.ts > answers another branch’s and an unknown group 404 on every path, changing nothing` |
| `POST /api/groups/:id/members` | `path:id` | group | branch | `src/modules/classes/group-members.test.ts > answers 404 for a group or a student of another branch or unknown, changing nothing` |
| `POST /api/groups/:id/members` | `body:students[].id` | student | branch | `src/modules/classes/group-members.test.ts > answers 404 for a group or a student of another branch or unknown, changing nothing` |
| `POST /api/groups/:id/members/:memberId/move` | `path:id` | group | branch | `src/modules/people/group-transfers.test.ts > answers 404 for another branch’s or an unknown group, member, target group or move, the rows of both branches unchanged`<br>`src/modules/classes/group-set-keys.test.ts > refuses another branch: its header 403, its group, member or move id with the own header 404, changing nothing` |
| `POST /api/groups/:id/members/:memberId/move` | `path:memberId` | group membership | branch | `src/modules/people/group-transfers.test.ts > answers 404 for another branch’s or an unknown group, member, target group or move, the rows of both branches unchanged`<br>`src/modules/classes/group-set-keys.test.ts > refuses another branch: its header 403, its group, member or move id with the own header 404, changing nothing` |
| `POST /api/groups/:id/members/:memberId/move` | `body:toGroupId` | group | branch | `src/modules/people/group-transfers.test.ts > answers 404 for another branch’s or an unknown group, member, target group or move, the rows of both branches unchanged`<br>`src/modules/classes/group-set-keys.test.ts > refuses another branch: its header 403, its group, member or move id with the own header 404, changing nothing` |
| `POST /api/groups/:id/members/:memberId/move` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on a group move of a set and the change of its move` |
| `POST /api/groups/:id/members/:memberId/reviewed` | `path:id` | group | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to reviewed for another branch’s or an unknown group, changing nothing` |
| `POST /api/groups/:id/members/:memberId/reviewed` | `path:memberId` | group membership | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to reviewed for another branch’s or an unknown member row, changing nothing` |
| `POST /api/groups/:id/members/:memberId/take-out` | `path:id` | group | branch | `src/modules/classes/group-sets.test.ts > answers 404 for a member of another group, of another branch or unknown, changing nothing` |
| `POST /api/groups/:id/members/:memberId/take-out` | `path:memberId` | group membership | branch | `src/modules/classes/group-sets.test.ts > answers 404 for a member of another group, of another branch or unknown, changing nothing` |
| `POST /api/groups/:id/members/:memberId/take-out` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/classes/group-sets.test.ts > answers 404 for a seen entry of another branch or an unknown one on a take-out, changing nothing` |
| `POST /api/groups/:id/members/:memberId/withdraw` | `path:id` | group | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to withdraw for another branch’s or an unknown group, changing nothing` |
| `POST /api/groups/:id/members/:memberId/withdraw` | `path:memberId` | group membership | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 to withdraw for another branch’s or an unknown member row, changing nothing` |
| `POST /api/groups/:id/restore` | `path:id` | group | branch | `src/modules/classes/groups.test.ts > answers another branch’s and an unknown group 404 on every path, changing nothing` |
| `POST /api/groups/:id/set/automatic` | `path:id` | group | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 for another branch’s or an unknown group and places none of another branch’s students, changing nothing there` |
| `POST /api/groups/export` | `body:ids` | group | branch | `src/modules/classes/other-branch-ids.test.ts > answers 404 for another branch’s or an unknown group, logging nothing` |
| `POST /api/groups/moves/:moveId/cancel` | `path:moveId` | student move | branch | `src/modules/people/group-transfers.test.ts > answers 404 for another branch’s or an unknown group, member, target group or move, the rows of both branches unchanged`<br>`src/modules/classes/group-set-keys.test.ts > refuses another branch: its header 403, its group, member or move id with the own header 404, changing nothing` |
| `POST /api/groups/moves/:moveId/change` | `path:moveId` | student move | branch | `src/modules/people/group-transfers.test.ts > answers 404 for another branch’s or an unknown group, member, target group or move, the rows of both branches unchanged`<br>`src/modules/classes/group-set-keys.test.ts > refuses another branch: its header 403, its group, member or move id with the own header 404, changing nothing` |
| `POST /api/groups/moves/:moveId/change` | `body:toGroupId` | group | branch | `src/modules/people/group-transfers.test.ts > answers 404 for another branch’s or an unknown group, member, target group or move, the rows of both branches unchanged` |
| `POST /api/groups/moves/:moveId/change` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on a group move of a set and the change of its move` |
| `POST /api/groups/moves/:moveId/undo` | `path:moveId` | student move | branch | `src/modules/people/group-transfers.test.ts > answers 404 for another branch’s or an unknown group, member, target group or move, the rows of both branches unchanged`<br>`src/modules/classes/group-set-keys.test.ts > refuses another branch: its header 403, its group, member or move id with the own header 404, changing nothing` |
| `POST /api/groups/transfers` | `body:studentId` | student | branch | `src/modules/people/group-transfers.test.ts > answers 404 for a student, a group row, a group or a move it cannot see`<br>`src/modules/people/group-transfers.test.ts > answers 404 for ids of another branch on every route, the rows of both branches unchanged` |
| `POST /api/groups/transfers` | `body:memberId` | group membership | branch | `src/modules/people/group-transfers.test.ts > answers 404 for a student, a group row, a group or a move it cannot see`<br>`src/modules/people/group-transfers.test.ts > answers 404 for ids of another branch on every route, the rows of both branches unchanged` |
| `POST /api/groups/transfers` | `body:toGroupId` | group | branch | `src/modules/people/group-transfers.test.ts > answers 404 for a student, a group row, a group or a move it cannot see` |
| `POST /api/groups/transfers` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on a group move and the change of a scheduled one` |
| `POST /api/groups/transfers/:id/cancel` | `path:id` | student move | branch | `src/modules/people/group-transfers.test.ts > answers 404 for a student, a group row, a group or a move it cannot see`<br>`src/modules/people/group-transfers.test.ts > answers 404 for ids of another branch on every route, the rows of both branches unchanged`<br>`src/modules/journal/journal-transfers.test.ts > on the cancel and undo of class and group moves and of a leaving, with journal rows in both branches` |
| `POST /api/groups/transfers/:id/change` | `path:id` | student move | branch | `src/modules/people/group-transfers.test.ts > answers 404 for a student, a group row, a group or a move it cannot see`<br>`src/modules/people/group-transfers.test.ts > answers 404 for ids of another branch on every route, the rows of both branches unchanged` |
| `POST /api/groups/transfers/:id/change` | `body:toGroupId` | group | branch | `src/modules/people/group-transfers.test.ts > answers 404 for ids of another branch on every route, the rows of both branches unchanged` |
| `POST /api/groups/transfers/:id/change` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on a group move and the change of a scheduled one` |
| `POST /api/groups/transfers/:id/undo` | `path:id` | student move | branch | `src/modules/people/group-transfers.test.ts > answers 404 for a student, a group row, a group or a move it cannot see`<br>`src/modules/people/group-transfers.test.ts > answers 404 for ids of another branch on every route, the rows of both branches unchanged`<br>`src/modules/journal/journal-transfers.test.ts > on the cancel and undo of class and group moves and of a leaving, with journal rows in both branches` |
| `POST /api/integration-keys` | `body:staffRecordIds` | staff record | none | task 10.9, decision 2 of pull request #368: the Super Admin puts on a key people of any branch; an unknown one is 404 (integration-keys.test.ts > answers 404 for an unknown staff record on create and on a people change, and writes nothing) |
| `POST /api/integration-keys/:id/revoke` | `path:id` | integration key | school | `src/modules/access/integration-keys.test.ts > answers 404 for an unknown key on each route, and writes nothing` |
| `POST /api/journal/discipline/export` | `body:departmentId` | department | school | `src/modules/journal/discipline-report.test.ts > keeps the Head Tutor to the Tutor subjects and a Head Teacher who also teaches to own subjects, in the items and the file, and answers 404 for an unknown department` |
| `POST /api/journal/exports` | `body:quarterId` | quarter | branch | `src/modules/journal/journal-exports.test.ts > repeats a key: the stored answer for the same account, 409 for another, 404 and 403 checked first`<br>`repeat: src/modules/journal/journal-exports.test.ts > repeats a key: the stored answer for the same account, 409 for another, 404 and 403 checked first` |
| `POST /api/journal/journals/:journalId/export` | `path:journalId` | journal | branch | `src/modules/journal/journal-exports.test.ts > answers 404 for an unknown journal and a quarter of another branch, and writes nothing in either branch` |
| `POST /api/journal/journals/:journalId/export` | `body:quarterId` | quarter | branch | `src/modules/journal/journal-exports.test.ts > answers 404 for an unknown journal and a quarter of another branch, and writes nothing in either branch` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/entries` | `path:journalId` | journal | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/entries` | `path:quarterId` | quarter | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/entries` | `body:studentId` | student | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/unlocks` | `path:journalId` | journal | branch | `src/modules/journal/journal-locks.test.ts > answers 404 with every row and the audit unchanged, as the Super Admin too` |
| `POST /api/journal/journals/:journalId/rating/:quarterId/unlocks` | `path:quarterId` | quarter | branch | `src/modules/journal/journal-locks.test.ts > answers 404 with every row and the audit unchanged, as the Super Admin too` |
| `POST /api/journal/lessons/:lessonId/all-present` | `path:lessonId` | lesson | branch | `src/modules/journal/attendance.test.ts > is refused before the start, on a cancelled lesson, on a lesson with no teacher recorded, outside the scope and for another branch` |
| `POST /api/journal/lessons/:lessonId/attendance` | `path:lessonId` | lesson | branch | `src/modules/journal/attendance.test.ts > refuses marks 4 and 5, a stale version, a student not expected and a student of another branch`<br>`repeat: src/modules/journal/journal-saves.test.ts > refuses a key used for other input, from another account, with another branch’s or an unknown lesson, from a refused role, and a save without a key` |
| `POST /api/journal/lessons/:lessonId/attendance` | `body:saves[].studentId` | student | branch | `src/modules/journal/attendance.test.ts > refuses marks 4 and 5, a stale version, a student not expected and a student of another branch`<br>`repeat: src/modules/journal/journal-saves.test.ts > refuses a key used for other input, from another account, with another branch’s or an unknown lesson, from a refused role, and a save without a key` |
| `POST /api/journal/lessons/:lessonId/copy-attendance` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-saves.test.ts > refuses the first lesson and a single lesson, a cancelled first lesson, outside the scope, and another branch’s or an unknown lesson` |
| `POST /api/journal/lessons/:lessonId/not-graded` | `path:lessonId` | lesson | branch | `src/modules/journal/lesson-status.test.ts > "Not graded" refuses a work with no total, a locked lesson without an unlock, another teacher, and ids it does not know; a typed number and a clear end it` |
| `POST /api/journal/lessons/:lessonId/not-graded` | `body:workIds` | journal work | branch | `src/modules/journal/lesson-status.test.ts > "Not graded" refuses a work with no total, a locked lesson without an unlock, another teacher, and ids it does not know; a typed number and a clear end it` |
| `POST /api/journal/lessons/:lessonId/scores` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were`<br>`repeat: src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were`<br>`repeat: src/modules/journal/journal-saves.test.ts > refuses a key used for other input, from another account, with another branch’s or an unknown lesson, from a refused role, and a save without a key` |
| `POST /api/journal/lessons/:lessonId/scores` | `body:saves[].studentId` | student | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were`<br>`repeat: src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were`<br>`repeat: src/modules/journal/journal-saves.test.ts > refuses a key used for other input, from another account, with another branch’s or an unknown lesson, from a refused role, and a save without a key` |
| `POST /api/journal/lessons/:lessonId/scores` | `body:saves[].column.workId` | journal work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were`<br>`repeat: src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were`<br>`repeat: src/modules/journal/journal-saves.test.ts > refuses a key used for other input, from another account, with another branch’s or an unknown lesson, from a refused role, and a save without a key` |
| `POST /api/journal/lessons/:lessonId/scores` | `body:saves[].column.planWorkId` | plan work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were`<br>`repeat: src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `POST /api/journal/lessons/:lessonId/scores` | `body:saves[].column.sourceLessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were`<br>`repeat: src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `POST /api/journal/lessons/:lessonId/undo` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-saves.test.ts > refuses an undo beyond the largest action, before the start, on a cancelled lesson, outside the scope, and ids of another branch or unknown` |
| `POST /api/journal/lessons/:lessonId/undo` | `body:students[].studentId` | student | branch | `src/modules/journal/journal-saves.test.ts > refuses an undo beyond the largest action, before the start, on a cancelled lesson, outside the scope, and ids of another branch or unknown` |
| `POST /api/journal/lessons/:lessonId/undo` | `body:students[].cells[].workId` | journal work | branch | `src/modules/journal/journal-saves.test.ts > refuses an undo beyond the largest action, before the start, on a cancelled lesson, outside the scope, and ids of another branch or unknown` |
| `POST /api/journal/lessons/:lessonId/unlocks` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-locks.test.ts > answers 404 with every row and the audit unchanged, as the Super Admin too` |
| `POST /api/journal/lessons/:lessonId/works` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `POST /api/journal/orphans/:lessonId/assign` | `path:lessonId` | lesson | branch | `src/modules/journal/lesson-status.test.ts > refuses an inactive teacher and the caller’s own staff record, lists no orphan lesson of another branch, and answers 404 for a lesson, a staff record or an assignment of another branch or unknown, leaving every row of both branches as it was` |
| `POST /api/journal/orphans/:lessonId/assign` | `body:staffId` | staff | branch | `src/modules/journal/lesson-status.test.ts > refuses an inactive teacher and the caller’s own staff record, lists no orphan lesson of another branch, and answers 404 for a lesson, a staff record or an assignment of another branch or unknown, leaving every row of both branches as it was` |
| `POST /api/journal/orphans/assignments/:assignmentId/withdraw` | `path:assignmentId` | orphan lesson assignment | branch | `src/modules/journal/lesson-status.test.ts > refuses an inactive teacher and the caller’s own staff record, lists no orphan lesson of another branch, and answers 404 for a lesson, a staff record or an assignment of another branch or unknown, leaving every row of both branches as it was` |
| `POST /api/journal/roster-reports` | `body:lessonId` | lesson | branch | `src/modules/journal/roster-reports.test.ts > answers 404 for another branch’s or an unknown lesson, student, journal and report, writing nothing` |
| `POST /api/journal/roster-reports` | `body:studentId` | student | branch | `src/modules/journal/roster-reports.test.ts > answers 404 for another branch’s or an unknown lesson, student, journal and report, writing nothing` |
| `POST /api/journal/roster-reports/:id/handled` | `path:id` | roster report | branch | `src/modules/journal/roster-reports.test.ts > answers 404 for another branch’s or an unknown lesson, student, journal and report, writing nothing` |
| `POST /api/journal/tutor-comments/:id/resolve` | `path:id` | journal comment | branch | `src/modules/journal/tutor-comments.test.ts > answers 404 for another branch’s or an unknown comment, writing nothing` |
| `POST /api/journal/unlocks/:unlockId/decide` | `path:unlockId` | journal unlock | branch | `src/modules/journal/journal-locks.test.ts > answers 404 with every row and the audit unchanged, as the Super Admin too` |
| `POST /api/journal/unlocks/:unlockId/withdraw` | `path:unlockId` | journal unlock | branch | `src/modules/journal/journal-locks.test.ts > answers 404 with every row and the audit unchanged, as the Super Admin too` |
| `POST /api/notifications/:id/read` | `path:id` | notification | own | `src/modules/notifications/notifications.test.ts > only among the own: another account's is not found, and stays unread` |
| `POST /api/people/branch-moves/:id/accept` | `path:id` | branch move | branch | `src/modules/people/branch-moves.test.ts > answers 404 for the sending branch's class and group, unknown ids, an unknown subject and a release not to the branch, with nothing written in either branch` |
| `POST /api/people/branch-moves/:id/accept` | `body:classId` | class | branch | `src/modules/people/branch-moves.test.ts > answers 404 for the sending branch's class and group, unknown ids, an unknown subject and a release not to the branch, with nothing written in either branch` |
| `POST /api/people/branch-moves/:id/accept` | `body:groups[].subjectId` | subject | school | `src/modules/people/branch-moves.test.ts > answers 404 for the sending branch's class and group, unknown ids, an unknown subject and a release not to the branch, with nothing written in either branch` |
| `POST /api/people/branch-moves/:id/accept` | `body:groups[].groupId` | group | branch | `src/modules/people/branch-moves.test.ts > answers 404 for the sending branch's class and group, unknown ids, an unknown subject and a release not to the branch, with nothing written in either branch` |
| `POST /api/people/branch-moves/:id/accept` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on a late accept, for a third branch's entry and an unknown one` |
| `POST /api/people/branch-moves/:id/accept` | `body:notPlaced` | subject | school | `src/modules/people/branch-moves.test.ts > answers 404 for the sending branch's class and group, unknown ids, an unknown subject and a release not to the branch, with nothing written in either branch` |
| `POST /api/people/branch-moves/:id/cancel` | `path:id` | branch move | branch | `src/modules/people/branch-moves.test.ts > cancels an open release once, and answers 404 to the receiving branch`<br>`src/modules/people/branch-moves.test.ts > answers 404 to a cancel by the Super Admin in the receiving or a third branch` |
| `POST /api/people/branch-moves/:id/decline` | `path:id` | branch move | branch | `src/modules/people/branch-moves.test.ts > answers 404 for the sending branch's class and group, unknown ids, an unknown subject and a release not to the branch, with nothing written in either branch`<br>`src/modules/people/branch-moves.test.ts > answers 404 to a decline of an unknown release` |
| `POST /api/people/classes/:classId/parent-slips` | `path:classId` | class | branch | `src/modules/people/parent-accounts.test.ts > answers 404 for a class of another branch or unknown` |
| `POST /api/people/classes/:classId/parent-slips` | `body:printAgain` | relative | branch | `src/modules/people/parent-accounts.test.ts > answers 404 for a "print again" relative of another branch or unknown` |
| `POST /api/people/classes/:classId/parent-slips` | `body:only` | relative | branch | `src/modules/people/parent-accounts.test.ts > answers 404 for a chosen relative of another branch, of another class, or unknown` |
| `POST /api/people/families/confirm` | `body:families[].studentIds` | student | branch | `src/modules/people/families.test.ts > answers 404 for a student of another branch, an unknown one and an unknown or unlinked relative, with both branches unchanged`<br>`repeat: src/modules/people/families.test.ts > answers a repeat of the key with the stored list, refuses it from another account and checks every repeat again` |
| `POST /api/people/families/confirm` | `body:families[].relativeId` | relative | branch | `src/modules/people/families.test.ts > answers 404 for a student of another branch, an unknown one and an unknown or unlinked relative, with both branches unchanged`<br>`repeat: src/modules/people/families.test.ts > answers a repeat of the key with the stored list, refuses it from another account and checks every repeat again` |
| `POST /api/people/parent-accounts/family-switch` | `body:seen` | account | none | Decision 8 of #422: the confirm switches off exactly the preview; an id that is not in the list is refused 409 family_switch_changed |
| `POST /api/people/parent-accounts/logins-to-remake` | `body:accounts[].accountId` | account | none | Decision 6 of #419: the confirm renames exactly the preview; an id that is not in the list read again is refused 409 parent_logins_changed |
| `POST /api/people/parents/:relativeId/password-reset` | `path:relativeId` | relative | branch | `src/modules/people/parent-accounts.test.ts > answers 404 for a relative of another branch or unknown` |
| `POST /api/people/parents/:relativeId/telegram-unlink` | `path:relativeId` | relative | branch | `src/modules/auth/telegram.test.ts > answers 404 for a relative of another branch or unknown` |
| `POST /api/people/parents/:relativeId/telegram-unlink` | `body:linkId` | Telegram link | own | `src/modules/auth/telegram.test.ts > answers 404 for a chat of another account or unknown, with nothing changed` |
| `POST /api/people/relatives/:id/merge` | `path:id` | relative | branch | `src/modules/people/relative-owners.test.ts > answers 404 for a path id or an otherId of another branch and an unknown one`<br>`src/modules/people/relative-owners.test.ts > answers 404 to the Super Admin for a path id outside the branch of the request and unknown ids` |
| `POST /api/people/relatives/:id/merge` | `body:otherId` | relative | branch | `src/modules/people/relative-owners.test.ts > answers 404 for a path id or an otherId of another branch and an unknown one`<br>`src/modules/people/relative-owners.test.ts > answers 404 to the Super Admin for a path id outside the branch of the request and unknown ids` |
| `POST /api/people/relatives/:id/report` | `path:id` | relative | branch | `src/modules/people/personal-data.test.ts > answers 404 for a person of another branch, an unknown id and a vacancy, writing nothing` |
| `POST /api/people/relatives/:id/show` | `path:id` | relative | branch | `src/modules/people/relatives.test.ts > hides workplace and email from the Principal behind a logged show (decision 5)` |
| `POST /api/people/relatives/export` | `body:ids` | relative | branch | `src/modules/people/parent-accounts.test.ts > exports the rows of the filters only, logged with the filters and the row count` |
| `POST /api/people/staff` | `body:divisions[].divisionId` | division | school | 03: "Division: one list for the whole school"; departments are of a division |
| `POST /api/people/staff` | `body:divisions[].departmentId` | department | school | 03: "Division: one list for the whole school"; departments are of a division |
| `POST /api/people/staff/:id/account` | `path:id` | staff | branch | `src/modules/people/staff-accounts.test.ts > answers 404 for a record of another branch and an unknown one` |
| `POST /api/people/staff/:id/account/lock` | `path:id` | staff | branch | `src/modules/people/account-access.test.ts > %s: 404 and account_missing with nothing written` |
| `POST /api/people/staff/:id/account/own` | `path:id` | staff | branch | `src/modules/people/staff-accounts.test.ts > answers 404 for a record of another branch, an unknown id and a vacancy` |
| `POST /api/people/staff/:id/account/password-reset` | `path:id` | staff | branch | `src/modules/people/account-access.test.ts > %s: 404 and account_missing with nothing written` |
| `POST /api/people/staff/:id/account/second-step-reset` | `path:id` | staff | branch | `src/modules/people/account-access.test.ts > %s: 404 and account_missing with nothing written` |
| `POST /api/people/staff/:id/account/unlock` | `path:id` | staff | branch | `src/modules/people/account-access.test.ts > %s: 404 and account_missing with nothing written` |
| `POST /api/people/staff/:id/identity` | `path:id` | staff | branch | `src/modules/people/staff.test.ts > answers 404 for a record of another branch and for an unknown one, and changes nothing` |
| `POST /api/people/staff/:id/report` | `path:id` | staff | branch | `src/modules/people/personal-data.test.ts > answers 404 for a person of another branch, an unknown id and a vacancy, writing nothing` |
| `POST /api/people/staff/:id/roles` | `path:id` | staff | branch | `src/modules/people/staff-accounts.test.ts > answers 404 for a record of another branch and an unknown one` |
| `POST /api/people/staff/:id/roles` | `body:branchId` | branch | school | 03: the branches are records of the whole school, given by the Super Admin; a role is given in a branch the person is linked to (role_branch_not_person) |
| `POST /api/people/staff/:id/roles` | `body:subjectIds` | subject | school | `src/modules/people/head-teachers.test.ts > refuses subjects missing or given to another role, a branch for a Senior Head Teacher, and unknown or archived subjects` |
| `POST /api/people/staff/:id/roles/:assignmentId/end` | `path:id` | staff | branch | `src/modules/people/staff-accounts.test.ts > answers 404 for a record of another branch and an unknown one` |
| `POST /api/people/staff/:id/roles/:assignmentId/end` | `path:assignmentId` | assignment | branch | `src/modules/people/staff-accounts.test.ts > answers 404 for a record of another branch and an unknown one`<br>`src/modules/people/staff-accounts.test.ts > refuses an end from a past date, an ended role and a role of another account` |
| `POST /api/people/staff/:id/roles/:assignmentId/subjects` | `path:id` | staff | branch | `src/modules/people/head-teachers.test.ts > answers 404 for an appointment of another person or branch, an unknown one, a record of another branch and an unknown subject` |
| `POST /api/people/staff/:id/roles/:assignmentId/subjects` | `path:assignmentId` | assignment | branch | `src/modules/people/head-teachers.test.ts > answers 404 for an appointment of another person or branch, an unknown one, a record of another branch and an unknown subject` |
| `POST /api/people/staff/:id/roles/:assignmentId/subjects` | `body:subjectIds` | subject | school | `src/modules/people/head-teachers.test.ts > answers 404 for an appointment of another person or branch, an unknown one, a record of another branch and an unknown subject` |
| `POST /api/people/staff/:id/status` | `path:id` | staff | branch | `src/modules/people/staff.test.ts > answers 404 for a record of another branch and for an unknown one, and changes nothing` |
| `POST /api/people/staff/check` | `body:staffRecordId` | staff | branch | `src/modules/people/other-branch-ids.test.ts > answers 404 to the check of an edit of a staff member of another branch only or an unknown one` |
| `POST /api/people/staff/export` | `body:ids` | staff | branch | `src/modules/people/exports.test.ts > answers 404 for a person of another branch, an unknown id and a vacancy, also to the Super Admin` |
| `POST /api/people/staff/imports/:id/confirm` | `path:id` | staff import | branch | `src/modules/people/staff-imports.test.ts > answers 404 for an import of another branch and an unknown one on the preview and the confirm, changing nothing` |
| `POST /api/people/staff/imports/:id/preview` | `path:id` | staff import | branch | `src/modules/people/staff-imports.test.ts > answers 404 for an import of another branch and an unknown one on the preview and the confirm, changing nothing` |
| `POST /api/people/student-cards` | `body:studentIds` | student | branch | `src/modules/people/student-cards.test.ts > answers 404 for a ticked student of another branch and an unknown one, with nothing written or logged` |
| `POST /api/people/student-cards/list` | `body:studentIds` | student | branch | `src/modules/people/student-cards.test.ts > answers 404 for a ticked student of another branch and an unknown one, with nothing written or logged` |
| `POST /api/people/student-cards/qr-codes` | `body:studentIds` | student | branch | `src/modules/people/student-cards.test.ts > answers 404 for a ticked student of another branch and an unknown one, with nothing written or logged` |
| `POST /api/people/students` | `body:relatives[]<kind=existing>.relativeId` | relative | none | 04, Close relatives, and edge/close-relatives: the holder of a phone found by the phone match, in any branch; checked against the phone sent (relative_phone_changed), never read for the request |
| `POST /api/people/students` | `body:relatives[]<kind=new_owner>.previousId` | relative | none | 04, Close relatives, and edge/close-relatives: the holder of a phone found by the phone match, in any branch; checked against the phone sent (relative_phone_changed), never read for the request |
| `POST /api/people/students` | `body:classId` | class | branch | `src/modules/classes/class-members.test.ts > answers 404 for a class of another branch or unknown, creating nothing`<br>`src/modules/classes/class-groups.test.ts > answers 404 to the create with a class of another branch or unknown, changing nothing` |
| `POST /api/people/students` | `body:groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students` | `body:groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students` | `body:notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students/:id/branch-move` | `path:id` | student | branch | `src/modules/people/branch-moves.test.ts > answers 404 for another branch's student and an unknown branch or student, with nothing written` |
| `POST /api/people/students/:id/branch-move` | `body:toBranchId` | branch | school | 03: the branches are records of the whole school, given by the Super Admin; a student is released to another branch of the school (04, Movements) |
| `POST /api/people/students/:id/card-link/replace` | `path:id` | student | branch | `src/modules/people/student-cards.test.ts > answers 404 for a student of another branch and an unknown one on every route, with nothing written` |
| `POST /api/people/students/:id/card-link/replace` | `body:linkId` | student card link | branch | `src/modules/people/student-cards.test.ts > answers 404 for a link of another branch, of another student and an unknown one, with nothing written` |
| `POST /api/people/students/:id/card-link/switch-off` | `path:id` | student | branch | `src/modules/people/student-cards.test.ts > answers 404 for a student of another branch and an unknown one on every route, with nothing written` |
| `POST /api/people/students/:id/card-link/switch-off` | `body:linkId` | student card link | branch | `src/modules/people/student-cards.test.ts > answers 404 for a link of another branch, of another student and an unknown one, with nothing written` |
| `POST /api/people/students/:id/delete` | `path:id` | student | branch | `src/modules/people/student-statuses.test.ts > answers 404 for a student of another branch or an unknown id on every route` |
| `POST /api/people/students/:id/identity` | `path:id` | student | branch | `src/modules/people/students.test.ts > answers 404 for a student of another branch or an unknown id on every record route` |
| `POST /api/people/students/:id/leaving` | `path:id` | student | branch | `src/modules/people/student-statuses.test.ts > answers 404 for a student of another branch or an unknown id on every route` |
| `POST /api/people/students/:id/leaving` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on a leaving and a return` |
| `POST /api/people/students/:id/leaving/cancel` | `path:id` | student | branch | `src/modules/people/student-statuses.test.ts > answers 404 for a student of another branch or an unknown id on every route` |
| `POST /api/people/students/:id/leaving/undo` | `path:id` | student | branch | `src/modules/people/student-statuses.test.ts > answers 404 for a student of another branch or an unknown id on every route` |
| `POST /api/people/students/:id/merge` | `path:id` | student | branch | `src/modules/people/student-merges.test.ts > answers 404 for another branch's path record and an unknown one on both routes, as the Super Admin, with nothing written` |
| `POST /api/people/students/:id/merge` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on a merge, for an entry of a third branch, of another student and an unknown one` |
| `POST /api/people/students/:id/notes` | `path:id` | student | branch | `src/modules/people/student-comments.test.ts > answers 404 for a student of another branch or an unknown one on every route, also as the Super Admin, with nothing written` |
| `POST /api/people/students/:id/notes/:noteId` | `path:id` | student | branch | `src/modules/people/student-comments.test.ts > answers 404 for a student of another branch or an unknown one on every route, also as the Super Admin, with nothing written` |
| `POST /api/people/students/:id/notes/:noteId` | `path:noteId` | student note | branch | `src/modules/people/student-comments.test.ts > answers 404 for a note of another branch, of another student or unknown, also as the Super Admin, with nothing written` |
| `POST /api/people/students/:id/notes/:noteId/archive` | `path:id` | student | branch | `src/modules/people/student-comments.test.ts > answers 404 for a student of another branch or an unknown one on every route, also as the Super Admin, with nothing written` |
| `POST /api/people/students/:id/notes/:noteId/archive` | `path:noteId` | student note | branch | `src/modules/people/student-comments.test.ts > answers 404 for a note of another branch, of another student or unknown, also as the Super Admin, with nothing written` |
| `POST /api/people/students/:id/notes/:noteId/restore` | `path:id` | student | branch | `src/modules/people/student-comments.test.ts > answers 404 for a student of another branch or an unknown one on every route, also as the Super Admin, with nothing written` |
| `POST /api/people/students/:id/notes/:noteId/restore` | `path:noteId` | student note | branch | `src/modules/people/student-comments.test.ts > answers 404 for a note of another branch, of another student or unknown, also as the Super Admin, with nothing written` |
| `POST /api/people/students/:id/relatives` | `path:id` | student | branch | `src/modules/people/relatives.test.ts > answers 404 for the links of another branch, and refuses the readers`<br>`src/modules/people/relative-owners.test.ts > answers 404 to a new owner on a relative or a student of another branch and an unknown one` |
| `POST /api/people/students/:id/relatives` | `body<kind=existing>.relativeId` | relative | none | 04, Close relatives, and edge/close-relatives: the holder of a phone found by the phone match, in any branch; checked against the phone sent (relative_phone_changed), never read for the request |
| `POST /api/people/students/:id/relatives` | `body<kind=new_owner>.previousId` | relative | none | 04, Close relatives, and edge/close-relatives: the holder of a phone found by the phone match, in any branch; checked against the phone sent (relative_phone_changed), never read for the request |
| `POST /api/people/students/:id/relatives/:relativeId/unlink` | `path:id` | student | branch | `src/modules/people/relatives.test.ts > answers 404 for the links of another branch, and refuses the readers` |
| `POST /api/people/students/:id/relatives/:relativeId/unlink` | `path:relativeId` | relative | branch | `src/modules/people/relatives.test.ts > answers 404 for the links of another branch, and refuses the readers` |
| `POST /api/people/students/:id/relatives/:relativeId/unlink` | `body:newMainContactId` | relative | branch | `src/modules/people/other-branch-ids.test.ts > answers 404 to a new main contact of another branch only or an unknown one, changing nothing` |
| `POST /api/people/students/:id/relatives/responsible` | `path:id` | student | branch | `src/modules/people/change-responsible.test.ts > answers 404 for ids of another branch or unknown, with both branches unchanged` |
| `POST /api/people/students/:id/relatives/responsible` | `body:to<kind=linked>.relativeId` | relative | branch | `src/modules/people/change-responsible.test.ts > answers 404 for ids of another branch or unknown, with both branches unchanged` |
| `POST /api/people/students/:id/relatives/responsible` | `body:to<kind=existing>.relativeId` | relative | none | 04, Close relatives, Adding a relative: a relative of the whole school found by the search; checked to exist unmerged with the phone sent, never read for the request |
| `POST /api/people/students/:id/relatives/responsible` | `body:to<kind=new_owner>.previousId` | relative | none | 04, Close relatives, and edge/close-relatives: the holder of a phone found by the phone match, in any branch; checked against the phone sent (relative_phone_changed), never read for the request |
| `POST /api/people/students/:id/relatives/responsible` | `body:seen` | student | none | task 11.32: compared as a set with the brothers and sisters the reader may change; a differing set is refused relatives_changed, never read |
| `POST /api/people/students/:id/relatives/responsible/preview` | `path:id` | student | branch | `src/modules/people/change-responsible.test.ts > answers 404 for another branch’s and an unknown student, and an unknown relative` |
| `POST /api/people/students/:id/relatives/responsible/preview` | `body:relativeId` | relative | none | 04, Close relatives, Adding a relative: a relative of the whole school found by the search; checked to exist unmerged with the phone sent, never read for the request |
| `POST /api/people/students/:id/report` | `path:id` | student | branch | `src/modules/people/personal-data.test.ts > answers 404 for a person of another branch, an unknown id and a vacancy, writing nothing` |
| `POST /api/people/students/:id/restore` | `path:id` | student | branch | `src/modules/people/student-statuses.test.ts > answers 404 for a student of another branch or an unknown id on every route` |
| `POST /api/people/students/:id/restore` | `body:classId` | class | branch | `src/modules/people/student-return-class.test.ts > answers 404 for a class of another branch or an unknown one on both routes, also as the Super Admin` |
| `POST /api/people/students/:id/restore` | `body:groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students/:id/restore` | `body:groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students/:id/restore` | `body:notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students/:id/return` | `path:id` | student | branch | `src/modules/people/student-statuses.test.ts > answers 404 for a student of another branch or an unknown id on every route` |
| `POST /api/people/students/:id/return` | `body:classId` | class | branch | `src/modules/people/student-return-class.test.ts > answers 404 for a class of another branch or an unknown one on both routes, also as the Super Admin` |
| `POST /api/people/students/:id/return` | `body:journalEntries.seen[].id` | journal entry | branch | `src/modules/journal/journal-transfers.test.ts > on a leaving and a return` |
| `POST /api/people/students/:id/return` | `body:groups[].groupId` | group | branch | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students/:id/return` | `body:groups[].subjectId` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students/:id/return` | `body:notPlaced` | subject | school | `src/modules/classes/group-answers.test.ts > answers 404 on every path that takes a chosen group or a subject, changing nothing` |
| `POST /api/people/students/:id/return/cancel` | `path:id` | student | branch | `src/modules/people/student-statuses.test.ts > answers 404 for a student of another branch or an unknown id on every route` |
| `POST /api/people/students/check` | `body:studentId` | student | branch | `src/modules/people/students.test.ts > answers 404 for a record of another branch or an unknown one in the body` |
| `POST /api/people/students/export` | `body:ids` | student | branch | `src/modules/people/student-exports.test.ts > answers 404 for a student of another branch and an unknown id, with nothing logged` |
| `POST /api/people/students/imports/:id/confirm` | `path:id` | student import | branch | `src/modules/people/student-imports.test.ts > answers 404 for an import of another branch and an unknown one on the preview and the confirm, changing nothing` |
| `POST /api/people/students/imports/:id/confirm` | `body:relativeLinks[].relativeId` | relative | none | 04, Close relatives, and edge/close-relatives: the holder of a phone found by the phone match, in any branch; checked against the phone sent (relative_phone_changed), never read for the request |
| `POST /api/people/students/imports/:id/preview` | `path:id` | student import | branch | `src/modules/people/student-imports.test.ts > answers 404 for an import of another branch and an unknown one on the preview and the confirm, changing nothing` |
| `POST /api/people/students/imports/:id/preview` | `body:relativeLinks[].relativeId` | relative | none | 04, Close relatives, and edge/close-relatives: the holder of a phone found by the phone match, in any branch; checked against the phone sent (relative_phone_changed), never read for the request |
| `POST /api/people/vacancies` | `body:departmentId` | department | school | 03: "Division: one list for the whole school"; departments are of a division |
| `POST /api/people/vacancies` | `body:subjects[].subjectId` | subject | school | `src/modules/people/availability-vacancies.test.ts > answer 404 for an unknown department or subject in the body, changing nothing` |
| `POST /api/people/vacancies/:id/close` | `path:id` | vacancy | branch | `src/modules/people/availability-vacancies.test.ts > answer 404 for a vacancy of another branch, an unknown id and a person, changing nothing` |
| `POST /api/people/vacancies/:id/delete` | `path:id` | vacancy | branch | `src/modules/people/availability-vacancies.test.ts > answer 404 for a vacancy of another branch, an unknown id and a person, changing nothing` |
| `POST /api/people/vacancies/:id/reopen` | `path:id` | vacancy | branch | `src/modules/people/availability-vacancies.test.ts > answer 404 for a vacancy of another branch, an unknown id and a person, changing nothing` |
| `POST /api/people/vacancies/export` | `body:ids` | vacancy | branch | `src/modules/people/exports.test.ts > answers 404 for a vacancy of another branch, an unknown id and a person` |
| `POST /api/plans/items/:itemId/clear` | `path:itemId` | plan item | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `POST /api/plans/journals/:journalId/carried/:itemId/place` | `path:journalId` | journal | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, item, quarter and lesson of the place of a carried item, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/carried/:itemId/place` | `path:itemId` | plan item | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, item, quarter and lesson of the place of a carried item, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/carried/:itemId/place` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, item, quarter and lesson of the place of a carried item, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/carried/:itemId/place` | `body:lessonId` | lesson | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, item, quarter and lesson of the place of a carried item, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/copy` | `path:journalId` | journal | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/journals/:journalId/copy` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/journals/:journalId/copy` | `body:source.journalId` | journal | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/journals/:journalId/copy` | `body:source.quarterId` | quarter | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/journals/:journalId/copy` | `body:source.masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/journals/:journalId/export` | `path:journalId` | journal | branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for the plan file of another branch’s journal or quarter and unknown ids, and refuses a Head Teacher of another subject` |
| `POST /api/plans/journals/:journalId/export` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for the plan file of another branch’s journal or quarter and unknown ids, and refuses a Head Teacher of another subject` |
| `POST /api/plans/journals/:journalId/items` | `path:journalId` | journal | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `POST /api/plans/journals/:journalId/items` | `body:quarterId` | quarter | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `POST /api/plans/journals/:journalId/items` | `body:lessonId` | lesson | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown lesson, and writes nothing` |
| `POST /api/plans/journals/:journalId/master-keep` | `path:journalId` | journal | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/journals/:journalId/master-keep` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/journals/:journalId/master-take` | `path:journalId` | journal | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/journals/:journalId/master-take` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/carry` | `path:journalId` | journal | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/carry` | `path:itemId` | plan item | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/carry` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/drop` | `path:journalId` | journal | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/drop` | `path:itemId` | plan item | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/drop` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/merge` | `path:journalId` | journal | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/merge` | `path:itemId` | plan item | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/merge` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/not-covered/:itemId/merge` | `body:lessonId` | lesson | branch | `src/modules/plans/plan-outcomes.test.ts > answers 404 for another branch's or an unknown journal, quarter, item and lesson of every route, changing nothing in either branch` |
| `POST /api/plans/journals/:journalId/requests` | `path:journalId` | journal | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown request, journal or event, and writes nothing` |
| `POST /api/plans/journals/:journalId/requests` | `body<kind=text>.quarterId` | quarter | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/journals/:journalId/requests` | `body<kind=text>.lessonIds` | lesson | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown journal on the queue, for another branch's lesson or item in a body` |
| `POST /api/plans/journals/:journalId/requests` | `body<kind=replan>.quarterId` | quarter | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/journals/:journalId/requests` | `body<kind=replan>.fromLessonId` | lesson | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown journal on the queue, for another branch's lesson or item in a body` |
| `POST /api/plans/journals/:journalId/requests/prepared` | `path:journalId` | journal | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown request, journal or event, and writes nothing` |
| `POST /api/plans/journals/:journalId/requests/prepared` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/journals/:journalId/requests/prepared/decide` | `path:journalId` | journal | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown request, journal or event, and writes nothing` |
| `POST /api/plans/journals/:journalId/requests/prepared/decide` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/journals/:journalId/requests/prepared/decide` | `body:decision<decision=approve>.untick[].lessonId` | lesson | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/journals/:journalId/requests/prepared/decide` | `body:decision<decision=approve>.later.fromLessonId` | lesson | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/journals/:journalId/separate` | `path:journalId` | journal | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/journals/:journalId/separate` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/journals/:journalId/share` | `path:journalId` | journal | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/journals/:journalId/share` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/journals/:journalId/share` | `body:journalId` | journal | branch | `src/modules/plans/plan-follow.test.ts > answers 404 for another branch's or an unknown journal or quarter on share, separate and copy, and writes nothing` |
| `POST /api/plans/masters` | `body:yearId` | academic year | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/masters` | `body:subjectId` | subject | school | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/masters/:masterId/archive` | `path:masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/masters/:masterId/items` | `path:masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/masters/:masterId/items/:itemId/remove` | `path:masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/masters/:masterId/items/:itemId/remove` | `path:itemId` | master plan item | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/masters/:masterId/restore` | `path:masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `POST /api/plans/reports/export` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for a quarter of another branch or an unknown one, in every report and the file, logging nothing` |
| `POST /api/plans/reports/export` | `body:departmentId` | department | school | 03: departments are of the whole school; the filter keeps the plans of the branch of the request |
| `POST /api/plans/reports/export` | `body:teacherId` | staff | branch | `src/modules/plans/plan-delivery.test.ts > answers none of another branch’s plans to a teacher filter of another branch or an unknown one, in every report and the file` |
| `POST /api/plans/requests/:requestId/decide` | `path:requestId` | plan request | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown request, journal or event, and writes nothing` |
| `POST /api/plans/requests/:requestId/decide` | `body<decision=approve>.untick[].lessonId` | lesson | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown journal on the queue, for another branch's lesson or item in a body`<br>`src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/requests/:requestId/decide` | `body<decision=approve>.later.fromLessonId` | lesson | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/requests/:requestId/finish` | `path:requestId` | plan request | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown request, journal or event, and writes nothing` |
| `POST /api/plans/requests/:requestId/send` | `path:requestId` | plan request | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown request, journal or event, and writes nothing` |
| `POST /api/plans/requests/decide-event` | `body:eventId` | timetable event | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/requests/decide-event` | `body:subjectId` | subject | school | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `POST /api/plans/windows/:quarterId/extensions` | `path:quarterId` | quarter | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown quarter on open and extend, and writes nothing` |
| `POST /api/plans/windows/:quarterId/extensions` | `body:staffId` | staff | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown quarter on open and extend, and writes nothing` |
| `POST /api/results/closing/:quarterId/close` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter and journal, 403 to a role it refuses, and checks the key`<br>`repeat: src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter and journal, 403 to a role it refuses, and checks the key` |
| `POST /api/results/closing/:quarterId/close` | `body:warnings[].journalId` | journal | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter and journal, 403 to a role it refuses, and checks the key`<br>`repeat: src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter and journal, 403 to a role it refuses, and checks the key` |
| `POST /api/results/closing/:quarterId/journals/:journalId/close` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's and an unknown quarter and journal, the rows and the audit log unchanged`<br>`repeat: src/modules/results/closing.test.ts > reopens one journal: its correction, its own items and changes, closed again with its students only` |
| `POST /api/results/closing/:quarterId/journals/:journalId/close` | `path:journalId` | journal | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's and an unknown quarter and journal, the rows and the audit log unchanged`<br>`repeat: src/modules/results/closing.test.ts > reopens one journal: its correction, its own items and changes, closed again with its students only` |
| `POST /api/results/closing/:quarterId/journals/:journalId/close` | `body:warnings[].journalId` | journal | branch | `src/modules/results/closing.test.ts > reopens one journal: its correction, its own items and changes, closed again with its students only`<br>`repeat: src/modules/results/closing.test.ts > reopens one journal: its correction, its own items and changes, closed again with its students only` |
| `POST /api/results/closing/:quarterId/journals/:journalId/decisions` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row` |
| `POST /api/results/closing/:quarterId/journals/:journalId/decisions` | `path:journalId` | journal | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row` |
| `POST /api/results/closing/:quarterId/journals/:journalId/decisions` | `body:students` | student | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row` |
| `POST /api/results/closing/:quarterId/plan-periods/end` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row` |
| `POST /api/results/closing/:quarterId/recalculation/apply` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 to the Super Admin's apply for another branch's and an unknown quarter, student and subject, changing no row`<br>`repeat: src/modules/results/closing.test.ts > lists a record the current module calculates otherwise, and applies it with a reason as a new version` |
| `POST /api/results/closing/:quarterId/recalculation/apply` | `body:students[].subjectId` | subject | school | `src/modules/results/closing.test.ts > answers 404 to the Super Admin's apply for another branch's and an unknown quarter, student and subject, changing no row` |
| `POST /api/results/closing/:quarterId/recalculation/apply` | `body:students[].studentId` | student | branch | `src/modules/results/closing.test.ts > answers 404 to the Super Admin's apply for another branch's and an unknown quarter, student and subject, changing no row`<br>`repeat: src/modules/results/closing.test.ts > lists a record the current module calculates otherwise, and applies it with a reason as a new version` |
| `POST /api/results/closing/:quarterId/remind` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row`<br>`repeat: src/modules/results/closing.test.ts > reminds each teacher of their own items once per key, and checks the key` |
| `POST /api/results/closing/:quarterId/reopen` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's and an unknown quarter and journal, the rows and the audit log unchanged`<br>`repeat: src/modules/results/closing.test.ts > reopens the whole branch, takes a correction, lists the result that changed and closes again as version 2` |
| `POST /api/results/closing/:quarterId/reopen` | `body:journalId` | journal | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's and an unknown quarter and journal, the rows and the audit log unchanged`<br>`repeat: src/modules/results/closing.test.ts > reopens the whole branch, takes a correction, lists the result that changed and closes again as version 2` |
| `POST /api/results/early-warning/handled` | `body:quarterId` | quarter | branch | `src/modules/results/early-warning.test.ts > marks a reason handled with a note, audited, hides it, and refuses in order: 404 for each body id, 403 out of scope, 409 not listed` |
| `POST /api/results/early-warning/handled` | `body:studentId` | student | branch | `src/modules/results/early-warning.test.ts > marks a reason handled with a note, audited, hides it, and refuses in order: 404 for each body id, 403 out of scope, 409 not listed` |
| `POST /api/results/early-warning/handled` | `body:subjectId` | subject | school | `src/modules/results/early-warning.test.ts > marks a reason handled with a note, audited, hides it, and refuses in order: 404 for each body id, 403 out of scope, 409 not listed` |
| `POST /api/results/rating/export` | `body<kind=subject>.quarterId` | quarter | branch | `src/modules/results/rating.test.ts > answers 404 to an export naming a quarter, journal or class unknown or of another branch, and logs nothing` |
| `POST /api/results/rating/export` | `body<kind=subject>.journalId` | journal | branch | `src/modules/results/rating.test.ts > answers 404 to an export naming a quarter, journal or class unknown or of another branch, and logs nothing` |
| `POST /api/results/rating/export` | `body<kind=class>.quarterId` | quarter | branch | `src/modules/results/rating.test.ts > answers 404 to an export naming a quarter, journal or class unknown or of another branch, and logs nothing` |
| `POST /api/results/rating/export` | `body<kind=class>.classId` | class | branch | `src/modules/results/rating.test.ts > answers 404 to an export naming a quarter, journal or class unknown or of another branch, and logs nothing` |
| `POST /api/results/rating/export` | `body<kind=classes>.quarterId` | quarter | branch | `src/modules/results/rating.test.ts > answers 404 to an export naming a quarter, journal or class unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/attendance/export` | `body:classId` | class | branch | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/attendance/export` | `body:subjectId` | subject | school | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/attendance/export` | `body:teacherId` | staff | branch | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/export` | `body<kind=table>.quarterId` | quarter | branch | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/export` | `body<kind=table>.classId` | class | branch | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/export` | `body<kind=mastery>.quarterId` | quarter | branch | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/export` | `body<kind=mastery>.subjectId` | subject | school | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/export` | `body<kind=mastery>.classId` | class | branch | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/results/reports/export` | `body<kind=mastery>.teacherId` | staff | branch | `src/modules/results/reports.test.ts > answers 404 to an export naming an id unknown or of another branch, and logs nothing` |
| `POST /api/setup/academic-years/:id/quarters/preview` | `path:id` | academic year | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `POST /api/setup/academic-years/:id/quarters/preview` | `body:days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `POST /api/setup/academic-years/:id/quarters/preview` | `body:days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `POST /api/setup/academic-years/:id/quarters/preview` | `body:days.dayKeeps[].classId` | class | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `POST /api/setup/academic-years/:id/quarters/preview` | `body:days.examBlocks[].examId` | exam | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `POST /api/setup/academic-years/:id/quarters/preview` | `body:days.examBlocks[].classId` | class | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `POST /api/setup/academic-years/:id/start` | `path:id` | academic year | branch | `src/modules/setup/academic-years.test.ts > of another branch, or an unknown year, is not found, and nothing changes` |
| `POST /api/setup/buildings/:id/archive` | `path:id` | building | branch | `src/modules/setup/other-branch-ids.test.ts > POST /api/setup/buildings/:id/archive and /restore answer 404` |
| `POST /api/setup/buildings/:id/floors` | `path:id` | building | branch | `src/modules/setup/other-branch-ids.test.ts > POST /api/setup/buildings/:id/floors answers 404` |
| `POST /api/setup/buildings/:id/forced-delete` | `path:id` | building | branch | `src/modules/setup/place-forced-deletes.test.ts > answers 404 for a %s of another branch and an unknown one, and nothing changes`<br>`repeat: src/modules/setup/place-forced-deletes.test.ts > keeps a used key of a %s to its account, its branch and its role (request keys)` |
| `POST /api/setup/buildings/:id/restore` | `path:id` | building | branch | `src/modules/setup/other-branch-ids.test.ts > POST /api/setup/buildings/:id/archive and /restore answer 404` |
| `POST /api/setup/buildings/export` | `body:ids` | building | branch | `src/modules/setup/exports.test.ts > answers 404 for a building of another branch and an unknown id, with nothing changed` |
| `POST /api/setup/calendar-entries` | `body:dayTemplateId` | day template | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries` | `body:dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries` | `body:dayDecisions[].blockId` | pattern block | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries` | `body:dayKeeps[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries` | `body:examBlocks[].examId` | exam | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries` | `body:examBlocks[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries` | `body:groupBlocks[].groupIds` | group | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/archive` | `path:id` | calendar entry | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/archive` | `body:dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/archive` | `body:dayDecisions[].blockId` | pattern block | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/archive` | `body:dayKeeps[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/archive` | `body:examBlocks[].examId` | exam | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/archive` | `body:examBlocks[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/restore` | `path:id` | calendar entry | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/restore` | `body:dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/restore` | `body:dayDecisions[].blockId` | pattern block | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/restore` | `body:dayKeeps[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/restore` | `body:examBlocks[].examId` | exam | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/restore` | `body:examBlocks[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/:id/restore` | `body:groupBlocks[].groupIds` | group | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=create>.record.dayTemplateId` | day template | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=create>.dayKeeps[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=create>.examBlocks[].examId` | exam | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=create>.examBlocks[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=create>.groupBlocks[].groupIds` | group | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=edit>.id` | calendar entry | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=edit>.record.dayTemplateId` | day template | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=edit>.dayKeeps[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=edit>.examBlocks[].examId` | exam | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=edit>.examBlocks[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=edit>.groupBlocks[].groupIds` | group | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=archive>.id` | calendar entry | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=archive>.dayKeeps[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=archive>.examBlocks[].examId` | exam | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=archive>.examBlocks[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=restore>.id` | calendar entry | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=restore>.dayKeeps[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=restore>.examBlocks[].examId` | exam | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=restore>.examBlocks[].classId` | class | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/calendar-entries/preview` | `body<action=restore>.groupBlocks[].groupIds` | group | branch | `src/modules/timetable/calendar-lessons.test.ts > answers 404 for another branch's or an unknown entry or template, with the lessons of both branches unchanged` |
| `POST /api/setup/day-template-assignments` | `body:dayTemplateId` | day template | branch | `src/modules/setup/day-template-assignments.test.ts > answer 404 for a setting or a template of another branch, or an unknown one, never a 500 from the key; nothing changes in either branch` |
| `POST /api/setup/day-template-assignments` | `body:days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments` | `body:days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments` | `body:days.dayKeeps[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments` | `body:days.examBlocks[].examId` | exam | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments` | `body:days.examBlocks[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments/:id/end` | `path:id` | day template setting | branch | `src/modules/setup/day-template-assignments.test.ts > answer 404 for a setting or a template of another branch, or an unknown one, never a 500 from the key; nothing changes in either branch` |
| `POST /api/setup/day-template-assignments/:id/end` | `body:days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments/:id/end` | `body:days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments/:id/end` | `body:days.dayKeeps[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments/:id/end` | `body:days.examBlocks[].examId` | exam | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-assignments/:id/end` | `body:days.examBlocks[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=slot_length>.slotTypeId` | slot type | branch | `src/modules/setup/day-template-assignments.test.ts > answers 404 for an id of another branch or an unknown one in any change, and writes nothing` |
| `POST /api/setup/day-template-table/preview` | `body<kind=slot_length>.change.days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=slot_length>.change.days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=slot_length>.change.days.dayKeeps[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=slot_length>.change.days.examBlocks[].examId` | exam | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=slot_length>.change.days.examBlocks[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=template_version>.dayTemplateId` | day template | branch | `src/modules/setup/day-template-assignments.test.ts > answers 404 for an id of another branch or an unknown one in any change, and writes nothing` |
| `POST /api/setup/day-template-table/preview` | `body<kind=template_version>.change.slotTypeIds` | slot type | branch | `src/modules/setup/day-template-assignments.test.ts > answers 404 for an id of another branch or an unknown one in any change, and writes nothing` |
| `POST /api/setup/day-template-table/preview` | `body<kind=template_version>.change.days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=template_version>.change.days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=template_version>.change.days.dayKeeps[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=template_version>.change.days.examBlocks[].examId` | exam | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=template_version>.change.days.examBlocks[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_set>.change.dayTemplateId` | day template | branch | `src/modules/setup/day-template-assignments.test.ts > answers 404 for an id of another branch or an unknown one in any change, and writes nothing` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_set>.change.days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_set>.change.days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_set>.change.days.dayKeeps[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_set>.change.days.examBlocks[].examId` | exam | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_set>.change.days.examBlocks[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_end>.assignmentId` | day template setting | branch | `src/modules/setup/day-template-assignments.test.ts > answers 404 for an id of another branch or an unknown one in any change, and writes nothing` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_end>.change.days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_end>.change.days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_end>.change.days.dayKeeps[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_end>.change.days.examBlocks[].examId` | exam | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-template-table/preview` | `body<kind=assignment_end>.change.days.examBlocks[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-templates` | `body:slotTypeIds` | slot type | branch | `src/modules/setup/day-templates.test.ts > refuse a slot type of another branch or an unknown one with 404, never a 500 from the key, for a new version too; nothing changes in either branch` |
| `POST /api/setup/day-templates/:id/archive` | `path:id` | day template | branch | `src/modules/setup/day-templates.test.ts > answer 404 for a template of another branch or an unknown one, and change nothing` |
| `POST /api/setup/day-templates/:id/restore` | `path:id` | day template | branch | `src/modules/setup/day-templates.test.ts > answer 404 for a template of another branch or an unknown one, and change nothing` |
| `POST /api/setup/day-templates/:id/versions` | `path:id` | day template | branch | `src/modules/setup/day-templates.test.ts > answer 404 for a template of another branch or an unknown one, and change nothing` |
| `POST /api/setup/day-templates/:id/versions` | `body:slotTypeIds` | slot type | branch | `src/modules/setup/day-templates.test.ts > refuse a slot type of another branch or an unknown one with 404, never a 500 from the key, for a new version too; nothing changes in either branch` |
| `POST /api/setup/day-templates/:id/versions` | `body:days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-templates/:id/versions` | `body:days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-templates/:id/versions` | `body:days.dayKeeps[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-templates/:id/versions` | `body:days.examBlocks[].examId` | exam | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/day-templates/:id/versions` | `body:days.examBlocks[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/departments/:id/archive` | `path:id` | department | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `POST /api/setup/departments/:id/restore` | `path:id` | department | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `POST /api/setup/divisions/:id/archive` | `path:id` | division | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `POST /api/setup/divisions/:id/departments` | `path:id` | division | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `POST /api/setup/divisions/:id/restore` | `path:id` | division | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `POST /api/setup/divisions/export` | `body:ids` | division | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `POST /api/setup/floors/:id/archive` | `path:id` | floor | branch | `src/modules/setup/other-branch-ids.test.ts > PUT /api/setup/floors/:id, its archive and its restore answer 404` |
| `POST /api/setup/floors/:id/forced-delete` | `path:id` | floor | branch | `src/modules/setup/place-forced-deletes.test.ts > answers 404 for a %s of another branch and an unknown one, and nothing changes`<br>`repeat: src/modules/setup/place-forced-deletes.test.ts > keeps a used key of a %s to its account, its branch and its role (request keys)` |
| `POST /api/setup/floors/:id/restore` | `path:id` | floor | branch | `src/modules/setup/other-branch-ids.test.ts > PUT /api/setup/floors/:id, its archive and its restore answer 404` |
| `POST /api/setup/past-marks/imports/:id/confirm` | `path:id` | past-mark upload | branch | `src/modules/setup/past-marks.test.ts > answers 404 for an upload of another branch or an unknown one, changing nothing` |
| `POST /api/setup/past-marks/imports/:id/preview` | `path:id` | past-mark upload | branch | `src/modules/setup/past-marks.test.ts > answers 404 for an upload of another branch or an unknown one, changing nothing` |
| `POST /api/setup/past-marks/imports/:id/withdraw` | `path:id` | past-mark upload | branch | `src/modules/setup/past-marks.test.ts > answers 404 for an upload of another branch or an unknown one, changing nothing` |
| `POST /api/setup/quarters/:id/attendance-values/preview` | `path:id` | quarter | branch | `src/modules/results/grade-changes.test.ts > answers 404 for another branch’s and an unknown quarter and year, and an unknown subject, with every row unchanged` |
| `POST /api/setup/rooms` | `body:floorId` | floor | branch | `src/modules/setup/other-branch-ids.test.ts > POST /api/setup/rooms answers 404 for the floor` |
| `POST /api/setup/rooms/:id/forced-delete` | `path:id` | room | branch | `src/modules/setup/place-forced-deletes.test.ts > answers 404 for a %s of another branch and an unknown one, and nothing changes`<br>`repeat: src/modules/setup/place-forced-deletes.test.ts > keeps a used key of a %s to its account, its branch and its role (request keys)` |
| `POST /api/setup/rooms/export` | `body:ids` | room | branch | `src/modules/setup/exports.test.ts > answers 404 for a room of another branch and an unknown id, with nothing changed` |
| `POST /api/setup/slot-types/:id/archive` | `path:id` | slot type | branch | `src/modules/setup/slot-types.test.ts > answer 404 for a slot type of another branch or an unknown one, and change nothing in either branch` |
| `POST /api/setup/slot-types/:id/lengths` | `path:id` | slot type | branch | `src/modules/setup/slot-types.test.ts > answer 404 for a slot type of another branch or an unknown one, and change nothing in either branch` |
| `POST /api/setup/slot-types/:id/lengths` | `body:days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/slot-types/:id/lengths` | `body:days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/slot-types/:id/lengths` | `body:days.dayKeeps[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/slot-types/:id/lengths` | `body:days.examBlocks[].examId` | exam | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/slot-types/:id/lengths` | `body:days.examBlocks[].classId` | class | branch | `src/modules/setup/template-lessons.test.ts > answers 404 for another branch's or an unknown id among the choices, with both branches unchanged` |
| `POST /api/setup/slot-types/:id/restore` | `path:id` | slot type | branch | `src/modules/setup/slot-types.test.ts > answer 404 for a slot type of another branch or an unknown one, and change nothing in either branch` |
| `POST /api/setup/subjects` | `body:departmentId` | department | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `POST /api/setup/subjects/:id/archive` | `path:id` | subject | school | `src/modules/setup/subjects.test.ts > of an unknown subject is not found; nothing is written` |
| `POST /api/setup/subjects/:id/quarter-weights/:quarterId/preview` | `path:id` | subject | school | `src/modules/results/grade-changes.test.ts > answers 404 for another branch’s and an unknown quarter and year, and an unknown subject, with every row unchanged` |
| `POST /api/setup/subjects/:id/quarter-weights/:quarterId/preview` | `path:quarterId` | quarter | branch | `src/modules/results/grade-changes.test.ts > answers 404 for another branch’s and an unknown quarter and year, and an unknown subject, with every row unchanged` |
| `POST /api/setup/subjects/:id/quarter-weights/copy` | `path:id` | subject | school | `src/modules/results/grade-changes.test.ts > answers 404 to the writes of weights for another branch’s and an unknown quarter and year, and an unknown subject, with no notice and every row unchanged` |
| `POST /api/setup/subjects/:id/quarter-weights/copy` | `body:yearId` | academic year | branch | `src/modules/results/grade-changes.test.ts > answers 404 to the writes of weights for another branch’s and an unknown quarter and year, and an unknown subject, with no notice and every row unchanged`<br>`src/modules/setup/subjects.test.ts > of another branch's quarter or year, or an unknown one, are not found; nothing is written` |
| `POST /api/setup/subjects/:id/quarter-weights/copy/preview` | `path:id` | subject | school | `src/modules/results/grade-changes.test.ts > answers 404 for another branch’s and an unknown quarter and year, and an unknown subject, with every row unchanged` |
| `POST /api/setup/subjects/:id/quarter-weights/copy/preview` | `body:yearId` | academic year | branch | `src/modules/results/grade-changes.test.ts > answers 404 for another branch’s and an unknown quarter and year, and an unknown subject, with every row unchanged` |
| `POST /api/setup/subjects/:id/restore` | `path:id` | subject | school | `src/modules/setup/subjects.test.ts > of an unknown subject is not found; nothing is written` |
| `POST /api/setup/subjects/export` | `body:ids` | subject | school | `src/modules/setup/exports.test.ts > answers 404 for an unknown id, with nothing changed` |
| `POST /api/setup/subjects/imports/:id/confirm` | `path:id` | subject import | branch | `src/modules/setup/subject-imports.test.ts > answers 404 for an import of another branch and an unknown one on the preview and the confirm, changing nothing` |
| `POST /api/setup/subjects/imports/:id/preview` | `path:id` | subject import | branch | `src/modules/setup/subject-imports.test.ts > answers 404 for an import of another branch and an unknown one on the preview and the confirm, changing nothing` |
| `POST /api/setup/subscriptions` | `body:branchId` | branch | school | `src/modules/setup/subscriptions.test.ts > refuses an unknown branch and the hidden monitoring branch, on a create and on an edit, named on the field` |
| `POST /api/setup/subscriptions` | `body:responsibleStaffId` | staff record | none | task 11.28, decision 2 of pull request #406: the Super Admin names an active staff member of any branch; a vacancy, one who left and an unknown one are 409 (src/modules/setup/subscriptions.test.ts > refuses a vacancy or an unknown record as the responsible person, on a create and on an edit, naming it) |
| `POST /api/setup/subscriptions/:id/cancel` | `path:id` | subscription | school | `src/modules/setup/subscriptions.test.ts > answers 404 for an unknown subscription on each route, and writes nothing` |
| `POST /api/setup/subscriptions/:id/renewed` | `path:id` | subscription | school | `src/modules/setup/subscriptions.test.ts > answers 404 for an unknown subscription on each route, and writes nothing` |
| `POST /api/setup/subscriptions/:id/restore` | `path:id` | subscription | school | `src/modules/setup/subscriptions.test.ts > answers 404 for an unknown subscription on each route, and writes nothing` |
| `POST /api/setup/transfer-dates` | `body:academicYearId` | academic year | branch | `src/modules/setup/transfer-dates.test.ts > answers 404 for a year or a date of another branch and an unknown one, writing nothing` |
| `POST /api/setup/transfer-dates/:id/remove` | `path:id` | transfer date | branch | `src/modules/setup/transfer-dates.test.ts > answers 404 for a year or a date of another branch and an unknown one, writing nothing` |
| `POST /api/timetable/absences` | `body:staffId` | staff | branch | `src/modules/timetable/absences.test.ts > answers 404 for another branch’s absence, an unknown one and a person not of the branch, and 422 for a vacancy` |
| `POST /api/timetable/absences/:id/journal-substitute` | `path:id` | absence | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing`<br>`repeat: src/modules/timetable/journal-substitutions.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/absences/:id/journal-substitute` | `body:journalId` | journal | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing`<br>`repeat: src/modules/timetable/journal-substitutions.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/absences/:id/journal-substitute` | `body:teacherId` | staff | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing`<br>`repeat: src/modules/timetable/journal-substitutions.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/absences/:id/withdraw` | `path:id` | absence | branch | `src/modules/timetable/absences.test.ts > answers 404 for another branch’s absence, an unknown one and a person not of the branch, and 422 for a vacancy` |
| `POST /api/timetable/acting-teachers` | `body:vacancyId` | staff | branch | `src/modules/timetable/acting-teachers.test.ts > answers 404 for another branch’s or an unknown journal, vacancy or person, writing nothing`<br>`repeat: src/modules/timetable/acting-teachers.test.ts > checks the ids and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/acting-teachers` | `body:journalId` | journal | branch | `src/modules/timetable/acting-teachers.test.ts > answers 404 for another branch’s or an unknown journal, vacancy or person, writing nothing`<br>`repeat: src/modules/timetable/acting-teachers.test.ts > checks the ids and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/acting-teachers` | `body:personId` | staff | branch | `src/modules/timetable/acting-teachers.test.ts > answers 404 for another branch’s or an unknown journal, vacancy or person, writing nothing`<br>`repeat: src/modules/timetable/acting-teachers.test.ts > checks the ids and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/acting-teachers/:id/end` | `path:id` | journal_acting_teacher | branch | `src/modules/timetable/acting-teachers.test.ts > answers 404 for another branch’s or an unknown period, changing nothing`<br>`repeat: src/modules/timetable/acting-teachers.test.ts > checks the ids and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/acting-teachers/check` | `body:vacancyId` | staff | branch | `src/modules/timetable/acting-teachers.test.ts > answers 404 for another branch’s or an unknown journal, vacancy or person, writing nothing` |
| `POST /api/timetable/acting-teachers/check` | `body:journalId` | journal | branch | `src/modules/timetable/acting-teachers.test.ts > answers 404 for another branch’s or an unknown journal, vacancy or person, writing nothing` |
| `POST /api/timetable/acting-teachers/check` | `body:personId` | staff | branch | `src/modules/timetable/acting-teachers.test.ts > answers 404 for another branch’s or an unknown journal, vacancy or person, writing nothing` |
| `POST /api/timetable/bulk-cancels` | `body:classIds` | class | branch | `src/modules/timetable/bulk-cancels.test.ts > answers 404 for a class of another branch and an unknown one, as the Academic Vice Principal and the Super Admin, with nothing written in either branch`<br>`repeat: src/modules/timetable/bulk-cancels.test.ts > answers a repeated key with the stored answer once, refuses it from another account, and checks the branch and the role again on a repeat` |
| `POST /api/timetable/bulk-cancels` | `body:blocks[].blockId` | lesson_block | branch | `src/modules/timetable/bulk-cancels.test.ts > answers 404 for a block or a lesson of another branch and an unknown one in the save, with nothing written in either branch`<br>`repeat: src/modules/timetable/bulk-cancels.test.ts > answers a repeated key with the stored answer once, refuses it from another account, and checks the branch and the role again on a repeat` |
| `POST /api/timetable/bulk-cancels` | `body:lessonIds` | lesson | branch | `src/modules/timetable/bulk-cancels.test.ts > answers 404 for a block or a lesson of another branch and an unknown one in the save, with nothing written in either branch`<br>`repeat: src/modules/timetable/bulk-cancels.test.ts > answers a repeated key with the stored answer once, refuses it from another account, and checks the branch and the role again on a repeat` |
| `POST /api/timetable/bulk-cancels` | `body:dataChoices[].lessonId` | lesson | branch | `src/modules/timetable/bulk-cancels.test.ts > answers 404 for a data choice of another branch’s lesson and an unknown one, with nothing written in either branch`<br>`repeat: src/modules/timetable/bulk-cancels.test.ts > answers a repeated key with the stored answer once, refuses it from another account, and checks the branch and the role again on a repeat` |
| `POST /api/timetable/bulk-cancels` | `body:picks[].classId` | class | branch | `src/modules/timetable/bulk-cancels.test.ts > answers 404 for a pick of another branch's class, an unknown one and one outside the scope, with nothing written`<br>`repeat: src/modules/timetable/bulk-cancels.test.ts > answers a repeated key with the stored answer once, refuses it from another account, and checks the branch and the role again on a repeat` |
| `POST /api/timetable/bulk-cancels/check` | `body:classIds` | class | branch | `src/modules/timetable/bulk-cancels.test.ts > answers 404 for a class of another branch and an unknown one, as the Academic Vice Principal and the Super Admin, with nothing written in either branch` |
| `POST /api/timetable/bulk-cancels/check` | `body:picks[].classId` | class | branch | `src/modules/timetable/bulk-cancels.test.ts > answers 404 for a pick of another branch's class, an unknown one and one outside the scope, with nothing written` |
| `POST /api/timetable/exams` | `body:subjectId` | subject | school | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `POST /api/timetable/exams` | `body:rooms[].roomId` | room | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > repeats a save with its key, refuses the key of another account, and checks a repeat before its answer` |
| `POST /api/timetable/exams` | `body:rooms[].classIds` | class | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > repeats a save with its key, refuses the key of another account, and checks a repeat before its answer` |
| `POST /api/timetable/exams` | `body:rooms[].groupIds` | group | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > repeats a save with its key, refuses the key of another account, and checks a repeat before its answer` |
| `POST /api/timetable/exams` | `body:rooms[].invigilatorIds` | staff | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > repeats a save with its key, refuses the key of another account, and checks a repeat before its answer` |
| `POST /api/timetable/exams` | `body:blockChoices[].classId` | class | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > repeats a save with its key, refuses the key of another account, and checks a repeat before its answer` |
| `POST /api/timetable/exams` | `body:blockChoices[].blockId` | lesson_block | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > repeats a save with its key, refuses the key of another account, and checks a repeat before its answer` |
| `POST /api/timetable/exams/:id/cancel` | `path:id` | exam | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > repeats a save with its key, refuses the key of another account, and checks a repeat before its answer` |
| `POST /api/timetable/exams/:id/cancel` | `body:keepCancelled` | lesson | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `POST /api/timetable/exams/check` | `body:examId` | exam | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/exams/check` | `body:subjectId` | subject | school | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/exams/check` | `body:rooms[].roomId` | room | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/exams/check` | `body:rooms[].classIds` | class | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/exams/check` | `body:rooms[].groupIds` | group | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/exams/check` | `body:rooms[].invigilatorIds` | staff | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/exams/check` | `body:blockChoices[].classId` | class | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/exams/check` | `body:blockChoices[].blockId` | lesson_block | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/exams/check` | `body:keepCancelled` | lesson | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the body of another branch or unknown, and writes nothing (.claude/rules/api.md; plan test 9)` |
| `POST /api/timetable/lessons/:id/cancel` | `path:id` | lesson | branch | `src/modules/timetable/day-changes.test.ts > answers 404 for a lesson of another branch and an unknown one, as the Academic Vice Principal and the Super Admin, and nothing changes`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/lessons/:id/correction` | `path:id` | lesson | branch | `src/modules/timetable/day-changes.test.ts > is refused to the Principal, and answers 404 for another branch’s or an unknown lesson, teacher and room, as the Academic Vice Principal and the Super Admin; nothing changes`<br>`src/modules/timetable/day-changes.test.ts > answers 404 on the "taught while absent" path for another branch’s or an unknown lesson, also with a used key; nothing changes`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key to its account, its branch and its role (request keys)`<br>`repeat: src/modules/timetable/day-changes.test.ts > answers 404 on the "taught while absent" path for another branch’s or an unknown lesson, also with a used key; nothing changes` |
| `POST /api/timetable/lessons/:id/correction` | `body<kind=restore>.roomId` | room | branch | `src/modules/timetable/day-changes.test.ts > is refused to the Principal, and answers 404 for another branch’s or an unknown lesson, teacher and room, as the Academic Vice Principal and the Super Admin; nothing changes`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key of a teacher, a room and a restore into a room to its ids and its role (permission review must-fix 1)` |
| `POST /api/timetable/lessons/:id/correction` | `body<kind=teacher>.teacherId` | staff | branch | `src/modules/timetable/day-changes.test.ts > is refused to the Principal, and answers 404 for another branch’s or an unknown lesson, teacher and room, as the Academic Vice Principal and the Super Admin; nothing changes`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key of a teacher, a room and a restore into a room to its ids and its role (permission review must-fix 1)` |
| `POST /api/timetable/lessons/:id/correction` | `body<kind=room>.roomId` | room | branch | `src/modules/timetable/day-changes.test.ts > is refused to the Principal, and answers 404 for another branch’s or an unknown lesson, teacher and room, as the Academic Vice Principal and the Super Admin; nothing changes`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key of a teacher, a room and a restore into a room to its ids and its role (permission review must-fix 1)` |
| `POST /api/timetable/lessons/:id/forced-delete` | `path:id` | lesson | branch | `src/modules/timetable/forced-deletes.test.ts > answers 404 for a lesson of another branch and an unknown one, and nothing changes`<br>`repeat: src/modules/timetable/forced-deletes.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/lessons/:id/move` | `path:id` | lesson | branch | `src/modules/timetable/day-changes.test.ts > answers 404 for a lesson or a room of another branch and an unknown one, as the Academic Vice Principal and the Super Admin, and refuses the Principal`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key to its account, its branch and its role, for every id it names (request keys)` |
| `POST /api/timetable/lessons/:id/move` | `body:roomId` | room | branch | `src/modules/timetable/day-changes.test.ts > answers 404 for a lesson or a room of another branch and an unknown one, as the Academic Vice Principal and the Super Admin, and refuses the Principal`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key to its account, its branch and its role, for every id it names (request keys)` |
| `POST /api/timetable/lessons/:id/restore` | `path:id` | lesson | branch | `src/modules/timetable/day-changes.test.ts > answers 404 for a lesson of another branch and an unknown one, as the Academic Vice Principal and the Super Admin, and nothing changes`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/lessons/:id/restore` | `body:roomId` | room | branch | `src/modules/timetable/day-changes.test.ts > takes a room and a reason together, and answers 404 for a room of another branch or unknown`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key to its account, its branch and its role, for every id it names (request keys)` |
| `POST /api/timetable/lessons/:id/room` | `path:id` | lesson | branch | `src/modules/timetable/day-changes.test.ts > answers 404 for a lesson or a room of another branch and an unknown one, as the Academic Vice Principal and the Super Admin, and refuses the Principal`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key to its account, its branch and its role, for every id it names (request keys)` |
| `POST /api/timetable/lessons/:id/room` | `body:roomId` | room | branch | `src/modules/timetable/day-changes.test.ts > answers 404 for a lesson or a room of another branch and an unknown one, as the Academic Vice Principal and the Super Admin, and refuses the Principal`<br>`repeat: src/modules/timetable/day-changes.test.ts > keeps a used key to its account, its branch and its role, for every id it names (request keys)` |
| `POST /api/timetable/lessons/:id/substitute` | `path:id` | lesson | branch | `src/modules/timetable/substitutions.test.ts > answers 404 for another branch's or an unknown lesson and teacher, as the Academic Vice Principal and the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/substitutions.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/lessons/:id/substitute` | `body:teacherId` | staff | branch | `src/modules/timetable/substitutions.test.ts > answers 404 for another branch's or an unknown lesson and teacher, as the Academic Vice Principal and the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/substitutions.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/lessons/:id/substitution/withdraw` | `path:id` | lesson | branch | `src/modules/timetable/substitutions.test.ts > answers 404 for another branch's or an unknown lesson and teacher, as the Academic Vice Principal and the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/substitutions.test.ts > keeps a used key to its account, its branch and its role (request keys)` |
| `POST /api/timetable/reports/load/export` | `body:departmentId` | department | school | `src/modules/timetable/load-report.test.ts > lists the invigilations of the week apart, counting for no lesson, answers 404 for an unknown department, and exports the report once logged` |
| `POST /api/timetable/room-closures` | `body:roomId` | room | branch | `src/modules/timetable/room-closures.test.ts > answers 404 for another branch’s closure and an unknown one, and for a room of another branch or unknown, with nothing written` |
| `POST /api/timetable/room-closures/:id/move` | `path:id` | room_closure | branch | `src/modules/timetable/room-closures.test.ts > answers 404 for another branch’s closure and an unknown one, and for a room of another branch or unknown, with nothing written`<br>`src/modules/timetable/room-closures.test.ts > answers 404 for a move of another branch’s closure or to another branch’s room, with lessons in both branches left as they were` |
| `POST /api/timetable/room-closures/:id/move` | `body:roomId` | room | branch | `src/modules/timetable/room-closures.test.ts > answers 404 for another branch’s closure and an unknown one, and for a room of another branch or unknown, with nothing written`<br>`src/modules/timetable/room-closures.test.ts > answers 404 for a move of another branch’s closure or to another branch’s room, with lessons in both branches left as they were` |
| `POST /api/timetable/room-closures/:id/withdraw` | `path:id` | room_closure | branch | `src/modules/timetable/room-closures.test.ts > answers 404 for another branch’s closure and an unknown one, and for a room of another branch or unknown, with nothing written` |
| `POST /api/timetable/vacancies/:id/journal-substitute` | `path:id` | staff | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing`<br>`repeat: src/modules/timetable/journal-substitutions.test.ts > keeps a used key of a vacancy's save to its account, its branch and its role (request keys)` |
| `POST /api/timetable/vacancies/:id/journal-substitute` | `body:journalId` | journal | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing`<br>`repeat: src/modules/timetable/journal-substitutions.test.ts > keeps a used key of a vacancy's save to its account, its branch and its role (request keys)` |
| `POST /api/timetable/vacancies/:id/journal-substitute` | `body:teacherId` | staff | branch | `src/modules/timetable/journal-substitutions.test.ts > answers 404 for another branch's or an unknown absence, journal, teacher and vacancy, and changes nothing`<br>`repeat: src/modules/timetable/journal-substitutions.test.ts > keeps a used key of a vacancy's save to its account, its branch and its role (request keys)` |
| `POST /api/timetable/vacancy-fills` | `body:vacancyId` | staff | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing`<br>`repeat: src/modules/timetable/vacancy-fills.test.ts > checks the branch and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/vacancy-fills` | `body:personId` | staff | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing`<br>`repeat: src/modules/timetable/vacancy-fills.test.ts > checks the branch and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/vacancy-fills` | `body:rows[].classId` | class | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing`<br>`repeat: src/modules/timetable/vacancy-fills.test.ts > checks the branch and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/vacancy-fills` | `body:rows[].groupId` | group | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing`<br>`repeat: src/modules/timetable/vacancy-fills.test.ts > checks the branch and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/vacancy-fills` | `body:rows[].subjectId` | subject | school | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing` |
| `POST /api/timetable/vacancy-fills` | `body:dayDecisions[].key` | day_decision_item | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing`<br>`repeat: src/modules/timetable/vacancy-fills.test.ts > checks the branch and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/vacancy-fills` | `body:dayDecisions[].blockId` | pattern_block | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing`<br>`repeat: src/modules/timetable/vacancy-fills.test.ts > checks the branch and the permission again on a repeat, before the stored answer` |
| `POST /api/timetable/vacancy-fills/check` | `body:vacancyId` | staff | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing` |
| `POST /api/timetable/vacancy-fills/check` | `body:personId` | staff | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing` |
| `POST /api/timetable/vacancy-fills/check` | `body:rows[].classId` | class | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing` |
| `POST /api/timetable/vacancy-fills/check` | `body:rows[].groupId` | group | branch | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing` |
| `POST /api/timetable/vacancy-fills/check` | `body:rows[].subjectId` | subject | school | `src/modules/timetable/vacancy-fills.test.ts > answers 404 for another branch's or an unknown vacancy, person, class, group, subject, decision key or block, and changes nothing` |
| `POST /api/timetable/versions` | `body:academicYearId` | academic_year | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown year or source 404, changing nothing` |
| `POST /api/timetable/versions` | `body:copyFrom` | timetable_version | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown year or source 404, changing nothing` |
| `POST /api/timetable/versions/:id/edit-lock` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch’s and an unknown version, 403 to the Principal and a Teacher, and refuses a published one` |
| `POST /api/timetable/versions/:id/export` | `path:id` | timetable_version | branch | `src/modules/timetable/version-export.test.ts > answers 404 for a version of another branch or an unknown one, and writes nothing` |
| `POST /api/timetable/versions/:id/export` | `body<kind=class>.classId` | class | branch | `src/modules/timetable/version-export.test.ts > answers 404 for a class, teacher or room of another branch or an unknown one, and writes nothing` |
| `POST /api/timetable/versions/:id/export` | `body<kind=teacher>.staffId` | staff | branch | `src/modules/timetable/version-export.test.ts > answers 404 for a class, teacher or room of another branch or an unknown one, and writes nothing` |
| `POST /api/timetable/versions/:id/export` | `body<kind=room>.roomId` | room | branch | `src/modules/timetable/version-export.test.ts > answers 404 for a class, teacher or room of another branch or an unknown one, and writes nothing` |
| `POST /api/timetable/versions/:id/load` | `path:id` | timetable_version | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing`<br>`src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown id of the teachers' query and of a row edit 404, also as the Super Admin` |
| `POST /api/timetable/versions/:id/load` | `body:teacherId` | staff | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `POST /api/timetable/versions/:id/load` | `body:roomId` | room | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `POST /api/timetable/versions/:id/load` | `body:classId` | class | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `POST /api/timetable/versions/:id/load` | `body:groupId` | group | branch | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `POST /api/timetable/versions/:id/load` | `body:subjectId` | subject | school | `src/modules/timetable/teaching-load.test.ts > answers another branch's and an unknown version, row, class, group, subject, teacher and room 404, changing nothing` |
| `POST /api/timetable/versions/:id/load/imports/:importId/confirm` | `path:id` | timetable_version | branch | `src/modules/timetable/load-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `POST /api/timetable/versions/:id/load/imports/:importId/confirm` | `path:importId` | load_import | branch | `src/modules/timetable/load-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `POST /api/timetable/versions/:id/load/imports/:importId/preview` | `path:id` | timetable_version | branch | `src/modules/timetable/load-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `POST /api/timetable/versions/:id/load/imports/:importId/preview` | `path:importId` | load_import | branch | `src/modules/timetable/load-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `POST /api/timetable/versions/:id/locks` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch’s, another version’s and an unknown id of the path and the body, changing nothing` |
| `POST /api/timetable/versions/:id/locks` | `body<kind=block>.blockId` | pattern_block | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch’s, another version’s and an unknown id of the path and the body, changing nothing` |
| `POST /api/timetable/versions/:id/locks` | `body<kind=class>.classId` | class | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch’s, another version’s and an unknown id of the path and the body, changing nothing` |
| `POST /api/timetable/versions/:id/locks` | `body<kind=teacher>.teacherId` | staff | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch’s, another version’s and an unknown id of the path and the body, changing nothing` |
| `POST /api/timetable/versions/:id/pattern` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, row and block, changing nothing` |
| `POST /api/timetable/versions/:id/pattern` | `body:loadRowId` | teaching_load_row | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, row and block, changing nothing`<br>`src/modules/timetable/pattern.test.ts > answers 404 to a double of another branch's, another version's and an unknown row, and to a half of their pairs; the Principal is refused; nothing changes` |
| `POST /api/timetable/versions/:id/pattern` | `body:partnerRowId` | teaching_load_row | branch | `src/modules/timetable/pattern.test.ts > answers 404 to a partner of another branch's, another draft's and an unknown row, on the place and the rearrange route, changing nothing` |
| `POST /api/timetable/versions/:id/pattern` | `body:roomId` | room | branch | `src/modules/timetable/pattern.test.ts > places a lesson in the room chosen in the picker, and answers 404 for a room of another branch or an unknown one` |
| `POST /api/timetable/versions/:id/pattern` | `body:rooms[].loadRowId` | teaching_load_row | branch | `src/modules/timetable/pattern.test.ts > refuses a room and the rooms of a block together, and answers 404 for a room of another branch, an unknown one and a row not in the block, changing nothing` |
| `POST /api/timetable/versions/:id/pattern` | `body:rooms[].roomId` | room | branch | `src/modules/timetable/pattern.test.ts > refuses a room and the rooms of a block together, and answers 404 for a room of another branch, an unknown one and a row not in the block, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/:blockId/move` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, row and block, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/:blockId/move` | `path:blockId` | pattern_block | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, row and block, changing nothing`<br>`src/modules/timetable/pattern.test.ts > answers 404 to a double of another branch's, another version's and an unknown row, and to a half of their pairs; the Principal is refused; nothing changes` |
| `POST /api/timetable/versions/:id/pattern/:blockId/room` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, lesson and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/:blockId/room` | `path:blockId` | pattern_block | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, lesson and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/:blockId/room` | `body:lessonId` | pattern_entry | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, lesson and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/:blockId/room` | `body:roomId` | room | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, lesson and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/imports/:importId/confirm` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `POST /api/timetable/versions/:id/pattern/imports/:importId/confirm` | `path:importId` | pattern_import | branch | `src/modules/timetable/pattern-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `POST /api/timetable/versions/:id/pattern/imports/:importId/confirm` | `body:removes` | pattern_entry | none | docs/spec/06-timetable.md, Importing the load and the timetable: "after the person confirms how many are removed" |
| `POST /api/timetable/versions/:id/pattern/imports/:importId/preview` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `POST /api/timetable/versions/:id/pattern/imports/:importId/preview` | `path:importId` | pattern_import | branch | `src/modules/timetable/pattern-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `POST /api/timetable/versions/:id/pattern/rearrange` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, row and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/rearrange` | `body:changes[].blockId` | pattern_block | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, row and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/rearrange` | `body:changes[].loadRowId` | teaching_load_row | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, row and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/rearrange` | `body:changes[].partnerRowId` | teaching_load_row | branch | `src/modules/timetable/pattern.test.ts > answers 404 to a partner of another branch's, another draft's and an unknown row, on the place and the rearrange route, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/rearrange` | `body:changes[].rooms[].loadRowId` | teaching_load_row | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, row and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/rearrange` | `body:changes[].rooms[].roomId` | room | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, block, row and room, changing nothing` |
| `POST /api/timetable/versions/:id/pattern/rearrange` | `body:remove` | pattern_block | branch | `src/modules/timetable/pattern.test.ts > answers 404 for a removed block of another branch's and another version's draft and an unknown one, changing nothing`<br>`src/modules/timetable/pattern.test.ts > answers 404 to a double of another branch's, another version's and an unknown row, and to a half of their pairs; the Principal is refused; nothing changes` |
| `POST /api/timetable/versions/:id/pattern/swap` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern.test.ts > answers 404 for another branch's, another version's and an unknown version, row and block, changing nothing` |
| `POST /api/timetable/versions/:id/pins` | `path:id` | timetable_version | branch | `src/modules/timetable/pins.test.ts > answers 404 for another branch's, another version's and an unknown version, row and pin, changing nothing` |
| `POST /api/timetable/versions/:id/pins` | `body:loadRowId` | teaching_load_row | branch | `src/modules/timetable/pins.test.ts > answers 404 for another branch's, another version's and an unknown version, row and pin, changing nothing` |
| `POST /api/timetable/versions/:id/publish` | `path:id` | timetable_version | branch | `src/modules/timetable/publish.test.ts > answers 404 for another branch's version and an unknown one, and changes nothing`<br>`repeat: src/modules/timetable/publish.test.ts > checks the permission and the branch again on a repeat, before the stored answer (permission review, must-fix 1)` |
| `POST /api/timetable/versions/:id/publish` | `body:dayDecisions[].key` | day_decision_item | branch | `src/modules/timetable/publish.test.ts > answers 404 for another branch's version and an unknown one, and changes nothing`<br>`src/modules/timetable/exams.test.ts > answers 404 for a decision naming another branch’s exam or block or an unknown one, on the publish and the withdraw, as each role that may send them, with every row of both branches unchanged (.claude/rules/api.md)`<br>`repeat: src/modules/timetable/bulk-cancels.test.ts > answers a repeat of a used request key with another branch's block 404 and from a role the route refuses 403` |
| `POST /api/timetable/versions/:id/publish` | `body:dayDecisions[].blockId` | pattern_block | branch | `src/modules/timetable/publish.test.ts > answers 404 for another branch's version and an unknown one, and changes nothing`<br>`src/modules/timetable/exams.test.ts > answers 404 for a decision naming another branch’s exam or block or an unknown one, on the publish and the withdraw, as each role that may send them, with every row of both branches unchanged (.claude/rules/api.md)`<br>`repeat: src/modules/timetable/bulk-cancels.test.ts > answers a repeat of a used request key with another branch's block 404 and from a role the route refuses 403` |
| `POST /api/timetable/versions/:id/rules/confirm` | `path:id` | timetable_version | branch | `src/modules/timetable/readiness.test.ts > answers 404 for another branch's version and an unknown one, changing nothing, and 403 to the Principal and a Teacher` |
| `POST /api/timetable/versions/:id/rules/confirm` | `body:pins` | timetable_pin | none | Task 5.3b-2, decision 7 and permission review S2: the pins shown, a snapshot compared with the stored ones and never looked up; another branch’s and an unknown id are both 409 `pins_changed`, which tells nothing of either (pins.test.ts) |
| `POST /api/timetable/versions/:id/templates/confirm` | `path:id` | timetable_version | branch | `src/modules/timetable/readiness.test.ts > answers 404 for another branch's version and an unknown one, changing nothing, and 403 to a Teacher` |
| `POST /api/timetable/versions/:id/up-to-date` | `path:id` | timetable_version | branch | `src/modules/timetable/out-of-date.test.ts > answers 404 for a version of another branch or an unknown one, and changes nothing` |
| `POST /api/timetable/versions/:id/withdraw` | `path:id` | timetable_version | branch | `src/modules/timetable/withdraw.test.ts > answers 404 for another branch's version and an unknown one, and changes nothing (should-fix 6)`<br>`repeat: src/modules/timetable/withdraw.test.ts > checks the permission and the branch again on a repeat, before the stored answer` |
| `POST /api/timetable/versions/:id/withdraw` | `body:dayDecisions[].key` | day_decision_item | branch | `src/modules/timetable/withdraw.test.ts > answers 404 for another branch's version and an unknown one, and changes nothing (should-fix 6)`<br>`src/modules/timetable/exams.test.ts > answers 404 for a decision naming another branch’s exam or block or an unknown one, on the publish and the withdraw, as each role that may send them, with every row of both branches unchanged (.claude/rules/api.md)`<br>`repeat: src/modules/timetable/day-changes.test.ts > answers a repeat with the stored answer, refuses the key from another account and with other decisions, and a used key with another branch’s key 404` |
| `POST /api/timetable/versions/:id/withdraw` | `body:dayDecisions[].blockId` | pattern_block | branch | `src/modules/timetable/exams.test.ts > answers 404 for a decision naming another branch’s exam or block or an unknown one, on the publish and the withdraw, as each role that may send them, with every row of both branches unchanged (.claude/rules/api.md)`<br>`repeat: src/modules/timetable/day-changes.test.ts > answers a repeat with the stored answer, refuses the key from another account and with other decisions, and a used key with another branch’s key 404` |
| `POST /api/timetable/views/export` | `body<kind=class>.classId` | class | branch | `src/modules/timetable/views-export.test.ts > answers 404 for another branch’s and an unknown class, teacher and room, with no file and no entry` |
| `POST /api/timetable/views/export` | `body<kind=teacher>.staffId` | staff | branch | `src/modules/timetable/views-export.test.ts > answers 404 for another branch’s and an unknown class, teacher and room, with no file and no entry` |
| `POST /api/timetable/views/export` | `body<kind=room>.roomId` | room | branch | `src/modules/timetable/views-export.test.ts > answers 404 for another branch’s and an unknown class, teacher and room, with no file and no entry` |
| `PUT /api/announcements/:id` | `path:id` | announcement | branch | `src/modules/announcements/announcements.test.ts > answers 404 for another branch’s and an unknown id, the Super Admin included` |
| `PUT /api/classes/:id` | `path:id` | class | branch | `src/modules/classes/classes.test.ts > answers 404 for another branch's class and an unknown one, with nothing changed` |
| `PUT /api/classes/:id` | `body:mainRoomId` | room | branch | `src/modules/classes/classes.test.ts > answers 404 for another branch's room in the body, with nothing changed` |
| `PUT /api/exemptions/:id/document` | `path:id` | exemption | branch | `src/modules/journal/exemption-files.test.ts > answers 404 for another branch’s and an unknown exemption, and 409 for a voided one` |
| `PUT /api/groups/:id` | `path:id` | group | branch | `src/modules/classes/groups.test.ts > answers another branch’s and an unknown group 404 on every path, changing nothing` |
| `PUT /api/groups/:id` | `body:classIds` | class | branch | `src/modules/classes/groups.test.ts > answers a class, a subject or a year of another branch or unknown in the body 404, changing nothing` |
| `PUT /api/integration-keys/:id/end-date` | `path:id` | integration key | school | `src/modules/access/integration-keys.test.ts > answers 404 for an unknown key on each route, and writes nothing` |
| `PUT /api/integration-keys/:id/people` | `path:id` | integration key | school | `src/modules/access/integration-keys.test.ts > answers 404 for an unknown key on each route, and writes nothing` |
| `PUT /api/integration-keys/:id/people` | `body:staffRecordIds` | staff record | none | task 10.9, decision 2 of pull request #368: the Super Admin puts on a key people of any branch; an unknown one is 404 (integration-keys.test.ts > answers 404 for an unknown staff record on create and on a people change, and writes nothing) |
| `PUT /api/journal/comments` | `body:on<target=mark>.lessonId` | lesson | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=mark>.studentId` | student | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=note>.lessonId` | lesson | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=note>.studentId` | student | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=work>.lessonId` | lesson | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=work>.workId` | journal work | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=work>.studentId` | student | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=rating>.journalId` | journal | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=rating>.quarterId` | quarter | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/comments` | `body:on<target=rating>.studentId` | student | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s lesson, an unknown work and an unknown student, and writes nothing` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/date` | `path:journalId` | journal | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/date` | `path:quarterId` | quarter | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/not-held` | `path:journalId` | journal | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/not-held` | `path:quarterId` | quarter | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/total` | `path:journalId` | journal | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `PUT /api/journal/journals/:journalId/rating/:quarterId/total` | `path:quarterId` | quarter | branch | `src/modules/journal/rating.test.ts > answers 404 for another branch’s journal, an unknown quarter and an unknown student` |
| `PUT /api/journal/lessons/:lessonId/delivery` | `path:lessonId` | lesson | branch | `src/modules/plans/plan-delivery.test.ts > answers 404 for the delivery of another branch’s or an unknown lesson, leaving every row of both branches` |
| `PUT /api/journal/lessons/:lessonId/homework-given` | `path:lessonId` | lesson | branch | `src/modules/plans/plan-delivery.test.ts > refuses a homework of another lesson, and 404s an unknown or other-branch homework` |
| `PUT /api/journal/lessons/:lessonId/homework-given` | `body:planWorkIds` | plan work | branch | `src/modules/plans/plan-delivery.test.ts > refuses a homework of another lesson, and 404s an unknown or other-branch homework` |
| `PUT /api/journal/lessons/:lessonId/plan-works/:planWorkId/title` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/plan-works/:planWorkId/title` | `path:planWorkId` | plan work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/topic` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/:workId/title` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/:workId/title` | `path:workId` | journal work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/not-held` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/not-held` | `body:column.workId` | journal work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/not-held` | `body:column.planWorkId` | plan work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/not-held` | `body:column.sourceLessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/total` | `path:lessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/total` | `body:column.workId` | journal work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/total` | `body:column.planWorkId` | plan work | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/lessons/:lessonId/works/total` | `body:column.sourceLessonId` | lesson | branch | `src/modules/journal/journal-works.test.ts > refuses another teacher, an attendance-only subject, another branch’s ids and unknown ones, leaving every row and the audit log as they were` |
| `PUT /api/journal/student-absences/:studentId/:date` | `path:studentId` | student | branch | `src/modules/journal/student-absences.test.ts > refuses a date with no class membership, another branch’s student and an unknown one` |
| `PUT /api/journal/student-absences/:studentId/:date` | `path:date` | school date | none | a school date in the path, with the student: it names no record of its own |
| `PUT /api/journal/student-absences/:studentId/:date/file` | `path:studentId` | student | branch | `src/modules/journal/exemption-files.test.ts > answers 404 for another branch’s student, an unknown student or date, a day with no reason or no category, and a file not there` |
| `PUT /api/journal/student-absences/:studentId/:date/file` | `path:date` | school date | none | a school date in the path, with the student: it names no record of its own |
| `PUT /api/people/staff/:id` | `path:id` | staff | branch | `src/modules/people/staff.test.ts > answers 404 for a record of another branch and for an unknown one, and changes nothing` |
| `PUT /api/people/staff/:id` | `body:divisions[].divisionId` | division | school | 03: "Division: one list for the whole school"; departments are of a division |
| `PUT /api/people/staff/:id` | `body:divisions[].departmentId` | department | school | 03: "Division: one list for the whole school"; departments are of a division |
| `PUT /api/people/staff/:id/availability` | `path:id` | staff | branch | `src/modules/people/availability-vacancies.test.ts > answers 404 for a record of another branch or an unknown one, changing nothing` |
| `PUT /api/people/staff/:id/branches` | `path:id` | staff | branch | `src/modules/people/staff.test.ts > answers 404 for a record of another branch and for an unknown one, and changes nothing` |
| `PUT /api/people/staff/:id/branches` | `body:mainBranchId` | branch | school | 03: the branches are records of the whole school, given by the Super Admin |
| `PUT /api/people/staff/:id/branches` | `body:furtherBranchIds` | branch | school | 03: the branches are records of the whole school, given by the Super Admin |
| `PUT /api/people/staff/:id/photo` | `path:id` | staff | branch | `src/modules/people/staff-photos.test.ts > answers 404 for a vacancy, an unknown id and a person of another branch, also with no store` |
| `PUT /api/people/staff/:id/teaching` | `path:id` | staff | branch | `src/modules/people/staff.test.ts > answers 404 for a record of another branch and for an unknown one, and changes nothing` |
| `PUT /api/people/staff/:id/teaching` | `body:subjects[].subjectId` | subject | school | `src/modules/people/staff.test.ts > refuses a subject of another department, a grade the subject lacks and an unknown subject` |
| `PUT /api/people/students/:id` | `path:id` | student | branch | `src/modules/people/students.test.ts > answers 404 for a student of another branch or an unknown id on every record route` |
| `PUT /api/people/students/:id/photo` | `path:id` | student | branch | `src/modules/people/student-photos.test.ts > answers 404 for a student of another branch and an unknown id on each route, also with no store` |
| `PUT /api/people/students/:id/uid` | `path:id` | student | branch | `src/modules/people/students.test.ts > answers 404 for a student of another branch or an unknown id on every record route` |
| `PUT /api/people/vacancies/:id` | `path:id` | vacancy | branch | `src/modules/people/availability-vacancies.test.ts > answer 404 for a vacancy of another branch, an unknown id and a person, changing nothing` |
| `PUT /api/people/vacancies/:id` | `body:departmentId` | department | school | 03: "Division: one list for the whole school"; departments are of a division |
| `PUT /api/people/vacancies/:id` | `body:subjects[].subjectId` | subject | school | `src/modules/people/availability-vacancies.test.ts > answer 404 for an unknown department or subject in the body, changing nothing` |
| `PUT /api/plans/items/:itemId` | `path:itemId` | plan item | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `PUT /api/plans/items/:itemId` | `body:base.classworks[].id` | plan work | none | edge/lesson-plans, "A save is addressed to the item": a work id is matched only against the item's own works (planItemBaseSchema), never read elsewhere |
| `PUT /api/plans/items/:itemId` | `body:base.homeworks[].id` | plan work | none | edge/lesson-plans, "A save is addressed to the item": a work id is matched only against the item's own works (planItemBaseSchema), never read elsewhere |
| `PUT /api/plans/items/:itemId` | `body:values.classworks[].id` | plan work | none | edge/lesson-plans, "A save is addressed to the item": a work id is matched only against the item's own works (planItemBaseSchema), never read elsewhere |
| `PUT /api/plans/items/:itemId` | `body:values.homeworks[].id` | plan work | none | edge/lesson-plans, "A save is addressed to the item": a work id is matched only against the item's own works (planItemBaseSchema), never read elsewhere |
| `PUT /api/plans/items/:itemId/files` | `path:itemId` | plan item | branch | `src/modules/plans/plans.test.ts > answers 404 for another branch’s or an unknown journal, quarter, item, file and year` |
| `PUT /api/plans/items/:itemId/files` | `query:workId` | plan work | branch | `src/modules/plans/plans.test.ts > keeps 10 files on each work and 10 materials, refuses a work of another item, branch or none, and removes a work’s files with it` |
| `PUT /api/plans/journals/:journalId/queue` | `path:journalId` | journal | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown journal on the queue, for another branch's lesson or item in a body` |
| `PUT /api/plans/journals/:journalId/queue` | `body:quarterId` | quarter | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown year, quarter, lesson, event or subject of the request routes, writing nothing` |
| `PUT /api/plans/journals/:journalId/queue` | `body:base` | plan item | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown journal on the queue, for another branch's lesson or item in a body` |
| `PUT /api/plans/journals/:journalId/queue` | `body:order` | plan item | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown journal on the queue, for another branch's lesson or item in a body` |
| `PUT /api/plans/masters/:masterId/items/:itemId` | `path:masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `PUT /api/plans/masters/:masterId/items/:itemId` | `path:itemId` | master plan item | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `PUT /api/plans/masters/:masterId/items/:itemId` | `body:values.classworks[].id` | master plan work | none | task 11.27, plan review 1: a work id of a master save is matched only against the master item's own works, refused 400 unknown_work otherwise (plan-masters.test.ts, "refuses a work id that is not of the master item") |
| `PUT /api/plans/masters/:masterId/items/:itemId` | `body:values.homeworks[].id` | master plan work | none | task 11.27, plan review 1: a work id of a master save is matched only against the master item's own works, refused 400 unknown_work otherwise (plan-masters.test.ts, "refuses a work id that is not of the master item") |
| `PUT /api/plans/masters/:masterId/order` | `path:masterId` | master plan | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `PUT /api/plans/masters/:masterId/order` | `body:order` | master plan item | branch | `src/modules/plans/plan-masters.test.ts > answers 404 for a master, an item, a body id or a quarter of another branch or unknown, and changes nothing` |
| `PUT /api/plans/minimums` | `body:subjectId` | subject | school | `src/modules/plans/plan-delivery.test.ts > answers 404 for a minimum of an unknown subject, and refuses an attendance-only subject` |
| `PUT /api/plans/windows/:quarterId` | `path:quarterId` | quarter | branch | `src/modules/plans/plan-requests.test.ts > answers 404 for another branch's or an unknown quarter on open and extend, and writes nothing` |
| `PUT /api/results/closing/:quarterId/decisions` | `path:quarterId` | quarter | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row` |
| `PUT /api/results/closing/:quarterId/decisions` | `body:subjectId` | subject | school | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row` |
| `PUT /api/results/closing/:quarterId/decisions` | `body:studentId` | student | branch | `src/modules/results/closing.test.ts > answers 404 for another branch's or an unknown quarter, journal, subject and student, changing no row` |
| `PUT /api/setup/academic-years/:id` | `path:id` | academic year | branch | `src/modules/setup/academic-years.test.ts > of another branch, or an unknown year, are not found, and nothing changes` |
| `PUT /api/setup/academic-years/:id/quarters` | `path:id` | academic year | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `PUT /api/setup/academic-years/:id/quarters` | `body:days.dayDecisions[].key` | one-day change, cancelled lesson, bulk cancel or substitution | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `PUT /api/setup/academic-years/:id/quarters` | `body:days.dayDecisions[].blockId` | pattern block | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `PUT /api/setup/academic-years/:id/quarters` | `body:days.dayKeeps[].classId` | class | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `PUT /api/setup/academic-years/:id/quarters` | `body:days.examBlocks[].examId` | exam | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `PUT /api/setup/academic-years/:id/quarters` | `body:days.examBlocks[].classId` | class | branch | `src/modules/setup/quarter-lessons.test.ts > answers 404 for another branch's or an unknown year, or id among the choices, with both branches unchanged` |
| `PUT /api/setup/buildings/:id` | `path:id` | building | branch | `src/modules/setup/other-branch-ids.test.ts > PUT /api/setup/buildings/:id answers 404` |
| `PUT /api/setup/departments/:id` | `path:id` | department | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `PUT /api/setup/divisions/:id` | `path:id` | division | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `PUT /api/setup/floors/:id` | `path:id` | floor | branch | `src/modules/setup/other-branch-ids.test.ts > PUT /api/setup/floors/:id, its archive and its restore answer 404` |
| `PUT /api/setup/quarters/:id/attendance-values` | `path:id` | quarter | branch | `src/modules/setup/settings.test.ts > answer 404 for a quarter of another branch and an unknown one, with the quarters of both branches unchanged` |
| `PUT /api/setup/rooms/:id` | `path:id` | room | branch | `src/modules/setup/other-branch-ids.test.ts > PUT /api/setup/rooms/:id answers 404 for the room and for the floor` |
| `PUT /api/setup/rooms/:id` | `body:floorId` | floor | branch | `src/modules/setup/other-branch-ids.test.ts > PUT /api/setup/rooms/:id answers 404 for the room and for the floor` |
| `PUT /api/setup/subjects/:id` | `path:id` | subject | school | `src/modules/setup/subjects.test.ts > of an unknown subject is not found; nothing is written` |
| `PUT /api/setup/subjects/:id` | `body:departmentId` | department | school | 03: divisions and departments are the school's; `branch: 'none'` |
| `PUT /api/setup/subjects/:id/codes` | `path:id` | subject | school | `src/modules/setup/subject-codes.test.ts > answers 404 for an unknown subject, changing nothing` |
| `PUT /api/setup/subjects/:id/quarter-weights/:quarterId` | `path:id` | subject | school | `src/modules/results/grade-changes.test.ts > answers 404 to the writes of weights for another branch’s and an unknown quarter and year, and an unknown subject, with no notice and every row unchanged` |
| `PUT /api/setup/subjects/:id/quarter-weights/:quarterId` | `path:quarterId` | quarter | branch | `src/modules/results/grade-changes.test.ts > answers 404 to the writes of weights for another branch’s and an unknown quarter and year, and an unknown subject, with no notice and every row unchanged`<br>`src/modules/setup/subjects.test.ts > of another branch's quarter or year, or an unknown one, are not found; nothing is written` |
| `PUT /api/setup/subscriptions/:id` | `path:id` | subscription | school | `src/modules/setup/subscriptions.test.ts > answers 404 for an unknown subscription on each route, and writes nothing` |
| `PUT /api/setup/subscriptions/:id` | `body:branchId` | branch | school | `src/modules/setup/subscriptions.test.ts > refuses an unknown branch and the hidden monitoring branch, on a create and on an edit, named on the field` |
| `PUT /api/setup/subscriptions/:id` | `body:responsibleStaffId` | staff record | none | task 11.28, decision 2 of pull request #406: the Super Admin names an active staff member of any branch; a vacancy, one who left and an unknown one are 409 (src/modules/setup/subscriptions.test.ts > refuses a vacancy or an unknown record as the responsible person, on a create and on an edit, naming it) |
| `PUT /api/setup/travel-times` | `body:otherBranchId` | branch | school | 03, travel times: a pair of the school's branches; the Super Admin works in every branch, so another branch is the partner, not a refusal |
| `PUT /api/timetable/exams/:id` | `path:id` | exam | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > repeats a save with its key, refuses the key of another account, and checks a repeat before its answer` |
| `PUT /api/timetable/exams/:id` | `body:subjectId` | subject | school | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `PUT /api/timetable/exams/:id` | `body:rooms[].roomId` | room | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `PUT /api/timetable/exams/:id` | `body:rooms[].classIds` | class | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `PUT /api/timetable/exams/:id` | `body:rooms[].groupIds` | group | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `PUT /api/timetable/exams/:id` | `body:rooms[].invigilatorIds` | staff | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `PUT /api/timetable/exams/:id` | `body:blockChoices[].classId` | class | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `PUT /api/timetable/exams/:id` | `body:blockChoices[].blockId` | lesson_block | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `PUT /api/timetable/exams/:id` | `body:keepCancelled` | lesson | branch | `src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing`<br>`repeat: src/modules/timetable/exams.test.ts > answers 404 for every id of the path and the body, as the Super Admin, and changes nothing` |
| `PUT /api/timetable/versions/:id/day-keeps` | `path:id` | timetable_version | branch | `src/modules/timetable/publish.test.ts > answers 404 for another branch's or an unknown version or class, changing nothing` |
| `PUT /api/timetable/versions/:id/day-keeps` | `body:classId` | class | branch | `src/modules/timetable/publish.test.ts > answers 404 for another branch's or an unknown version or class, changing nothing` |
| `PUT /api/timetable/versions/:id/load/imports` | `path:id` | timetable_version | branch | `src/modules/timetable/load-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `PUT /api/timetable/versions/:id/pattern/imports` | `path:id` | timetable_version | branch | `src/modules/timetable/pattern-imports.test.ts > answers 404 for another branch, an unknown or another draft id, writing nothing in either branch` |
| `PUT /api/timetable/versions/:id/preferences` | `path:id` | timetable_version | branch | `src/modules/timetable/readiness.test.ts > answers 404 for another branch's version and an unknown one, changing nothing, and 403 to the Principal and a Teacher` |

## The permission table

Every area of `PERMISSIONS` (`packages/shared/src/permissions.ts`), the table the server guard reads on every request. A role not named in an area may do nothing there.

### `absence_reasons`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  | yes |  |  |
| class_teacher | yes |  | yes |  |  |

### `academic_years`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |

### `account_access`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |

### `accounts`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |

### `announcements`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes |  |
| academic_vice_principal | yes | yes | yes | yes |  |
| spiritual_vice_principal | yes | yes | yes | yes |  |

### `announcements_feed`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |
| teacher | yes |  |  |  |  |
| hr | yes |  |  |  |  |
| nurse | yes |  |  |  |  |
| psychologist | yes |  |  |  |  |
| librarian | yes |  |  |  |  |

### `assistant`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| teacher | yes |  |  |  |  |

### `attendance_report`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |
| spiritual_vice_principal | yes |  |  |  | yes |
| head_tutor | yes |  |  |  | yes |
| tutor | yes |  |  |  | yes |
| class_teacher | yes |  |  |  | yes |

### `attendance_today`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |

### `audit_log`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |

### `bell_schedules`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes |  |  |  |

### `branch_moves`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |

### `branch_summary`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |

### `branches`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |

### `calendar`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes | yes | yes |  |

### `class_attendance`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |

### `class_transfers`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin |  |  | yes |  |  |
| academic_vice_principal |  |  | yes |  |  |
| head_tutor |  |  | yes |  |  |

### `classes`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes | yes | yes | yes | yes |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |

### `current_period`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |
| teacher | yes |  |  |  |  |
| student | yes |  |  |  |  |
| parent | yes |  |  |  |  |
| hr | yes |  |  |  |  |
| nurse | yes |  |  |  |  |
| psychologist | yes |  |  |  |  |
| librarian | yes |  |  |  |  |

### `day_templates`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes | yes | yes |  |

### `demo_clock`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |

### `digest_log`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |

### `divisions`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |

### `early_warning`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  | yes |  |  |
| class_teacher | yes |  | yes |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |
| teacher | yes |  | yes |  |  |

### `exemptions`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes | yes |  |  |

### `families`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| academic_vice_principal | yes |  | yes |  |  |

### `family_accounts`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |

### `forced_deletes`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |

### `group_transfers`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin |  |  | yes |  |  |
| academic_vice_principal |  |  | yes |  |  |
| senior_head_teacher |  |  | yes |  |  |
| head_teacher |  |  | yes |  |  |

### `groups`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes | yes | yes | yes | yes |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |

### `head_teachers`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |

### `integration_keys`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |

### `journal`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  | yes |  | yes |
| spiritual_vice_principal | yes |  |  |  | yes |
| head_tutor | yes |  |  |  | yes |
| tutor | yes |  | yes |  | yes |
| class_teacher | yes |  | yes |  | yes |
| senior_head_teacher | yes |  |  |  | yes |
| head_teacher | yes |  |  |  | yes |
| teacher | yes |  | yes |  | yes |

### `journal_discipline`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |
| head_tutor | yes |  |  |  | yes |
| senior_head_teacher | yes |  |  |  | yes |
| head_teacher | yes |  |  |  | yes |

### `journal_extensions`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes |  |  |  |

### `journal_orphans`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |

### `journal_rating`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin |  |  | yes |  |  |
| academic_vice_principal |  |  | yes |  |  |
| tutor |  |  | yes |  |  |
| class_teacher |  |  | yes |  |  |
| senior_head_teacher |  |  | yes |  |  |
| head_teacher |  |  | yes |  |  |
| teacher |  |  | yes |  |  |

### `journal_support`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |

### `journal_unlocks`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes | yes |  |  |
| tutor | yes | yes |  |  |  |
| class_teacher | yes | yes |  |  |  |
| senior_head_teacher | yes | yes | yes |  |  |
| head_teacher | yes | yes | yes |  |  |
| teacher | yes | yes |  |  |  |

### `monitoring`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |

### `parent_accounts`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes |  |  | yes |
| academic_vice_principal | yes | yes |  |  | yes |

### `parent_logins`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |

### `past_marks`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes |  | yes |  |
| academic_vice_principal | yes | yes |  | yes |  |

### `personal_data_report`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin |  |  |  |  | yes |

### `plan_masters`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes | yes |  |  |
| senior_head_teacher | yes | yes | yes |  |  |
| head_teacher | yes | yes | yes |  |  |
| teacher | yes |  |  |  |  |

### `plan_reports`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |
| senior_head_teacher | yes |  |  |  | yes |
| head_teacher | yes |  |  |  | yes |

### `plan_requests`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |
| senior_head_teacher | yes |  | yes |  |  |
| head_teacher | yes |  | yes |  |  |
| teacher | yes | yes |  |  |  |

### `plan_windows`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes | yes |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |
| teacher | yes |  |  |  |  |

### `plans`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |
| senior_head_teacher | yes |  |  |  | yes |
| head_teacher | yes |  |  |  | yes |
| teacher | yes |  | yes |  | yes |

### `portal`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| parent | yes |  |  |  |  |

### `quarter_closing`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |

### `quarters`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |

### `rating`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |
| head_tutor | yes |  |  |  | yes |
| tutor | yes |  |  |  | yes |
| class_teacher | yes |  |  |  | yes |
| senior_head_teacher | yes |  |  |  | yes |
| head_teacher | yes |  |  |  | yes |
| teacher | yes |  |  |  | yes |

### `relatives`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes | yes | yes |  |  |

### `results_recalculation`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin |  |  | yes |  |  |

### `results_reports`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |
| head_tutor | yes |  |  |  | yes |
| tutor | yes |  |  |  | yes |
| class_teacher | yes |  |  |  | yes |
| senior_head_teacher | yes |  |  |  | yes |
| head_teacher | yes |  |  |  | yes |

### `rooms`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |

### `roster_reports`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  |  |
| academic_vice_principal | yes | yes | yes |  |  |
| tutor |  | yes |  |  |  |
| class_teacher |  | yes |  |  |  |
| senior_head_teacher | yes |  | yes |  |  |
| head_teacher | yes |  | yes |  |  |
| teacher |  | yes |  |  |  |

### `school_settings`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |

### `settings`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |

### `staff`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  | yes |  | yes |

### `staff_teaching`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  | yes |  |  |

### `student_cards`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes |  | yes |
| academic_vice_principal | yes | yes | yes |  | yes |

### `student_comments`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes |  |
| principal | yes | yes | yes | yes |  |
| academic_vice_principal | yes | yes | yes | yes |  |
| head_tutor | yes | yes | yes | yes |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |

### `student_contact`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |

### `student_diagnostic`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |

### `student_financial`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |

### `student_graduates`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin |  |  | yes |  |  |

### `student_history`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |

### `student_identity`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  |  |

### `student_merges`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin |  |  | yes |  |  |

### `students`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes | yes | yes | yes | yes |
| spiritual_vice_principal | yes |  |  |  |  |
| head_tutor | yes |  |  |  | yes |
| tutor | yes |  |  |  | yes |
| class_teacher | yes |  |  |  | yes |
| senior_head_teacher | yes |  |  |  | yes |
| head_teacher | yes |  |  |  | yes |
| teacher | yes |  |  |  |  |

### `subject_codes`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin |  |  | yes |  |  |

### `subjects`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes | yes | yes | yes | yes |

### `subscriptions`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes |  |

### `timetable`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes | yes | yes | yes | yes |

### `timetable_load`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |

### `timetable_views`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes |  |  |  | yes |
| spiritual_vice_principal | yes |  |  |  | yes |
| head_tutor | yes |  |  |  | yes |
| tutor | yes |  |  |  | yes |
| class_teacher | yes |  |  |  | yes |
| senior_head_teacher | yes |  |  |  | yes |
| head_teacher | yes |  |  |  | yes |
| teacher | yes |  |  |  | yes |

### `transfer_dates`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| academic_vice_principal | yes |  | yes |  |  |
| head_tutor | yes |  |  |  |  |

### `tutor_comments`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  | yes |  |  |
| tutor | yes |  | yes |  |  |
| class_teacher | yes |  | yes |  |  |

### `tutor_contacts`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |
| principal | yes |  |  |  |  |
| academic_vice_principal | yes |  |  |  |  |
| tutor | yes |  |  |  |  |
| class_teacher | yes |  |  |  |  |
| senior_head_teacher | yes |  |  |  |  |
| head_teacher | yes |  |  |  |  |
| teacher | yes |  |  |  |  |

### `uid_sets`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes |  |  |  |  |

### `vacancies`

| Role | view | create | edit | archive | export |
| --- | :-: | :-: | :-: | :-: | :-: |
| super_admin | yes | yes | yes | yes | yes |
| principal | yes |  |  |  | yes |
| academic_vice_principal | yes | yes | yes | yes | yes |

<!-- generated by pnpm security:checklist: end -->
