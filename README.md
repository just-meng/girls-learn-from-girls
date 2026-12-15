# girls\* learn from girls\*

A safe space where female, trans, inter and non-binary scientists learn and grow together: a small skill-sharing board, first made for the 4th SFB women's retreat. The page is served by **GitHub Pages** (https://just-meng.github.io/girls-learn-from-girls/); its server is a **Google Apps Script web app**, and the data lives in a **Google Sheet** in the admin's Drive.

## What it does

- Members add skills they want to learn or can teach, and volunteer to organise sessions. With 1 teacher and 3 learners a skill is ready for a live session and hops. Organisers publish the date and Zoom link; after the date the skill is archived.
- The admin posts tasks they need help with.
- Anyone with the link sees the skills; only members see names, Zoom links and tasks.
- It is community-driven: no one person decides or does everything, and that includes this code. Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). The [code of conduct](CODE_OF_CONDUCT.md) applies to the board and to this repository.

## Registration

People register with their email address and a display name (no Google account or password needed: they sign in with a link emailed to them). Addresses on the `allowed` tab (e.g. the retreat participants) are approved at once; anyone else is approved by an existing member or by the admin. When registering, people choose which news they want in the daily email (all skills or only their own); they can change it later.

## Emails

All emails go out from the admin's Google account.

**Daily, at 8:00** (one email per member, only on days with news for them, as chosen at registration):
- skills that are ready for a live session
- sessions that were published or changed
- new tasks from the admin
- to organisers: new sign-ups for their skill
- to the admin: offers to help with a task

**At once:**
- registration links and approvals
- an organiser's contact list, when they sign up to organise
- invitations to sessions less than a day away

A free Google account can email about 100 recipients a day; the daily email always leaves 20 of them for registrations.

## Deploy

**The server (Google):**

1. Use a **dedicated Google account** for the app, in a **private window or its own browser profile** where no other Google account is signed in. (With several accounts signed in, *Extensions → Apps Script* opens under the default one and says the file cannot be opened.) Create a Google Sheet there.
2. **Extensions → Apps Script.** Paste `Code.gs` (it is the only file needed there). In **Project Settings**, set the time zone (e.g. Europe/Berlin): the daily email goes out at 8:00 in it.
3. **Deploy → New deployment → Web app**. *Description:* a label only you see, to tell versions apart (e.g. "first version"). *Execute as:* Me, *Who has access:* Anyone. Authorise (the "unverified app" warning is expected for your own script). Copy the web app URL (ending in `/exec`).
4. Switch on the daily email, once: in the editor's toolbar, pick `setupDigest` in the function menu (next to ▷ Run), click **Run** and allow the new permission. The clock icon (**Triggers**) should now list `sendDigest`, daily at 8. The timer stays through all later versions; running it again does nothing.
5. Add the addresses to approve from the start to the `allowed` tab.

**The page (GitHub):**

6. Put the `/exec` URL into `index.html` (`const SERVER = '…'`), commit and push. `PAGE_URL` in `Code.gs` must be the page's address, for the links in emails.
7. In the repository: **Settings → Pages → Deploy from a branch**, branch `main`, folder `/ (root)`, **Save**. After a minute the board is at the page's address; share that link.

**Updating:** a change to `index.html` goes live a minute after pushing. A change to `Code.gs` (or `appsscript.json`, which holds the time zone and web app settings) is deployed automatically once that is set up (below); by hand: paste it, then **Manage deployments → ✎ → Version: New version**, with a description of what changed. The `/exec` URL stays the same (a *New deployment* would make a new one).

### Automatic deploys of the server

The workflow `.github/workflows/deploy-server.yml` runs on every push to `main` that changes `Code.gs` or `appsscript.json`: it runs the tests and, if they pass, uploads both files with [clasp](https://github.com/google/clasp) and deploys them as a new version of the existing web app. See it under the repository's **Actions** tab. One-time setup:

1. As the admin account, switch on **Google Apps Script API** at https://script.google.com/home/usersettings.
2. On your computer: `npm install -g @google/clasp@2.4.2`, then `clasp login`, and sign in as the admin account in the browser window that opens. This writes `~/.clasprc.json`.
3. In the repository: **Settings → Secrets and variables → Actions**.
   - *Secrets* → **New repository secret** `CLASPRC_JSON`: the whole contents of `~/.clasprc.json`.
   - *Variables* → **New repository variable** `SCRIPT_ID`: in Apps Script, **Project Settings → Script ID**.
   - *Variables* → `DEPLOYMENT_ID`: in Apps Script, **Deploy → Manage deployments**, the deployment's ID (starts with `AKfycb`).
4. Try it: **Actions → Deploy the server → Run workflow**.

The secret is a login for the admin account. GitHub never gives it to pull requests from forks, so only people with write access to this repository can use it. To revoke it, remove clasp under the admin account's Google security settings (third-party access).

## Looking after the data

All tabs are created on first use. Moderate by editing the sheet: delete a row to remove something, take an address off `allowed` to lock someone out, rename a category in `categories` (never change ids). Changes show within a minute.

## Develop

```sh
node --test test/*.test.js      # all server logic, against an in-memory sheet
node test/preview.js --demo     # preview.html: the real page and Code.gs with example data
node tools/build.js             # after editing CODE_OF_CONDUCT.md: copies it into index.html
```

In the preview, use `bea@example.org` (an organiser), `admin@x.org` (the admin) or any other address; the emails appear in a box at the bottom left. Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Contact

The admin: girls.learn.from.girls@gmail.com

## Licence

[MIT](LICENSE).
