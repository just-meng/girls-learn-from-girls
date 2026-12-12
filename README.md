# girls learn from girls

A tiny self-organised skill-sharing board for the SFB women's retreat. Everyone can add a skill, and with one tap say *I want to learn this* or *I can teach this*. Bubbles grow with demand. A skill with at least 1 teacher and 3 learners hops, ready for a session. Then a third option appears on it, *I will organise the session*, and everyone who signed up gets one email saying the skill is ready (see [Emails](#emails)).

No accounts and no server to run: the page is a **Google Apps Script web app**, and the data lives in a **Google Sheet** in the organiser's Drive.

## Identity

People type a name. On their first visit they also leave an email, which is stored in the sheet and never shown on the page. Names are unique: if "Katharina" is taken, the second Katharina picks "Katharina S." The browser remembers who you are. On a new device you type your name again. This works on trust: nothing stops someone from typing another person's name.

## Deploy (once, ~5 min)

1. In Google Drive, create a new Google Sheet, e.g. *girls learn from girls*.
2. In the sheet: **Extensions → Apps Script**.
3. Replace the contents of `Code.gs` with this repo's `Code.gs`.
4. **+ → HTML**, name it `Index` (exactly), and paste this repo's `Index.html`.
5. **Deploy → New deployment →** type *Web app*, *Execute as:* **Me**, *Who has access:* **Anyone** → Deploy.
6. Authorise. Google asks to let the script edit the sheet and send email as you. It warns that the app is unverified, because it's your own script. Choose *Advanced → Go to … (unsafe)*.
7. Share the `…/exec` URL with participants.

The tabs `people`, `skills`, `links`, `categories` and `notified` are created on the first visit. `categories` starts with five entries (Methods & stats, Coding, Tools, Career, Communication). Participants can add more, up to 8, one per colour. The row order sets the colour order. To rename a category, edit its `name` in the `categories` tab; its skills follow, because `skills.categoryId` points at the category's `id` (`c1`, `c2`, …). Never edit the `id` column. A skill whose `categoryId` matches no row shows as grey "Other".

### Updating the code later

Paste the new files, then **Deploy → Manage deployments → ✎ → Version: New version → Deploy**. The URL stays the same.

## Organising a session

Once a skill is ripe, anyone can tap *I will organise the session*, and gets a cheerful message for it. Their name shows on the skill, so the teachers and learners know whom to talk to.

## Emails

When a skill first becomes ripe, the script sends one email from your Gmail account: to you, with everyone in the `people` tab in Bcc, so nobody sees the others' addresses. It goes out once per skill, even if someone leaves and the skill ripens again. The `notified` tab records which skills have had theirs; delete a row there to send it again on the next tap.

Gmail limits how many recipients a script may email per day: 100 on a personal account, 1500 on Google Workspace (Google's quotas page; check yours). Each ripe email counts once per person signed up. If the quota is too small, the email is skipped, the tap still counts, and the next tap on that skill tries again. Skipped sends are logged under **Executions** in the Apps Script editor.

## Looking after the data

Everything is in the sheet: read it, export it, or delete a row to moderate. The page caches the board for up to 60 s, so manual edits show up within a minute.

## Develop locally

```sh
node --test test/*.test.js      # server logic against an in-memory sheet
node test/preview.js --demo     # writes preview.html: the real page + real Code.gs, fake sheet
```

Open `preview.html` in a browser to try the design without deploying. Nothing is saved, and a reload resets it.
