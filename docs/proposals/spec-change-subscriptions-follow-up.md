# Spec change proposal: the school's subscriptions, follow-up

Requested by the owner, 28 November 2026, in chat, after the spec review of the merged change (`docs/spec-changes.md`, 28 November 2026, the school's subscriptions). Status: **proposed; waiting for the owner.** Nothing under `docs/spec/` is changed by this file; the owner runs `/spec-change` when they agree. Task 11.28 started before this proposal (its plan in #406 was approved on 28 November 2026). This text follows that plan's decisions, so the spec says what 11.28 builds; it is applied after 11.28 merges.

## 0. Why

The spec review found that a builder of 11.28 would have to invent several rules. It asked for three must-fixes:

- **Today.** What "today" is for the due-soon and overdue marks.
- **Cancel and restore.** What exactly they do.
- **Export.** `12` says every list has one, and the spec did not exempt this list.

On the export, the owner answered in chat on 28 November 2026: **no export for now**. The rest of this proposal closes the review's should-fix points with the most reasonable reading, so the owner can confirm or change each one.

It also corrects a line of the earlier change log. That line said "invoice files and an export are for later", but the owner had not said this about the export at the time; it is the owner's choice now.

## 1. `03-school-setup.md`, Subscriptions: the whole section after the change

Changes against the text in force are marked **[new]** or **[changed]**. The field table keeps its order.

> ## Subscriptions
>
> The Super Admin keeps one list of what the school pays for regularly. It is a record only: the platform pays nothing and contacts no provider. **[changed]** No other page reads the list, and no other role sees it; the assistant reads and changes it for the Super Admin like any other action of the Super Admin (`02`, Assistant).
>
> | Field | Rules |
> | --- | --- |
> | Name | Required, at most 100 characters. |
> | Provider | Optional, at most 100 characters. **[changed]** |
> | Website | Optional: an address that begins with `http://` or `https://`, at most 500 characters. **[changed]** |
> | Purpose | Optional, what it is used for, at most 500 characters. **[changed]** |
> | Branch | One branch, or the whole school (the default). |
> | Plan and seats | Optional: the plan's name (at most 100 characters), and a whole number of seats of at least 1. **[changed]** |
> | Price and currency | Required. The price per billing period, 0 or more, in UZS (whole so'm) or USD (at most two decimal places). |
> | Billing | Monthly, yearly or one-time. |
> | Start date | Required. For a one-time purchase, the day it was bought. **[changed]** |
> | Next renewal | Required for monthly and yearly, after the start date. A one-time purchase has none. |
> | Auto-renews | Yes or no. A note only: the platform never moves the next renewal by itself. A renewal that has passed is overdue until "Renewed" is pressed or the date is edited. **[changed]** |
> | Responsible person | Optional, an active staff member. |
> | Account email | Optional: the email address the account is signed in with, at most 254 characters, with one `@`. It counts as contact data for the assistant (`02`, Assistant, Personal data and the model). A password, key or card number is never stored here. **[changed]** |
> | Notes | Optional, at most 1,000 characters. |
>
> The list shows the name, provider, branch, plan and seats, the price per period, the next renewal with the days left, auto-renews, the responsible person and the state. It opens on the active subscriptions, sorted by the next renewal, one-time purchases last.
>
> **[new]** Today is the date in the time zone of the branch the Super Admin works in (every branch is in Tashkent today). A renewal from today to 30 days ahead is marked as due soon, and one before today as overdue.
>
> **[changed]** It can be filtered by branch: a branch shows its own subscriptions and those of the whole school. It can be searched by name or provider.
>
> Above the list, the yearly cost of all the active subscriptions of the school, one total per currency, whatever the filter and the search show **[changed]** (owner, 28 November 2026): a monthly price counts 12 times, a yearly price once, a one-time purchase not at all. The two currencies are never added together.
>
> **[new]** The list has no export. An export, invoice files and reminders before a renewal are for later (owner, 28 November 2026).
>
> **[changed]** "Renewed" moves the next renewal of a monthly or yearly subscription forward by one billing period. "Cancel" archives the subscription with an end date that the Super Admin chooses: today by default, never before the start date. A cancelled subscription cannot be edited or renewed until it is restored. "Restore" makes it active again as it was, without the end date. Every change is in the audit log.
>
> Cases:
>
> | Case | Rule |
> | --- | --- |
> | A monthly subscription with the next renewal on or before the start date | Refused. |
> | A one-time purchase sent with a next renewal date | Refused. |
> | **[changed]** Changed from monthly or yearly to one-time | The form empties the next renewal and the save clears the stored one. A save that still sends one is refused. |
> | A USD price with three decimal places, or a UZS price with any decimal places | Refused. |
> | **[changed]** "Renewed" when the next month (monthly) or the same month next year (yearly) has no such day | Its last day is taken, and later renewals count from that date: 31 January, 28 February, 28 March. A different day is set by editing the next renewal. |
> | "Renewed" pressed twice, from two tabs | The second one is refused as outdated (record version), so the date moves only once. |
> | **[new]** "Renewed" on a one-time purchase, or on a cancelled subscription | Refused. |
> | **[new]** A renewal today, in 30 days, in 31 days, and yesterday | Due soon with 0 days left; due soon; not marked; overdue. |
> | **[new]** A cancelled subscription is edited | Refused; it is restored first. |
> | **[new]** A cancel with an end date before the start date | Refused. |
> | **[changed]** The responsible person leaves the school | The subscription keeps them, shown with a mark that they left. A new choice offers active staff only; a save that keeps the stored person is allowed. |
> | **[changed]** A branch is archived | Its subscriptions keep the branch, shown with the archived mark. A new choice offers branches in use only; a save that keeps the stored branch is allowed. |
> | A cancelled subscription | It drops out of the yearly total and the renewal marks, and shows under the cancelled switch with its end date. |
> | Any role other than the Super Admin, through a screen, the API, an integration key or the assistant | Refused. |

## 2. Other spec files

### 2.1 `02-roles-and-access.md`, Super Admin row

The Principal's row says "Views everything in the branch", so the Super Admin row says the list is the Super Admin's alone:

- From: "and keeps the list of the school's subscriptions (`03`, Subscriptions)."
- To: "and keeps and alone sees the list of the school's subscriptions (`03`, Subscriptions)."

### 2.2 `12-ux-standards.md`, One pattern everywhere, Lists

So the two files say the same:

- After "…and a side panel that opens a record without leaving the list.", add: "The list of the school's subscriptions has no export (`03`, Subscriptions)."

### 2.3 `01-overview.md`, the row "Not planned"

The same line as `11` and `15`:

- After "Texnik topshiriq REV02 already describes them.", add: "The list of the school's own subscriptions (`03`, Subscriptions) is a record, not finance."

### 2.4 `docs/spec-changes.md`

- A new entry for this change.
- The earlier entry's "Not changed" line is history and stays as written. The new entry says what it corrects: the export was not the owner's choice then, and is now (no export for now).

## 3. `docs/build-plan.md`, task 11.28

No change. 11.28 was planned before this proposal and decided these points itself; its plan (#406, "Decided without the owner") matches this text:

- 6: today, from the branch of the request;
- 7: month ends;
- 8: cancel and restore;
- 9: the record version;
- 11: the field limits;
- 15: the totals of the whole school.

It also builds no export, and its area `subscriptions` has no `export` action.

If 11.28's code review changes one of these, this proposal follows the merged code before it is applied.

## 4. Not changed

- Super Admin only.
- UZS and USD.
- Reminders, invoice files and an export later.
- The yearly total outside `packages/calc`.
- No migration exists yet; the table is built by 11.28.
