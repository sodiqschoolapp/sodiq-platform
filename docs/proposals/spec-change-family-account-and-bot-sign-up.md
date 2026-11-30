# Spec change proposal: one family account per student, sign-up through the bot, logins made again

Requested by the owner, 30 November 2026, in chat. Status: **plan for the owner to confirm**. Nothing in `docs/spec/` is changed until the owner runs `/spec-change`.

## 1. The request

The owner, in chat:

- **One account for each student.** Each student has one parent account, the "responsible" one. One responsible person may hold the account of two or more students, as now.
- **The other relatives are records only.** Mother, father, brother and other relatives are still added and kept, but they get no account of their own.
- **Logins made again.** Some parent logins were made before the change of 29 November and end in a patronymic word: `k.ogli`, `b.ogli`, `k.qizi`. Make them again by today's rule.
- **The bot.**
  1. When started, the bot first asks for the language: uz, ru, en.
  2. It shows a notice with a Confirm button. The Uzbek text: *"Farzandingiz bir nechta filialda o'qisa, xohlagan bir farzandingizning filial, sinf va ism familiyasi bilan qidiring. Bittasini ulashingiz bilan boshqalari ham sizga ko'rinadi."*
  3. It asks which branch the child studies in, then which grade, then *"Familiya va Ism:"*.
  4. It searches for the name and asks "Is this your child?". The parent answers "Yes".
  5. The mini app then opens with the login already filled in. The parent only types a new password twice. No one-time password is sent through the bot.
- **Afterwards.** The parent uses the portal as now. Another relative who wants to connect gets the login and password from the first parent.
- **The admin panel.** Resetting a password stays in the admin panel.

## 2. What the platform does today

| What | Today | Where |
| --- | --- | --- |
| Who has an account | Every relative linked to a student, whatever the relationship (`04`, Close relatives; `edge/close-relatives`, Divorced parents) | `relative_accounts` (0036, 0158), `parent-accounts.service.ts` |
| What an account sees | Every linked student whose link has portal access on | `portal-scope.ts` |
| Main contact | Exactly one relative of each student who has relatives (a database check) | `student_relatives.main_contact` (0036) |
| First password | Printed on a slip, class by class, valid for 30 days; reset: a slip valid for 7 days | `parent-accounts.service.ts` |
| Login | Made once from the relative's full name and never changed. The application has no right to update `accounts.login` (0005, 0027). Since 29 November the login is read as "surname name …"; before that the first and last words were read, so a name with a patronymic gave `b.ogli`. | `parentLoginBase`, `auth/login.ts` |
| Telegram | One account to one chat, and one chat to one account (two unique indexes, 0159). Signing in from a second chat **moves** the link and tells the first chat. | `telegram_links`, `telegram-links.ts` |
| The bot | Answers `/start` with one button that opens the mini app. It has no conversation and no stored state. | `portal/telegram/telegram.controller.ts` |
| Language | One per account; the bot uses it, else Telegram's language, else Uzbek | `accounts.language` |
| The phone | Unique for each adult, but never used for sign-in (`edge/close-relatives`) | `relatives.main_phone` |

The parent portal has been live since 9 November 2026. The plan therefore has to move real accounts across without locking anyone out.

## 3. Two problems in the request as written, and what I propose

### 3.1 Searching by name alone lets anyone take a child's account (must be fixed)

A child's branch, grade and full name are easy to learn: a classmate's parent, a group chat or a social-media post is enough. If these three answers plus "Yes" let someone choose the password, then:

- a stranger can read the child's grades, attendance and comments;
- a stranger can get there first and lock the real parent out of the account.

Today the printed slip is what proves someone is the parent. The bot needs an equally strong proof, and it must cost nothing and need no SMS.

**Proposed: the phone number from Telegram.**

1. After "Yes", the bot shows Telegram's own "Share my phone number" button.
2. Telegram sends the number of the Telegram account itself. The bot refuses a contact that belongs to someone else: the contact's user id must equal the sender's.
3. The number must equal the main phone of a relative linked to that child. That can be the responsible relative or any other relative of the child whose link has portal access on, so a mother can set up the account even when the father is the one responsible.
4. **If the number matches:** the mini app opens with the login filled in.
5. **If it does not match:** the bot says *"This number is not recorded for this child. Ask the school to add it."* It never says which numbers are recorded or who the relatives are.

For the parent this is one more tap. It uses the phone that is already unique for each adult (`04`). The school's existing fix still works: the Academic Vice Principal corrects the phone, or prints a slip.

