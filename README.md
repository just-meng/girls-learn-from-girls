# girls\* learn from girls\*

A safe space where female, trans, inter and non-binary scientists learn and grow together: a tiny self-organised skill-sharing board, first made for the 4th SFB women's retreat. Everyone can add a skill, and with one tap say *I want to learn this* or *I can teach this*. Bubbles grow with demand. A skill with at least 1 teacher and 3 learners hops, ready for a session. Then a third option appears on it, *I will organise the session*, and everyone who wants to hear about it finds it in the next morning email (see [Emails](#emails)). Organisers plan the session, publish it, and after it has happened the skill turns grey until someone reactivates it.

No passwords and no server to run: the page is a **Google Apps Script web app**, and the data lives in a **Google Sheet** in the organiser's Drive.

## Identity

Anyone with the link can look at the board, but only approved members see names, hosts and Zoom links; everyone else sees the skills and how many people teach, learn and organise each (the server leaves the rest out, see `public_` in `Code.gs`). Taking part has two steps. **1. Verify the address:** people type their email and get a one-time sign-in link; it works once, within 30 minutes. Opening it stores a random key in that browser, and every action sends the key: the server works out who is acting from the key, never from a name the page sends. There are no passwords; a new device or a cleared browser needs a new link. **2. Approval:** an address on the `allowed` tab (which you fill in by hand, e.g. with the retreat participants) is approved already. Anyone else waits, and asks a member by entering the member's email; the page answers "if they're registered, they'll get your request" either way, so nobody can test who is a member. The member gets an Approve link. People who know no one write one line about themselves, and the request goes to the host account instead. Each newcomer has 3 requests to members and 3 to the host. Approving adds the address to `allowed` with `approved by …` in its note, and emails the newcomer that they are in; every request is kept in the `requests` tab. Links to addresses not on the list are capped at 10 per ~6 hours, so nobody can use the app to flood inboxes or the daily email allowance. On their first visit approved people pick a name, which is what the page shows (a nickname is fine), and which emails they want: when a skill is ready for a session, when a session is published (both ticked by default), and optionally only for skills they teach, learn or organise. The 👤 button changes these later, or signs out. Email addresses are stored in the sheet and never shown on the page; the organisers of a session get the addresses of its teachers and learners by email, for scheduling. Names are unique: if "Katharina" is taken, the second Katharina picks "Katharina S." To sign one browser out, delete its row in the `keys` tab; taking an address off `allowed` stops that person's actions and emails until someone approves them again.

## Deploy (once, ~5 min)

1. In Google Drive, create a new Google Sheet, e.g. *girls\* learn from girls\**.
2. In the sheet: **Extensions → Apps Script**.
3. Replace the contents of `Code.gs` with this repo's `Code.gs`.
4. **+ → HTML**, name it `Index` (exactly), and paste this repo's `Index.html`.
5. **Deploy → New deployment →** type *Web app*, *Execute as:* **Me**, *Who has access:* **Anyone** → Deploy.
6. Authorise. Google asks to let the script edit the sheet and send email as you. It warns that the app is unverified, because it's your own script. Choose *Advanced → Go to … (unsafe)*.
7. Add the addresses you want approved from the start to the `allowed` tab (column `email`, one per row; it is created on the first visit, or create it yourself with the headers `email`, `note`, `added`).
8. Turn on the morning email: in the Apps Script editor, pick `setupDigest` in the function menu and click **Run**, then approve the new permission. Running it again does nothing. (**Triggers**, the clock icon, should now list `sendDigest`, daily at 8.)
9. Share the `…/exec` URL with participants.

The tabs `allowed`, `requests`, `logins`, `keys`, `people`, `tasks`, `helpers`, `skills`, `links`, `categories`, `notified`, `sessions` and `history` are created on the first visit. `categories` starts with five entries (Methods & stats, Coding, Tools, Career, Communication). Participants can add more, up to 8, one per colour. The row order sets the colour order. To rename a category, edit its `name` in the `categories` tab; its skills follow, because `skills.categoryId` points at the category's `id` (`c1`, `c2`, …). Never edit the `id` column. A skill whose `categoryId` matches no row shows as grey "Other".

### Updating the code later

Paste the new files, then **Deploy → Manage deployments → ✎ → Version: New version → Deploy**. The URL stays the same.

