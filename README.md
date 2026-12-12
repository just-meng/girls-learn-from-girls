# girls learn from girls

A tiny self-organised skill-sharing board for the SFB women's retreat. Everyone can add a skill, and with one tap say *I want to learn this* or *I can teach this*. Bubbles grow with demand. A skill with at least 1 teacher and 3 learners hops, ready for a session. Then a third option appears on it, *I will organise the session*, and everyone who signed up gets one email saying the skill is ready (see [Emails](#emails)).

No accounts and no server to run: the page is a **Google Apps Script web app**, and the data lives in a **Google Sheet** in the organiser's Drive.

## Identity

People sign in with their email. On their first visit they also pick a name, which is what the page shows, and which emails they want: when a skill is ready for a session, when a session is published (both ticked by default), and optionally only for skills they teach, learn or organise. The 👤 button changes these later, or signs out. Emails are stored in the sheet and never shown on the page; the organisers of a session get the addresses of its teachers and learners by email, for scheduling. Names are unique: if "Katharina" is taken, the second Katharina picks "Katharina S." The browser remembers who you are. This works on trust: there is no password, so anyone who knows someone's email could sign in as them.

## Deploy (once, ~5 min)

1. In Google Drive, create a new Google Sheet, e.g. *girls learn from girls*.
2. In the sheet: **Extensions → Apps Script**.
3. Replace the contents of `Code.gs` with this repo's `Code.gs`.
4. **+ → HTML**, name it `Index` (exactly), and paste this repo's `Index.html`.
5. **Deploy → New deployment →** type *Web app*, *Execute as:* **Me**, *Who has access:* **Anyone** → Deploy.
6. Authorise. Google asks to let the script edit the sheet and send email as you. It warns that the app is unverified, because it's your own script. Choose *Advanced → Go to … (unsafe)*.
7. Share the `…/exec` URL with participants.

The tabs `people`, `skills`, `links`, `categories`, `notified`, `sessions` and `history` are created on the first visit. `categories` starts with five entries (Methods & stats, Coding, Tools, Career, Communication). Participants can add more, up to 8, one per colour. The row order sets the colour order. To rename a category, edit its `name` in the `categories` tab; its skills follow, because `skills.categoryId` points at the category's `id` (`c1`, `c2`, …). Never edit the `id` column. A skill whose `categoryId` matches no row shows as grey "Other".

### Updating the code later

Paste the new files, then **Deploy → Manage deployments → ✎ → Version: New version → Deploy**. The URL stays the same.

## Organising a session

Nobody both teaches and learns the same skill: signing up for one drops the other. Once a skill is ripe, anyone signed in can tap *I will organise the session*, whether or not they also teach or learn it. They get a cheerful message and a checklist only organisers can tick: pick a date and time with the teachers and learners, agree format and length with the teacher, create the Zoom link. With every step ticked and a date, a host (whoever runs it on the day, not necessarily the organiser) and a Zoom link filled in, *Publish* puts them on the skill for everyone and emails the invitation to everyone who signed up. Changing a published session emails everyone again. Once the date has passed, the skill turns grey and becomes inactive: its dialog only records when it was held and who taught, organised and wanted to learn. *Reactivate* starts a new round from scratch: the session and every sign-up are cleared, the person reactivating signs up to learn or to teach (one of the two is required), and the next time it ripens, everyone gets the email again. The held session stays on the skill as one line under its description. Organisers sign in like everyone else, with the *Sign in* button.

The `sessions` tab holds one row per skill being organised: the ticked steps, the time (ISO, UTC), the Zoom link, whether it is published, and the host. When a skill is reactivated, its held session moves to the `history` tab: the time and the names of who taught, organised and wanted to learn, one name per line.

## Emails

When a skill first becomes ripe, the script sends one email from your Gmail account: to you, with everyone in the `people` tab who wants it in Bcc (the `ready` and `mine` columns; `TRUE`/`FALSE`, blank = the defaults for people who joined before the choice existed), so nobody sees the others' addresses. It goes out once per skill, even if someone leaves and the skill ripens again. The `notified` tab records which skills have had theirs; delete a row there to send it again on the next tap. Whoever signs up to organise a skill gets one email, to the address they signed up with, listing its teachers and learners with their email addresses. Anyone who signs up to teach or learn it later is emailed to its organisers. That is how organisers get addresses for scheduling: the page itself never shows them, because a name is all it takes to sign in. If Google's daily limit leaves no room for the contacts email, the person does not become organiser and sees why; a failed sign-up notice is only logged. Publishing a session sends the invitation the same way as the ripe email, every time it is published or changed. If Google's daily limit is too low to reach everyone, nothing is published and the organiser sees why.

Gmail limits how many recipients a script may email per day: 100 on a personal account, 1500 on Google Workspace (Google's quotas page; check yours). Each ripe email and each invitation counts once per person signed up; a contacts email or sign-up notice counts once per organiser. If the quota is too small, the email is skipped, the tap still counts, and the next tap on that skill tries again. Skipped sends are logged under **Executions** in the Apps Script editor.

## Looking after the data

Everything is in the sheet: read it, export it, or delete a row to moderate. The page caches the board for up to 60 s, so manual edits show up within a minute.

## Develop locally

```sh
node --test test/*.test.js      # server logic against an in-memory sheet
node test/preview.js --demo     # writes preview.html: the real page + real Code.gs, fake sheet
```

Open `preview.html` in a browser to try the design without deploying. Nothing is saved, and a reload resets it.
