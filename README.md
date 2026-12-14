# girls\* learn from girls\*

A safe space where female, trans, inter and non-binary scientists learn and grow together: a small skill-sharing board, first made for the 4th SFB women's retreat. It runs as a **Google Apps Script web app**; the data lives in a **Google Sheet** in the admin's Drive.

## How it works

- **Skills are bubbles.** Add one, then tap *I want to learn*, *I can teach* or *I will organise the session*. Bubbles grow with interest; with 1 teacher and 3 learners a skill is ready and hops.
- **Organisers** get the teachers' and learners' email addresses, tick a short checklist and publish the date, host and Zoom link. After the date the skill turns grey; *Reactivate* starts a new round and keeps the old one as a line of history.
- **Tasks** are big violet bubbles: things the admin needs help with. Members tap *I'll help*.
- **Who sees what:** anyone with the link sees the skills and counts. Only approved members see names, Zoom links and tasks.

## Signing in

1. **Verify:** type your email, open the one-time link we send (30 minutes). That browser stays signed in; no passwords, no Google account.
2. **Approval:** addresses on the `allowed` tab are in at once. Anyone else asks a member by email (the answer never reveals who is a member), or writes one line to the admin. The approver gets an *Approve* link; the newcomer gets "You're in".

## Emails

One **morning email** at 8:00, only on days with news, with what each person chose: skills ready, sessions published, help wanted; organisers also get new sign-ups, the admin gets help offers. **Sent at once:** sign-in links, approvals, an organiser's contact list, and invitations for sessions less than a day away. Big emails always leave 20 of the daily allowance (~100 recipients on a free account) for sign-ins.

## Deploy

1. Use a **dedicated Google account** for the app (emails go out from it). Create a Google Sheet there.
2. **Extensions → Apps Script.** Paste `Code.gs`; add an HTML file named `Index` with `Index.html`.
3. **Deploy → New deployment → Web app**, *Execute as:* Me, *Who has access:* Anyone. Authorise (the "unverified app" warning is expected for your own script).
4. Run `setupDigest` once from the editor to switch on the morning email.
5. Add the retreat participants' addresses to the `allowed` tab, then share the `…/exec` link.

To update: paste the new files, then **Manage deployments → ✎ → New version**.

## The sheet

All tabs are created on first use. Edit by hand to moderate: delete a row to remove something, take an address off `allowed` to lock someone out, rename a category in `categories` (never change ids). Changes show within a minute.

## Develop

```sh
node --test test/*.test.js      # all server logic, against an in-memory sheet
node test/preview.js --demo     # preview.html: the real page and Code.gs with example data
```

In the preview, sign in as `bea@example.org` (organiser), `admin@x.org` (admin) or any other address; emails appear in a box at the bottom left.
