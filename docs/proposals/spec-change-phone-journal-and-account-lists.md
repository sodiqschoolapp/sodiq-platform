# Spec change proposal: the journal on a phone, and the account lists of the Super Admin

Requested by the owner, 2 December 2026, in chat, one change at a time, with the owner's answers to each question. Status: **approved by the owner and applied** (`docs/spec-changes.md`, 2 December 2026), with the owner's last word on colours: "not too eye catching, darkish or oily". Order of building (owner): **the journal on a phone first**, then the Super Admin's lists.

## 1. The journal on a phone (lesson mode)

The phone only; the journal grid on a computer is unchanged.

### What the owner saw

Lesson mode at 375 px on the test environment, 2 December 2026:
- a "Darsni tahrirlash" button;
- work buttons "S 1-SI", "U 1-UI" and a "1-UI: jami 25" bar;
- per student, a score box followed by "." and "-" buttons and the percent;
- a "Dav –" line under each name;
- names broken mid-word ("Karimov / a / Gulnoza").

The owner's target is a screenshot of a phone journal: three tabs with counters ("Davomat 0/22", "Sinf ishi 0/22", "Uy ishi 0/22"), the work's name and maximum fields, and one row per student with a score box. For attendance, the target shows the buttons "Keldi", "Kelmadi", "Kech" and "Kirmadi" under each name.

### The design

1. **Order of the page.** The lesson comes first. Print / PDF / Excel, the filter, "Tahrirlash muddati" (the edit period) and "Eslatmalar" (the reminders) move below it.
2. **No "Darsni tahrirlash".** What it held is on the page itself.
3. **"Mavzu" (topic)** shows with its field, ready to type. It is the lesson's topic, as on the lesson card.
4. **Three tabs, always shown: Davomat, Sinf ishi, Uy ishi.**
   - Each tab has a counter of students marked out of the students to mark ("10/22"), which grows as the teacher marks.
   - The Sinf ishi and Uy ishi tabs are there for convenience. **A lesson has a classwork or a homework only once the teacher types its name**; an untouched tab adds nothing.
   - A work's tab shows its name and maximum fields, then the students, each with one score box. A box takes a number once the maximum is set, and then shows "/ 25" after it.
5. **"+"** in Sinf ishi and Uy ishi adds another work, shown as its own tab ("Sinf ishi 2").
6. **Names.** The surname and first name on up to two lines, never broken inside a word. The score box or the buttons are always in the same place. No "Dav –" line.
7. **Saving: automatic, as now, with a quiet sign.**
   - Inside the box, in space that is always there: a soft border while sending, a small ✓ in its corner once saved, a red border with "!" when not saved (a tap tries again).
   - One line at the top of the tab, always in the same place: "✓ Hammasi saqlandi", "Saqlanmoqda…" or "1 ta saqlanmadi · Qayta urinish".
   - There is no Save button. The owner weighed one and kept auto-save: entries are not lost to a call, a locked screen or a lost connection, and the edit period never ends on unsaved work.
8. **Nothing moves.** A sign, message or icon that appears in some states has its place reserved, so the layout never jumps. A browser test at phone width checks it.
9. **The keyboard.**
   - Score boxes open the decimal keypad: big digits and one separator key, a comma on phones set to Uzbek or Russian.
   - **A comma is read as the point**, everywhere; the number is stored and shown with a point.
   - No "." and "-" buttons on the rows.
   - **"Mark the rest not graded"** at the bottom of each work's tab: the one click `07` already gives ("the teacher can set those cells to 'not graded' in one click").
10. **Attendance in words.**
    - Under each name, four buttons: **Keldi** (mark 1), **Kelmadi** (0), **Kech** (2), **Kirmadi** (3). The chosen one is filled in its colour.
    - One tap saves.
    - "Hammasi keldi" (all present) stays at the top.
    - Exempt students show "Ozod (vaqtincha)" or "Ozod (toʻliq)" and no buttons.
    - Russian: Пришёл / Не пришёл / Опоздал / Не был на уроке. English: Present / Absent / Late / Skipped.
    - The marks stored are the same digits; the computer keeps typing digits.

### The plan rules stay

The topic and the works of a lesson come from its plan item, and the lesson card already lets the plan's owner change them while the plan row is open, and anyone who may enter the lesson add works at a lesson whose plan item is missing (`09`, In the journal). The phone's fields are those same edits, inline. When the row is closed, the topic and the work names are shown read only with "Ask to edit this lesson", as on the card. A planned work that was not done is still marked "not held", from its tab.

