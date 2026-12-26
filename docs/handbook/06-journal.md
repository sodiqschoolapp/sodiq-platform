# Journal

Not written yet for most of the journal: the journal grid, attendance, marks, works and totals, exemptions, locks and unlock requests (tasks 6.1a to 8.6) have no page here yet; where they are written is the owner's to decide (issue #42). This page holds the parts that task 8.7 added.

## The title and the column labels

<!-- Sources: spec 07 (Opening a journal; Layout, Lessons row and the table of short labels; Calculation rules, rule 3); spec changes of 18 and 24 November 2026 -->

**What it is.** A journal is titled by its class or group and its subject, for example "5 Oxford · Ingliz tili", so a teacher with several classes sees at once which journal is open. The page's name, **Sinf jurnali** (**Классный журнал**, **Class journal**), is in the line above the title. The short labels over the lesson columns are in the language of the screen, with the full word when the pointer rests on them:

| Column | Uzbek | Russian | English |
| --- | --- | --- | --- |
| Attendance | Dav | Пос | Att |
| Classwork | SI | Кл/р | CW |
| Homework | UV | Д/з | HW |
| Total (of 30) | Soni 30 | из 30 | of 30 |

The exported and printed journal uses the same labels, under the heading **Sinf jurnali** in its language.

There is no lesson score column (Oʻrt / Ср. / Avg) and a subject has no daily distribution: a lesson's attendance and works count only in the quarter averages and the quarter result, on screen, in the exported and printed journal and in the support view (owner, 24 November 2026).

## The Tutor of the class and their phone

<!-- Sources: build plan 11.47 (owner, 3 December 2026, in chat: "when there is a problem with a class, teachers may call their tutors"); spec 02 (Tutor; Class teacher; Teacher), edge-cases/00-definitions (Tutor of a class); task 11.47, decisions 1 to 8 as the plan review confirmed them -->

**What it is.** Under the journal's title a teacher of the class sees its Tutor and the Tutor's phone: "Tutor: Aziza Karimova · +998 90 123 45 67". In grades 0–4 it is the Class teacher; while an acting Tutor or Class teacher is set, that person is named, as "Acting Tutor". A group journal whose students come from several classes has one line per class, each starting with the class. On a phone the number is a link: a tap starts a call.

**Who can see it.** A teacher of the class: whoever teaches the class a subject in the timetable in force (the acting teacher of a vacancy too), and a substitute on the day of the substitution. A Tutor, a Class teacher or a Head Teacher sees it for the classes they teach, whatever role they have chosen. The Super Admin, the Principal and the Academic Vice Principal, who already read every staff phone, see it for every class. Nobody else sees it, and it shows no other detail of the Tutor's record.

**Rules.**

- In the grid the line names the Tutor of today, whatever quarter or month is shown; in lesson mode, the Tutor on the date of the lesson shown.
- A class with no Tutor says "No Tutor" ("No Class teacher" in grades 0–4); a Tutor with no phone on record shows the name and "phone not on record".
- A teacher who no longer teaches the class (the timetable gave it to someone else) no longer sees the line, also on their earlier lessons.

## The Journals page: subject, teacher and class

<!-- Sources: spec 07 (Opening a journal); the owner's requests of 28 November 2026 and of 4 December 2026 (no tabs, folded filters, "All journals" only beside other teachers' journals, no unlock requests link for a teacher) -->

**What it is.** The Journals page (**Jurnallar**) lists the journals of the year that the person may open, classes and groups in one list; the first column is **Sinf yoki guruh** (class or group). Three filters narrow the list: **Fan** (subject), **Oʻqituvchi** (teacher) and **Sinf** (class). They are folded behind the **Filtrlar** button, which shows how many are in use (owner, 4 December 2026: the tabs and the open filters confused teachers). The column **Oʻqituvchilar** names the teachers of each journal; on a narrow screen it is left out unless ticked in the column chooser.

**Who can use it.** Everyone who may open a journal. The filters only narrow the journals the person already sees: a Head Teacher who chooses a teacher sees that teacher's journals of own subjects, never the others.

**How it works.**

