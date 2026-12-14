# Spec change proposal: student cards with a QR code

**Status:** approved by the owner in chat, 14 December 2026, with two changes (the UID and the branch on the card page; the zip download), together with the new permission area and the page without sign-in (stop-list item 5), and applied (`docs/spec-changes.md`, 14 December 2026). Task 11.64 of the build plan.

The owner asked in chat on 14 December 2026 for student badge cards: each student has a card (for example black or yellow) with the name and a QR code; "anyone should be able to scan the QR code, and they should be able to see some information about the student": the name, the photo, the grade, the class (9 Oxford) and the subjects the student is exempt from. Each student gets a unique link that is long and cannot be guessed. From the platform, several students are selected and links are made for them with one button, each student's link separate; the QR codes can be downloaded as images. Only the students whose links were made are shown.

The owner's answers to Claude's questions:

- **Who sees:** anyone who scans, with no sign-in, every detail named (not limited to signed-in staff).
- **Which exemptions:** those in force today, each with its end; no reason, no document.
- **Who makes links and downloads codes:** the Super Admin and the Academic Vice Principal.
- **A student who already has a link** keeps it when links are made again; a separate "Replace link" makes a new one and switches the old one off (a lost card).

This is the platform's first page that shows a student's personal data without sign-in. That is a **Look first** kind ("personal data readable" outside the platform's sign-in) and widens the list of routes without sign-in in `02`; both are the owner's own choice here.

---

## 1. `04-people.md`, a new section after Movements

> ## Student cards
>
> A student can have a card link (owner, 14 December 2026): a web address with a random key of 22 letters and digits that cannot be guessed, printed as a QR code on the student's card. One link per student; links of different students are separate.
>
> - **The card page.** Opening the link needs no sign-in. It shows the school's name and logo, the student's photo (initials when there is none), name and surname, UID, branch, grade and class (for example 9 Oxford), and the subjects the student is exempt from today: each subject (or "All subjects"), with "until" and the last date of a temporary exemption, "until the end of the year" for a full one, or "today, lessons 3 and 4" for one of chosen lesson slots. It shows no reason, document, relative, contact or any other field, and it says when it was read. It follows the record: a change of class, photo or exemption shows at the next opening. It is in the reader's browser language among Uzbek, Russian and English, with a switch. Search engines are told not to list it, and it is never kept in a cache.
> - **A link that no longer works** (switched off, replaced, or the student inactive or graduated) shows only "This card is not valid", the same answer as a key that never existed, so it tells nothing of a student.
> - **Making links.** The Super Admin and the Academic Vice Principal tick students in the student list and choose "Card links": each ticked student without a link gets one, and a student who has one keeps it. The profile's Overview shows the student's link and QR code. "Replace link" makes a new link and switches the old one off at once (a lost card); "Switch off" ends it with no new one.
> - **Downloads.** For the ticked students: the QR codes as images, one PNG file per student named by class, surname and name, in one zip file; and an Excel list of class, name, surname, UID and link. Students with no link are left out and counted. Every download is logged as an export.
> - **Opened.** Each link shows when it was last opened and how many times; the person opening it is not recorded.
> - Every link made, replaced or switched off is audited.

## 2. `02-roles-and-access.md`

**Accounts and sign-in, the list of routes without sign-in.**

- Now: "… and the mini app's claim of a family account, which checks Telegram's signature and a one-time key the bot gave that chat. Each is declared public in code, …"
- New: "… and the mini app's claim of a family account, which checks Telegram's signature and a one-time key the bot gave that chat; and the student card page, which shows only what `04`, Student cards, names, for a key that cannot be guessed (owner, 14 December 2026). Each is declared public in code, …"

**The Academic Vice Principal row**, add at the end: "Makes, replaces and switches off the card links of the branch's students and downloads their QR codes (`04`, Student cards)." The Super Admin row already covers it ("Everything every other role can do").

## 3. `edge-cases/people-roles-accounts.md`, new row

> | A student's card is lost, or a photo of it is posted online. | The card page shows the name, photo, UID, branch, grade, class and exemptions of today to anyone holding the link (owner, 14 December 2026: no sign-in). The Academic Vice Principal replaces the link, which switches the old one off at once, and a new card is printed. The page shows nothing else of the student, and an old or unknown key shows "This card is not valid". |

## 4. `edge-cases/students-classes-groups.md`, new row

> | A student with a card link leaves, graduates, or comes back. | The link stops working the day the student becomes inactive or graduated, and shows "This card is not valid". A student restored to active gets the same link back unless it was replaced or switched off. |

---

## Decided without the owner

- **The key:** 22 random characters of letters and digits (about 130 bits), from a secure random source; a link looks like `https://<the platform's address>/card/<key>`. Stored so that the QR codes can be downloaded again later.
- **Shown:** the owner's list, with the UID and the branch, which the owner added on reading the proposal.
- **Exemptions in force today**, as the journal decides them, with their end. A cancelled or voided exemption disappears at once.
- **"Not valid" for every link that does not work**, so a guess cannot tell a switched-off card from one that never existed. Repeated failed openings from one address are slowed down, as sign-in attempts are.
- **Downloads:** a zip of PNG files (the owner chose the zip over a PDF sheet). Making a zip needs a small library (a **new dependency, Look first**: `fflate`, MIT licence, maintained, no known audit finding; the reviewer checks all three).
- **Opened count and last time** kept per link, with no address or device, so the school can notice a card opened far more than expected.
- **Where:** a bulk action of the student list and a part of the profile's Overview, for the Super Admin and the Academic Vice Principal only; no other role sees the links.
- **Stop-list items:** item 5 (a new permission area for the links, and a new route without sign-in): approved by the owner in chat on 14 December 2026; item 3: the migration adds a table and changes no row; item 4: `packages/calc` is not touched.

## Task

> **11.64 Student cards: a link and a QR code per student** (owner, 14 December 2026, in chat)
>
> - Read: `04` (Student cards), `02` (Accounts and sign-in: routes without sign-in; Academic Vice Principal), `07` (Exemptions), `edge/people-roles-accounts` (the lost card row; exports), `edge/students-classes-groups` (the card row), `edge/developer-rules`, `docs/spec-changes.md` (14 December 2026); `public-routes.test.ts` (`PUBLIC_ROUTES`), `permissions.ts`, the exemptions reader of the journal, the student photos (0035), the student list's bulk actions, `qrcode.react` (already used for the second step).
> - Build: the migration (`student_card_links`: branch, student, key unique, made and switched off with who and when, replaced by, last opened and count; the branch filter; one live link per student); the area `student_cards` (Super Admin, Academic Vice Principal); the routes to make links for ticked students, replace, switch off, read a student's link, and download the zip and the Excel list (each download logged as an export); the public card route (declared public, added to `PUBLIC_ROUTES` with its reason; one answer for every key that does not work; slowed after repeated misses; `noindex` and `no-store`; the photo served only through the card's key); the card page in three languages; the bulk action and the profile part; handbook.
> - Done when: route tests for every role (the two allowed, every other refused; another branch's and an unknown student 404 with nothing written); the card route answering exactly the named fields, the same "not valid" answer for an unknown, switched-off, replaced, inactive and graduated key, an exemption of today shown with its end and one of tomorrow not shown, a temporary, full, all-subjects and lesson-slot exemption; a replaced link working at once and the old one not; making links twice keeping the first; the downloads' contents and their export log; the key's length and alphabet; database tests of the table, the filter and the one live link; page tests; a browser test of the card page at 375 px and of the bulk action at 1440 × 900.
> - Stop list item 5 (a new area and a route without sign-in): approved by the owner in chat on 14 December 2026. Item 3: the migration adds a table and changes no row. Item 4: `packages/calc` is not touched. A new dependency (`fflate`) is a Look first decision for the reviewer.
