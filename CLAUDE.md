# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A small skill-sharing board. `index.html` is the whole page (HTML/CSS/JS in one file, served by GitHub Pages); `Code.gs` is its server (one Google Apps Script web app, data in a Google Sheet). No dependencies and no `npm install`. You need Node 22 or newer.

## Commands

```sh
node --test test/*.test.js                                  # all tests (server logic against an in-memory sheet)
node --test --test-name-pattern="toggle twice" test/*.test.js   # tests whose name matches
node test/preview.js --demo     # writes preview.html: the real page + real Code.gs in the browser, with example data
node test/preview.js --demo --artifact   # writes prototype.html (body only, for a claude.ai artifact)
node tools/build.js             # after editing CODE_OF_CONDUCT.md: copies it into index.html
```

`preview.html` and `prototype.html` are generated and gitignored. Rebuild them after any change to `index.html` or `Code.gs`. In the preview, sign in as `bea@example.org` (an organiser), `admin@x.org` (the admin) or `new@example.org` (invited, not registered). Emails show in a box at the bottom left.

## Architecture

**Page ↔ server.** The page calls `api(fn, ...args)` (`index.html`, near `const SERVER`). In production that is a `fetch` POST of `{fn, args}` to the `/exec` URL, with `credentials: 'omit'` and a plain-text body, so the browser sends no CORS preflight. `doPost` in `Code.gs` dispatches only to functions listed in the `API` object and answers `{ok, result}` or `{ok: false, error: err.message}`. Errors thrown in `Code.gs` are shown to users as they are, so write them as plain, friendly sentences. The preview supplies `google.script.run` instead, which calls `Code.gs` directly in the browser. A test checks that the page only calls functions in `API`. To expose a new server function, add it to `API`.

**Identity.** The page never says who someone is. Every API call takes a `key` as its first argument. `me_(key)` resolves it through the `keys` tab to an email, then checks the `allowed` tab, then the `people` tab, and every write starts there. Sign-in: `requestLink` emails a one-time `?login=` token, and `redeem` turns it into a key. Newcomers not on `allowed` ask a member for approval (`askApproval` / `approve`, `?approve=` token). The admin is whoever deploys the script (`Session.getEffectiveUser()`, see `isAdmin_`).

**Data.** One sheet tab per entity. Their columns are listed in `SHEETS` at the top of `Code.gs`, and the header comment there documents every tab. Tabs are created on first use. `rows_()` adds the headers of newer columns to tabs made by older versions. So when you **add a column, append it to the end** of its `SHEETS` entry, and update the header comment. Skills refer to categories by id, so the admin can rename a category in the sheet. Strings that start with `= + - @` are stored with a `'` prefix (`safe_`) so Sheets doesn't run them as formulas.

**Requests and caching.** `fresh_()` clears the per-request tab memo (`memo_`). Writes go through `locked_(key, fn)`: it takes the script lock, re-reads, runs the write, flushes, clears the cached `'state'`, and returns the new `getState(key)`. `getState` returns a JSON *string*, and anyone who isn't a member gets `public_()`, which has no names, Zoom links or tasks. Emails stay in the sheet and are never sent to the page. Tests check both rules.

**Emails.** Some go out at once (sign-in links, approvals, the organiser's contact list, invitations less than a day away). The rest wait in the `outbox` tab (`queue_`) for `sendDigest`, which runs daily at 8:00 (trigger set up once with `setupDigest`). `mailAll_` keeps `MAIL_RESERVE` of the ~100/day quota for one-to-one emails. Rules shared with the page (`RIPE`, `CHECKS`, `MAX_CATEGORIES`, `PREF_DEFAULTS`) reach it through `rules_()` in `getState`, so they are defined in one place.

**Code of conduct.** `CODE_OF_CONDUCT.md` is the file to edit. `tools/build.js` writes a copy into `index.html` between `<!-- coc:start -->` and `<!-- coc:end -->`. A test fails when the copy is out of date.

## Tests

`test/code.test.js` runs `Code.gs` in a `vm` context on top of `test/gas-mock.js`, in-memory stand-ins for `SpreadsheetApp`, `MailApp`, `CacheService` and the rest. `test/preview.js` also loads the mock, in the browser. Most behaviour is covered by the table-driven `CASES` array. Each case replays `steps` on a fresh sheet, then compares a compact `summary()` of the board (`expect`, only the keys it lists) or the error of the last step (`error`). The step format:
- Steps name **people, not keys**: `['toggle', 'Bea', skillId, 'learn']`. `['join', name, email, ...prefs]` signs the person in and registers them.
- `'0000000n'` means the n-th skill added and `'Tn'` the n-th task (real ids are UUIDs).
- Pseudo-steps: `sheetInit` / `sheetEdit` / `sheetDelete` (an old tab, or the admin editing the sheet by hand), `quota`, `digest` (runs the 8:00 email), `try` (a call expected to fail; the case then checks what it left behind).

To test a new rule, add a row to `CASES`. Sign-in and approval have their own small tables further down.

## Deploying

- `index.html` is live on GitHub Pages about a minute after a push to `main`.
- `.github/workflows/deploy-server.yml` runs the tests on every push to `main` that changes `Code.gs` or `appsscript.json`. If they pass, it pushes both files with clasp 2.4.2 and deploys them as a new version of the existing deployment, so the `/exec` URL stays the same. `.claspignore` limits the push to those two files.
- `PAGE_URL` in `Code.gs` and `SERVER` in `index.html` point at each other. They change only if the page or the deployment moves.

## Style

The page is read by people with different first languages and neurotypes: user-facing text uses short sentences and plain words (CONTRIBUTING.md). Make one change per commit, with a message that says what it does (see `git log`).