## Organising a session

Nobody both teaches and learns the same skill: signing up for one drops the other. Once a skill is ripe, anyone signed in can tap *I will organise the session*, whether or not they also teach or learn it. They get a cheerful message and a checklist only organisers can tick: pick a date and time with the teachers and learners, agree format and length with the teacher, create the Zoom link. With every step ticked and a date, a host (whoever runs it on the day, not necessarily the organiser) and a Zoom link filled in, *Publish* puts them on the skill for everyone and emails the invitation to everyone who signed up. Changing a published session emails everyone again. Once the date has passed, the skill turns grey and becomes inactive: its dialog only records when it was held and who taught, organised and wanted to learn. *Reactivate* starts a new round from scratch: the session and every sign-up are cleared, the person reactivating signs up to learn or to teach (one of the two is required), and the next time it ripens, everyone gets the email again. The held session stays on the skill as one line under its description.

The `sessions` tab holds one row per skill being organised: the ticked steps, the time (ISO, UTC), the Zoom link, whether it is published, and the host. When a skill is reactivated, its held session moves to the `history` tab: the time and the names of who taught, organised and wanted to learn, one name per line.

## Tasks: asking for help

The host (whoever signs in with the Google account the app runs as) can post tasks they need help with: tap ＋, type the task, and choose *Post as a task I need help with*. Tasks show as large violet bubbles that hop, ahead of the skills, and only to approved members. A member taps one and then *I'll help*; the host finds the helper's name and address in the next morning email; members see new tasks in theirs (several people can help, and tapping again takes the offer back). The host's own view of a task lists the helpers and has *Done: remove the task*. Tasks live in the `tasks` tab, helpers in `helpers`.

## Emails

All emails go out from the Google account that deployed the script (*Execute as: Me*), so replies come to you. The sender name shows as *girls\* learn from girls\**.

**The morning email.** Most news is collected in the `outbox` tab and sent once a day at 8:00 (script time zone): one email per person, with only the news for them, and none on days without news.

| News | In the morning email of |
|---|---|
| A skill is ready for a session (once per skill; the `notified` tab records it) | everyone who ticked *a skill is ready for a session* |
| A session is published, or changed (changes before the morning are one item, with the latest details) | everyone who ticked *a session is published* |
| Help wanted: a new task | every member who gets any news (not the host) |
| New sign-up for a skill you organise, with their address | that skill's organisers at the time |
| Someone will help with your task, with their address | the host |

People who ticked *only for skills I teach, learn or organise* get the first two only for those skills. The choices are the `ready`, `published` and `mine` columns of the `people` tab (`TRUE`/`FALSE`; blank means the defaults, for people who joined before the choice existed).

**Sent at once**, because someone is waiting for them: sign-in links, approval requests and "You're in", the contacts email a new organiser gets (every teacher and learner with their address, for scheduling), and the invitation for a session less than a day away (in Bcc to everyone who wants sessions, addressed to you, so they see your address but not each other's). The page never shows email addresses, because without passwords anything on the page is readable by anyone; organisers get them by email instead.

Gmail limits how many recipients a script may email per day: 100 on a personal account, 1500 on Google Workspace (Google's quotas page; check yours). The morning email and the short-notice invitation always leave 20 of the day's allowance for sign-in links, approvals and the other one-to-one emails. When the limit is reached:
- The morning email is not sent; the news waits for the next morning.
- A short-notice invitation: nothing is published, and the organiser sees why.
- *Contacts*: the person does not become organiser, and sees why.

Skipped sends are logged under **Executions** in the Apps Script editor.

## Looking after the data

Everything is in the sheet: read it, export it, or delete a row to moderate. The page caches the board for up to 60 s, so manual edits show up within a minute.

## Develop locally

```sh
node --test test/*.test.js      # server logic against an in-memory sheet
node test/preview.js --demo     # writes preview.html: the real page + real Code.gs, fake sheet
```

Open `preview.html` in a browser to try the design without deploying: sign in as `bea@example.org` (an organiser), `new@example.org` (on the list, not joined yet), or any other address to try being approved. There is no real email in the preview, so sign-in and approval emails show up as a box at the bottom left. Nothing is saved, and a reload resets it.
