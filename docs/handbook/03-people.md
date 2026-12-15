# People

Staff, vacancies and working hours, students, relatives and parents, Head Teachers, search, exports and the personal data report. This page starts with relatives; the other parts are added as the handbook grows.

## The Staff list: accounts and slips

<!-- Sources: spec 04 (Teacher and staff record: the teacher list); edge/people-roles-accounts ("400 first passwords", Accounts and sign-in); docs/spec-changes.md, 2 December 2026; task 11.40, plan of pull request #434 -->

**What it is.** For the people who look after staff accounts, the Staff list shows the day each person's last password slip was printed and filters the staff by the state of their account, so you can find who still has to sign in for the first time. It replaces the page "Accounts never used".

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Super Admin | Sees the **Last slip** column and the **Account** filter, and exports the list to Excel with them |
| Principal | The same, for the staff of the branch |
| Academic Vice Principal | The same, for the staff of the branch |

**How it works.**

1. **People → Staff** (**Xodimlar**).
2. The **Last slip** (**Oxirgi varaqa**) column shows the day the platform last made a password for the person's account: the first password, a reset by an administrator (also the one that goes with a second-step reset) or a re-hire. The day is the branch's. A person without an account shows nothing.
3. Choose a value in the **Account** (**Akkaunt**) filter: **No account**, **Waiting for a first sign-in** (a first, reset or re-hire password was given and the person has not chosen their own yet), **Password chosen**, or **Locked**. The list asks the server for those people only.
4. **Export** writes the rows shown to Excel, with the Last slip as a date. The server applies every filter of the list again, and the file is in the audit log with its filters and row count.

**Rules.**

- **Locked** comes first: a locked account is shown as Locked whatever its password.
- A password that ran out (after 7 days) still counts as **Waiting for a first sign-in**; the Last slip tells you how old it is. Give a new one with a password reset from the person's record.
- A password the person set through "Forgot password" by email is their own, not a slip: it does not change the Last slip.
- The record's **Sign-in access** part still says when an account was never used.

## The Students list: who sees whom

<!-- Sources: spec 02 (Tutor, Class teacher, Head Tutor, Teacher), spec 04 (Student record: Who reads what), edge/people-roles-accounts (Personal data); task 3.6a; task 11.48, docs/spec-changes.md, 3 December 2026 -->

**What it is.** **People → Students** shows each person the students their work needs, and no others.

| Role | The students the list shows |
| --- | --- |
| Super Admin, Principal, both Vice Principals, Head Tutor, Head Teacher, Senior Head Teacher | Every student of the branch |
| Tutor, Class teacher | The students of their own class or classes; an acting Tutor or Class teacher also the acting class, for that period. One who also teaches sees the students they teach too, with the Basic fields only |
| Teacher | The students they teach in the published timetable, with the Basic fields only |

**Rules.**

- The search, the filters, the photos and the export follow the same rule.
- A Tutor exports the students of their own class only, never the students they only teach.
- A Tutor whose class has no students yet sees "No students in your class yet".

## School accommodation

<!-- Sources: spec 04 (Student record: Personal; Filters; Excel import), edge/people-roles-accounts (Personal data: the Basic group); docs/spec-changes.md, 12 December 2026; task 11.60, plan of pull request #475 -->

**What it is.** Each student record says whether the student stays in the school's accommodation: yes or no.

**How to use it.**

1. On the student form, tick **Stays in school accommodation** for a student who stays. The box starts unticked: no.
2. The profile's Overview shows **School accommodation: Yes** or **No**.
3. On **People → Students**, the filter **School accommodation** shows the students who stay (Yes) or those who do not (No).
4. In the Excel import, the column **School accommodation** takes yes or no in Uzbek, Russian or English (Ha, Да, Yes; Yoʻq, Нет, No). An empty cell means no; any other word is a problem of its row, and nothing is saved until it is fixed.

**Rules.**

