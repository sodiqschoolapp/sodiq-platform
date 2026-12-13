# Parents and the portal

## Which children a family account sees

**What it is.** A parent signs in to the portal (in the school's Telegram bot or in a browser) with the family account of the responsible relative. One account sees every child the relative is responsible for, in every branch.

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Parent | Reads the Today, Timetable, Homework, Grades and Attendance pages of each child the account sees; changes only their own password, language and digest frequency |

**How it works.**

1. The parent signs in with the login and password of the family account.
2. The children are listed at the top of the page; the parent switches between them.

**Rules.**

- Before the school's switch to family accounts (People, Family accounts and the switch), an account sees each child its relative is linked to with portal access on.
- From the switch, an account sees only the children its relative is responsible for (main contact) with portal access on. A relative who is not responsible sees nothing.
- A child who left the school is not shown.
- A link with portal access off shows nothing of that child, from the next request.
- The digest and the announcements reach only the children whose responsible link has portal access and "receives notices" on, and are checked again just before each message is sent.
- A parent never sees another family's child, staff-only comments or staff notes.

**What happens if…**

| Case | What happens |
| --- | --- |
| The school changes the responsible relative from the mother to the father | The child leaves the mother's account and appears in the father's at once. |
| The mother is left responsible for no child | Her next request is refused and her sign-in ends; she cannot sign in until she is responsible again. |
| A digest was due for an account just before the switch switched it off | Nothing of the child is sent. |

## Linked Telegram chats and their language

**What it is.** The family shares one login and password. Each family member who signs in from their own Telegram chat with the school's bot links that chat to the family account. Up to five chats can be linked to one account; one chat belongs to one account only.

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Parent | Sees the chats linked to the own account (Telegram first name, language, date linked, "This chat"); unlinks any of them; chooses the language of the chat the portal was opened from |
| Super Admin, Academic Vice Principal (own branch) | See the same list on the Parent page; unlink one chat |
| Other staff who read the Parent page | See the list |

**How it works.**

1. A family member opens the portal from the bot and signs in once with the login and password. The chat is linked; from then on the portal opens from that chat without the password.
2. The parent's account page lists the linked chats. "Unlink" ends one chat's link after a confirmation; the other chats stay linked.
3. The language chosen in the portal opened from a chat is that chat's language: the bot, the digest and the announcements write to that chat in it. A new chat is Uzbek until its language is chosen.

**Rules.**

- A sixth chat is refused until one of the five is unlinked; the password is checked first, so a wrong password is refused as usual.
- A password change made from a chat ends every other chat's link and every other session; that chat stays linked. A change made in a browser ends every chat's link.
- A reset by the school ends every chat's link and every session.
- The digest is sent to each chat in its own language, with what was saved since that chat's previous digest (the first one: since the chat was linked). How often it comes is chosen once for the whole account.
- The digest send log names the chat each digest went to.

**What happens if…**

| Case | What happens |
| --- | --- |
| The family shared the password with an uncle and wants to stop it | The parent unlinks the uncle's chat from the list, or changes the password: every other chat and session ends. |
| A chat was linked before several chats were possible | It keeps the account's language until a language is chosen from that chat. |
| A chat blocked the bot | Only that chat's digest is held back; the other chats get theirs. |

## Signing up through the bot

**What it is.** A family with Telegram can connect itself, without a printed slip: the school's bot finds the child by branch, grade and name, and the family chooses its password in the app. A family without Telegram still uses the slip.

**Who can use it.**

| Role | What the role may do |
| --- | --- |
| Anyone who writes to the bot | Goes through the steps; claims only a family account that has no password of its own yet |
| Academic Vice Principal | Is told in the app when a child of the branch reaches 3 sign-ups through the bot in one day |
| Super Admin, Academic Vice Principal | See the phone a chat shared with the bot in the list of linked chats on the Parent page |

**How it works.**

1. The parent opens the school's bot and presses Start.
2. The bot asks for the language (O'zbekcha, Русский, English); its messages to that chat follow the choice.
3. The bot asks the parent to share their phone number with the button under the message. Only the parent's own number is taken, never a forwarded contact. The number is kept with the chat as a record; it is not compared with the relatives' phones and changes no record.
4. The bot shows a notice (a family with children in several branches searches with any one child; the others appear too) and a Confirm button.
5. The parent chooses the branch, then the grade, then types the child's surname and first name.
6. The bot offers the closest child of that branch and grade: "Is this your child? Surname First, 5 Oxford" with Yes and No, or up to three children with their classes and "None of these". "No" offers the next closest, or asks for the name again.
7. After Yes:
   - if the family account has no password of its own (never claimed, or reset by the school), the bot sends a "Choose a password" button. It opens the app with the login filled in; the parent types a new password twice and saves. The password is set, the chat is linked and the parent's pages open. The button works for 15 minutes, once, and only in that Telegram account;
   - if the family account already has a password, the bot shows the login and says to ask the family member who connected it, or the school for a reset;
   - if the child has no responsible relative, or portal access is off on that relative's link, the bot says to contact the school.
8. In a chat that is already linked, Start shows "Open the app" and "Change language".

**Rules.**

- The conversation of a chat ends 30 minutes after its last answer; Start begins it again at any time.
- The bot never offers a hidden branch, a grade without classes this year or a child who left.
- The name is matched like the school's search: Cyrillic and Latin, case and apostrophes do not matter, and look-alike spellings, a dropped or doubled letter, words swapped or written together, and an added father's name still find the child.
- Each chat may make 5 name searches an hour; each child may be claimed 3 times a day through the bot. Past either limit the bot says to contact the school; past the second, the Academic Vice Principal is told.
- Choosing the password through the bot is a password change: every other session and every other chat of the family account end, and a printed slip stops working.
- The bot creates the family account of the responsible relative when there is none, with the login made as for slips. It never sends a password.
- Every claim is in the audit log with the chat and the phone; a button that expires unused is logged too. Name searches are not logged.

**What happens if…**

| Case | What happens |
| --- | --- |
| A stranger knows a child's branch, grade and name | Accepted by the owner: an account with no password of its own can be claimed this way, and the login of one that has a password is shown. The claim is logged with the chat and its phone; the school's reset ends every session and chat, and the family claims the account again. |
| The parent writes the name differently from the record | The closest child is offered and the parent confirms. |
| Two children of one grade have the same name | Both are listed with their classes, and the parent picks one. |
| The family forgot its password | The school resets it; the family may then choose a new password through the bot instead of the slip. |
| The button is pressed after 15 minutes, twice, or in another Telegram account | The app says the button has expired and to ask the bot again. |

## The Attendance page

<!-- Sources: spec 10 (Portal pages: Attendance; the parents' digest; Past marks from before go-live); task 11.46, plan of pull request #439 -->

**What it is.** The child's marks of one week, by day and lesson.

**How it works**

- At the top, the week's count of each mark (present, late, absent, and any other the week has) and one sentence in words, the same the Telegram digest writes: "Attended 18 of 20 lessons." or "Attended all 20 lessons on time." Exempt lessons are never counted, and marks from before go-live are never counted.
- Lessons held but not marked yet are one small grey line under the counts ("Not marked yet: 2 lessons"), not a count of their own.
- Each lesson shows its soat beside its time ("Period 3 · 09:50–10:35"), as staff count lessons. A mark from before go-live shows "Lesson 2" with no time.

## Notes from the school on the Grades page

<!-- Sources: spec 10 (Grades; The parents' digest), spec 04 (Notes on a student); task 11.53 -->

**What it is.** The notes the school wrote about the child and marked "visible to parents", shown under the grades of the quarter in which they were written, each with its date, newest first.

**Rules.**

- A staff-only note is never shown to a family, and neither is an archived one.
- The same notes are sent in the Telegram digest; a note changed or archived after it was sent is followed by "corrected" or "removed".

## Comments-only subjects on the Grades page

<!-- Sources: spec 10 (Grades; What parents see; The parents' digest), spec 07 (Comments-only journals), edge/journal (Comments-only journals); task 11.63, plan of pull request #480 -->

**What it is.** A subject whose journal is **Comments only** in the quarter shown has a row of its own on the Grades page (the **Quarter** view). The row says **Comments only** where other subjects show their result, and opens to the teacher's notes to the child for a lesson marked "visible to parents", each with its lesson date, newest first.

**Rules.**

- Nothing else of the subject is shown: no average, result, grade, attendance figure, score or "provisional".
- A staff-only note and a note for the tutor are never shown to a family.
- Marks and scores entered while the subject was still graded, and kept when it became comments only, stay hidden, and so do the comments on them.
- A note on a cancelled lesson, or on a lesson the child was exempt from, is not shown, as in the Telegram digest.
- With no note visible to parents in the quarter, the opened row says so.
- The **Daily** view lists scores only, so a comments-only subject has nothing there.

**What happens if…**

| Case | What happens |
| --- | --- |
| A subject was graded in the first quarter and is comments only from the second | The first quarter shows its result as before; the second shows its notes only. |
| Marks from before go-live were imported for the subject, which became comments only later in that quarter | They are not shown for that quarter, and the subject has one row only. |
