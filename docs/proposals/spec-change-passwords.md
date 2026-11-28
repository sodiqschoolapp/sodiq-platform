# Spec change proposal: shorter passwords, no space, the eye in every password field

Requested by the owner, 28 November 2026, in chat. Status: **proposed; waiting for the owner.** Nothing under `docs/spec/` is changed by this file; the owner runs `/spec-change` when they agree.

## 1. The request

The owner, in chat:

- Printed passwords are 10 characters; make them shorter. The owner chose **8**.
- On a slip, the space between the two groups of five confuses people. **No space.**
- Every password field always shows the eye icon, to show or hide what is typed.
- A person's own password needs at least 10 characters; lower it. The owner chose **at least 8**, with **no other requirement** (no capitals, digits or symbols), and the requirement **visible** on the screen.

## 2. What the code does today

| What | Today | Where |
| --- | --- | --- |
| Generated password | 10 characters from 31 lowercase letters and digits, without i, l, o, 0 and 1 | `apps/api/src/modules/auth/generated-passwords.ts` (`SIGN_IN_PASSWORD_LENGTH = 10`) |
| Shown on screen and on slips | Two groups of five, with a gap | `apps/web/src/components/generated-password.tsx` (`passwordGroups`), the staff and parent slips |
| Own password | At least 10, at most 128 characters; no rule of capitals, digits or symbols | `packages/shared/src/auth.ts` (`PASSWORD_MIN_LENGTH = 10`), the change and reset schemas |
| The minimum on screen | Shown only as an error once something too short is typed | `apps/web/src/features/auth/password-page.tsx`, `reset-password-page.tsx` |
| The eye | None of the platform's own; some browsers draw one that disappears when the field loses focus | sign-in, change password, reset password, Telegram sign-in |

## 3. Is 8 enough?

- **Generated passwords:** 8 characters from 31 give about 850 billion possibilities, against about 26 trillion today.
  - Sign-in is slowed after five failures for each account and device, and nothing ever locks an account for good (`edge/people-roles-accounts`).
  - A generated password is valid for 7 days (staff) or 30 days (a parent's first slip), and must be changed at first sign-in.
  - So it cannot be guessed in its lifetime.
- **Own passwords:** a minimum of 8 with no character rules is what current guidance recommends.
  - Long passwords stay allowed, up to 128 characters.
  - The attempt limit and Argon2id hashing are unchanged.

## 4. Wording for `/spec-change`

### 4.1 `edge-cases/people-roles-accounts.md`

**The attempt limit** (the case "The site is reachable during the pilot…"):

- From: "Passwords have at least ten characters."
- To: "A password a person chooses has at least eight characters and no other rule: no capitals, digits or symbols are required. The rule is shown under the field before anything is typed."

**First passwords** (the case "400 first passwords must be handed out…"):

- From: "…ten characters of lowercase letters and digits without look-alikes (no i, l, o, 0 or 1), printed in two groups of five."
- To: "…eight characters of lowercase letters and digits without look-alikes (no i, l, o, 0 or 1), printed and shown as one word, without a space."

### 4.2 `10-portal-notifications-release-2.md`, Signing in, First password

- From: "(ten lowercase letters and digits without look-alikes, printed in two groups of five)"
- To: "(eight lowercase letters and digits without look-alikes, printed as one word, without a space)"

### 4.3 `edge-cases/close-relatives.md`, the case "First passwords for a class of 25 students…"

- From: "(ten lowercase letters and digits without look-alikes, printed in two groups of five)"
- To: "(eight lowercase letters and digits without look-alikes, printed as one word, without a space)"

### 4.4 `12-ux-standards.md`, after the line on the red asterisk

Add: "Every password field has an eye button at its end, always visible, that shows or hides what is typed. It starts hidden and works with the keyboard and a screen reader in the three languages (owner, 28 November 2026)."

## 5. Edge cases

| Case | Rule |
| --- | --- |
| A slip printed before the change (10 characters, two groups) | It still works until it expires: stored passwords are not touched, and sign-in compares what is typed. |
| A person types a generated password with a space in the middle, as on an old slip | Refused as a wrong password. Spaces are never removed from what is typed; the new slips have none. |
| A person chooses an 8-character password of letters only | Accepted. |
| A person chooses a 7-character password | Refused, with the rule shown under the field. |
| A person's current password is 10 characters or more | Unchanged; nothing asks them to change it. |
| The eye is pressed, then the form is sent | It is sent the same. The field starts hidden again on the next screen. |

## 6. What the build changes

- `SIGN_IN_PASSWORD_LENGTH` becomes 8, and `PASSWORD_MIN_LENGTH` becomes 8.
- The generated password is shown as one word on screen and on slips, so `passwordGroups` is removed.
- A visible hint under each new-password field ("At least 8 characters") in three languages.
- One password field component with the eye, used by every password field: sign-in, change password (all three fields), reset, Telegram sign-in.
- Tests of 7 and 8 characters, a slip without a space, and the eye.
- The handbook pages that show a slip.

Not on the stop list:

- No migration.
- No change to `packages/calc` or to permissions.
- No new dependency (the eye icon comes from the icon set in use).