Without this check the bot sign-up should not go live. This is decision **D1**.

### 3.2 One Telegram chat per account no longer fits a shared account

Under the owner's flow, the father signs in on his phone with the login and password the mother shared. Today that **moves** the link to his chat: the mother's chat is unlinked and stops getting the digest.

**Proposed:**

- One account may be linked to several chats, up to 5. One chat is still linked to one account.
- The digest and the announcements go to every linked chat, each in that chat's language.
- In the portal, the parent sees the list of linked chats (Telegram first name and the date linked) and can unlink any of them.
- Changing the password ends every other session and every other chat link. This is how a family removes someone they shared the password with.
- A reset by the school ends all of them, as now.
- The Parent page in the admin panel lists the chats and has "unlink" for each one.

## 4. The proposed flow

### 4.1 Who has an account

- **The responsible relative is the main contact.** The spec already keeps exactly one main contact for each student who has relatives. I propose not to add a second marker.
  - Making the main contact the responsible person keeps one concept on the screen and in the database.
  - The relatives tab labels the main contact "Responsible (family account)".
  - This is decision **D2**.
- **Only a relative who is the responsible one of at least one active student has a Parent account that can sign in.**
  - The account sees every active student for whom that relative is responsible, in any branch.
  - That is how "connect one, the others appear" works.
- **Other relatives are records only:** name, phone, relationship, workplace and email. They have no account, no slip and no digest.
  - The "portal access" and "receives notices" switches stay only on the responsible person's link. On other links they are hidden.
  - "Portal access off" on the responsible person's link still hides that child, for example after a court decision. The usual fix is to make the other parent responsible.
- **Brothers and sisters must share the responsible person** for "the others appear too" to be true.
  - A new list for the Academic Vice Principal and the Super Admin: *"Brothers and sisters with different responsible relatives"*. These are students who share a linked relative but whose main contacts differ, so the school can fix them before the bot goes live.
  - The student import already names the main contact, and stays as it is.
- **The responsible person changes** (the main contact moves from the mother to the father):
  - The child leaves the mother's account at once and appears in the father's.
  - The father's account is created if it does not exist yet, and he claims it through the bot or a slip.
  - If the mother's account is no longer responsible for any child, it can no longer sign in: its sessions and chat links end.
- **A staff member who is also a parent** still has two separate accounts.

### 4.2 The bot conversation

The bot keeps a small state for each chat: the step, the language, the branch, the grade, the student found, the count of attempts, and a stored moment after which the state expires (30 minutes). The state is held in a new table, `telegram_bot_chats`. Each update is checked against the clock when it arrives; no job clears the state.

| Step | The bot asks (uz) | ru | en | The parent |
| --- | --- | --- | --- | --- |
| 1 | Tilni tanlang | Выберите язык | Choose a language | taps O'zbekcha / Русский / English |
| 2 | *the notice of §1* + **Tasdiqlash** | Если ваши дети учатся в разных филиалах, найдите одного из них по филиалу, классу, фамилии и имени. Как только вы подключите одного, остальные тоже станут вам видны. + **Подтвердить** | If your children study in different branches, search for any one of them by branch, grade and full name. Once you connect one, the others will appear too. + **Confirm** | taps Confirm |
| 3 | Farzandingiz qaysi filialda o'qiydi? | В каком филиале учится ваш ребёнок? | Which branch does your child study at? | taps a branch: the three school branches, never the hidden Monitoring branch |
| 4 | Nechanchi sinfda o'qiydi? | В каком классе? | Which grade? | taps a grade: only the grades with classes in that branch this year |
| 5 | Familiya va ism: | Фамилия и имя: | Surname and first name: | types the name |
| 6 | Bu sizning farzandingizmi? **Valiyev Botir, 5 Oxford** · Ha / Yo'q | Это ваш ребёнок? … Да / Нет | Is this your child? … Yes / No | taps Yes |
| 7 | Telefon raqamingizni yuboring · 📱 Raqamni yuborish | Отправьте ваш номер телефона · 📱 Отправить номер | Send your phone number · 📱 Send my number | shares the number (§3.1) |
| 8 | Hammasi tayyor. Parol o'rnatish uchun ilovani oching. · **Ilovani ochish** | … · **Открыть приложение** | All set. Open the app to choose your password. · **Open the app** | taps the button; the mini app opens |

A suggested wording fix: the owner's Uzbek notice says *"Farzandingiz bir nechta filialda o'qisa"*. *"Farzandlaringiz"* (plural) reads more naturally. The owner chooses.

**Searching for the name (step 5).**

