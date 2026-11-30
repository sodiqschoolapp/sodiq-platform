# Spec change proposal: one family account per student, sign-up through the bot, logins made again

Requested by the owner, 30 November 2026, in chat. Status: **approved by the owner in full on 30 November 2026 and applied** (`docs/spec-changes.md`, 30 November 2026, one family account per student). The decisions made without the owner at the end of §7 were approved with it. The tasks that build it are 11.31 to 11.36 in `docs/build-plan.md`; the owner lifted their gate on 30 November 2026, in chat.

## 1. The request

The owner, in chat:

- **One account per student.** Each student has one parent account, the "responsible" one. One responsible person may hold the account of two or more students, as now.
- **Other relatives are records only.** Mother, father, brother and other relatives are still added and kept, but get no account of their own.
- **Logins made again.** Some parent logins were made before the change of 29 November and end in a patronymic word, such as `k.ogli`, `b.ogli` or `k.qizi`. Make them again by today's rule.
- **The bot.**
  1. Asks for the language: uz, ru, en.
  2. Asks the parent to share their phone number. The number is kept as a record.
  3. Shows a notice with a Confirm button.
  4. Asks which branch the child studies in, then which grade, then *"Familiya va Ism:"*.
  5. Searches for the name and asks "Is this your child?". The parent confirms.
  6. Opens the mini app with the login already filled in. The parent only types a new password twice. No one-time password is sent through the bot.
- **Afterwards.** The parent uses the portal as now. Another relative who wants to connect gets the login and password from the first parent.
- **The admin panel.** Resetting a password stays there.

## 2. What the platform does today

| What | Today | Where |
| --- | --- | --- |
| Who has an account | Every relative linked to a student, whatever the relationship (`04`, Close relatives; `edge/close-relatives`, Divorced parents) | `relative_accounts` (0036, 0158), `parent-accounts.service.ts` |
| What an account sees | Every linked student whose link has portal access on | `portal-scope.ts` |
| Main contact | Exactly one relative for each student who has relatives (database check) | `student_relatives.main_contact` (0036) |
| First password | Printed on a slip, class by class, valid 30 days. A reset gives a slip valid 7 days. | `parent-accounts.service.ts` |
| Login | Made once from the relative's full name, never changed: the application has no right to update `accounts.login` (0005, 0027). Since 29 November the name is read as "surname name …". Before that, the first and last words were read, so a name with a patronymic gave `b.ogli`. | `parentLoginBase`, `auth/login.ts` |
| Telegram | One account to one chat and one chat to one account (two unique indexes, 0160). Signing in from a second chat **moves** the link and tells the first chat. | `telegram_links`, `telegram-links.ts` |
| The bot | Answers `/start` with a button that opens the mini app. No conversation, no stored state. | `portal/telegram/telegram.controller.ts` |
| Language | One per account. The bot uses it, else Telegram's language, else Uzbek. | `accounts.language` |

The parent portal has been live since 9 November 2026, so the plan moves real accounts across.

## 3. What the owner accepted, and what follows from it

### 3.1 The name search is open: accepted

A child's branch, grade and full name are easy to learn. Someone who knows them can:

- set the password of an account that has none of its own yet, and read the child's grades, attendance and comments;
- see the login of an account that is already claimed (not its password).

The owner accepts this (30 November 2026). What limits the harm:

- **The phone is recorded.** Every claim comes from a chat whose own phone number Telegram confirmed (step 2). The number and the chat are kept with the claim, so a wrong claim can be traced.
- **A wrong claim is easy to undo.** The school resets the password in the admin panel. That ends every session and every chat link of the account, and the real parent claims it again.
- **A claimed account cannot be taken over through the bot.** Once the account has a password of its own, the bot only shows the login.
- **There are limits on searching** (§4.2).

### 3.2 One account, several Telegram chats

A family shares one login and password. If the father signs in on his phone with the mother's password, today's rule would unlink the mother's chat.

- One account may be linked to **up to 5 chats** (owner, 30 November 2026). One chat is still linked to one account.
- The digest and the announcements go to every linked chat, each in that chat's language.
- In the portal, the parent sees the linked chats (Telegram first name, the shared phone, the date linked) and can unlink any of them.
- The Parent page in the admin panel shows the same list, with "unlink" for each chat.
- Changing the password ends every other session and every other chat link. This is how a family removes someone it shared the password with.
- A reset by the school ends all of them, as now.