- Every student starts as "no", including every student added before this field existed.
- It is one of the Basic fields: every staff member who may see a student sees it, and it is in every export of the student list.
- Every change of it is in the audit log.
- An import file made from an older template is refused; download the template again.

## Comments and notes on a student

<!-- Sources: spec 04 (Comments tab and the Student comments page; Notes on a student), spec 02 (Principal, Academic Vice Principal, Head Tutor, Tutor), spec 10 (Grades; The parents' digest); docs/spec-changes.md, 6 December 2026; task 11.53 -->

**What it is.** Everything written about a student in one place: the comments teachers wrote in the class and group journals (on a mark, a score, a rating exam or a note for a lesson), and **notes**, which are comments on the student not tied to any lesson or mark. They are shown in the **Comments** tab of the student's profile and on **People → Student comments**, where a class is chosen and its students are listed with how many journal comments and notes each has.

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Super Admin, Academic Vice Principal | Read every student of the branch; write notes; archive and restore any note |
| Principal, Head Tutor | Read every student of the branch; write notes; archive and restore their own notes |
| Tutor, Class teacher | Read the students of their own class; write nothing |

**Rules.**

- A note is at most 1000 characters and is either **staff only** (the default) or **visible to parents**.
- Only the person who wrote a note can change it; a changed note shows "edited".
- An archived note is hidden from everyone but those who may restore it, and never reaches parents.
- A note visible to parents appears on the portal's Grades page (in the quarter it was written) and in the Telegram digest; if it is later changed or archived, the digest says "corrected" or "removed".
- A cleared journal comment is not listed. Every note written, changed, archived or restored is in the audit log.
- A journal comment **for the tutor** shows whether it is open or who resolved it, when and with what note; the class list counts each student's open ones (**Open for the tutor**). The comment itself is described in the journal chapter, Comments for the tutor.
- A note stays in the branch where it was written: after a student moves to another branch, the notes written before are read in the old branch, and the new branch starts with none. All of them are in the student's personal data report.

## Relatives

<!-- Sources: spec 04 (Close relatives: Main phone, Adding a relative, Main contact, Change responsible); edge/close-relatives (the branch row, the shared phone, the main contact unlinked, brothers and sisters, the responsible relative changes); docs/spec-changes.md, 30 November 2026; task 11.32, plan of pull request #420 -->

**What it is.** A relative (in the platform, a "Parent") is a person record of its own, linked to one or more students. One relative of each student is the responsible relative, the main contact, who holds the family account. A relative is found once for the whole school and linked again, never entered twice.

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Super Admin | Find any relative of the school, add and link relatives, change the responsible relative, also of brothers and sisters in other branches |
| Academic Vice Principal | Find any relative of the school, add and link relatives to students of the branch, change the responsible relative of students of the branch |
| Principal, Head Tutor, Vice Principal for Spiritual and Moral Education, Tutor of the class | Read the Relatives tab; no search, no change |

### Finding and adding a relative

**How it works.**

1. People → Students (**Oʻquvchilar**), open the student, tab **Relatives** (**Qarindoshlar**), **Add relative** (**Qarindosh qoʻshish**). A new student has the same search in its relative step.
2. Type in **Find a relative by name or phone** (**Qarindoshni ism yoki telefon boʻyicha topish**): any words of the name, in Latin or Cyrillic letters and in any order, or 4 or more digits of the phone.
3. Each result shows the name, the full phone, and each linked child's first name, class and branch, for example "Zarina, 7 Oxford, South branch".
4. Click a result to link that relative. Choose the relationship and save.
5. Nobody found: **Create a new relative** (**Yangi qarindosh yaratish**) opens the form with what was typed: words go to the name, digits to the phone.

**Rules.**

- The main phone is optional. Leave the field empty, or with the country code alone, and the relative has no phone. There is no separate "no phone" box.
- A phone that is given is unique: no two relatives have the same main phone. A phone of a staff member makes the relative the same person as that staff member.
- Two relatives of one student may both have no phone, for example a mother and a father who share one phone.
- The search finds relatives of every branch, also a relative whose children all left (shown without a class) and a relative with no child linked today (linking brings them back). A merged record is never found.
- Of a child of another branch only the first name, the class and the branch are shown.
- The search starts at 2 letters; a phone is searched from 4 digits. At most 8 results are shown; type more to narrow them.
- "Receives notices" follows its switch; a relative with no phone can receive the digest and announcements through the bot.

**What happens if…**

| Case | What happens |
| --- | --- |
| A new relative is typed with the name of an existing one | "Is this the same person?" lists the existing ones, each with **Link this one**. The new relative can still be saved: names repeat. |
| The phone typed belongs to another relative | The new relative is refused and that relative is named, as before. |
| The relative picked changed their phone between the search and the save | "The relative chosen no longer has this phone." Search again. |
| A Teacher, a Tutor or the Principal | The search is not open to them. |

### Change responsible

**How it works.**

1. On the student's **Relatives** tab, **Change responsible** (**Masʼulni almashtirish**).
2. Choose the new responsible relative: one already linked, or **Find another relative or create one** to use the search above.
3. Choose what happens to the previous one: **Stays linked as a record** (the default) or **Is unlinked**.
4. When the previous one is also responsible for the student's brothers and sisters, **For their brothers and sisters too** (**Ularning aka-uka va opa-singillari uchun ham**) is shown, ticked, with their names. A brother or sister not yet linked to the new relative is marked "will be linked to the new responsible relative".
5. **Change responsible** saves it.

**Rules.**

- Brothers and sisters are students who share a linked relative.
- With "for them too", each brother and sister gets the new responsible relative, with the relationship chosen here when the relative was not linked to them yet, and the previous one is kept or unlinked for them in the same way.
- The Academic Vice Principal changes brothers and sisters of the branch only; those of another branch are counted with their branch and changed by the Super Admin.
- A student always has exactly one responsible relative while they have relatives.
- A previous relative left with no linked student is archived; the record stays and the search still finds it.
- Every changed link is in the audit log, marked as made by Change responsible.

**What happens if…**

| Case | What happens |
| --- | --- |
| The change would leave brothers and sisters with different responsible relatives | A warning names them: "Brothers and sisters will have different responsible relatives: …". The change is not refused. The same warning shows when another relative is made the main contact on the Relatives tab, also when unlinking the main contact. |
| The student has no relative | **Change responsible** is not offered: add a relative first. |
| The relative chosen is already responsible | "This relative is already the responsible relative." |
| Someone changed the brothers and sisters between opening and saving | "The brothers and sisters changed meanwhile. Check the list again." Nothing is changed. |
| A new relative's phone belongs to another relative | Refused, with that relative named: find them with the search instead. |

### The Parents list: family accounts and Telegram

<!-- Sources: spec 04 (Close relatives: Finding relatives, Family account); edge/close-relatives (the slips of a class); docs/spec-changes.md, 2 December 2026; task 11.39, plan of pull request #433 -->

**What it is.** The Parents list shows, for each relative, the state of the family account and whether a Telegram chat is linked, and finds the families that still need a slip or a reset. It replaces the report "Parents never signed in".

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Super Admin | Sees the Account and Telegram columns and filters, and exports the list to Excel |
| Academic Vice Principal | The same, for the relatives of the branch's students |
| Principal | Reads the list without the account columns, filters and file |

**How it works.**

1. **People → Parents** (**Ota-onalar**).
2. The **Account** (**Akkaunt**) column names the state: **No account yet** (made when the parent connects through the bot or a slip is printed), **Waiting for a password** (a slip or a reset was given and the parent has not chosen a password yet), **Password chosen** (the parent chose a password of their own), or **Not the responsible relative** (a record only).
3. The **Telegram** column says **Linked** when at least one chat of the account is linked.
4. Choose a value in the **Account** or **Telegram** filter: the list asks the server for those relatives only.
5. **Export** writes the rows shown to Excel; the server applies the same filters again, and the file is in the audit log with its filters and row count.

**Rules.**

- The responsible relative is the main contact of an active student of the branch, whether portal access is on or off on that link.
- The Parent page names the same state; after a reset it says "Waiting for the parent to choose a password (reset on …)". A slip printed after the reset is a new first slip, and the date goes.
- A waiting account never has a linked chat: a chat is linked only once a password is chosen, and a reset unlinks every chat.
- A relative who is not responsible may still show **Linked** when an account kept from before the switch has a chat.
- Slips are printed from a class as before (Parent slips).

### Brothers and sisters under one responsible relative

Brothers and sisters have one responsible relative, who holds the family account. When the mother is responsible for one child and the father for another, this page puts the family under one of them.

**Who uses it.** The Super Admin, for the whole school, and the Academic Vice Principal, for the families with a child in the branch.

**How it works.**

1. **People → Parents**, then **Families with different responsible relatives** (**Masʼul qarindoshi har xil oilalar**).
2. Each family shows its children (name, class, branch), who is responsible for each now, and the relatives linked to every child. One of them is chosen already and marked **proposed**.
3. Keep the proposal or choose another relative linked to every child.
4. The Super Admin presses **Confirm all** once for every family on the page. The Academic Vice Principal presses **Confirm** on one family at a time.

**Rules.**

- A family is every student linked through a relative who is the **father, mother or guardian** of both: a child of the mother, a child of the mother and the father, and a child of the father are one family. An uncle, a grandmother or an elder brother linked to children of two families does not make them one family, so the page never proposes an uncle as responsible for his nephew (owner, 2 December 2026).
- Only active students count, and only families whose children have different responsible relatives are listed.
- The proposal is a relative linked to every child: the one already responsible for most of the family's children; then the one who has signed in with a password of their own; then the one whose Telegram chat was linked first; then the record created first.
- The chosen relative becomes the main contact of every child of the family. The previous responsible relatives stay linked as records.
- A family with no relative linked to every child is listed apart and cannot be confirmed: link one relative to every child first.
- The Academic Vice Principal sees a child of another branch only as a count ("1 child in South"); such a family is fixed by the Super Admin.
- Every changed link is in the audit log, marked as made by this page.

**What happens if…**

| Case | What happens |
| --- | --- |
| Someone changed a family between opening the page and confirming | "The list of families changed since it was shown." Nothing is changed in any family; the page reads the list again. |
| The Academic Vice Principal tries to confirm a family with a child in another branch | Not offered; the server refuses it: the Super Admin fixes it. |
| Brothers and sisters share no relative record (the mother was entered twice) | They are not found as a family. Merge the two records of the mother, or link one relative to both children as father, mother or guardian; the family then appears. |
| A man is the father of one child and the uncle of another | The two children are not one family: he is a parent of only one of them. The warning of Change responsible and of a new main contact follows the same rule. |
| Every family already has one responsible relative | "Every family has one responsible relative". |

### Family accounts and the switch

Each student has one family account: the account of the responsible relative (the main contact). The family shares its login and password; the other relatives are records only, with no account, slip or digest. The school moves to this with one switch, made once by the Super Admin.

**Who uses it.**

| Role | What the role may do |
| --- | --- |
| Super Admin | Opens the preview and makes the switch, for the whole school |

**How it works.**

1. Put every family under one responsible relative first (Brothers and sisters under one responsible relative, above).
2. **People → Parents**, then **Switch to family accounts** (**Oilaviy akkauntlarga oʻtish**).
3. The page shows: the families whose brothers and sisters still have different responsible relatives (there must be none), the accounts that will be switched off (the relative's name, the login, signed in or not, the Telegram chats), and the students with relatives but no responsible relative.
4. Press **Switch to family accounts**, read the question and confirm.
5. The page then says when and by whom the school switched. From then on the link **Switch to family accounts** is no longer shown on the Parents page; the page itself stays, and Ctrl+K finds it by its name.

**Rules.**

- Until the switch, every Parent account keeps seeing the children it saw before.
- From the switch, a parent sees only the children their relative is responsible for (main contact), with portal access on, in any branch. The digest and the announcements follow the same rule, and also need "receives notices" on.
- The switch switches off every account whose relative is responsible for no active student: its sign-ins and Telegram chats end at once, with no message. The relative's record stays.
- The switch waits while any family still has different responsible relatives.
- The switch is made once and cannot be undone.
- After the switch, a change of responsible relative (Change responsible) moves the child to the new relative's account at once and out of the old one. An account left with no child is refused from its next request, and that sign-in ends.
- Slips are printed only for responsible relatives. A relative who is not responsible gets no slip and is not listed among the slips of a class.
- "Portal access" and "Receives notices" are shown only on the responsible relative's link. The other relatives show **Record only** (**Faqat yozuv**).
- A password reset of a relative who is not responsible is refused after the switch. Before it, it works as before.
- The Parent page says **Not the responsible relative** when the relative holds no family account.
- The switch and every account it switched off are in the audit log.

**What happens if…**

| Case | What happens |
| --- | --- |
| A family is still split | The button is off and the page names how many families to fix, with a link to them. |
| Someone changed the accounts between opening the page and confirming | "The accounts to switch off changed since the preview was shown." Nothing is switched; the page reads the preview again. |
| The school already switched | "The school has already switched to family accounts." |
| A father who is not responsible tries to sign in after the switch | He is refused as with a wrong password; his Telegram chat no longer opens the portal. |
| The mother is responsible for children in two branches | She sees both in her one account. |
| The father is made responsible again later | His account sees the child again; he signs in again with the same password. |
| Printing a slip for a relative who is not responsible | "This relative is not the responsible relative of a student here, so they have no family account." |

## Student UIDs

<!-- Sources: spec 04 (Student record: System and Contract; Excel import; UID sets), edge/students-classes-groups (the UID rows), edge/developer-rules (Identifiers), docs/spec-changes.md (13 December 2026); task 11.10, pull request #479 -->

**What it is.** Every student's number in the school's one UID system, for example 2607149 (the main file writes it SI2607149). The system gives it; nobody types it when a student is added.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Every reader of the student list | See the UID, or "—" | Own branch, as the list allows |
| Super Admin, Academic Vice Principal | Correct a UID, with a reason | Own branch (the Super Admin every branch) |
| Super Admin | See the UID sets (School setup) | The whole school |

**How it works.**

1. Add the student as usual: the form has no UID field.
2. The UID is given in the same save once the record has **both** a class and a contract with its number and date. Until then the list shows "—" and the record says what is missing.
3. The number is the next one of the set of the grade of the student's **first** class at the school. A student who joins grade 4 in 2030 still gets a 2604 number.
4. To correct a wrong UID, open the student and press **Correct the UID**, type the right one and a reason.

**Rules.**

- One count per set for the whole school: two students saved at the same moment, in any branches, never get the same number.
- A number another student holds is skipped; a number is never given twice, even one freed by a correction.
- A UID once given stays: when the contract is changed or removed, when the student moves up a grade, changes class or branch, or leaves and returns.
- Students who had a UID before the platform keep it.
- The student import has no UID column: each row with a contract number and date gets its UID on confirming, in order of contract date, then of the file.
- Every UID given and every correction is in the audit log.

**What happens if…**

| Case | What happens |
| --- | --- |
| The student is enrolled before the contract is signed | No UID and "—"; the UID is given when the contract number and date are entered. |
| The contract has a date but no number | No UID yet: it needs both. |
| The student starts later and has no class yet | No UID until the student is put into a class. |
| The student leaves before a UID is given | The student keeps no UID; a return with a contract gives one. |
| A leaving is set for a later date | The student is still at school: entering the contract gives the UID. |
| The set of the grade is full | No UID; the record says so, and the Academic Vice Principal types one with **Correct the UID**. |
| Someone tries to type a UID for a student who waits for a contract | Refused: the system gives it. |
| A correction types a UID another student holds, in any branch | Refused; a student of this branch is named, "a student of another branch" otherwise. |
| Two records of one student are merged | The older UID survives; a record without a UID never keeps its place. |

## Student cards

<!-- Sources: spec 04 (Student cards), 02 (Accounts and sign-in; Academic Vice Principal), edge/people-roles-accounts (a lost card), edge/students-classes-groups (a student with a card link leaves), docs/spec-changes.md (14 December 2026, both entries); task 11.64, pull request #482; task 11.65, pull request #484 -->

**What it is.** Each student can have a card link: a long web address that cannot be guessed, printed as a QR code on the student's badge card. Anyone who scans the code sees the student's card page, with no sign-in.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin, Academic Vice Principal | Make links, see a student's link, replace or switch it off, download the QR codes and the list | Own branch (the Super Admin every branch) |
| Anyone with the card | Open the card page | Anywhere, no sign-in |

**How it works.**

1. In **People → Students**, tick the students and choose **Card links**. The side panel opens.
2. **Make links** gives each ticked student without a link one. A student who has a link keeps it. A student who has left or graduated gets none; the panel counts them.
3. **Download QR codes** saves one zip with a PNG file per student, named by class, surname and name. **Download list** saves an Excel file with class, name, surname, UID and link. Students without a link are left out and counted. Every download is in the audit log.
4. Open a student: the **Overview** shows **Card link** with its QR code, the link, who made it and when, and when it was last opened and how many times.
5. A card is lost, or a photo of it is posted online: press **Replace link**. The old card stops working at once; print a new card with the new QR code. **Switch off** ends the link with no new one.

**What the card page shows.** The school's name and logo, the student's photo (or initials), name and surname, UID, branch, grade and class (for example 9 Oxford), and the subjects the student is exempt from **today**, each with "until" its last day, "until the end of the year", or "today, lessons 3 and 4". Under the name it also shows where the student should be at that moment: **Now:** the lesson under way, with its subject, room ("no room" when none is set), soat and times, for example "Now: Mathematics, room 204, 3-soat, 10:00–10:45"; or **Free now** in a break, before or after school, on a day off or in a cancelled lesson, with "exempt from this lesson" when the student is exempt from the lesson under way. Below it, **Next:** the next lesson of the day that is not cancelled, marked "exempt" when the student is exempt from it, or **No more lessons today**. Both follow that day's timetable with its changes (a substitution, a room change, a cancel), and count only the class's lessons and the lessons of the student's own groups. The teacher is not shown. It shows no reason, document, relative, phone or any other field. It says when it was read, is in Uzbek, Russian or English (from the phone's language, with a switch), and search engines are told not to list it.

**Rules.**

- One live link per student. A new link is made only by **Make links** (none yet) or **Replace link**.
- The page follows the record: a new class, photo or exemption shows at the next opening.
- Each link counts its openings and keeps the last moment; nothing is kept about who opened it.
- Every link made, replaced or switched off is in the audit log.

**What happens if…**

| Case | What happens |
| --- | --- |
| The link was switched off or replaced, or the key is wrong | The page says only "This card is not valid", the same for every case. |
| The student leaves or graduates | The card stops working that day and says "This card is not valid". |
| The student comes back | The same link works again, unless it was replaced or switched off meanwhile. |
| The student moves to another branch | The link moves with the student; the printed card keeps working and shows the new branch. |
| Two records of one student are merged | The link of the merged record stops working; the record that stays keeps its own. |
| Someone tries many wrong links from one network | After 20 wrong links in a day, every card page from that network waits 30 seconds, then longer, up to 15 minutes. Typing wrong links from the school's network slows the school's scans too. |
| An active student has no class today | The card shows "No class today" in place of grade and class. |
