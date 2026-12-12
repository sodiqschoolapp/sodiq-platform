# School setup

> Part of the Sodiq School platform spec, baseline of 3 October 2026 (document revision 88).
> Index and reading order: `docs/spec/00-index.md`. Where an edge-case file is more specific than a module file, the edge-case file applies.

Setup is done once per branch and then drives every other screen. Super Admin owns the structure and sees every branch in the Branches list under School setup; the Academic Vice Principal owns the calendar and lesson times.

| Item | Fields and rules | Owner |
| --- | --- | --- |
| Branch | Name, address, working weekdays, contacts. Every record belongs to one branch. The Super Admin sees every branch in one list under School setup: name, address, working weekdays, number of buildings and of rooms. Opening a branch switches the current branch to it. A new branch is added from this list, in the side panel. The list needs no new permission: it uses the rights to view and create branches. | Super Admin |
| Building, floor, room | Rooms are added floor by floor. Room: name or number, floor, type (classroom, laboratory, sports hall, hall, other), capacity, status (in use, under repair, closed). The Super Admin's forced delete (`06`) also removes a building, floor or room that no lesson, timetable entry or other record references, with a reason, an audit entry and 30 days to restore; a referenced one stays archive-only. | Super Admin |
| Division | One list for the whole school; see Divisions below. Every staff record has a main division and can have further divisions. Academic is built in. | Super Admin |
| Department (kafedra) | Inside Academic: STEAM, Foreign languages, National, Natural sciences, General, Tutors. A department groups subjects and teachers. It has no head, except Tutors, whose head is the Head Tutor, who also oversees the Class teachers; Head Teachers are appointed to subjects (see Roles and access). Other divisions may have departments too; there they are only groupings. | Super Admin |
| Academic year | Start and end date. Status: planned, current, closed. Exactly one current year per branch. | Super Admin |
| Quarters | Four per year, each with start and end. No overlaps, no gaps inside teaching time. Months are derived from dates. | Academic Vice Principal |
| Transfer dates | The effective dates of class moves by the Head Tutor; see Transfer dates below. | Academic Vice Principal |
| Academic calendar | Days off (holidays, vacations) and special days: shortened day, exam week, open-doors day, a working Saturday. Each date resolves to "no lessons" or to one day template. | Academic Vice Principal |
| Slot types and day templates | Slot types and day templates belong to a branch and are set by that branch's Academic Vice Principal, so branches can differ: one may use 45-minute lessons and another 40. A slot type has a name, a kind (lesson or break) and a length in minutes: for example Lesson 45, Break 15, Long break 20, Lunch 40. A day template is a start time and an ordered list of slots chosen from these types. The Academic Vice Principal adds, removes and reorders slots; every start and end time is calculated from the order and the lengths. Times are never typed by hand, so a lesson can only fill a whole lesson slot. There are no shifts. A branch has a default template; another template can be set for a range of grades inside the branch, for a weekday, for a weekday and a range of grades together, and for a special date in the calendar. For a class on a date, the first of these that applies wins: a special date for its grade range, then a special date for the branch, then weekday with grade range, then weekday, then grade range, then the default. Grade ranges set at one level may not overlap. A template set at any level takes effect from a chosen date, tomorrow at the earliest, and its history is kept; the rule for a change mid-year in the calendar edge cases applies to each. School setup shows the template that results for every weekday and grade in one table; saving a template at any level shows that table with the changes marked, as the preview of the change. | Academic Vice Principal |
| Bell schedule (qoʻngʻiroqlar jadvali) | The soats (periods) of the branch's school day, numbered from 1, each with a start and an end time, as staff count them: "5-soat", "6-soat" (owner, 2 December 2026). Entered by the branch's Academic Vice Principal and applying from a date, kept as versions like a day template. A lesson's soat is the soat whose time holds the lesson's start, on every day and in every day template, so a lunch that takes one or two soats moves no number. A slot of break kind that covers a soat (lunch) shows its name in that soat. A lesson whose start falls in no soat has no number and shows its time, and two lessons of one class whose starts fall in one soat (a day template whose lessons drift against the bells) both show that soat; the bell schedule's page lists both cases, so they are fixed, and where a soat is typed for such a class (a bulk cancel, a one-day move, an exam, the timetable import) the person is asked which lesson is meant. A branch with no bell schedule numbers its lessons by their place among the day's lesson slots, as before. | Academic Vice Principal |
| Grade bands | 100-point scale for all grades: 0–49 is 2, 50–66 is 3, 67–83 is 4, 84–100 is 5. | Fixed for the whole school |
| Subscription | What the school pays for regularly: software, online services, hosting, licences. See Subscriptions below. | Super Admin |

## Divisions

A division is the top-level unit a staff member is employed in. The school has eight (decided). The list covers every employee, including those who never sign in; kitchen, security and transport staff are employed by the school. A division is not a reporting line: the psychologist is in Student Services and reports to the Vice Principal for Spiritual and Moral Education. The platform does not record reporting lines.