- The search covers only the active students of that branch and grade, by surname and first name.
- The patronymic is ignored, and so are the order of the words, upper and lower case, Cyrillic or Latin spelling, and the forms of the apostrophe (o' o‘ oʻ g' g‘ gʻ).
- What the bot answers:
  - **Exactly one student found:** step 6.
  - **Two students of that grade with the same name:** the bot shows their class names only (for example "5 Oxford" and "5 Harvard"), and the parent picks one.
  - **No student found:** *"No student found. Check the spelling."* After 5 failed searches the bot says to contact the school, and stops searching for this chat for an hour.
- The bot never lists names the parent did not type.

**After "Yes" and a matching phone (step 8).**

- **The responsible person has no account yet:** it is created now. The login is made by today's rule, as the slips make it.
- **The account has no password of its own** (it was never claimed, or the school reset it): the button opens the mini app with a one-time claim key.
  - The key is valid for 15 minutes, bound to this Telegram user, and stored only as a hash.
  - The mini app checks Telegram's signature, shows the login read-only, and asks for a new password twice (the rules of `spec-change-passwords`: at least 8 characters, the eye icon).
  - On save the password is set, the chat is linked, a session opens and the portal shows the child or children.
  - The audit log records "account claimed through the bot".
- **The account already has a password of its own:** the bot says *"This child is already connected, login **b.valiyev**. Ask the family member who connected for the password, or ask the school to reset it."* Its button opens the usual sign-in with the login filled in.
  - The login is shown only after the phone has matched.
- **The responsible relative has no portal access on this child's link, or the student has no relatives:** the bot says *"This child cannot be connected through the bot. Please contact the school."*

**A chat that is already linked.** `/start` shows the "Open the app" button as now, plus a "Change language" button.

**Limits.** For each chat: 5 name searches an hour and 3 phone attempts a day. For each student: 10 failed phone attempts a day, after which the bot stops for that student and the Academic Vice Principal is notified.

**Audit.** The log records a claim, a failed phone check, and a key that was used or expired. Name searches are not logged (no personal data).

### 4.3 What stays

- **Slips and reset stay in the admin panel**, for the responsible relative only. They are the way in for a parent without Telegram or with a phone the school has not recorded.
- **After a reset,** the parent may sign in with the new slip or claim again through the bot (the phone check applies). Every session and chat link ends.
- The report of Parent accounts never used stays.
- Sign-in in a browser with the login and password stays.

### 4.4 Logins made again

- **Which accounts.** Every Parent account whose login differs from what today's rule makes from the relative's full name. Mostly these are logins whose last part is `ogli`, `qizi`, `ugli` or `kizi`, or that were made the other way round.
- **How.** A Super Admin action on the Parents list: *"Logins to make again: N"*.
  1. A preview lists each account as old login → new login, with whether a password was set and whether a chat is linked.
  2. One confirm renames them all in one transaction, with an audit entry for each.
  3. The new login takes a number when its base is taken, as now.
- **Never reused.** The application still has no right to change `accounts.login` freely. A new database function renames a Parent account's login and writes the old login into a new table, `retired_logins`. A trigger refuses any account created or renamed to a login that is in use or retired. "Never reused" therefore holds in the database.
- **Telling the parents:**
  - Each chat linked to a renamed account gets a bot message in its language: *"Your login is now **b.valiyev**. Your password has not changed."*
  - Accounts that were signed in to in a browser only, with no chat, are listed in the preview, so the school can tell those families.
  - A slip already printed with an old login stops working. The family can use the bot, or the school reprints the slip.
- **When.** Before the bot sign-up goes live, so that the bot only ever shows new logins.

### 4.5 Moving the live accounts across

On the day the family accounts take effect:

1. Each account whose relative is not the responsible person of any active student is switched off. Its sessions and chat links end, and its linked chats get the message: *"Your children are now in the family account of the relative responsible for them. Ask them for the login, or open the bot again."*
2. The children of every responsible relative appear in that relative's account, whether that account was claimed already or is created when first claimed.
3. **Before the switch,** the Super Admin sees a preview:
   - the accounts to be switched off, signed in or not;
   - the brothers and sisters with different responsible relatives (§4.1);
   - the students with relatives but no responsible relative with a phone.

   The switch runs only on the Super Admin's confirm, from the admin panel. It is not run by a migration.

## 5. Spec changes the owner would run with `/spec-change`