## 4. The flow

### 4.1 Who has an account

- **The responsible relative is the main contact** (owner, 30 November 2026). There is no second marker. The relatives tab labels the main contact "Responsible (family account)".
- **Only a relative who is responsible for at least one active student has a Parent account that can sign in.**
  - The account sees every active student that relative is responsible for, in any branch. That is how "connect one, the others appear" works.
- **Other relatives are records only**: name, phone, relationship, workplace and email. They have no account, no slip and no digest.
  - The "portal access" and "receives notices" switches stay only on the responsible person's link and are hidden on other links.
  - "Portal access off" on the responsible person's link still hides that child, for example after a court decision. The usual fix is to make the other parent responsible.
- **The responsible person changes** (the main contact moves from mother to father):
  - The child leaves the mother's account at once and appears in the father's.
  - If the father has no account yet, it is created, and he claims it through the bot or a slip.
  - If the mother's account is no longer responsible for any child, it stops signing in. Its sessions and chat links end.
- **A staff member who is also a parent** still has two separate accounts.

### 4.2 One responsible relative for brothers and sisters

Everything is live, so many families have brothers and sisters with different main contacts. For example, the mother is the main contact of one child and the father of the other, both are linked to both children, and each may already have a signed-in account. Before the switch (§4.5), these families are put under one responsible relative.

1. **Finding the families.** Brothers and sisters are students who share at least one linked relative. Relatives are unique by phone, so the same mother entered for two children is one record. A family is listed when its students' main contacts are not all the same person.
2. **The proposed responsible relative**, for each family:
   - a relative linked to **every** child of the family;
   - among those, the one already responsible for the most of the children;
   - on a tie, the one whose account has a password of its own (already in use);
   - then the one with the earliest-linked chat;
   - then the earliest-created record.
3. **The page.** The Super Admin sees each family with its children, their classes and branches, its relatives, and the proposed responsible relative.
   - Any family can be changed to another relative linked to every child.
   - A family with no relative common to all the children is listed apart, for the school to link a relative first.
   - One confirm makes the chosen relative the main contact of every child of each family, in one transaction, with an audit entry for each changed link.
4. **The Academic Vice Principal** sees the same list for families with a child in their branch and can fix one family at a time. Families across branches go to the Super Admin.
5. **Afterwards.** A new link or a change of main contact that would split a family again shows a warning: "This relative is also responsible for …, make them responsible here too?". It does not refuse.

The platform cannot find brothers and sisters who share no relative record, for example when each child's father was entered with a different phone. Those families are fixed by hand when the school learns of them.

### 4.3 The bot conversation

The bot keeps a small state for each chat in a new table, `telegram_bot_chats`:

- the step, the language and the shared phone;
- the branch, grade and student found;
- the count of attempts;
- a stored moment after which the state expires (30 minutes).

Each update is checked against the clock when it arrives. No job clears the state.

| Step | The bot (uz) | ru | en | The parent |
| --- | --- | --- | --- | --- |
| 1 | Tilni tanlang | Выберите язык | Choose a language | taps O'zbekcha / Русский / English |
| 2 | Telefon raqamingizni yuboring · 📱 Raqamni yuborish | Отправьте ваш номер телефона · 📱 Отправить номер | Send your phone number · 📱 Send my number | taps Telegram's own contact button |
| 3 | Farzandlaringiz bir nechta filialda o'qisa, xohlagan bir farzandingizning filial, sinf va ism familiyasi bilan qidiring. Bittasini ulashingiz bilan boshqalari ham sizga ko'rinadi. · **Tasdiqlash** | Если ваши дети учатся в разных филиалах, найдите любого из них по филиалу, классу, фамилии и имени. Как только вы подключите одного, остальные тоже станут вам видны. · **Подтвердить** | If your children study in different branches, search for any one of them by branch, grade and full name. Once you connect one, the others will appear too. · **Confirm** | taps Confirm |
| 4 | Farzandingiz qaysi filialda o'qiydi? | В каком филиале учится ваш ребёнок? | Which branch does your child study at? | taps a branch (the school's branches, never the hidden Monitoring branch) |
| 5 | Nechanchi sinfda o'qiydi? | В каком классе? | Which grade? | taps a grade (only grades with classes in that branch this year) |
| 6 | Familiya va ism: | Фамилия и имя: | Surname and first name: | types the name |
| 7 | Bu sizning farzandingizmi? **Valiyev Botir, 5 Oxford** · Ha / Yo'q | Это ваш ребёнок? … Да / Нет | Is this your child? … Yes / No | taps Yes |
| 8 | Hammasi tayyor. Parol o'rnatish uchun ilovani oching. · **Ilovani ochish** | Всё готово. Откройте приложение, чтобы задать пароль. · **Открыть приложение** | All set. Open the app to choose your password. · **Open the app** | taps the button; the mini app opens |