| Division | Uzbek name | Who belongs | Departments |
| --- | --- | --- | --- |
| Academic | O'quv bo'limi | Teachers, Head Teachers, Senior Head Teachers, Tutors, Class teachers, the Head Tutor, teaching and laboratory assistants | STEAM, Foreign languages, National, Natural sciences, General, Tutors |
| Management | Rahbariyat | Principals, the Academic Vice Principals, the Vice Principals for Spiritual and Moral Education, Super Admins, office assistants | None |
| Student Services | O'quvchilarga xizmat ko'rsatish bo'limi | Nurses and doctors, psychologists, librarians, club leaders, event organisers, the youth leader | Medical, Psychology, Library, Clubs and events |
| Admissions and Marketing | Qabul va marketing bo'limi | Admissions managers, call centre, marketing | None |
| Finance | Moliya bo'limi | Accountants, cashiers | None |
| HR | Kadrlar bo'limi | HR managers | None |
| IT | Axborot texnologiyalari bo'limi | Developers, system administrators, technicians | None |
| Operations | Xo'jalik bo'limi | Cleaners, maintenance, kitchen staff, guards, drivers | Facilities, Catering, Security, Transport |

- **One list.** Divisions are the same in every branch. A staff record has one main division and can have further divisions when the person works in more than one, each with its own department if needed. In lists and reports by division the person appears under each of them and is counted once, under the main division.
- **No rights.** A division gives no access. Access comes only from roles, so a Principal is in Management because of where he works, and can view the branch because of his role.
- **Academic is built in.** It cannot be renamed or archived, because departments, subjects and the teaching load depend on it.
- **Other divisions are data.** The Super Admin adds, renames and archives them. A division can be archived only when no active staff member is in it; it stays on old records.
- **Teaching from another division.** Rare, but possible: a person whose main division is not Academic can teach. They get Academic as a further division with a department, and hold the Teacher role next to their other role. Nobody approves their own request.
- **Names.** Each division and department has a name in three languages.
- **Use.** In Release 1 the division is a column and a filter in the staff list. From Release 3 the HR module reports by division.

* The current academic year and quarter are always shown in the top bar. No page silently opens on another year.
* Lunch is a slot in the day template, not a subject as in myss.uz.
* Changing the calendar or lesson times after the timetable is published regenerates only future lessons that have no data, and lists any lesson that already has attendance or marks.

## Transfer dates

Each branch has, for each academic year, a list of transfer dates: the only effective dates of a class move by the Head Tutor (`04`, Movements; owner, 12 December 2026). The Academic Vice Principal and the Super Admin add and remove them; each is a school day of the year's calendar, today or later. A date on which a Head Tutor move is scheduled cannot be removed: the refusal lists those moves. The list is shown to the Head Tutor in the move dialog. Every change is audited.

## Subscriptions

The Super Admin keeps one list of what the school pays for regularly. It is a record only: the platform pays nothing, contacts no provider, and no other screen reads the list. No other role sees it.

| Field | Rules |
| --- | --- |
| Name | Required, at most 100 characters. |
| Provider | Optional. |
| Website | Optional, a web address. |
| Purpose | Optional, what it is used for. |
| Branch | One branch, or the whole school (the default). |
| Plan and seats | Optional: the plan's name, and a whole number of seats of at least 1. |
| Price and currency | Required. The price per billing period, 0 or more, in UZS (whole so'm) or USD (at most two decimal places). |
| Billing | Monthly, yearly or one-time. |
| Start date | Required. |
| Next renewal | Required for monthly and yearly, after the start date. A one-time purchase has none. |
| Auto-renews | Yes or no. |
| Responsible person | Optional, an active staff member. |
| Account email | Optional: the email the account is signed in with. A password, key or card number is never stored here. |
| Notes | Optional, at most 1,000 characters. |

The list shows the name, provider, branch, plan and seats, the price per period, the next renewal with the days left, auto-renews, the responsible person and the state. It opens on the active subscriptions, sorted by the next renewal, one-time purchases last. A renewal in the next 30 days is marked as due soon, and a past one as overdue. It can be filtered by branch and searched by name or provider. Above the list, the yearly cost of the active subscriptions, one total per currency: a monthly price counts 12 times, a yearly price once, a one-time purchase not at all. The two currencies are never added together.

"Renewed" moves the next renewal forward by one billing period. "Cancel" archives the subscription with an end date; it can be restored. Every change is in the audit log. Reminders before a renewal are for later.

Cases:

| Case | Rule |
| --- | --- |
| A monthly subscription with the next renewal on or before the start date | Refused. |
| A one-time purchase sent with a next renewal date | Refused. |
| Changed from monthly to one-time | The next renewal is cleared in the same save. |
| A USD price with three decimal places, or a UZS price with any decimal places | Refused. |
| "Renewed" on a monthly subscription renewing on 31 January | The next renewal moves to the last day of February: when the day does not exist in the next month, its last day is taken. |
| "Renewed" pressed twice, from two tabs | The second one is refused as outdated (record version), so the date moves only once. |
| The responsible person leaves the school | The subscription keeps them, shown with a mark that they left; a new choice offers active staff only. |
| A branch is archived | Its subscriptions keep the branch, shown with the archived mark. |
| A cancelled subscription | It drops out of the yearly total and the renewal marks, and shows under the cancelled switch with its end date. |
| Any role other than the Super Admin, through a screen, the API, an integration key or the assistant | Refused. |
