# People

Staff, vacancies and working hours, students, relatives and parents, Head Teachers, search, exports and the personal data report. This page starts with relatives; the other parts are added as the handbook grows.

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