**The phone (step 2).** Required to go on.

- The bot takes the contact only if it is the sender's own: the contact's user id equals the sender's. A forwarded contact is refused.
- The number is stored on the chat's state and, once the chat is linked, on its link, with the moment it was shared.
- It is **not checked against the relatives' phones** and never changes a relative's main phone (owner, 30 November 2026).
- It is shown in the chat list of the portal and of the Parent page, to the staff who read relatives' contacts.
- It is in the student's personal-data report, and is never exported elsewhere.

**The name search (step 6): the closest match, not an exact one** (owner, 30 November 2026).

The parent may write the name differently from the school's record. For example, *Salohiddinov MuhammadFotih* should still find *Salohiddinov Muhammad*. The bot looks for the closest students and asks the parent to confirm.

- **Who is compared.** Only the active students of the chosen branch and grade.
- **Both sides are made alike first** (the same folding as the platform's search, `spellingKey`):
  - Cyrillic is read in Latin letters;
  - upper and lower case are ignored;
  - every form of the apostrophe is dropped (o' o‘ oʻ g' g‘ gʻ);
  - common spelling pairs count as the same letter: x/h, yu/iu, ya/ia, a starting ye/e, iy/i at the end, doubled letters.
- **Each word is scored against the record**, from 0 to 1:
  - **1** for the same word;
  - **0.9** when one word begins with the other, at least 4 letters (*muhammadfotih* and *muhammad*);
  - otherwise **1 minus the number of letters to change, divided by the longer word** (*salohiddinov* and *salohidinov* score about 0.92).

  Words written together or apart are also compared with the space removed (*muhammad fotih* and *muhammadfotih*).
- **The student's score** is the average of the surname's score and the first name's score.
  - Both word orders are tried, and the better one counts.
  - The patronymic and any extra word are ignored.
- **What the bot answers:**
  - **One student clearly closest** (a score of at least 0.75, and at least 0.1 above the next): *"Is this your child? **Salohiddinov Muhammad, 5 Oxford**"* · Yes / No.
  - **Several students close together** (within 0.1 of the best, each at least 0.75): up to 3 of them, each with surname, first name and class, as buttons, plus *"None of these"*.
  - **Nobody at 0.75 or above:** *"No student found. Check the spelling."*
  - **The parent answers "No" or "None of these":** the next closest student above 0.75 is offered, if there is one. Otherwise the bot asks for the name again.
- **What the bot shows.** It shows students' names the parent did not type exactly, but only the closest 3 of one branch and grade, and only above the threshold. Typing one letter shows nobody. The owner accepts this as part of the open name search (§3.1).
- **The matching is one pure function, tested on its own** (`closestStudents`). It is tested on a table of invented look-alike names (joined first names, a dropped or doubled letter, x for h, Cyrillic, the patronymic typed, the words swapped) and on names that must not match. The threshold of 0.75 and the gap of 0.1 are tuned on that table and on the demo school.

**After "Yes" (step 8).**

- **No relative of the child is responsible, or the responsible relative's link has portal access off:** *"This child cannot be connected through the bot. Please contact the school."*
- **The responsible relative has no account yet:** it is created now, with a login made by today's rule.
- **The account has no password of its own** (never claimed, or reset by the school): the button opens the mini app with a one-time claim key.
  - The key is valid for 15 minutes, bound to this Telegram user and stored only as a hash.
  - The mini app checks Telegram's signature and the key, shows the login read-only, and asks for a new password twice (`spec-change-passwords`: at least 8 characters, the eye).
  - On save: the password is set, the chat is linked with its phone, a session opens, and the portal shows the child or children.
  - The audit log records "account claimed through the bot", with the chat and the phone.
- **The account already has a password of its own:** *"This child is already connected, login **b.valiyev**. Ask the family member who connected for the password, or ask the school to reset it."* The button opens the usual sign-in with the login filled in.

**A chat that is already linked.** `/start` shows "Open the app" as now, plus "Change language".

**Limits.**

- For each chat: 5 name searches an hour; after 5 searches with no student found, the bot says to contact the school.
- For each student: 3 claims a day through the bot. After that the bot says to contact the school, and the Academic Vice Principal is notified.

**Audit.** The log records a claim (with chat and phone) and a claim key that was used or expired. Name searches are not logged.

### 4.4 What stays

- **Slips and reset stay in the admin panel**, for the responsible relative only. They are the way in for a parent without Telegram.
- **After a reset**, the parent signs in with the new slip or claims the account again through the bot. Every session and chat link ends.
- The report of Parent accounts never used stays.
- Sign-in in a browser with the login and password stays.

### 4.5 Logins made again

- **Which accounts.** Every Parent account whose login differs from what today's rule makes from the relative's full name. These are mostly logins ending in `ogli`, `qizi`, `ugli` or `kizi`, or made the other way round.
  - Accounts that already chose a password are renamed too (owner, 30 November 2026).
- **How.** A Super Admin action on the Parents list: *"Logins to make again: N"*.
  1. A preview lists old login → new login, with whether a password was set and whether a chat is linked.
  2. One confirm renames them all in one transaction, with an audit entry for each.
  3. A new login takes a number when its base is taken, as now.
- **Never reused.** The application still has no right to change `accounts.login` freely.
  - A new database function renames a Parent account's login and writes the old one into a new table, `retired_logins`.
  - A trigger refuses an account created or renamed to a login that is in use or retired.
- **Telling the parents.**
  - Each chat linked to a renamed account gets a bot message in its language: *"Your login is now **b.valiyev**. Your password has not changed."*
  - Accounts used only in a browser are listed in the preview, for the school to tell.
  - A slip already printed with an old login stops working: the family uses the bot, or the school prints the slip again.
- **When.** First, before the switch and before the bot sign-up goes live.

### 4.6 The switch to family accounts

One Super Admin action in the admin panel, after §4.2 and §4.5, with a preview and a confirm. A migration does not run it.

1. **The preview:**
   - families still without one responsible relative (§4.2), which must be zero;
   - the accounts to be switched off, signed in or not;
   - the students with relatives but no main contact.
2. **On confirm:**
   - Each account whose relative is responsible for no active student is switched off. Its sessions and chat links end, with **no bot message** (owner, 30 November 2026: only a few slips of other relatives were given out).
   - Each responsible relative's account shows all their children: an existing account at once, a new one when it is first claimed.
3. The audit log records the switch and each account switched off.

### 4.7 Relatives on the student's page

Asked by the owner, 30 November 2026: change the responsible relative to another one, existing or new; make the phone optional; find an existing relative by name or by phone when linking them to a new student.

**What already works** (the student's Relatives tab):

- Any linked relative can be made the main contact; the mark moves from the previous one.
- A new relative can be added with "main contact" ticked.
- Unlinking the main contact asks which remaining relative becomes the main contact.
- A relative left with no linked student is archived automatically, and comes back when linked again.

**What changes:**

1. **"Change responsible", one action on the Relatives tab.**
   - Choose the new responsible relative:
     - one already linked to the student;
     - an existing relative, found by the search in item 3;
     - a new relative, created on the spot.
   - Choose what happens to the previous one: **stays as a record** (the default) or **is unlinked**.
   - If the previous one is also responsible for brothers and sisters, the action offers **"for them too"**, ticked by default, so the family keeps one account (§4.2).
   - The new relative's account shows the children at once. It is created if it does not exist yet, and claimed through the bot or a slip.
   - The previous relative's account stops signing in if they are now responsible for no child.
   - Each changed link has an audit entry.
   - **No separate "inactive" mark is needed:**
     - A relative who is not responsible has no account, so keeping them as a record already takes them out of the portal.
     - A relative with no linked student is archived, as now.
2. **The phone is optional.**
   - The main phone is no longer required, and the separate "no phone of their own" choice goes. An empty field means the same.
   - A phone that is given is still unique, and still sets the "same person" mark with a staff member.
   - A responsible relative without a phone still gets an account, slips and the digest: the digest goes through Telegram, not the phone.
3. **One search when linking a relative.**
   - The add form and "Change responsible" open with one search field. Typing a name (any words of it, Cyrillic or Latin) or a phone (from 4 digits) lists the matching relatives with their children.
   - Picking one links that relative to the student, and then the relationship is chosen.
   - "Create a new relative" takes what was typed as the name or the phone.
   - When a new relative is created with the same name as an existing one, a notice asks *"Is this the same person?"* and lists them. It does not refuse, because names repeat.
   - **Who the search finds:** every relative of the school, with the full phone and each child's first name, class and branch (D10).

## 5. Spec changes for `/spec-change`

**`04`, Close relatives**

- *"In the platform a relative is a Parent: … An elder brother added as a relative has a Parent account like a mother or father."* becomes: *"Each student has one family account, held by the main contact (the responsible relative). One relative can be responsible for several students, and sees them all in one account. Brothers and sisters have one responsible relative. The other relatives are records only: they have no account, slip or digest."*
- **Main contact** adds: *"The main contact holds the student's family account."*
- **Parent account** is rewritten to match.
- **Main phone**: *"Required, except for a relative recorded with 'no phone of their own'"* becomes *"Optional. Unique when given."*
- **Adding a relative**: *"The phone is typed first. If a relative with that phone already exists, the system shows the person …"* becomes *"One search by name or phone finds an existing relative to link (§4.7); otherwise a new relative is created. A new relative with the name of an existing one is shown with the question 'Is this the same person?'."*
- **Main contact** adds: *"'Change responsible' makes another relative, linked, found or new, the main contact, keeps the previous one as a record or unlinks them, and offers the same change for the brothers and sisters."*

**`10`, Signing in**

- *"The account is the relative's Parent account (`04`, Close relatives): one account for one person"* becomes *"the family account of the responsible relative (`04`)"*.
- New bullet **Signing up through the bot**, with §4.3: the language, the phone kept as a record and not checked, the notice, branch, grade and name, the confirmation, the password chosen in the mini app. The owner accepts that the name search is open (§3.1).
- **Telegram**: *"One account is linked to one chat, and one chat to one account"* becomes *"One account may be linked to up to five chats, and one chat to one account. Changing the password ends the links of the other chats."*

**`10`, The parents' digest**

- *"One message per parent"* becomes *"one message to each chat linked to a family account, in that chat's language"*.

**`edge/close-relatives`**

- **Divorced parents**: *"Every relative linked to a student has a Parent account, whatever the relationship"* becomes *"Only the responsible relative has an account. After a court decision the other parent is made responsible, or portal access is switched off on the responsible person's link."*
- **Shared phone**: drops *"the second parent gets a login, a slip and the digest like any other"*.
- **Slips**: *"for each relative linked to a student of the class"* becomes *"for the responsible relative of each student of the class"*.
- **Forgotten password** adds *"or claims the account again through the bot"*.
- **New rows**: a stranger claims a child through the name search (§3.1); two students of one grade with the same name; a name written differently from the record (the closest match, confirmed); brothers and sisters with different responsible relatives (§4.2); the responsible person changes; a family member removed by a password change.

**`02`, Rules**

- The routes without sign-in gain the mini app's claim route, checked by Telegram's signature and the one-time key.

**`edge/people-roles-accounts`, Accounts and sign-in**

- *"Logins are … never reused"* adds *"A Parent login made by the earlier rule from a patronymic is made again once, by the Super Admin; the old login stays retired."*

## 6. Build tasks, in order

| Task | What | Stop-list items the owner approves with this proposal |
| --- | --- | --- |
| **11.31 Logins made again** | `retired_logins`, the rename function and its trigger, the Super Admin preview and confirm, the bot message to linked chats, audit; tests of "never reused" in the database | 3 (renames existing rows), 5 (a new Super Admin action) |
| **11.32 Relatives: phone optional, one search, "Change responsible"** | the main phone optional, "no phone of their own" folded into an empty phone; one search by name or phone in the add form and in "Change responsible", with the scope of D10; the "same person?" notice; "Change responsible" with "stays as a record" or "unlinked" and "for them too" (§4.7); audit | 5 (what the search shows, D10); **Look first**: relatives readable across branches, decided by the owner (D10) |
| **11.33 One responsible relative for brothers and sisters** | finding the families, the proposed relative, the page for the Super Admin and the Academic Vice Principal, the confirm, the warning on a later split (§4.2) | 3 (changes existing main contacts) |
| **11.34 Family accounts** | the portal scope reads only links where the relative is the main contact; accounts only for responsible relatives; slips and reset for them only; the switches hidden on other links; a change of main contact moves the child; the switch of §4.6; the privacy tests of 11.2 to 11.6 run again for the new scope | 3 (switches existing accounts off), 5 (what the `parent` role sees) |
| **11.35 Several chats per account, language per chat** | 0160's unique index on the account replaced by a limit of 5 open chats (a trigger); a second chat adds a link; the chat list in the portal and on the Parent page; a password change ends the others; the digest and announcements to each chat in its language | 5 (the parent unlinks other chats); **Look first**: a unique index removed because the requirement changed |
| **11.36 Sign-up through the bot** | `telegram_bot_chats` with its stored expiry; the steps of §4.3 with inline buttons and the contact button; the phone kept; the closest-name match (`closestStudents`, with its table of look-alike names); the one-time claim key; the mini app's "choose your password" page; limits; audit; texts in three languages | 5 (a public claim route, the bot creating an account) |

The order:

- 11.31 and 11.32 come first, in either order. 11.32 gives the school the tools to fix families by hand.
- 11.33 needs 11.32.
- 11.34 needs 11.33.
- 11.36 needs 11.34 and 11.35.

`packages/calc` is not touched.

## 7. The owner's decisions (30 November 2026)

| # | Question | Decision |
| --- | --- | --- |
| D1 | Check the phone against the relatives' phones? | **No.** The bot asks for the phone right after the language and keeps it as a record. The name search stays open, a risk the owner accepts. |
| D2 | Is the responsible person the main contact? | **Yes.** |
| D3 | Brothers and sisters | **One responsible relative, and one family account, for brothers and sisters** (§4.2). Everything is live, so existing families are brought together before the switch. |
| D4 | Accounts of relatives who are not responsible | **Switched off at the switch, with no bot message.** |
| D5 | Logins from a patronymic, already used | **Renamed too, told through the bot.** |
| D6 | The most chats on one account | **5** |
| D7 | The notice | ***Farzandlaringiz*** |
| D8 | The order that proposes a family's responsible relative (§4.2) | **Kept as proposed** (owner, 30 November 2026). |
| D9 | Changing the responsible relative; the phone; finding a relative (§4.7) | **"Change responsible" to a linked, found or new relative; the phone optional; one search by name or phone** (owner, 30 November 2026). |
| D10 | Who the relative search finds by **name** | **Every relative of the school, with the full phone, not hidden, and each child's first name, class and branch** (owner, 30 November 2026). A parent of a child in another branch is found and not entered twice. The search is for the roles that add relatives today. Personal data readable across branches: **Look first**, decided by the owner. |
| D11 | How close a name must be in the bot | **The closest match, confirmed by the parent** (owner, 30 November 2026: *Salohiddinov MuhammadFotih* finds *Salohiddinov Muhammad*). The scoring is in §4.3. |

Decided without the owner, for the owner to confirm or change:

- **The phone is required** to go on in the bot, and only the sender's own contact is taken. Otherwise the record would not be worth keeping.
- **The phone is shown** to the staff who read relatives' contacts, and nowhere else.
- **Limits:** 5 name searches an hour per chat, and 3 claims a day per student.
- **The closest-match threshold:** 0.75, with a gap of 0.1 and at most 3 students shown (§4.3).
