/** Task 11.19: the descriptions of the map of the platform, journal. */
export const DESCRIPTIONS: Readonly<Record<string, string>> = {
  'features/journal/branch-exports-page.tsx#button:journal.exports.ask':
    "Asks for an export of all the branch's journals in the chosen format and period; it is prepared in the background and appears in the list below.",
  'features/journal/branch-exports-page.tsx#button:journal.exports.download':
    'Downloads the ready export file; access is checked again and an expired link is refused.',
  'features/journal/branch-exports-page.tsx#button:journal.exports.refresh':
    'Reads the list of exports again, to see whether a prepared export is ready.',
  'features/journal/branch-exports-page.tsx#column:journal.exports.asOf':
    "Shows the moment the export's data was taken from; every journal in the file is as it stood then.",
  'features/journal/branch-exports-page.tsx#column:journal.exports.file':
    'Holds the Download button once the export is ready.',
  'features/journal/branch-exports-page.tsx#column:journal.exports.format':
    'Shows the file format of the export: Excel or PDF.',
  'features/journal/branch-exports-page.tsx#column:journal.exports.period':
    'Shows the quarter the export covers, and the month when only one month was asked for.',
  'features/journal/branch-exports-page.tsx#column:journal.exports.requested':
    'Shows when the export was asked for.',
  'features/journal/branch-exports-page.tsx#column:journal.exports.status':
    'Shows whether the export is waiting, being prepared, ready (with the time its link stops working) or failed, with the cause.',
  'features/journal/branch-exports-page.tsx#field:journal.exports.month':
    'Chooses one month of the quarter, or the whole quarter, for the export.',
  'features/journal/branch-exports-page.tsx#field:journal.exports.quarter':
    'Chooses the quarter whose journals the export holds.',
  'features/journal/branch-exports-page.tsx#tab:journal.exports.format':
    'Chooses the format of the export to ask for: Excel or PDF.',
  'features/journal/cell-saves.tsx#button:journal.saving.keepStored':
    'Keeps the value someone else saved and drops yours; nothing is sent.',
  'features/journal/cell-saves.tsx#button:journal.saving.retry':
    'Sends again every journal cell that could not be saved.',
  'features/journal/cell-saves.tsx#button:journal.saving.useMine':
    'Saves your typed value over the newer saved one.',
  'features/journal/cell-saves.tsx#panel:journal.saving.staleTitle':
    'Appears when a cell you typed was changed by someone else meanwhile; it shows the saved value, who saved it and when, beside your value, so you choose which stays.',
  'features/journal/discipline-items-dialog.tsx#button:app.close':
    'Closes the list and goes back to the report.',
  'features/journal/discipline-items-dialog.tsx#panel':
    'The list behind one count of a teacher on the journal discipline report: the lessons, or works and rating exam entries, with the date, the class and subject, and how many of the count each holds.',
  'features/journal/discipline-items-dialog.tsx#panel:journal.discipline.itemsTitle':
    'Lists what one count of a teacher stands for: each lesson or rating exam behind it, with its date and time, class or group, subject and count.',
  'features/journal/discipline-page.tsx#button:journal.discipline.daySquare':
    "Shows the teacher's lessons complete out of held on that day (all, some or none, by colour; today's without a colour and not counted) and opens that day's lessons of the teacher.",
  'features/journal/discipline-page.tsx#button:journal.discipline.last7':
    'Sets the range to the 7 days before today (the default) or the 30 days before today.',
  'features/journal/discipline-page.tsx#button:journal.discipline.nextWeek':
    'Shows the next week in the day view; off once the week holds today.',
  'features/journal/discipline-page.tsx#button:journal.discipline.previousWeek':
    'Shows the week before in the day view.',
  'features/journal/discipline-page.tsx#column:journal.discipline.filled':
    "Shows the teacher's share of lessons filled: lessons complete out of lessons held up to yesterday, as a whole percent with a bar in its band's colour (90% and over, 70% to 89%, under 70%).",
  'features/journal/discipline-page.tsx#column:journal.discipline.lateEntries':
    'Shows how many entries the teacher made after the edit period in the range; a number above zero opens them.',
  'features/journal/discipline-page.tsx#column:journal.discipline.lessons':
    'Shows the lessons complete out of the lessons held in the range, up to yesterday.',
  'features/journal/discipline-page.tsx#column:journal.discipline.missing':
    "Shows what is missing in the teacher's lessons: lessons with attendance not marked, with no topic, and works with scores missing, only the counts above zero; each opens its lessons.",
  'features/journal/discipline-page.tsx#column:journal.discipline.rank':
    "Shows the teacher's place by share filled, the lowest first; teachers at the same percent share a place, and a teacher with no lesson held before today has none.",
  'features/journal/discipline-page.tsx#tab:journal.discipline.view':
    'Switches between the list of teachers over the range and the day view, which shows a week of squares per teacher, moved a week at a time.',
  'features/journal/discipline-page.tsx#button:journal.discipline.showItems':
    'Opens the list of lessons or works behind this count of the teacher.',
  'features/journal/discipline-page.tsx#column:journal.discipline.teacher':
    "Shows the teacher whose lessons the counts of the row are about; the name opens the teacher's journals of the year on the Journals page.",
  'features/journal/discipline-page.tsx#column:journal.discipline.unplanned':
    "Shown with All columns: a count of the teacher's lessons in the range (held, nothing entered, in progress, complete, locked incomplete, no attendance, no topic, works missing scores, unplanned works); a count above zero opens its list.",
  'features/journal/discipline-page.tsx#field:journal.discipline.department':
    'Limits the report to the teachers of one department, or shows all departments.',
  'features/journal/discipline-page.tsx#field:journal.discipline.from':
    'Sets the first day of the range the counts cover; the range is the 7 days before today by default.',
  'features/journal/discipline-page.tsx#field:journal.discipline.to':
    'Sets the last day of the range the counts cover; yesterday by default. Lessons held today are shown apart and counted in no figure.',
  'features/journal/edit-period.tsx#button:journal.locks.approve':
    'Sends the decision: approves the unlock for the chosen days, or, when Refuse is chosen, refuses it with the reason.',
  'features/journal/edit-period.tsx#button:journal.locks.back':
    'Closes the dialog without sending; the typed reason is kept for the next time it is opened.',
  'features/journal/edit-period.tsx#button:journal.locks.correct':
    'Asks for a reason, then opens this locked lesson or rating exam for a correction; every save of it carries that reason.',
  'features/journal/edit-period.tsx#button:journal.locks.hideLocked':
    'Hides again the locked lessons that need nothing now, leaving the ones with a request, an unlock running or entries missing; when hidden it shows them.',
  'features/journal/edit-period.tsx#button:journal.locks.request':
    'Opens a dialog to ask for this locked lesson or rating exam to be unlocked, with a reason; the request waits for a decision.',
  'features/journal/edit-period.tsx#button:journal.locks.stopCorrecting':
    'Ends the correction under way; the corrected lesson is locked for entry again.',
  'features/journal/edit-period.tsx#button:journal.locks.withdraw':
    'Withdraws your waiting unlock request for this lesson.',
  'features/journal/edit-period.tsx#field:journal.locks.days':
    'Chooses for how many days, 1 to 7, the lesson stays unlocked once approved.',
  'features/journal/edit-period.tsx#field:journal.locks.decision':
    'Chooses whether to approve or refuse the unlock request.',
  'features/journal/edit-period.tsx#field:journal.locks.refuseReason':
    'Holds the optional reason of the refusal, which the teacher sees.',
  'features/journal/edit-period.tsx#panel:journal.locks.decideTitle':
    "Decides a teacher's request to unlock a locked lesson or rating exam: approve it for 1 to 7 days, or refuse it with an optional reason.",
  'features/journal/exemptions-page.tsx#button:journal.exemptions.attachDocument':
    'Opens a file picker to attach a supporting document to the exemption.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.back':
    'Closes the dialog without saving.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.check':
    'Checks the change and lists the held lessons it touches, asking where a mark exists whether to keep it or exempt and clear it; pressed again, it saves.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.check:2':
    'Checks the end or void and lists the lessons it reopens or changes; pressed again, it applies the change.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.check:3':
    'Checks the offered exemption and lists the lessons it touches here; pressed again, it grants the exemption in this branch.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.close':
    'Closes the form after the exemptions are saved.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.createFrom':
    'Opens the new exemption form for this student, starting on the day of the absence.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.drop':
    'Drops the exemption offered by the move, after a confirmation; it is not applied in this branch.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.end':
    'Opens a dialog to end the exemption from a chosen last day, showing first which lessons change.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.new':
    'Opens the form to enter a new exemption for one or more students of a class.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.openDocument':
    'Downloads the document attached to the exemption.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.removeDocument':
    'Removes the attached document after a confirmation.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.showReason':
    "Shows the written detail of the exemption's reason; opening it is recorded.",
  'features/journal/exemptions-page.tsx#button:journal.exemptions.showReason:2':
    'Shows the written detail of the reason of the exemption offered by the move.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.void':
    'Opens a dialog to void this exemption as entered in error, with a reason; the cleared values come back.',
  'features/journal/exemptions-page.tsx#button:journal.exemptions.voidBatch':
    'Opens a dialog to void every exemption entered together with this one, with a reason.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.absenceReason':
    'Shows the reason the Tutor gave for the absence.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.category':
    'Shows the reason category: illness, competition, family, school event or other.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.class':
    "Shows the student's class.",
  'features/journal/exemptions-page.tsx#column:journal.exemptions.date':
    'Shows the day the student was absent.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.dates':
    'Shows the days the exemption covers, or one day with its time slots.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.decision':
    'Shows whether the offered exemption is waiting, confirmed or dropped.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.fromBranch':
    'Shows the branch the student moved from, where the exemption was granted.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.kind':
    'Shows whether the exemption is temporary (from a date to a date) or full (from a date to the end of the academic year).',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.scope':
    'Shows the subjects exempted, or all subjects.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.state':
    'Shows whether the exemption is coming, in force, ending this week, ended or voided.',
  'features/journal/exemptions-page.tsx#column:journal.exemptions.student':
    "Shows the exempted student; pressing the row opens the exemption's detail.",
  'features/journal/exemptions-page.tsx#field:journal.exemptions.category':
    'Chooses the reason category of the exemption.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.class':
    'Chooses the class whose students are exempted; it lists them to tick.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.days':
    'Chooses whole days, or chosen time slots of a single day.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.detail':
    'Holds the written detail of the reason; it is shown only when someone opens it.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.endDate':
    'Sets the last day of a temporary exemption.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.endDate:2':
    'Sets the new last day of the exemption when it is ended from a date.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.kind':
    'Chooses a temporary exemption, from a date to a date, or a full one, from a date to the end of the academic year.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.scope':
    'Chooses whether all subjects are exempted or only chosen ones.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.slotEnd':
    'Sets the time the exemption ends on its day.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.slotStart':
    'Sets the time the exemption starts on its day.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.startDate':
    'Sets the first day of the exemption, or its only day for time slots.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.students':
    'Ticks the students of the class who get the exemption.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.subjects':
    'Ticks the subjects the exemption covers.',
  'features/journal/exemptions-page.tsx#field:journal.exemptions.voidReason':
    'Holds why the exemption is voided as entered in error.',
  'features/journal/exemptions-page.tsx#panel:journal.exemptions.new':
    'The form of a new exemption: the class and students, kind, subjects, days or time slots, reason and detail; Check shows the lessons it changes before it is saved.',
  'features/journal/exemptions-page.tsx#panel:journal.exemptions.void':
    'The dialog that ends, voids or voids the whole batch of an exemption: a last day or a reason, a check of the lessons it touches, then the change.',
  'features/journal/exemptions-page.tsx#tab:journal.exemptions.views':
    "Switches between the list of exemptions, absences with a Tutor's reason and no exemption, and exemptions offered by a student's move from another branch.",
  'features/journal/journal-grid.tsx#button:journal.grid.exemptSection':
    'Opens or folds the section at the bottom of the grid that lists the students exempt from the subject.',
  'features/journal/journal-grid.tsx#column:journal.grid.attendanceShort':
    "The attendance column of a lesson: each student's mark (present, late, absent, missed the lesson or exempt); its header shows the lock and offers All present.",
  'features/journal/journal-grid.tsx#column:journal.grid.noteShort':
    "The one column of a lesson of a comments-only journal: each student's note for that lesson; there is no attendance and no mark.",
  'features/journal/journal-grid.tsx#button:journal.grid.noteAdd':
    "Opens the student's note for the lesson of a comments-only journal, to read it or, within the edit period, to write it.",
  'features/journal/journal-grid.tsx#column:journal.grid.grade':
    "Shows the grade that the student's result gives.",
  'features/journal/journal-grid.tsx#column:journal.grid.monthResult':
    "Shows the student's result for the chosen period (the month without the rating exam, or the quarter), worked out by the platform, with signs for provisional, partial or carried-in results.",
  'features/journal/journal-grid.tsx#column:journal.grid.number':
    "Shows the student's number in the list of the class or group.",
  'features/journal/journal-grid.tsx#column:journal.grid.photo':
    "Shows the student's photo, or initials; pressing a photo opens it larger.",
  'features/journal/journal-grid.tsx#column:journal.grid.student':
    "Shows the student's name, with any exemption beside it, and the class or group average on the bottom row.",
  'features/journal/journal-grid.tsx#column:journal.grid.uid': "Shows the student's unique ID.",
  'features/journal/journal-grid.tsx#column:journal.works.unplanned':
    "A classwork or homework column added at the lesson rather than taken from the lesson plan; it holds each student's score out of the work's total.",
  'features/journal/journal-page.tsx#button:journal.page.exitFullScreen':
    'Returns the journal grid from full screen to the page.',
  'features/journal/journal-page.tsx#button:journal.page.fullScreen':
    'Shows the journal grid over the whole screen.',
  'features/journal/journal-page.tsx#button:journal.saving.undoHint':
    'Undoes your last action on this journal page, such as a mark or a score entered.',
  'features/journal/journal-page.tsx#button:list.columns':
    'Opens a menu to show or hide columns of the journal grid; the choice is remembered on this device.',
  'features/journal/journal-page.tsx#field:journal.page.class':
    'Switches to the journal of another class or group with the same subject.',
  'features/journal/journal-page.tsx#field:journal.page.filter':
    'Shows all students, only current members, those who left or moved, or those with an empty cell.',
  'features/journal/journal-page.tsx#field:journal.page.month':
    'Shows one month of the quarter, with the month result, or the whole quarter.',
  'features/journal/journal-page.tsx#field:journal.page.quarter':
    'Chooses the quarter whose lessons the journal shows.',
  'features/journal/journal-page.tsx#field:journal.page.search':
    'Finds students in the journal by name.',
  'features/journal/journal-page.tsx#field:journal.page.subject':
    'Switches to the journal of another subject of the same class or group.',
  'features/journal/journal-page.tsx#field:journal.page.year':
    "Chooses another academic year; it opens that year's list of journals.",
  'features/journal/journal-page.tsx#tab:journal.page.mode':
    'Switches between the grid of all lessons and lesson mode, which shows one lesson and one column at a time.',
  'features/journal/journals-page.tsx#column:journal.page.unit':
    'Shows the class or group of the journal (classes and groups are one list); pressing the row opens the journal.',
  'features/journal/journals-page.tsx#column:journal.page.subject':
    'Shows the subject of the journal.',
  'features/journal/journals-page.tsx#column:journal.page.teachers':
    "Shows the teachers of the journal in the year: whoever its lessons count for, a substitute included; the Teacher filter keeps one teacher's journals.",
  'features/journal/journals-page.tsx#field:journal.page.year':
    'Chooses the academic year whose journals are listed.',
  'features/journal/journals-page.tsx#tab:journal.page.show':
    "Shows all journals, only the reader's own journals, or only the journals of the class they are Tutor or Class teacher of; offered only when the list holds journals that are not the reader's own.",
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.comment':
    "Opens the comment of a student's attendance mark (with the lesson's note) or of their number in the work shown, on a phone.",
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.previousLesson':
    'Moves lesson mode to the lesson before.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.nextLesson':
    'Moves lesson mode to the lesson after.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.tabs.counter':
    'Shows one tab of the lesson: attendance, a classwork or a homework, with the students marked out of the students to mark; a classwork or homework exists only once its title is typed.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.status.retry':
    "Sends again this tab's entries that were not saved.",
  'features/journal/lesson-mode.tsx#button:journal.entry.allPresent':
    'Marks every student without a mark present at this lesson.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.marks.absent':
    "Saves the student's attendance at this lesson: Present (1), Absent (0), Late (2) or Skipped (3); pressing the chosen word again clears it, or sends it again when it was not saved.",
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.works.count':
    'Chooses which work of this kind the tab shows, when the lesson has two to four of them; each shows the students with an entry out of the students it waits for.',
  'features/journal/work-title-input.tsx#button:journal.lessonMode.topicState.retry':
    'Sends again the title of the classwork or homework that was not saved (no answer from the server); a title the server refused is sent again only after a change.',
  'features/journal/work-total-input.tsx#button:journal.lessonMode.topicState.retry':
    'Sends again the total of the classwork or homework that was not saved (no answer from the server); a total the server refused is sent again only after a change.',
  'features/journal/lesson-mode-topic.tsx#button:journal.lessonMode.topicState.retry':
    'Sends again the topic that was not saved; when someone else changed the topic meanwhile, asks which one to keep.',
  'features/journal/lesson-mode-topic.tsx#panel:journal.lessonMode.topicChanged.title':
    'Shows the topic someone else saved for this lesson beside the one typed here, and asks which one to keep.',
  'features/journal/lesson-mode-topic.tsx#button:journal.lessonMode.topicChanged.keepSaved':
    'Keeps the topic someone else saved and drops the one typed here.',
  'features/journal/lesson-mode-topic.tsx#button:journal.lessonMode.topicChanged.saveMine':
    'Saves the topic typed here in place of the one someone else saved.',
  'features/journal/lesson-mode-topic.tsx#button:journal.lessonMode.discard':
    'Drops a topic typed before the lesson locked and never saved.',
  'features/journal/lesson-mode-topic.tsx#button:journal.card.askToEdit':
    'Opens the request to unlock this lesson, with a reason, so its topic and works can be changed after the edit period.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.add.classwork':
    'Adds a tab for another classwork or homework of this lesson; the work is made once its title is typed.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.more':
    'Opens the actions of this work: mark it not held, or delete it while it has no total and no numbers.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.notHeld':
    'Marks the work not held at this lesson, after a confirmation that names how many numbers leave the averages.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.deleteWork':
    'Deletes this work while it has no total and no numbers.',
  'features/journal/lesson-mode.tsx#button:journal.lessonMode.rest.action':
    'Sets the empty cells of this work to not graded for the students present or late, and says how many it left as they were.',
  'features/journal/orphans-page.tsx#button:journal.orphans.withdraw':
    'Withdraws the assignment of the teacher completing this lesson, after a confirmation.',
  'features/journal/orphans-page.tsx#column:journal.orphans.assignment':
    'Shows the teacher assigned to complete the lesson and until when it is open to them.',
  'features/journal/orphans-page.tsx#column:journal.orphans.lesson':
    'Shows the incomplete lesson left by a teacher who left; pressing the row opens it to assign a teacher.',
  'features/journal/orphans-page.tsx#column:journal.orphans.status':
    "Shows how far the lesson's entries got, such as nothing entered or in progress.",
  'features/journal/orphans-page.tsx#column:journal.orphans.teacher':
    'Shows the teacher who left with the lesson incomplete.',
  'features/journal/orphans-page.tsx#field:journal.orphans.days':
    'Chooses for how many days, 1 to 7, the lesson stays open to the assigned teacher.',
  'features/journal/orphans-page.tsx#field:journal.orphans.reason':
    'Holds the reason of the assignment; it is required.',
  'features/journal/orphans-page.tsx#field:journal.orphans.teacherField':
    'Chooses the teacher who completes the orphan lesson.',
  'features/journal/reminders-panel.tsx#panel':
    'Lists what needs doing in the journals: lessons with no attendance, planned works with numbers missing, lessons with no topic, rating exam scores missing and lessons about to lock; each item opens its journal.',
  'features/journal/class-attendance-reasons.tsx#button:journal.absences.clear':
    'Clears the reason of the absence after a confirmation.',
  'features/journal/class-attendance-reasons.tsx#button:journal.absences.file.attach':
    'Opens a file picker to attach a file, such as a medical certificate, to the reason.',
  'features/journal/class-attendance-reasons.tsx#button:journal.absences.file.open':
    'Downloads the file attached to the reason, such as a medical certificate.',
  'features/journal/class-attendance-reasons.tsx#button:journal.absences.file.remove':
    'Removes the attached file after a confirmation.',
  'features/journal/class-attendance-reasons.tsx#button:journal.absences.setReason':
    "Opens the form to set or change the reason of the student's absence that day.",
  'features/journal/class-attendance-reasons.tsx#column:journal.absences.category':
    'Shows the reason category given for the absence, or none.',
  'features/journal/class-attendance-reasons.tsx#column:journal.absences.date':
    'Shows the day of the absence.',
  'features/journal/class-attendance-reasons.tsx#column:journal.absences.lessons':
    'Lists the lessons the student missed that day, with the time, the subject and the mark.',
  'features/journal/class-attendance-reasons.tsx#column:journal.absences.student':
    'Shows the absent student; pressing the row opens the day with its reason.',
  'features/journal/class-attendance-reasons.tsx#field:journal.absences.classes':
    'Chooses All classes (every class the person may read, the default) or one class whose absences are listed.',
  'features/journal/absence-reason-form.tsx#field:journal.absences.category':
    'Chooses the reason category of the absence.',
  'features/journal/absence-reason-form.tsx#field:journal.absences.note':
    'Holds a short note about the reason.',
  'features/journal/absent-today.tsx#button:home.absentToday.write':
    "Opens the student's day with the form of the day's reason, on the Tutor's home.",
  'features/journal/class-attendance-card.tsx#button:journal.classAttendance.card.close':
    "Closes the card of the student's day.",
  'features/journal/class-attendance-page.tsx#field:journal.classAttendance.class':
    'Chooses the class shown: the own classes for a Tutor, every class of the branch for the others.',
  'features/journal/class-attendance-page.tsx#button:journal.classAttendance.previousDay':
    'Shows the day before.',
  'features/journal/class-attendance-page.tsx#field:journal.classAttendance.date':
    'Chooses the day shown; today by default.',
  'features/journal/class-attendance-week.tsx#button:journal.classAttendance.week.cellLabel':
    "A 0 or 3 in a school day of the week: opens the card of that student's day, with its lessons, the lessons the day's reason covers and the reason (written there by those who write reasons).",
  'features/journal/class-attendance-page.tsx#button:journal.classAttendance.tabs.attendance':
    "Shows the Davomat tab: the class's marks by day or by week.",
  'features/journal/class-attendance-page.tsx#button:journal.classAttendance.tabs.reasons':
    'Shows the Sabablar tab: the days of the quarter with a 0 or 3, and their reasons, opening on the ones with no reason yet.',
  'features/journal/class-attendance-card.tsx#button:journal.classAttendance.card.retry':
    'Reads the day of the card again after a failed read.',
  'features/journal/class-attendance-reasons.tsx#column:journal.classAttendance.reasons.action':
    'The button of each day: Write the reason, or Open for a day with a reason or one the reader may not change.',
  'features/journal/missing-reasons.tsx#button:home.missingReasons.write':
    "On the home page, beside an earlier day of the quarter with a 0 or 3 and no reason: opens the card of that student's day to write the reason.",
  'features/journal/class-attendance-reasons.tsx#button:journal.classAttendance.reasons.write':
    "Opens the card of the student's day, with its lessons, the lessons the reason covers and the reason (written there by those who write reasons).",
  'features/journal/class-attendance-reasons.tsx#field:journal.classAttendance.reasons.quarter':
    'Chooses the quarter of the list; the quarter of today by default. A reason can be written until its quarter closes.',
  'features/journal/class-attendance-reasons.tsx#tab:journal.classAttendance.reasons.show':
    'Shows the days with no reason yet, or all the days with a 0 or 3 and their reasons.',
  'features/journal/class-attendance-page.tsx#tab:journal.classAttendance.week.view':
    "Switches between the day (one column per lesson) and the week (each school day a row of small squares, one per lesson, with the week's lessons attended out of those marked); in the week the arrows move a week at a time.",
  'features/journal/class-attendance-page.tsx#button:journal.classAttendance.nextDay':
    'Shows the day after.',
  'features/journal/class-attendance-page.tsx#button:journal.classAttendance.today':
    'Goes back to today.',
  'features/journal/class-attendance-page.tsx#button:journal.classAttendance.cellLabel':
    "A 0 or 3 of a student: opens the card of the student's day, with the lessons the day's reason covers and the reason.",
  'features/journal/tutor-comments.tsx#button:home.tutorComments.resolveOf':
    'On the Tutor’s or Class teacher’s home, beside an open comment for the tutor on a student of own classes: opens the window that resolves it with a note.',
  'features/journal/tutor-comments.tsx#panel:home.tutorComments.dialogTitle':
    'The window that resolves a comment for the tutor: the comment’s text and the required note of what was done; a resolution cannot be taken back.',
  'features/journal/tutor-comments.tsx#field:home.tutorComments.note':
    'What the Tutor did about the comment, required, at most 500 characters; shown with the resolution to everyone who reads the comment.',
  'features/journal/tutor-comments.tsx#button:confirm.cancel':
    'Closes the window without resolving; what was typed is kept for this comment until the tab closes.',
  'features/journal/tutor-comments.tsx#button:home.tutorComments.resolve':
    'Resolves the comment with the note typed: it leaves the home list, and its writer and its readers see who resolved it, when and the note.',
  'features/journal/roster-report.tsx#button:confirm.cancel':
    'Closes the report without sending it; what was typed is kept for this student until the tab closes.',
  'features/journal/roster-report.tsx#button:journal.rosterReports.menu':
    'Opens the menu of the student’s row with "Not in this group" ("Not in this class" in a class journal).',
  'features/journal/roster-report.tsx#button:journal.rosterReports.reported':
    'The item "Not in this group", or "Reported" and switched off while a report on the student and journal is open; it opens the report.',
  'features/journal/roster-report.tsx#button:journal.rosterReports.send':
    'Sends the report that the student is not in this group or class to the Academic Vice Principal and the Head Teachers of the subject, the Senior Head Teacher included; it changes nothing in the journal.',
  'features/journal/roster-report.tsx#field:journal.rosterReports.message':
    'An optional message with the report, at most 500 characters.',
  'features/journal/roster-report.tsx#panel:journal.rosterReports.notIn.class':
    'The report that a student of the list is not in this group or class, sent from a lesson the reader teaches or owns (in the grid the latest such lesson where the student was in the list), also after the edit period, with an optional message.',
  'features/journal/roster-reports-page.tsx#button:journal.rosterReports.markNew':
    'Marks the report handled, which takes "Reported" off the journal row, or a handled report back as new.',
  'features/journal/roster-reports-page.tsx#column:journal.rosterReports.fields.message':
    'The message the teacher added, if any.',
  'features/journal/roster-reports-page.tsx#column:journal.rosterReports.fields.student':
    'The student reported as not in the group or class; opens the report.',
  'features/journal/roster-reports-page.tsx#column:journal.rosterReports.lessonDate':
    'The date of the lesson the report was sent from.',
  'features/journal/roster-reports-page.tsx#column:journal.rosterReports.sentAt':
    'When the report was sent.',
  'features/journal/roster-reports-page.tsx#column:journal.rosterReports.sentBy':
    'The teacher who sent the report.',
  'features/journal/roster-reports-page.tsx#column:journal.rosterReports.state':
    'Whether the report is open or handled.',
  'features/journal/roster-reports-page.tsx#column:journal.rosterReports.subject':
    'The subject of the journal the report was sent from.',
  'features/journal/roster-reports-page.tsx#column:journal.rosterReports.unit':
    'The class or group of the journal the report was sent from.',
  'features/journal/student-photo.tsx#button:journal.entry.close': 'Closes the photo.',
  'features/journal/student-photo.tsx#button:journal.grid.photoOpen':
    "Opens the student's photo larger in a dialog.",
  'features/journal/support-page.tsx#field:journal.support.date':
    'Chooses the day whose lesson entries are shown.',
  'features/journal/support-page.tsx#field:journal.support.journal':
    'Chooses the journal to look into.',
  'features/journal/support-page.tsx#field:journal.support.student':
    'Chooses the student whose cells and their full history are shown.',
  'features/journal/unlock-requests-page.tsx#button:journal.unlocks.decide':
    'Opens the dialog to approve the unlock for some days or refuse it.',
  'features/journal/unlock-requests-page.tsx#button:journal.unlocks.openJournal':
    'Opens the journal of the request at its quarter.',
  'features/journal/unlock-requests-page.tsx#button:journal.unlocks.withdraw':
    'Withdraws your waiting unlock request.',
  'features/journal/unlock-requests-page.tsx#column:journal.unlocks.person':
    'Shows the teacher who asked for the unlock.',
  'features/journal/unlock-requests-page.tsx#column:journal.unlocks.statusLabel':
    'Shows whether the request is waiting, approved, refused, withdrawn or cancelled.',
  'features/journal/unlock-requests-page.tsx#column:journal.unlocks.subject':
    'Shows the subject of the journal.',
  'features/journal/unlock-requests-page.tsx#column:journal.unlocks.unit':
    'Shows the class or group of the journal.',
  'features/journal/unlock-requests-page.tsx#column:journal.unlocks.what':
    'Shows the locked lesson or rating exam the request is for; pressing the row opens the request.',
  'features/journal/unlock-requests-page.tsx#field:journal.unlocks.days':
    'Chooses for how many days those lessons stay open for entry.',
  'features/journal/unlock-requests-page.tsx#field:journal.unlocks.fromDate':
    'Sets the first lesson day whose edit period is extended for the whole branch.',
  'features/journal/unlock-requests-page.tsx#field:journal.unlocks.reason':
    'Holds the reason of the branch-wide extension; it is required and logged.',
  'features/journal/unlock-requests-page.tsx#field:journal.unlocks.toDate':
    'Sets the last lesson day whose edit period is extended.',
  'features/journal/unlock-requests-page.tsx#tab:journal.unlocks.tabs':
    "Switches between the requests waiting for your decision, your own requests and all the branch's requests.",
};