## 2. The Super Admin's lists

1. **Families and the switch.**
   - The switch to family accounts was made on production for every branch. Once made, its button is no longer shown; the switch page stays reachable and shows when and by whom it was made. An environment where it was not made yet still shows the button.
   - The families page counts as brothers and sisters only students who share a relative **linked as father, mother or guardian**. An uncle, a grandmother or an elder brother linked to children of two families no longer joins them, so the page stops proposing an uncle as responsible for his nephew. The same reading is used by the warning of "Change responsible" and of a new link.
2. **The parent account's state**, on the Parent page:

   | Today | Becomes |
   |---|---|
   | "No account yet: it is made when the slips of a class are printed." | "No account yet: it is made when the parent connects through the bot, or a slip is printed." |
   | "Not signed in yet" | "Waiting for the parent to choose a password", with "(reset on …)" after a reset |
   | "Signed in" | "Password chosen by the parent" |
   | "Not the responsible relative: no family account." | unchanged |

   "Waiting" never comes with a linked Telegram chat: a chat is linked only once a password is chosen, and a reset unlinks every chat.
3. **"Parents never signed in" is removed:** the button, the page, its route and its Excel export. Slips stay as they are, as the way in for a family without Telegram (owner: "keep slips as they are").
4. **Two filters on the Parents list:**
   - **Account:** No account yet / Waiting for a password / Password chosen / Not the responsible relative;
   - **Telegram:** Linked / Not linked.

   They are for the readers of parent accounts (the Super Admin; the Academic Vice Principal, relatives of the own branch). The list's Excel export follows the filters.
5. **Staff.**
   - "Accounts never used" (People, a tab) is removed: the page, its route and its export.
   - The Staff list gets an **Account** filter: No account / Waiting for a first sign-in / Password chosen / Locked.
   - It gets a **Last slip** column.
   - Both are for the readers of staff accounts today (`account_access` view: the Super Admin, the Principal, the Academic Vice Principal).
   - The list's Excel export follows the filter.

## 2a. The timetable on a phone (owner, 2 December 2026)

Three layouts were drawn at 375 × 667 on a design canvas ("Jadval on a phone: options"): A, a day list; B, a timeline; C, a week grid. The owner chose **A for "Kun" and C for "Hafta"**, and asked for more of the class name in the week grid: each cell shows the grade, the class or group name (ellipsis when it does not fit) and the room. Print, PDF and Excel go in the page's "⋯" menu. Both fit one screen with no scrolling.

The owner then asked about the laptop. Four layouts were drawn at 1440 × 900: D1, a week grid; D2, the grid with a side panel; D3, the school's day; D4, the school's week. The owner took them all ("liked all. go ahead"):
- **D2** for a teacher's, a class's and a room's day and week: the clicked lesson with "Open the journal", and today's lessons, in a side panel.
- **D3** for the whole school by day: classes by soats.
- **D4** for the whole school by week: classes by days, each day a strip of soats with short subject names on the subject colours.

## 2b. Soat: lessons numbered by the bell schedule (owner, 2 December 2026)

Staff count bell periods ("soat"). At Aeroport the day has 8 soats from 09:00 to 15:30. Lunch takes the 6th Monday to Thursday, and the 5th and 6th on Friday (one 90-minute "Juma tushligi" slot). The platform numbered lessons by their place among the template's lesson slots, so the lesson at 14:00 was "6" Monday to Thursday and "5" on Friday, where staff say "7-soat".

Three options were offered:
1. a slot type that counts as a period (the proposal of 27 November): it fails on Friday's single 90-minute lunch;
2. a bell schedule per branch, matched by clock time;
3. a soat typed on each slot of each template.

The owner chose **2**.