- **`04`, Close relatives**
  - New text: "In the platform a relative is a Parent: … An elder brother added as a relative has a Parent account like a mother or father." becomes: "Each student has one family account, held by the main contact (the responsible relative). One relative can be responsible for several students and sees them all in one account. The other relatives are records only: they have no account, slip or digest."
  - The Main contact bullet adds: "The main contact is the holder of the student's family account."
  - The Parent account bullet is rewritten to match, adding: "The main phone also confirms a parent who signs up through the bot (`10`)."
- **`10`, Signing in**
  - "The account is the relative's Parent account (`04`, Close relatives): one account for one person" becomes "the family account of the responsible relative (`04`)".
  - A new bullet, **Signing up through the bot**, with §4.2.
  - The Telegram bullet: "One account is linked to one chat, and one chat to one account" becomes "One account may be linked to up to five chats, and one chat to one account. Changing the password ends the other chats' links."
- **`10`, The parents' digest:** "One message per parent" becomes "one message to each chat linked to a family account, in that chat's language".
- **`edge/close-relatives`**
  - The Divorced parents row: "Every relative linked to a student has a Parent account, whatever the relationship" becomes "Only the responsible relative has an account; a court decision is followed by making the other parent responsible, or by switching portal access off on the responsible person's link."
  - The shared-phone row loses "the second parent gets a login, a slip and the digest like any other".
  - The slips row: "A slip is printed for each relative linked to a student of the class" becomes "for the responsible relative of each student of the class".
  - The forgotten-password row adds "or claims the account again through the bot".
  - The foreign number row: "Sign-in does not use the phone" becomes "The phone confirms a sign-up through the bot only".
  - New rows:
    - a stranger knows the child's name (§3.1);
    - two students of one grade with the same name;
    - brothers and sisters with different responsible relatives;
    - the responsible person changes;
    - a family member removed by a password change.
- **`02`, Rules:** the routes without sign-in gain the claim route of the mini app (checked by Telegram's signature and the one-time key).
- **`edge/people-roles-accounts`, Accounts and sign-in:** "Logins are … never reused" adds "A Parent login made from a patronymic by the earlier rule is made again once, by the Super Admin; the old login stays retired."

## 6. Build tasks, in order

| Task | What | Stops the task (owner approves with this proposal) |
| --- | --- | --- |
| **11.31 Logins made again** | `retired_logins`, the rename function and its trigger, the Super Admin preview and confirm, bot messages to linked chats, audit; tests for "never reused" in the database | item 3 (renames existing rows), item 5 (a new Super Admin action) |
| **11.32 One family account per student** | the responsible person is the main contact; portal scope reads only links where the relative is the main contact; accounts only for responsible people; slips and reset for them only; the switches hidden on other links; the list of brothers and sisters with different responsible relatives; the move-across preview and confirm (§4.5); a change of main contact moves the child; the privacy tests of 11.2 run again for the new scope | item 3 (switches existing accounts off), item 5 (what the `parent` role sees) |
| **11.33 Several chats per account, language per chat** | 0159's unique index on the account replaced by a limit of 5 open chats (a trigger); signing in from a second chat adds a link; the chat list in the portal and on the Parent page; a password change ends the others; the digest and announcements sent to each chat in its language | item 5 (the parent unlinks other chats); **Look first**: a unique index removed because the requirement changed |
| **11.34 Sign-up through the bot** | `telegram_bot_chats` with its stored expiry; the steps of §4.2 with inline buttons and the contact button; the name match; the phone check; the one-time claim key; the mini app's "choose your password" page; limits; audit; texts in three languages | item 5 (a public claim route, the bot creating an account) |

Tasks 11.31 and 11.32 can be built in either order. Task 11.34 needs both 11.32 and 11.33. `packages/calc` is not touched.

## 7. Decisions for the owner

| # | Question | Proposed |
| --- | --- | --- |
| D1 | The phone check after "Yes" (§3.1) | **Yes, required.** Without it anyone who knows a child's name can take the account. |
| D2 | Is the responsible person the main contact, or a separate marker? | **The main contact.** |
| D3 | Whose phone passes the check: the responsible relative's only, or any relative of the child with portal access? | **Any relative of the child**, so a mother can set up the account the father holds. |
| D4 | Accounts of relatives who are not responsible, already signed in | **Switched off on the move-across day, with a bot message** (§4.5). |
| D5 | Logins made again for parents who already chose a password | **Renamed too**, with a bot message, and the browser-only ones listed for the school. The other choice: rename only the accounts never signed in. |
| D6 | The most chats on one account | **5** |
| D7 | The notice: *Farzandingiz* or *Farzandlaringiz* | *Farzandlaringiz* |
