# Zichuan Wang's homepage

An English academic homepage for https://zichuan517.github.io/.
The avatar's sun is a discreet entrance to the Diary. Its calendar and
writing dates are public; diary titles and text require a password.

## Local setup and preview

Install Node.js **22.12.0 or later**, then run `npm ci` once in this folder.
Run `npm run preview` and open **http://127.0.0.1:4173/**. Press Ctrl+C to stop.
The preview serves only a generated public deployment folder, so private
drafts are inaccessible even when they are inside this project.
If preview is already running, regenerate with `npm run diary:build`, then
run `npm run site:build` and refresh the browser to see your latest changes.

On Windows, use `npm.cmd` in place of `npm` if PowerShell blocks npm.ps1.
The public calendar can still be opened directly as HTML, but encrypted
reading needs HTTPS or the localhost preview server.

## Write a private diary entry

1. Create `diary/entries/YYYY-MM-DD.md` locally, on any date you want.
   There is no daily writing requirement. Everything in that directory
   except `.gitkeep` is ignored by Git, including drafts and editor backups.
2. Use the first `# Heading` as the title; without it, the date is the title.
   Write in English, Chinese, or both. Lists, emphasis, quotes, code and
   ordinary links are supported. Raw HTML remains inert text.
3. Run **`npm run diary:build`** in an interactive terminal. On the first
   nonempty build, choose and confirm a password; later builds ask for the
   current password. Input is hidden. Use a password-manager-generated
   random password of at least 20 characters and keep a safe backup.
4. Run **`npm run preview`** to review the public calendar and unlock an entry.
5. Publish the generated public assets using the procedure below. Never
   upload the whole working directory through a file upload interface.

The encryption command never accepts passwords as command-line arguments
and never writes them to files. There is no password reset service. Do not
paste your real password into a chat, a command, source code or a Git commit.

Builds and staging are serialized with `diary/.build.lock`. If a process
is interrupted and leaves that ignored lock file behind, first confirm
that no diary build/staging process is running, then remove the lock and
retry. A missing encrypted archive or inconsistent metadata is an error;
restore the verified files from backup/Git rather than reinitializing.

Your private `.md` files stay editable in this folder. Git ignore rules
do not remove files already committed to Git; the generator refuses tracked
drafts. Never force-add private drafts. Back them up separately: a Git clone
contains ciphertext, not the ignored original Markdown.

Markdown images and private attachments are not supported in this first
release. The generator rejects image references so that a public image is
not accidentally treated as private. Public course files in `uploads/`
remain public.

### Edit, remove and change password

- **Edit:** change a local Markdown file and run `npm run diary:build` again.
  Unchanged entries retain their existing ciphertext.
- **Missing drafts:** a normal build preserves published entries without a
  local Markdown file. This protects a fresh clone from erasing the archive.
- **Remove:** after deleting the intended local drafts, run
  `npm run diary:build -- --prune`. This explicitly removes **every** published
  date lacking a local draft. Use it only on your complete local draft copy;
  do not use it on a fresh clone without the drafts.
- **Change password:** run `npm run diary:rekey`. Enter the current password,
  then the new password twice. All retained entries are re-encrypted, even
  when some original Markdown files are absent locally. Changing the password
  cannot revoke old downloaded ciphertext or content already read.
  An empty archive has no established password; after pruning all entries,
  the next nonempty build asks you to choose and confirm a password again.

### How confidentiality works

Local generation renders Markdown in memory, then encrypts the title and
body with AES-256-GCM. PBKDF2-HMAC-SHA-256 uses 600000 iterations and a random
32-byte salt; each changed entry uses a fresh random 12-byte IV and a
128-bit authentication tag. Version and public date are authenticated.

The public `diary/encrypted.json` contains configuration and encrypted
entries together, so password changes replace them as a single atomic
file. `diary/entries.js` contains dates and generic reader URLs, not titles
or summaries. The website source, writing dates, ciphertext lengths and
repository activity remain public.

The reader sends no password to a server and stores no password, key or
decrypted text in browser storage. A key stays in memory within that page.
Refresh or **Lock diary** removes the unlocked state. Use a trusted browser
and device; a compromised site publisher or malicious browser extension
could still capture input. Public ciphertext can be downloaded for offline
password guessing, so a strong password is essential.

## Publish on GitHub Pages

1. After writing or editing, run `npm run diary:build` locally. Review your
   Git changes; commit the encrypted file, date index and program changes.
   Private drafts must never appear in `git status` as files to commit.
2. Run **`npm run site:build`**. The ignored `dist/` folder contains only an
   explicit public allowlist: the homepage, icon, styles, course uploads,
   Diary program, date index and encrypted archive. It excludes drafts,
   old plaintext Diary articles, dependencies, tests, logs and private docs.
3. Push the reviewed source/program and encrypted artifacts to the
   `zichuan517/zichuan517.github.io` repository when ready to publish.
4. Set **Settings → Pages → Source → GitHub Actions**. In **Actions →
   Deploy public site**, select **Run workflow** on the intended branch.
   The supplied workflow packages only `dist/`; it does **not** decrypt or
   encrypt drafts and needs no diary password or password secret.
5. Visit https://zichuan517.github.io/ after the deployment completes.

The workflow is manual, so simply editing or committing does not publish.
If publishing manually to another static host, upload only the **contents
of `dist/`**, never `diary/entries/` or the whole project. `.gitignore` controls
Git, not arbitrary file uploads. Do not configure the local preview to
serve the source directory.

`npm run site:check` checks the public index/archive, tracked drafts,
legacy plaintext outputs and symlinks without generating a deployment.
If old plaintext Diary files exist under `diary/posts/`, generation and
publication stop so they can be moved out deliberately. If plaintext was
already pushed, assess Git history and previous deployments separately;
encrypting the latest version cannot undo earlier disclosure.

Official Pages workflow documentation:
https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages

## Project files and checks

- `index.html`, `styles.css`, `me.jpg`: homepage, styles and avatar.
- `uploads/`: public course resources.
- `diary/entries/`: ignored, private local Markdown drafts.
- `diary/encrypted.json`: public authenticated ciphertext and KDF settings.
- `diary/entries.js`: generated public dates and generic reader links.
- `diary/crypto.js`, `reader.js`, `calendar.js`, `calendar-model.js`: crypto,
  memory-only reading session, routing and calendar.
- `scripts/build-diary.mjs`: local encrypted generation and masked prompts.
- `scripts/stage-site.mjs`, `preview.mjs`: public staging and safe preview.
- `diary/vendor/`: local DOMPurify and its license. When upgrading DOMPurify,
  refresh the vendored files from the pinned package too.

Run `npm test` for dates, cryptography, generation and staging checks.
Run `npm run test:browser` for Chrome interaction and confidentiality checks;
set `DIARY_BROWSER_CHANNEL=msedge` to use installed Microsoft Edge instead.
Tests use temporary fixtures and public test-only passwords. They never
write an example entry into the real draft directory. Local screenshots
are stored under ignored `docs/diary-work/`.

Layout inspired by https://wzyustc.github.io/; implementation is independent.