- Each branch keeps a bell schedule: its soats, numbered from 1, with start and end times, applying from a date, entered by the Academic Vice Principal. A lesson's soat is the soat whose time holds its start.
- Everywhere a lesson is shown, typed or chosen by its number, the number is its soat ("5-soat"): views, the teacher home, prints, exports, the journal and plans, the portal, bulk cancels, one-day moves, exams, the timetable import, the assistant. A teacher's, a class's and a room's week has soats as rows.
- A branch with no bell schedule keeps the old numbering. Clash checks keep clock time.
- The inventory of every place a number is shown, typed or stored (`docs/proposals/spec-change-period-numbers.md`, sections 1 to 3) is the map for the task. Stored positions are not rewritten; a stored number typed before (a bulk cancel's numbers) keeps what was typed.

## 3. Decided without the owner (for the owner to confirm or change)

- **A comma is read as the point everywhere**, on a computer too, so one rule holds for every field. Typing "7,5" in the grid saves 7.5, where it was refused.
- **"Mark the rest not graded"** fills only empty boxes of present students, as `edge/journal` already says of "not graded", and reports the ones it skipped.
- **The colours of the attendance buttons** (owner: "not too eye catching, darkish or oily"): the chosen button is a light tint with its text in the mark's colour, never a solid fill, as `docs/design-system.md` (Status labels) already sets for the journal's marks: Keldi the success tint, Kelmadi and Kirmadi the danger tint, Kech the warning tint; the others white with muted text. Each pair is in the contrast test in both themes.
- **The tab counters count students to mark**, without exempt students. Attendance counts a mark. A work counts a number or "not graded".
- **The families rule's three relationships** are father, mother and guardian, from the relationship list of `04`.
- **One bell schedule per branch**, not per weekday or per grade: Aeroport's bells are the same every day, and a lunch inside a soat is shown by its slot. A weekday with other bells would be a later change.
- **A soat holds a lesson whose start falls in its time**, so a 35-minute lesson of grades 0–4 starting at 09:00 is the 1st soat like a 40-minute one. Two lessons of one class starting in one soat both show it, are listed on the bell schedule's page, and a soat typed for that class asks which lesson is meant (the review of pull request #428, round 2).
- **Two numbers keep their meaning:** the journal's and plans' lesson number within the quarter, and a past mark's number of the subject's lesson that day.
- **The word is "soat"** in Uzbek ("5-soat"); "урок" in Russian ("5-й урок"); "period" in English ("Period 5").

## 4. Spec changes

- **`07` (Entering data):**
  - Lesson mode is rewritten with §1.
  - The Keyboard line becomes "digits and a point (or a comma) type".
  - The total: "The decimal separator is a point in every language; a comma is refused." becomes "A comma typed is read as the point (a phone set to Uzbek or Russian shows a comma on its decimal keypad); the number is shown with a point."
- **`edge/journal`**, the "1 then 2" row: "Letters, a comma, numbers above the total …" becomes "Letters, numbers above the total …", with the comma read as the point.
- **`09`, In the journal:** the line on lesson mode adds the inline topic and works, under the card's rules.
- **`04`, Close relatives:** the family account's states, and the Parents list's filters. **Teacher and staff record:** the Account filter and the Last slip column.
- **`edge/close-relatives`:**
  - the slips row: "a report lists Parent accounts never used" becomes the Parents list's filters;
  - the brothers and sisters row: siblings share a father, mother or guardian;
  - the switch row: the switch, once made, is not offered again.
- **`edge/people-roles-accounts`**, the "400 first passwords" row: "A report lists accounts never used." becomes "The Staff list filters staff by the state of their account."

- **`03`, School setup:** a new row, Bell schedule.
- **`06`, Timetable:** Model, a new term Soat; Views and outputs, the teacher home, the week rows and the views on a phone.
- **`07` and `09`:** a lesson's heading and the lesson card show the soat.
- **`14`, Rule tests:** a comma read as the point (review of pull request #428).

## 5. Tasks

| Task | What | Stop-list items |
|---|---|---|
| **11.38 The journal on a phone** | §1, items 1 to 10. The web app only, plus the comma reading in `work-amount.ts`. Browser tests at 375 px: the order of the page, the tabs and counters, a work made by typing its name, "+", the attendance buttons, the saved line, no layout jump while saving and on a refusal. | none. No route, permission or migration change; `packages/calc` is not touched (the comma is read in the web app, before the number is sent). |
| **11.39 Parents: states, filters, the families rule, the switch button** | §2, items 1 to 4. | 5 (what the list shows to the readers of parent accounts; no role gains a right). 3: none, no existing row changes. |
| **11.40 Staff: the Account filter, Last slip, "Accounts never used" removed** | §2, item 5. | 5 (the same: the readers of staff accounts only). |

| **11.41 Soat: lessons numbered by the bell schedule** | §2b: the bell schedule per branch and the soat everywhere a lesson is numbered. | 5 (a new area `bell_schedules` for the new routes; no role gains another right). 3: none, a new table only. |
| **11.42 The timetable on a phone** | §2a: Kun as option A, Hafta as option C, after 11.41. | none |

The order (owner, 2 December 2026): 11.38, then 11.41 and 11.42, then 11.39 and 11.40.