1. A journal's teachers are the people its lessons of the year count for: the teacher of the timetable, a substitute for the lessons they took, the acting teacher of a vacancy. A cancelled lesson counts for nobody, and a vacancy is never listed.
2. **Sinf** keeps the journals of that class and those of the groups that take students from it.
3. The chosen teacher and class are in the page's address, so a filtered list can be sent as a link.
4. A teacher's name leads to their journals: on **Jurnal intizomi** (the journals of the year of the dates chosen) and in a journal's header, after **Oʻqituvchi:** (the journals of that journal's year).
5. **Barcha jurnallar** and **Mening jurnallarim** (and **Mening sinfim** for a Tutor) are offered only when the list holds journals that are not the person's own, as for a Tutor who also teaches. A teacher who sees only their own journals gets no such choice.
6. Under the title, a row of buttons leads to the pages that belong with the journals (**Bogʻliq sahifalar**, Related pages), each with its icon and an arrow: **Oʻquvchilarning dars qoldirishlari**, **Ochish soʻrovlari**, **Ozod qilishlar**, **Jurnal intizomi**, **Oʻqituvchisiz darslar**, **Chorakni yopish roʻyxati**, **Filial eksporti** and **Yordam koʻrinishi**. A person sees only the ones their role may open, the Super Admin all eight. A Teacher sees none for now: **Ochish soʻrovlari** is not offered to the Teacher role while the edit windows are long (owner, 4 December 2026); the page still opens at its address. On a phone the row scrolls sideways (owner, 27 November 2026: these looked like plain text and people did not know they led to other pages).

## Today's lesson and the short headers

<!-- Sources: spec 07 (Opening a journal; Layout, Lessons row: "A lesson with no classwork and no homework is one narrow attendance column"); design-system (--today); the owner's request of 20 November 2026 -->

**What it is.** In the journal grid, today's lesson stands out from the others: its header is orange and says **Bugun** (**Сегодня**, **Today**), and its whole column is in the light "today" colour. A lesson with attendance only is one narrow column, so its header is short: the weekday and the date, "Du, 16.11", over the lesson of the day, "3-dars", with the status as a small sign: a tick for Complete, a clock for In progress, a lock for Locked incomplete and an empty circle for Nothing entered.

**How it works.**

1. The journal opens at the lesson nearest to today, as before; today's lesson is the orange one.
2. Resting the pointer on a short header shows its whole text: date, weekday, lesson of the day, status, lesson number and topic. A screen reader reads the whole text too.
3. A lesson with classwork or homework keeps its long header, "16-noyabr, Dushanba · 3-dars", with the status in words.

## The journal on a phone

<!-- Sources: spec 07 (Lesson mode; Entering data, Comments), spec 12 (Devices: "Phone: lesson mode for the journal"), spec 06 (Views and outputs: teacher home page); the owner's requests of 20 November, 2 and 4 December 2026; tasks 11.38 and 11.44 -->

**What it is.** On a phone, the journal shows one lesson at a time (lesson mode). The lesson comes first; under it come **Print**, **PDF** and **Excel**, the selectors folded under one line, **Sinf, fan va davr** (class, subject, year, quarter, month, search and filter), the edit period and the reminders. There is no **Darsni tahrirlash** (Edit lesson) button: what it held is on the page.

**How it works.**

1. The arrows beside the lesson's date go to the lesson before and after. Today's lesson says **Bugun** in place of the weekday.
2. **Mavzu** (Topic) is a field under the lesson, ready to type; it saves itself a moment after you stop typing, and at once when you leave it or press Enter. A line under it says **Saqlanmoqda…**, **Saqlandi** or **Saqlanmadi · Qayta urinish uchun bosing** (tap to send it again). What you typed is kept on the phone until it is saved, so a reload of the page brings it back and sends it. If someone else saved another topic for the lesson meanwhile, the page shows both and asks: **Meniki saqlansin** (Save mine) or **Saqlanganini qoldirish** (Keep the saved one). A topic typed and not saved before the lesson locked stays under the topic as **Saqlanmadi: …** until you press **Tashlab yuborish** (Discard). When the lesson can no longer be entered (its edit period ended), the topic is shown as text, with **Ask to edit this lesson** (**Bu darsni oʻzgartirishni soʻrash**), which sends an unlock request with a reason.
3. Three tabs are always there, side by side across the phone: **Davomat**, **Sinf ishi** and **Uy ishi**, each name on one line with its count under it, for example **10/22**; exempt students are not counted. A classwork counts the students marked present or late; a homework counts every student to mark, absent ones too (from 2 December 2026). With several classworks (or homeworks), the tab counts the students who have a number or "-" in every one of them.

   Each student row starts with the student's number in the class list (a student who left or moved has none) and the photo, or the initials without one. Tap a photo to see it large, as in the journal on a computer.
4. In **Davomat**, each student has four buttons under the name: **Keldi** (Present, 1), **Kelmadi** (Absent, 0), **Kech** (Late, 2) and **Kirmadi** (Skipped, 3). One tap saves; the chosen one has a light colour. **Hammasi keldi** (All present) at the top marks every student not yet marked. An exempt student shows **Ozod (vaqtincha)** or **Ozod (toʻliq)** and no buttons.
5. In **Sinf ishi** or **Uy ishi**, type the work's title: the work is made a moment after you stop typing (or at once when you leave the field or press Enter), and a change of the title is saved the same way; there is no button to press (owner, 5 December 2026). A tab you never type in makes nothing. Then type the total yourself: the field **Jami ball** is empty until you type it (until 5 December 2026 the last total you used was offered). The total saves itself a moment after you stop typing, like the title. When students already have numbers in the work, a changed total waits until you leave the field or press Enter, and then asks first, showing each student's percent before and after; **Bekor qilish** (Cancel) puts the saved total back. Each student has one box, which takes a number once the total is set and shows "/ 25" and the percent after it. **Next** on the keypad saves and goes to the next student.
6. **+** adds another classwork or homework. When a kind has several works, they are chosen inside its tab: two to four side by side, each with its title and its own count, five or more from the list **Ish** (Work). On a phone the number box sits under the student's name. The **…** button holds **Oʻtkazilmadi** (Not held) for a work of the lesson plan, and **Delete the work** for a work added in the journal while no student has a number or "-" in it, with its total or not (from 2 December 2026). A work of the plan is never deleted in the journal; a work added in the journal is never marked not held.
7. **Mark the rest not graded** (**Qolganlarini baholanmagan deb belgilash**) at the bottom fills with "not graded" the empty classwork boxes of students present or late and the empty homework boxes of every student, and says how many it left as they were.
8. Saving is automatic. A box or field shows a small turning circle while it is being saved, a green tick once saved, and a red edge with a mark when it was not saved; tap it to send it again (the same sign in every field that saves itself, owner, 5 December 2026). One line under the tabs says **Hammasi saqlandi**, **Saqlanmoqda…** or **1 ta saqlanmadi · Qayta urinish**. Nothing on the page moves while it saves.
9. A lesson the person may only read shows the same tabs with the marks and numbers as text.
10. **Comments** (owner, 4 December 2026). At the end of each student's name line is a small grey comment button. Tap it to write a comment, as on a computer: in **Davomat** it opens the comment on the student's mark (**Davomat belgisiga izoh**; the mark must be entered first) and the general note for the lesson (**Dars uchun qayd**); in **Sinf ishi** or **Uy ishi** it opens the comment on the student's number in the work shown. Each comment is **Faqat xodimlar** (staff only) or **Ota-onalarga koʻrinadi** (visible to parents). A comment saves itself a moment after you stop typing, and at once when you leave the field; the choice of who sees it saves as soon as it is made; emptying the text clears the comment. A line under it says **Saqlanmoqda…**, **Saqlandi** or **Saqlanmadi · Qayta urinish uchun bosing** (owner, 5 December 2026: one way of saving everywhere, no **Saqlash** button). A student who has a comment (in **Davomat**: on the mark, or a note for the lesson) shows the button dark, as a speech bubble. An exempt student has no button; on a lesson the person may only read, only a comment already written shows, to read it.

**The teaching home on a phone.** Today's lessons are rows, as design D (4 December 2026): the soat over its time, the class or group, the subject and the room, a short state at the right with "›", and what is missing in a small line under the lesson; the lesson happening now has the light "today" colour. A tap on a row opens its journal at the lesson. The whole home on a phone is in `05-teaching-load-and-timetable.md`, The teacher's home page.

## Lesson status

<!-- Sources: spec 07 (Lesson status, Exemptions), edge/journal (Entering, rows 1 to 3 and 15; Locks), edge/00-definitions (Held lesson, Data on a lesson, Expected student, Lock moment); task 8.7, decisions 2, 7 and 8 -->

**What it is.** Every lesson that has been held shows one of four statuses: Nothing entered (**Hech narsa kiritilmagan**), In progress (**Jarayonda**), Complete (**Toʻldirilgan**) and Locked incomplete (**Toʻldirilmay yopilgan**). The status is worked out each time a page opens, from what is entered.

**Who can use it.** Everyone who may open a journal, the timetable or the teaching home sees the status there. Nobody sets it by hand.

**How it works.**

1. A lesson that was held with nothing entered yet is **Nothing entered**.
2. As soon as anything is entered (a mark, a number, a total, "not held", or a comment), the lesson is **In progress**.
3. It is **Complete** when every expected student has an attendance mark, and every work of the lesson has its total and a number, or "not graded": a classwork for each student marked present or late, a homework for every expected student whatever the mark.
4. When the edit period ends before the lesson is complete, it is **Locked incomplete**. It needs an unlock; while the unlock is open it stays Locked incomplete until the missing entries are made.
5. The status shows in the header of each lesson in the journal, beside the lesson on the teaching home and on the timetable. The teaching home sums up today: "3 of 5 lessons complete".

**Rules.**

- Future, cancelled and unresolved lessons have no status.
- Students marked absent (0) or "did not come to the lesson" (3) get no classwork number and no "-": the box shows the mark's word, and the platform refuses a number there. Their homework is open and waited for: a student may hand it in at a later lesson, and an empty homework box keeps the lesson in progress until it has a number or "-" (owner, 2 December 2026).
- Changing a student's mark to absent or "did not come to the lesson" when they have classwork numbers asks **Clear the classwork numbers?** with **Clear** or **Cancel**. Clear empties them (the history keeps the old values); Cancel keeps the old mark. Homework numbers are never touched. A classwork number entered on an absent student before 2 December 2026 stays, marked, until it is cleared.
- Exempt students are not waited for.
- A cell opened for a few days after a late move or a shortened exemption is optional: it never changes the status.
- A homework is a work of the lesson where it was given: the cell of a student who was exempt, or not yet in the class or group, at that lesson is closed, like every cell of that lesson.
- A lesson with no work is complete as soon as attendance is marked.
- Every work of the lesson counts: those of the plan, and those added by hand at a lesson with no plan item. A work marked "not held" does not count.

**What happens if…**

| Case | What happens |
| --- | --- |
| A mark is changed from absent to present after the numbers were typed | The student's empty cells are waited for again: the lesson can go back to In progress. |
| Numbers are typed before attendance | The lesson stays In progress until attendance is marked. |
| Every student of the lesson is exempt | The lesson is Complete: there is nothing to mark. |
| A total is set and nothing else | The lesson is In progress. |

## Codes in the journal

<!-- Sources: spec 09 (Codes), 07 (Layout); task 11.27 -->

In a subject whose codes the Super Admin switched on, a column header shows the work's code alone, with the full title on hover or a tap, and the lesson header shows the topic's code; lesson mode on a phone does the same. A work added in the journal, and the lesson's topic in the lesson's editor, take a code beside the title. Everything about codes is in [Lesson plans](07-lesson-plans.md#codes-for-topics-and-works).

## Numbers with decimals

<!-- Sources: spec 07 (Entering data, Keyboard; The total), edge/journal (Entering), edge/calculation (a score with decimals); spec changes of 25 November 2026 (decimal scores, decimal totals); task 11.25b -->

**What it is.** A classwork or homework number, and a work's total, may have up to two digits after a point: a teacher can give half points (7.5 out of 10 is 75%) or use a total of 7.5. A comma typed is read as the point (a phone set to Uzbek or Russian shows a comma on its keypad), on a phone and on a computer; the number is shown with a point. A number is kept exactly as typed and shown without trailing zeros (7.50 shows 7.5), on screen, in the cell's history, in the support view, in printed and exported journals and on the parents' pages and messages. Every percent and result is worked out exactly and rounded once, at the end, as before. Since 25 December 2026 a rating exam score follows the same rule, out of the exam's total ("The rating exam's total" below).

**Who can use it.** Whoever may type numbers and totals in the lesson.

**How it works.**

1. Type the number with a point or a comma: 7.5, 7,5, 8.25. "8." and "8," are read as 8.
2. A number with three or more digits after the point, with two separators, with letters, or above the total stays in its cell outlined in red with the reason, and is not saved until it is corrected.

**Edge cases.**

| Case | What happens |
| --- | --- |
| 7,5 is typed | Saved as 7.5 (task 11.38; until 2 December 2026 a comma was refused). |
| 7.555 is typed | Refused in the cell: "At most two digits after the point." If it still reaches the server, it is refused and the support view shows it as sent. |
| 6 out of a total of 7.5 | 80%. |
| The total is changed to 9 while a student has 9.5 | Refused, and that student is listed. |
| A rating exam score of 7.5 | Taken, as a work's number, when the exam's total is 7.5 or more. |

## Not graded

<!-- Sources: spec 07 (Lesson status), edge/journal (Saving and working together); task 8.7, decision 3; the owner, 20 November 2026 -->

**What it is.** A dash (**-**) typed in a classwork or homework cell means "not graded" (**Baholanmagan**): the student was not graded for that work. The cell counts in no average, like an empty cell, and the lesson no longer waits for it.

**Who can use it.** Whoever may type numbers in the lesson: the lesson's teacher or substitute inside the edit period or an unlock; the Academic Vice Principal and the Super Admin as a correction, with a reason.

**How it works.**

1. In the journal, click the cell and type **-**, then Enter or move on, as with a number.
2. In lesson mode on a phone, type **-** in the box where the keypad has it, or press **Mark the rest not graded** at the bottom of the work's tab for every empty box of a present or late student.
3. To undo, type a number or clear the cell.

**Rules.**

- A "not graded" cell shows a dash. Every change is kept in the cell's history.
- The dashes a keyboard may give in its place (–, —, −) count as a dash too.
- The **Baholanmagan** button of the grid that filled every empty cell at once is gone (owner, 20 November 2026); on a phone, **Mark the rest not graded** does it for one work (owner, 2 December 2026).
- The attendance marks and the dash are listed right above the grid, in full screen too.

## Reminders

<!-- Sources: spec 07 (Reminders); task 8.7, decisions 9 to 13 -->

**What it is.** A panel that lists what a teacher still has to do: lessons with no attendance, works whose numbers are missing, lessons with no topic (graded subjects only), rating exam scores missing in the last two weeks of a quarter, and lessons about to lock.

**Who can use it.** The teacher sees their own reminders on the teaching home, for the branch in use, except "no topic", which only the journal shows (25 December 2026). The journal shows the reminders of that journal, folded under **Reminders**, to the readers of the whole journal and to a teacher of some of its lessons.

**How it works.**

1. Each line names what is missing and the lesson (date, class or group, subject), with **Open** to go to the journal at that date.
2. A lesson counts for the substitute on a day of a substitution, and for the acting teacher of a vacancy. A lesson of a vacancy with no acting teacher counts for nobody.

**Rules.**

- "About to lock" means an incomplete lesson that locks within the next 48 hours.
- Rating exam scores are reminded in the last 14 days of the quarter, its last day included. A score that is "pending" (exempt on the exam day) is the Academic Vice Principal's to decide and is not reminded.
- "No topic" means the plan row of the lesson has no item or an empty topic.
- Reminders cover every lesson of the year held so far, also of a quarter that has ended: a lesson of the last week of a quarter locks in the next one.
- Optional cells and exempt students are never reminded.

## Journal discipline

<!-- Sources: spec 07 (Lesson status), 08 (Journal discipline), edge/journal (the Head Tutor sees the Tutors' journal discipline); task 8.7, decisions 1, 6 and 14 with review correction 1; task 11.57 (owner, 7 December 2026) -->

**What it is.** Which teachers fill their journals, how much, and what is missing. Each teacher's **share filled** is the lessons complete out of the lessons held, up to yesterday, as a whole percent. Behind it are the counts of each teacher over a date range: lessons held, not started, in progress, complete and locked incomplete, lessons with attendance not marked, lessons with no topic, works with scores missing, unplanned works, and entries made after the edit period.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Super Admin, Principal, Academic Vice Principal | See every teacher | Own branch |
| Head Teacher | See the lessons of own subjects | Own branch |
| Senior Head Teacher | See the lessons of own subjects | Every branch |
| Head Tutor | See the lessons of the Tutor subjects (Ma'naviyat soati and the Homework slot), read only | Own branch |

**How it works.** Journal → **Journal discipline** (**Jurnal intizomi**). The page opens on the 7 days before today; **Oxirgi 7 kun**, **Oxirgi 30 kun** or the two dates choose another range, and **Filtrlar** a department.

1. Above the table: the share filled of all the lessons you read (the branch, or your subjects), the number of teachers under 70% with those at 70% to 89% and at 90% or over, the lessons not complete by status, and, when the range reaches today, today's lessons complete so far.
2. **Roʻyxat** (List): one row per teacher, the lowest share first, with the place, the department, the share with a bar (green at 90% and over, amber 70% to 89%, red under 70%; the percent is always written), the lessons complete out of held, what is missing (**Davomat**, **Mavzu**, **Ballar**, only the counts above zero) and the late entries. Each number opens the lessons behind it. **Barcha ustunlar** adds every count. A column header turns the order round.
3. **Kunlar** (Days): one week, moved with the arrows. Each school day is a square per teacher with the lessons complete out of held that day: green all, amber some, red none; empty when the teacher had no lesson. Today's square is white and not counted. A square opens that day's lessons.
4. A teacher's name opens the Journals page with that teacher's journals of the year.

**Rules.**

- At most 92 days, inside one academic year.
- A lesson counts from the day after it was held, whatever the edit period, so nobody is marked down on the day of the lesson. Lessons held today are shown apart and are in no other figure.
- The share is worked out by the calculation module, rounded once; a branch's share counts its lessons, never a mean of teachers' percents. The Excel file has the share beside every count.
- A teacher's department is the department of most of their lessons in the range.
- The department filter takes the lessons of that department's subjects.
- "Entries made after the edit period" counts the entries a teacher made under their own unlock. A correction by the Academic Vice Principal, an entry in an optional cell and an entry of an assigned orphan lesson do not count against anyone.

## Orphan lessons

<!-- Sources: edge/journal (Locks: "A teacher leaves the school with incomplete lessons"); task 8.7, decisions 4 and 15 -->

**What it is.** The incomplete lessons of teachers who left the school. The Academic Vice Principal assigns another teacher to complete each one, with a reason.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Academic Vice Principal, Super Admin | See the list, assign a teacher, withdraw an assignment | Own branch |
| Principal | See the list | Own branch |

**How it works.**

1. Journal → **Orphan lessons** (**Oʻqituvchisiz darslar**). Open a lesson.
2. Choose the teacher, the number of days (1 to 7) and the reason, and press **Save**.
3. The assigned teacher enters that lesson as its own teacher would, until 00:00 of the day after the last day. After the edit period the entries are marked "entered after the edit period".
4. **Withdraw** ends the assignment at once.

**Rules.**

- A lesson is listed while it is held, not complete, and counts for a teacher who left the school.
- Only a person working in the branch today can be assigned.
- A new assignment of the same lesson replaces the open one.
- The assigned teacher gets no other right: only that lesson, only until the end of the assignment.

## Class attendance

<!-- Sources: the proposed 07 text, Class attendance, and 08 text, the Tutor row (build plan, task 11.50; the owner, 5 December 2026: "a separate new page for class teachers and tutors ... rows are students columns are lessons"); edge/journal (Attendance figures; "A Tutor records why a student was absent"); edge/00-definitions (Held lesson); the design canvas "Tutor pages: class attendance and home", frame A; task 11.50, decisions 1 to 12; task 11.52, the week (the owner, 6 December 2026) -->

**What it is.** One class's attendance on one day, or in one week: the students in rows, the lessons of the day in columns by period (**soat**), each cell the mark as the journal shows it. A 0 or 3 opens a card with the student's day and the day's reason.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Tutor, Class teacher | See the day; write the reason | Own classes (an acting Tutor's class while acting) |
| Academic Vice Principal, Super Admin | See the day; write the reason | Every class of the branch |
| Head Tutor, Principal | See the day and the reason | Every class of the branch |

**How it works.**

1. Menu → **Class attendance** (**Sinf davomati**). It opens on today and the first class you may open.
2. **Class** (**Sinf**) chooses the class; the arrows show the day before and after, and **Today** (**Bugun**) goes back to today.
3. Each row ends with the **Day** (**Kun**): the lessons attended of the lessons marked, and the day's **Reason** (**Sabab**), or **No reason** (**Sabab yoʻq**) in orange when the student has a 0 or 3 and none is written.
4. The last row gives each lesson's attended of marked; **Not entered** (**Kiritilmagan**) means the lesson was held and nobody has marked attendance yet.
5. Press a 0 or 3: a card opens beside it with the student's lessons of the day, the line "The reason covers periods 2, 3" and the reason. Choose the reason and write a note, then **Save**. Escape, the close button or a click outside closes the card. On a phone the card opens from the bottom.
6. **Week** (**Hafta**) at the right shows the whole week: each school day is a column with one small square per lesson, and each row ends with the week's lessons attended of the lessons marked. The arrows then move a week at a time, and **This week** (**Shu hafta**) goes back to the current week. Press a day's name to open that day; press a 0 or 3 to open the card of its day. **Day** (**Kun**) goes back to one day.

**Rules.**

- Lessons of one period in parallel (the groups of a subject, the halves of physical education) share one column; each student's cell is their own group's lesson, with the group's name beside it. A student in none of them has an empty cell.
- 1 present, 2 late, 0 absent, 3 at school but not at the lesson, 4 and 5 exempt, "–" not entered; a lesson that has not started shows nothing. Cancelled lessons are not shown.
- An exempt lesson is left out of the day's figure. A lesson with no teacher recorded is shown but counts for nothing.
- The reason is the one reason of the student's day: the same record as on the **Reasons** tab, with the same rights. A date in a closed quarter cannot be changed.
- While it shows today, the page reads again when you come back to its window, and when you use it, at most once a minute, so an exemption given during the day shows.
- Any day of your own class can be opened, also one from before you became its Tutor.
- A period with no number in the bell schedule is named by its start time.
- The week's days are the days your branch works (a setting of the branch); another day, such as a working Saturday, is shown only when the class has a lesson on it. The week shows the marks only; the reasons are in each day's card.
- A long name is cut with "…" and shown whole when you point at it; a group's name is shown without the class's name.
- Every figure comes from the same calculation as the journal.

### The Sabablar tab: absences and their reasons

<!-- Sources: edge/journal ("A Tutor records why a student was absent"; "Mark 0 ... is typed for a student who was present earlier that day"), 07 (Class attendance: Sabablar); task 6.3, decisions 6 to 9 and 13; task 11.49 (owner, 4 December 2026: "I should be able to see the absences by all classes"); task 11.52 (owner, 6 December 2026: the Student absences page moved here) -->

**What it is.** The one list of the students who were absent (0) or at school but missed a lesson (3), day by day, with the lessons missed and the reason recorded. Until 6 December 2026 it was the page **Student absences** under Journal; its old address opens this tab.

**Who can use it.** The readers of Class attendance (above). The Tutor, the Class teacher, the Academic Vice Principal and the Super Admin write reasons and attach a file; the Head Tutor and the Principal read them.

**How it works.**

1. Class attendance → **Reasons** (**Sabablar**). It opens on the days with **No reason yet** (**Sababi yozilmagan**), oldest first, of all your classes in the current quarter; **All** (**Hammasi**) at the right shows the days with a reason too.
2. **Quarter** (**Chorak**) chooses another quarter. Behind **Filters** (**Filtrlar**), **Classes** (**Sinflar**) keeps one class; under all classes each row shows its class under the name.
3. **Write the reason** (**Sabab yozish**) opens the same card as a 0 or 3 of the attendance table. **Open** (**Ochish**) opens it to read a day with a reason, or one you may not change.
4. Press a student's name to open the day's record at the side: there a file (a doctor's note, for example) is attached to the reason, and a reason is cleared.

**Rules.**

- A day belongs to the class the student was in on that date: a student who moved shows each day under its own class.
- A reason can be written until its quarter closes; a date in a closed quarter cannot be changed.
- The reason never changes a mark or a figure. Teachers see only its category, in the journal.
- The categories are Illness, Family, Permitted by the school, Unexcused, Unknown and Other. A few words of explanation are required whatever the category (owner, 10 December 2026); a reason saved earlier without them keeps them empty until it is next changed.
- A long list shows 100 rows a page, as every list does.

### On the home page: absences without a reason

The Tutor's and the Class teacher's home shows, under today's list, **Absences without a reason** (**Sababi yozilmagan yoʻqliklar**): the earlier days of the open quarter on which a student of your classes was absent or skipped a lesson and no reason is written yet, oldest first, five of them, each with **Write the reason**. **See them all** (**Hammasini koʻrish**) opens the Reasons tab. The section shows only when there is one; today's absences are in the list above it.

## Comments for the tutor

<!-- Sources: spec 07 (Entering data: Comments), spec 08 (Home pages: the Tutor row), spec 04 (Comments tab and the Student comments page), spec 02 (Tutor); docs/spec-changes.md, 10 December 2026; task 11.59 -->

**What it is.** A third kind of journal comment, beside **Staff only** and **Visible to parents**: **For the tutor** (**Tyutor uchun**). A subject teacher uses it to warn the student's Tutor or Class teacher about something they should act on. Each such comment stays open until the Tutor marks it resolved with a short note of what was done.

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Whoever may comment in the journal (the teacher of the lesson, a substitute) | Write a comment for the tutor, change it or clear it |
| Tutor, Class teacher | See the open comments on the students of their own class on the home page, and resolve them |
| Head Tutor, Academic Vice Principal, Principal, Super Admin | Read them, open or resolved, on **People → Student comments** and the student's **Comments** tab; they do not resolve them |

**How to do it.**

1. In the journal, open a student's comment (on a mark, a score or the note for the lesson), write the text and choose **For the tutor** under **Who sees it**.
2. The Tutor's home shows **Comments for the tutor** (**Tyutor uchun izohlar**): each open comment with the student, the subject, the lesson's date, the teacher and the text, oldest first.
3. The Tutor presses **Resolve** (**Hal qilish**), writes what was done (required, at most 500 characters) and presses **Resolve** again. The comment leaves the list.

**Rules.**

- A comment for the tutor is staff only: parents never see it, in the portal or in the digest.
- The Tutor or Class teacher of the class the student is in today resolves it, an acting Tutor too while acting. A resolution cannot be taken back.
- Everyone who reads the comment, the teacher who wrote it included, sees who resolved it, when, and the note.
- If the teacher changes the text or the choice afterwards, the comment is open again for the Tutor. A cleared comment is no longer listed.
- Resolving is possible at any time, also after the lesson's edit period or when the quarter is closed: it changes nothing in the journal.
- On **Student comments**, the column **Open for the tutor** counts each student's open ones. Every resolution is in the audit log.

## Not in this group

<!-- Sources: spec 07 (Entering data: Not in this group), 05 (Roster reports); task 11.56 (owner, 7 December 2026) -->

**What it is.** A way to tell the school that a student in your journal list is not in your group or class: for example a student who moved to another group but is still listed in yours. The report goes to the Academic Vice Principal and the Head Teachers of the subject, the Senior Head Teacher included (Classes and groups → **Roʻyxat xabarlari**). It changes nothing in the journal: the student stays in the list and is marked as usual until someone moves them.

**Who can use it.** Whoever may enter the lesson as its teacher: its teacher, a substitute, the acting teacher, the Tutor or Class teacher in their own Ma'naviyat soati, and a teacher given the lesson to complete after its teacher left. The Academic Vice Principal and the Super Admin send it only from a lesson they teach themselves, not from one they correct. It can be sent also after the edit period.

**How it works.**

1. In lesson mode, or in the name column of the grid, press **⋮** beside the student's comment button.
2. Choose **Bu guruhda emas** (Not in this group), or **Bu sinfda emas** (Not in this class) in a class journal.
3. Write a message if you want (at most 500 characters), then **Yuborish** (Send). **Bekor qilish** closes the window; what you typed is kept until you close the tab.
4. The row then shows **Xabar berilgan** (Reported) under the name, and the item is switched off until the report is handled.

**Rules.**

- In the grid the report is sent from the latest lesson of the quarter that you may report from and in which the student was in the list; a student with no such lesson has no ⋮.
- A student who left or moved (folded at the bottom) and an exempt student in lesson mode have no ⋮.
- One open report per student and journal. A second one is refused with "This student is reported already".

## Editing a lesson

<!-- Sources: spec 09 (In the journal), spec 07 (Entering data); the owner, 20 November 2026 ("make lesson editing inside the journal very simple") -->

**What it is.** One window holds everything about a lesson: its topic, its classworks and its homeworks with their totals (until 5 December 2026 also the plan's objectives and materials). It replaces the lesson card's **Bu dars rejasini oʻzgartirish** button, the **Dars ishlari** window, the window of a single work, and the **Oʻtkazilmadi**, **Tekshirilmadi**, **Keyingi darsda tekshirish**, **Mavzu oʻtilmadi** and **Berilmadi** buttons.

**How to open it.**

- The **Lesson card** (**Dars kartasi**) button under the attendance column (**Dav**) of a lesson.
- The **…** of a classwork or homework header: the window opens with that work's total ready to type.
- In lesson mode on a phone there is no window: the topic and the works are edited on the page (see "The journal on a phone").

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| The lesson's teacher, or the substitute on the day | Change everything listed below while the lesson can be entered: from its start, inside its edit period (or an open unlock) |
| Academic Vice Principal, Super Admin | The same as a correction, with a reason |
| Everyone else who reads the journal | Sees the window read only |

**What the teacher can do.**

- Every text here, and every total, saves itself a moment after you stop typing, and at once when you leave the field or press Enter; there is no **Save**, **Add** or **Rename** button (owner, 5 December 2026). Inside each field a small turning circle shows while it is being saved and a green tick once it is saved; a red mark means it was not saved (tap the field to send it again).
- **Topic**: type it. It is written into the lesson's row of the plan (the plan and its row are made if there is none).
- **Classwork**: **+ Add classwork**, type a title (at most 100 characters): the work is added as you stop typing. Type its total in **Soni**: it saves itself as you stop typing; no total is offered, the teacher types it. A total changed while students already have numbers waits until you leave the field, then asks first. A total is from 1 to 1000 and may have up to two digits after a point (7.5); the **.** button beside the field types a point. To rename, change the title in its field. The bin deletes a work added in the journal while no student has a number or "-" in it; a work of the plan has **Not held** in its place.
- **Homework** (**Uyga vazifa**): **+ Add homework**, type a title (at most 100 characters): it is added as you stop typing. It is a column of this lesson and is graded here, like a classwork: type its total in **Soni**, then the numbers. To rename, change the title in its field. The bin deletes a work added in the journal while no student has a number or "-" in it; a work of the plan has **Not held** in its place.
- As many works as needed, up to 10 of each kind per lesson.

**Deleting a work.**

- A work with no total and no numbers is deleted at once, from the plan too.
- A work with a total or numbers asks first and says how many numbers it holds. It then leaves the journal and every average; its numbers stay in the history (records with data are archived, never deleted).

**Rules.**

- A homework is graded at the lesson where it was given (owner, 25 November 2026). No other lesson has a column for it: homework handed in on Friday for Monday's lesson is typed in Monday's column, while Monday's lesson can still be edited (inside its edit period, or under an unlock of that lesson). Homework given at the last lesson of a quarter counts in that quarter.
- Homework numbers saved before 25 November 2026 at a later lesson (the next lesson, the one after a cancelled lesson, or the one it was moved to) were moved once to the lesson where the homework was given, with their totals, "not held", numbers and comments. Each cell's history shows the move as **Homework move of 25 November 2026**, with no author. A number of a student who was exempt, or not yet in the group, at the lesson where the homework was given did not move: it left the averages and stays in the cell's history.
- The header of each lesson shows its number among the quarter's lessons that are not cancelled and its topic, shortened; the whole topic shows on hover.
- A future lesson is read only here; plan ahead on the plan page.
- Every change is in the audit log and in the plan's history (who, when, the old and the new text).

## Exporting a journal

<!-- Sources: spec 07 (last paragraph), edge/journal ("A results table is exported in week 6"), edge/system-behaviour ("A whole branch's journals are exported to PDF during lessons"); task 8.9, decisions 1, 3 to 6, 9 and 10 -->

**What it is.** A journal can be printed or saved as a PDF or an Excel file, for the month on screen or the whole quarter. The Principal, the Academic Vice Principal and the Super Admin can also export all the journals of the branch at once.

**How it works.**

1. Open a journal. Choose the month in the selector, or leave it on the quarter.
2. Press **Print**, **PDF** or **Excel** (**Chop etish**, **PDF**, **Excel**). The file holds what the journal shows you, nothing more.
3. For the whole branch: on the Journals page open **Export of the branch** (**Filial eksporti**), choose the format, the quarter and a month or the whole quarter, and press **Ask for the export**. The file is made in the background; press **Refresh** after a few minutes, then **Download**.

**Rules.**

- Every file says "Provisional" with the date and time it was read. ("Final" comes with the closing of quarters.)
- A Tutor's file has the rows of their own class only; the Vice Principal for Spiritual and Moral Education and the Head Tutor get attendance only.
- An exempt student's cell shows 4 or 5. The reason, the category and the document of the exemption are never in a file. Comments and reasons of absence are not in the file either.
- Excel cells hold real numbers and dates: the number typed and its percent are two columns. A number with decimals is a number cell too (7.5).
- A teacher who only substituted a lesson, or completes an orphan lesson, cannot export that journal.
- One export of the branch at a time per person. Its link works for 24 hours after the file is ready, and the server checks again at the download that the person still may export the branch.
- Every export and every download is written to the audit log.

**What happens if…**

| Case | What happens |
| --- | --- |
| The link is opened 25 hours after the file was made | It is refused: "The link of this export worked for 24 hours and has expired. Ask for a new export." |
| The person lost the role between the request and the download | The download is refused. |
| The export was not finished within 20 minutes | It is shown as failed, and a new one can be asked for. |

## The support view

<!-- Sources: edge/journal ("My grade disappeared"); task 8.9, decisions 2, 7, 13 to 15 -->

**What it is.** When a parent or a teacher says "my grade disappeared", the Academic Vice Principal (or the Super Admin) opens one page for one student, one journal and one date that lists everything that happened to those cells, in time order, and how the result was calculated.

**How it works.**

1. From a cell's history choose **Support view** (**Yordam koʻrinishi**), or open it from the Journals page and choose the journal, the date and the student.
2. The page shows the lessons of that date with the mark and numbers as the journal shows them, the values stored, and what hid a value (an exemption).
3. Below, every line in order: each save (who, how: entry, late entry with the approver, correction with its reason, exemption, transfer, leaving, cancellation, "not held", offline entry, undo), each refused save with the value sent and the reason, each clear by an exemption and its give-back, each value voided by a move or a leaving and its give-back, and the work and rating exam lines.

**Rules.**

- For the Academic Vice Principal and the Super Admin only. Each opening is written to the audit log.
- A student who has since left for another branch is still found.
- The figures are the journal's own; the page calculates nothing.

## Comments-only journals

<!-- Sources: spec 05 (Subject), spec 07 (Comments-only journals), edge/journal (Comments-only journals), spec 09 (What a plan contains), edge/academic-year (publishing without weights), spec 10 (Past marks); docs/spec-changes.md, 12 December 2026; task 11.61 -->

**What it is.** A third journal type of a subject, beside **Graded** and **Attendance only**: **Comments only** (**Faqat izohlar**, **Только комментарии**). Its journal has one column per lesson, and each cell holds the teacher's note to the student for that lesson (staff only, visible to parents or for the tutor). There is no attendance, no classwork or homework, no rating exam, no averages, no result and no grade.

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Super Admin, Academic Vice Principal | Make a subject comments only (Setup → Subjects, the journal type), or change it back; keep the entries already there |
| Super Admin | Delete the entries already there, with a reason |
| Teacher, substitute | Write the notes of their lessons, within the edit period, as any comment |

**How to do it.**

1. Open the subject, press **Edit**, choose **Comments only** and the quarter the change takes effect from, and save.
2. When the quarters the change reaches already hold attendance marks, works, scores or rating exam entries, in any branch, a window lists them by quarter and kind. Choose **Keep** (**Saqlash**) or, as the Super Admin, **Delete** (**Oʻchirish**) with a reason.

**Rules.**

- **Keep** stores the entries unchanged. While the subject is comments only they are shown nowhere and counted nowhere; changing the subject back brings them back as they were, and the support view names the switch that hides them.
- **Delete** removes them in every branch, with the comments written on those marks and scores. The notes to a student for a lesson stay either way, and so do lesson plans. A Delete is in the audit log of the school and of each branch that lost entries.
- A closed quarter is never reached by the change.
- The lessons of a comments-only subject stay in the timetable. They have no lesson status: they are not on the teacher's home counts, in reminders, in lessons about to lock or in Journal discipline. They are not columns of Class attendance and count in no attendance figure, report or daily percent.
- A comments-only subject is in no results table, rating, year result or early warning, needs no lesson plan and no weights at publishing, and takes no row of the past marks import. Parents see its notes marked visible to parents in the digest and on the portal's Grades page, and no grade.
- Changing back from comments only is always allowed. Every other change of the journal type in a started quarter is refused while scores exist, as before.
- An exported journal of a comments-only quarter is the list of students: comments are in no exported journal.

**What happens if…**

- *…someone types a mark in such a lesson through an old page?* It is refused: "This journal holds comments only".
- *…entries are typed while the window is open?* Saving asks again with the new numbers.

## The rating exam's total

<!-- Sources: 07 (Entering data, Rating exam; The total), edge/calculation ("The rating exam"; "The total of a rating exam is changed after scores were entered, or one exam is shared by several classes"), edge/journal (typing a number), the owner's spec change of 25 December 2026 -->

**What it is.** The rating exam has a total, as a classwork or a homework has. Scores are typed out of it, and the exam counts in the quarter result as its percent: 42 out of 50 counts as 84. Every exam is out of 100 until its total is changed.

**Who can use it.**

| Role | What the role may do | Where |
| --- | --- | --- |
| Teacher, Tutor, Class teacher | Change the total of the exam of a journal they teach, until the exam's lock | Own journals |
| Academic Vice Principal | Change the total of any exam, also after the lock | Own branch |
| Head Teacher | As the Academic Vice Principal, for the journals of own subjects (since 26 December 2026) | Own subjects, own branch |
| Senior Head Teacher | As the Head Teacher | Own subjects, every branch |
| Super Admin | As the Academic Vice Principal | Every branch |

**How it works.**

1. In the journal, the rating exam's column shows the exam date and the total under its title, for example "26 Oct · of 50".
2. Press the button beside the column's title (**Rating exam**). The exam window opens.
3. Type the total in **Total** (and the date, if it changes) and press **Save**. One Save keeps both.
4. When students already have scores, a question lists each student with the score and the percent before and after. Press **Change total** to save it.

**Rules.**

- A total is from 1 to 1000, with at most two digits after the point (30, 12.5).
- A score is from 0 up to the total, with at most two digits after the point (7.5 out of 12.5). A comma is read as the point.
- "Did not sit" still counts as 0. "Exempt" and "not held" are unchanged.
- The total is changed as the exam date is: by the journal's teacher until the exam's lock, by the Academic Vice Principal, or the subject's Head Teacher or Senior Head Teacher, at any time. It is not changed in a closed quarter; in a reopened quarter only by the Academic Vice Principal.
- The subject's Head Teacher and Senior Head Teacher also correct a score or "did not sit" after the exam date, with a reason, as the Academic Vice Principal does; the teacher is told. "Exempt" and "not held" stay the Academic Vice Principal's. On a journal they teach themselves they are its teacher: after the lock, an unlock as any teacher.
- The exam window has no "Not held" button for now (the owner, 26 December 2026): an exam already marked "not held" is put back only through the API.
- When one exam is shared by several classes, each journal has its own total, set in that journal.
- Every change of the total is in the exam's history and the audit log.
- Every exam that existed before 25 December 2026 has the total 100, so no score or result changed.

**What happens if…**

| Case | What happens |
| --- | --- |
| A score above the total is typed | The cell refuses it and names the total; nothing is sent. |
| The total is lowered below a score already typed | The change is refused, and the students whose scores are above the new total are listed. Change those scores first. |
| The total is changed after scores were typed | The question shows the percents before and after; the scores stay as typed and their percents change. |
| The total is typed with three digits after the point | The window says that at most two digits after the point are allowed. |

**What the person sees.**

- In the student's results and in the parents' portal the exam shows as "Rating exam: 42 / 50". Reports and exports show the exam's percent, as before.
