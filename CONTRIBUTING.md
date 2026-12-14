# Contributing

Thank you for helping! girls\* learn from girls\* is community-driven: no one person decides or does everything, and every contribution counts, from a typo fix to a new feature. Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Without writing code

- **Report a problem or suggest an idea:** open an [issue](https://github.com/just-meng/girls-learn-from-girls/issues) (needs a free GitHub account), or email girls.learn.from.girls@gmail.com.
- **Improve the wording** of the page, the README or the code of conduct: small text changes are welcome as pull requests too (see below). On GitHub you can edit a file directly in the browser with the ✎ button; GitHub then makes the fork and the pull request for you.

## What you need

- **[Node.js](https://nodejs.org)**, version 22 or newer (the "LTS" download is fine). Nothing else: the project has no dependencies, so there is no `npm install`.
- **[Git](https://git-scm.com)**, and a free **GitHub** account.

## Get the code

You don't have write access to this repository, so you work on your own copy on GitHub (a **fork**), and later ask for your changes to be merged (a **pull request**). Do this once:

1. On the [repository page](https://github.com/just-meng/girls-learn-from-girls), click **Fork**. GitHub makes a copy under your account.
2. Download your fork, and connect it to the original so you can pick up later changes:
   ```sh
   git clone https://github.com/YOUR-NAME/girls-learn-from-girls.git
   cd girls-learn-from-girls
   git remote add upstream https://github.com/just-meng/girls-learn-from-girls.git
   ```

(Only want to look around, not change anything? `git clone https://github.com/just-meng/girls-learn-from-girls.git` is enough; you can still fork later.)

All commands below run in this `girls-learn-from-girls` folder.

## How the project is built

| File | What it is |
|---|---|
| `Code.gs` | the server: a Google Apps Script that keeps the data in a Google Sheet and sends the emails |
| `index.html` | the whole page: HTML, CSS and JavaScript in one file, served by GitHub Pages; it talks to `Code.gs` over the web |
| `CODE_OF_CONDUCT.md` | the code of conduct; the page shows a copy of it |
| `tools/build.js` | copies `CODE_OF_CONDUCT.md` into `index.html` |
| `test/code.test.js` | the tests, run against an in-memory stand-in for Google's services (`test/gas-mock.js`) |
| `test/preview.js` | builds a local preview of the page |

## See the page on your computer

You don't need a Google account for this. Run:

```sh
node test/preview.js --demo
```

This writes `preview.html`: the real page and the real `Code.gs`, running in your browser against example data instead of a Google Sheet. Open it by double-clicking it, or drag it into a browser window. Nothing is saved; reloading starts over.

- To act as someone, click **Sign in or register** and use `bea@example.org` (she organises a session), `admin@x.org` (the admin, who can post tasks), `new@example.org` (invited, not registered yet), or any other address (to try being approved).
- There is no real email in the preview: sign-in links and approval requests appear in a box at the bottom left. Click **Open the link** in it.
- Without `--demo` the board starts empty.

After changing `index.html` or `Code.gs`, run the command again and reload the page.

## Run the tests

```sh
node --test test/*.test.js
```

All of them should pass (`ℹ fail 0` at the end). They cover the server's rules (who may do what, which emails go out), and check that the page's script is valid and shows the current code of conduct.

If you change `CODE_OF_CONDUCT.md`, also run `node tools/build.js`, which copies it into `index.html`; the tests remind you if you forget.

Once merged, a change to `index.html` is live on GitHub Pages a minute later; a change to `Code.gs` needs the admin to redeploy it in Google Apps Script.

## Make a change and propose it

1. Start from the latest version, on a new branch named after your change:
   ```sh
   git switch main
   git pull upstream main
   git switch -c fix-typo-in-welcome
   ```
2. Make your change. Check it in the preview and run the tests (see above).
3. Save it as a commit:
   ```sh
   git add index.html          # the files you changed
   git commit -m "Fix a typo in the welcome dialog"
   ```
4. Upload the branch to your fork:
   ```sh
   git push -u origin fix-typo-in-welcome
   ```
5. On GitHub, your fork now shows **Compare & pull request**. Click it, describe what you changed and why, and submit.

Someone will look at it, may ask questions or suggest changes (push more commits to the same branch to update the pull request), and merges it. The admin then deploys the new version.

With the [GitHub CLI](https://cli.github.com), forking and cloning is one command, `gh repo fork just-meng/girls-learn-from-girls --clone`, and so is the pull request, `gh pr create`.

## What makes a good change

- **One change per commit**, with a message saying what it does and, if it isn't obvious, why: "Show the date on past sessions", not "updates".
- **Change behaviour, add a test:** a new rule in `Code.gs` gets a row in the tests that fails without your change.
- **Keep it small.** A focused pull request is quicker to review. For something bigger, open an issue first so we can talk it through.
- **Write for everyone.** The page is read by people with different first languages and neurotypes: short sentences, plain words.
