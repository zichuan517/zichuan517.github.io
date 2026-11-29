# Zichuan Wang's homepage

An English academic homepage for https://zichuan517.github.io/.
Built with HTML and CSS. No installation or build step is required.

The optional Diary uses a local generation step when adding or editing
entries. Reading the published site requires no installation.

## Preview

Open `index.html` in a browser. The page also works from a static web server.

## Edit

- `index.html`: profile information, links, navigation, and section content.
- `styles.css`: typography, spacing, colors, and responsive layouts.
- `me.jpg`: the supplied profile image, preserved unchanged.

Course PDFs live in `uploads/` and are linked from the Courses section.
Add further content inside each section's `section-body` in `index.html`.
When adding a PDF, upload the file and link its exact, case-sensitive path.
The GitHub profile URL is based on the supplied homepage username.

## Diary

Click the sun in the profile picture to open `diary/index.html`. The calendar
supports previous/next month buttons, horizontal touch swipes, and a Today
button. Dates with a dot link to an entry; all other dates stay empty. There
is no daily writing requirement: write on any date, as often or as rarely
as you like.

### Write an entry

1. Install Node.js 22.12.0 or later. In this project folder, run `npm ci` once.
2. Create `diary/entries/YYYY-MM-DD.md`, using the date you want to write
   under. Use one file per date; its first level-one heading becomes the
   title. If no title is given, the page uses the date.
3. Write in English, Chinese, or both. Standard Markdown headings, lists,
   emphasis, links, blockquotes, and code blocks are supported. Raw HTML
   is displayed as text rather than executed.
4. Run `npm run diary:build`. On Windows, `npm.cmd run diary:build` also
   works if PowerShell blocks the npm script.
5. Open `diary/index.html` locally to preview, or open the homepage and
   click its sun. No local web server is required.
6. Commit and upload the **whole `diary/` folder**, including the generated
   `entries.js` and `posts/*.html`, along with your homepage changes. GitHub
   Pages serves these ready-made files; it does not run this generator.

For example, a file named `diary/entries/2026-11-29.md` could contain:

```markdown
# A title of your choice

Write your thoughts here.

## Another thought

- A point to remember
- A question to come back to
```

This is a writing example only; the initial published archive is empty.

To edit an entry, update its Markdown file and run the generation command
again. To delete it, remove its Markdown file and rebuild; the calendar and
its generated article will be updated together. Keep the generated pages
and sources in the same commit. The generator preserves handmade files
and refuses to overwrite a handmade page with the same date.
When publishing through Git, include deleted generated articles in the
commit as well. If you manually upload files using GitHub's website, also
delete the obsolete `diary/posts/YYYY-MM-DD.html` from the remote repository;
uploading new files alone does not remove old articles.

An article's **Back to diary** link returns to the same month. All Diary
content is publicly accessible, including Markdown in this public repository.

### Diary files

- `diary/entries/`: your dated Markdown sources.
- `diary/posts/`: generated articles; edit the sources instead.
- `diary/entries.js`: generated date/title/link index.
- `diary/index.html`, `diary/calendar.js`, `diary/calendar-model.js`, and
  `diary/diary.css`: calendar, navigation, and reading styles.
- `scripts/build-diary.mjs`: local Markdown-to-HTML generator.

`node_modules/` is only needed locally and must not be uploaded.

### Checks

Run `npm test` for calendar and publication tests. Run
`npm run test:browser` for browser interaction checks (Google Chrome must
be installed; set `DIARY_BROWSER_CHANNEL=msedge` to use Microsoft Edge).
Browser fixtures use temporary directories and never add example entries
to your real diary. Screenshots are saved under the ignored `docs/diary-work/`.

## Publish on GitHub Pages

1. Create or open the repository `zichuan517.github.io` under the `zichuan517` account.
2. Upload `index.html`, `styles.css`, `me.jpg`, `favicon.png`, `.nojekyll`, and the complete `uploads/` and `diary/` folders to the root of the `main` branch. If you have written diary entries, run `npm run diary:build` first and include the generated files and any article deletions.
3. In **Settings → Pages**, select **Deploy from a branch**, then **main** and **/ (root)**, and save.
4. Wait for deployment to complete, then visit https://zichuan517.github.io/.

If that repository already contains a website, review its files before
replacing them. Local changes are not automatically published.

Official instructions: https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site

The layout and section structure are inspired by https://wzyustc.github.io/;
the HTML and CSS here are independently implemented.
