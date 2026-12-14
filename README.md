# girls\* learn from girls\*

A safe space where women, trans, inter and non-binary scientists learn and grow together: a tiny self-organised skill-sharing board, first made for the SFB women's retreat. Everyone can add a skill, and with one tap say *I want to learn this* or *I can teach this*. Bubbles grow with demand. A skill with at least 1 teacher and 3 learners hops, ready for a session. Then a third option appears on it, *I will organise the session*, and everyone who wants to hear about it gets an email (see [Emails](#emails)). Organisers plan the session, publish it, and after it has happened the skill turns grey until someone reactivates it.

No passwords and no server to run: the page is a **Google Apps Script web app**, and the data lives in a **Google Sheet** in the organiser's Drive.

## Identity

People sign in with their email. On their first visit they also pick a name, which is what the page shows, and which emails they want: when a skill is ready for a session, when a session is published (both ticked by default), and optionally only for skills they teach, learn or organise. The 👤 button changes these later, or signs out. Emails are stored in the sheet and never shown on the page; the organisers of a session get the addresses of its teachers and learners by email, for scheduling. Names are unique: if "Katharina" is taken, the second Katharina picks "Katharina S." The browser remembers who you are. This works on trust, and less safely than it looks: the server only checks the name a request comes with, and names are public on the page, so someone who opens the browser's developer tools can act as anyone. Share the link only with people you trust until sign-in is verified.

## Deploy (once, ~5 min)

1. In Google Drive, create a new Google Sheet, e.g. *girls\* learn from girls\**.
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

All emails go out from the Google account that deployed the script (*Execute as: Me*), so replies come to you. The sender name shows as *girls\* learn from girls\**.

| Email | Goes to | When |
|---|---|---|
| Skill is ready | everyone who ticked *a skill is ready for a session*, in Bcc | the first time a skill ripens (once per skill; the `notified` tab records it, delete its row to send again) |
| Invitation / Changed | everyone who ticked *a session is published*, in Bcc | each time organisers publish or change a session |
| Contacts | the new organiser | on signing up to organise: every teacher and learner with their email address, for scheduling |
| New sign-up | the skill's organisers | when someone signs up to teach or learn a skill that has organisers |

People who ticked *only for skills I teach, learn or organise* get the first two only for those skills. The choices are the `ready`, `published` and `mine` columns of the `people` tab (`TRUE`/`FALSE`; blank means the defaults, for people who joined before the choice existed). Bcc emails are addressed to you, so recipients see your address in *To:* but not each other's. The page never shows email addresses, because without passwords anything on the page is readable by anyone; organisers get them by email instead.

Gmail limits how many recipients a script may email per day: 100 on a personal account, 1500 on Google Workspace (Google's quotas page; check yours). A Bcc email counts once per recipient. When the limit is reached:
- *Skill is ready* is skipped; the tap still counts, and the next tap on that skill tries again.
- *Invitation*: nothing is published, and the organiser sees why.
- *Contacts*: the person does not become organiser, and sees why.
- *New sign-up*: the sign-up still counts; the notice is lost.

Skipped sends are logged under **Executions** in the Apps Script editor.

## Looking after the data

Everything is in the sheet: read it, export it, or delete a row to moderate. The page caches the board for up to 60 s, so manual edits show up within a minute.

## Develop locally

```sh
node --test test/*.test.js      # server logic against an in-memory sheet
node test/preview.js --demo     # writes preview.html: the real page + real Code.gs, fake sheet
```

Open `preview.html` in a browser to try the design without deploying; sign in as e.g. `bea@example.org`, who organises. Nothing is saved, and a reload resets it.
