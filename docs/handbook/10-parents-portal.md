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
