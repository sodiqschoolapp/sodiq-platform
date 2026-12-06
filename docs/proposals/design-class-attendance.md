# Design: Class attendance page and the Tutor's home (task 11.50)

The owner chose this design on 5 December 2026, in chat, from the canvas "Tutor pages: class attendance and home" (https://claude.ai/artifact/TCPjKVAmJjygcZrCwe8Ryo, page "Class attendance page"). The owner asked for the page to be built **exactly as designed**. The canvas's other frames (layouts B and C, the page "Home, first round") were not chosen and are not built.

The chosen frames' source is in `design-class-attendance/`. Each file is one frame of the canvas, written in the canvas's template format: plain HTML with inline styles, data in the `renderVals()` script at the end, `{{…}}` holes and `<sc-for>`/`<sc-if>` loops. The files do not run on their own; read them for exact sizes, colours, words and order. The demo data (6 Oxford, Monday 7 December, 13:30, invented names) is only for the drawing.

| File | Frame on the canvas | What it shows |
| --- | --- | --- |
| `a-tutor.dc.html` | A · Mark grid · tutor clicks a 0 or 3 | The page as a Tutor sees it, the card open for editing |
| `a-head-tutor.dc.html` | A · Same page opened by the Head Tutor | The same page for a reader of every class; the card read-only, opened upwards |
| `tutor-home.dc.html` | Home · absent and skipped today | The Tutor's home page |

The rules are in `docs/spec/07-journal.md` (Class attendance) and `docs/spec/08-results-rating-analytics.md` (Home pages by role, the Tutor row). This file describes the look, part by part. Where it and the frames differ, the frames win; where both are silent, `docs/design-system.md` decides. The frames' words are Uzbek: Russian and English are written in the same tone.

## Not built from the frames

- The **"Yuklab olish"** (download) button at the top right: the spec gives this page no export. Leave it out.
- The **Kun / Hafta** switch at the right of the toolbar: the week view (layout C) was not chosen. Leave it out.
- The frame's own lessons panel on the home page ("Bugungi darslar") stands for the existing `TeachingHome`, which stays as it is.

## The page

- **Menu.** A new item **Sinf davomati** (ru «Посещаемость класса», en "Class attendance") after Jurnal, with the icon `fact_check`, for the roles of `07`, Class attendance. Add the icon to "Menu icons" in `docs/design-system.md`.
- **Header.** Page title "Sinf davomati"; on the same line, muted, "6 Oxford · 18 oʻquvchi", and for a reader who is not its Tutor " · tyutor: <name>". Under it, the related pages as `PageLink`s: "Oʻquvchilar yoʻqliklari va sabablari" (the Student absences page of the class) and "<class> dars jadvali" (the class's timetable view).
- **Toolbar** (on the canvas, above the table): the class select (180 wide; a Tutor's own classes only), a square quiet button "previous day" (`chevron_left`), the date field (220 wide, `calendar_month` icon, "Dushanba, 7-dekabr 2026"), a square quiet button "next day" (`chevron_right`), and a quiet "Bugun" button. The class and the date are in the page's address.
- **Table**, in a white panel with no padding that scrolls sideways inside itself (the frame's grid is at least 960 wide):
  - Columns: № (40), Oʻquvchi (220), one column per soat (at least 100, sharing the rest), Kun (120). Vertical lines between the lesson columns; a line under each row.
  - **Head row** on `--muted`: each soat shows "<n>-soat" (bold), its time (caption), the subject with its 10 px colour square (600), and a caption: for parallel lessons the number of groups ("3 guruh") or the second subject ("Texnologiya"), otherwise the teacher. The lesson happening now has "· hozir" after its number, and its whole column (head and cells) is on `--today`.
  - **Cells**: the status label of the mark (24 high, corner 6, the digit; colours as `docs/design-system.md`, Status labels: 1 plain, 2 warning tint, 0 and 3 danger tint, 4 and 5 muted); "–" in muted text when a held lesson has no mark; empty for a lesson not yet started. For a lesson in parallel, the student's group as a 12 px caption after the label ("A", "B", "C"; "qiz", "oʻgʻil").
  - **A 0 or 3 is a button** (the label itself, no other frame). When a reason covers it, a 14 px document icon (`description`, filled, in the label's text colour) follows the digit inside the label. Its accessible name: "<name>, <n>-soat: Kelmadi. Sabab: Kasallik" or "… Sabab kiritilmagan". The button whose card is open has a 2 px navy outline, 2 px apart.
  - **The student's name** (600) opens the student's profile where the reader may open it. Under it, as a 12 px muted caption only when it applies, "Bugun ozod" (exempt that day) or "Ozod qilishdan qaytdi" (back from exemption that day). The frames do not draw this caption; the spec asks for it.
  - **Kun** column: "<attended>/<marked>" (600; the danger colour when the day has a 0 or 3) and, only when the day has a 0 or 3, a 12 px second line: the reason's category in muted text, or "Sabab yoʻq" in `--warning` (600).
  - **Foot row** on `--muted`, 600: "Jami", then per lesson "<attended>/<marked> keldi", "Kiritilmagan" in `--warning` for a held lesson with no mark, "Hozir" for the lesson now, and the day's total under Kun.
- **Legend** under the panel, a caption line of labels and words: 1 keldi · 2 kech qoldi · 0 kelmadi · 3 darsga kirmadi · 0 with the icon "sabab kiritilgan" · 4 ozod · – davomat kiritilmagan · "Kun: kelgan darslar / belgilangan darslar, va kunning sababi" · "0 yoki 3 ni bosing: kunning sababi ochiladi".

## The card of a 0 or 3

It opens on a click of a 0 or 3, **over** the table, anchored to the cell: under it, 6 px apart and 12 px to the left of the cell's edge; above it when there is not room below (the Head Tutor's frame). Nothing on the page moves. Escape, the close button and a click outside close it; focus goes into it on opening and back to the button on closing. At phone width it is a sheet from the bottom of the screen.

- **Look:** 380 wide, white (the card in the dark theme), corner 12, 1 px `--border`, the floating shadow of `docs/design-system.md`.
- **Header:** the student's name (17/24, bold) and the caption "<class> · <weekday>, <date>"; at the right the square quiet close button (`close`).
- **The day:** one line per lesson already started: "<n>-soat" (52 wide, 600), the subject, and the mark as a word on its tint (corner 6, 13 px): Keldi `--success` tint, Kech `--warning` tint, Kelmadi and Kirmadi `--destructive` tint (600), Ozod and Kiritilmagan `--muted` fill with muted text.
- **The line of the reason's reach**, on the `--info` tint with its text colour (600) and the `info` icon: "Sabab 2-, 3- va 4-soatlarga tegishli" (one lesson: "Sabab 3-soatga tegishli"): the day's 0 and 3 cells.
- **For those who edit reasons** (the Tutor of the class, the Academic Vice Principal, the Super Admin): the fields "Sabab turi" (the five categories of `edge/journal`) and "Izoh" (a text area, 64 high), and a footer with a top border: quiet "Bekor qilish" and primary "Saqlash". Saving uses the existing reason route and its audit entry.
- **For the others** (the Head Tutor, the Principal): "Sabab" (caption), the category (600), the note, and the caption "Sababni sinf tyutori, akademik ishlar boʻyicha direktor oʻrinbosari yoki Super Admin kiritadi."; the footer holds a secondary "Yopish".

## The Tutor's home (and the Class teacher's)

- The header stays (today's date and the quarter's line). The related pages become: "Haftalik dars jadvalim", "Sinf davomati", "Eʼlonlar va tadbirlar".
- One panel per own class, before the own lessons: title "Bugun kelmaganlar va darsga kirmaganlar" and the caption "<class> · <n> oʻquvchi". A head row on `--muted` (Oʻquvchi · Darslar · Sabab), then one row per student with a 0 or 3 today:
  - the name (600, a link to the profile);
  - the status label (0 or 3) and the word, 600 ("Kelmadi", "Darsga kirmadi"), with a caption of the lessons ("2–4-soat, 09:25 dan · 1-soatda bor edi", "Butun kun · 1–4-soat", "3-soat · Adabiyot, 10:20"); a student with both a 0 and a 3 has one such line for each;
  - the reason: category and note in muted text, or "Kiritilmagan" in `--warning` with a small secondary button "Sabab yozish", which opens the same card as on the page.
- A held lesson of the class with no attendance yet adds a last line on the `--warning` tint with the `warning` icon: "5-soat, Matematika (12:30): davomat hali kiritilmagan, roʻyxat toʻliq boʻlmasligi mumkin."
- With nobody to list: one muted line, "Bugun dars qoldirgan oʻquvchi yoʻq."
- Gone from this home: the class card (the day's and week's figures, absent now, the class's timetable), the early-warning card and the exemption cards.
