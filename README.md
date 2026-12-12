# Notion ZIP to PDF

**Turns a Notion page with all its subpages into one PDF.** Drop the HTML export, get back a
single document where every subpage is a numbered section, with a table of contents, page
numbers and bookmarks.

**Try it:** [notion-zip-to-pdf.programistticsolutions.com](https://notion-zip-to-pdf.programistticsolutions.com) ·
**About it, with a sample PDF:** [programistticsolutions.com/notion-zip-to-pdf](https://programistticsolutions.com/notion-zip-to-pdf/)

![The upload page with an export picked and the document settings](docs/img/app.png)

Notion's own PDF export works well for a single page. For a page with subpages you usually end
up with the HTML export: a folder of separate files that is hard to print as one document. This
tool takes that ZIP and builds the single document out of it.

- **Subpages become sections.** The folder structure of the export becomes sections numbered
  1, 1.1, 1.1.1, in the order in which each page links to its subpages. Rows of an inline
  database follow the page that holds the database.
- **Table of contents with page numbers.** Each entry shows the page its section starts on and
  is a link to it.
- **Bookmarks and working links.** The PDF outline follows the section tree and the headings
  inside each page. A link from one Notion page to another jumps to that section of the PDF.
- **Looks like Notion.** The document uses the stylesheet from Notion's own export: callouts,
  tables, code, to-do lists, columns, images, page icons and equations keep their look.
  Toggles are printed open.
- **Ready to print.** A4 or Letter, page numbers in the footer, an optional cover page, and a
  new page before each chapter, before each subpage, or only where the content ends.
- **Nothing stays on the server.** The archive is processed in memory and the PDF goes straight
  back to you, see [What happens to your notes](#what-happens-to-your-notes).

![Three pages of a converted export: the table of contents, the main page and a chapter with its subsection](docs/img/pdf.png)

## How to use it

1. In Notion, open the top page of what you want to convert, then **•••** in the top right
   corner, **Export**.
2. Set **Export format** to **HTML**, turn on **Include subpages** and **Create folders for
   subpages**, and export.
3. Drop the downloaded ZIP on the page without unpacking it, adjust the settings and click
   **Convert to PDF**. The PDF downloads on its own.

The export is also accepted without folders for subpages: the hierarchy is then read from the
subpage links. Large exports that Notion splits into `Export-...-Part-N.zip` files inside one
archive are unpacked as well.

| Setting | Default |
|---|---|
| Document title | title of the top page |
| Paper size | A4 |
| Start a new page | before each chapter |
| Cover page | on |
| Section numbers | on |
| Table of contents with page numbers | on |
| Table of contents heading | "Contents" |
| Levels in the table of contents | 3 |
| Remove links to subpages from the text | on |

The last setting removes the "link to page" blocks, since each of those subpages follows as its
own section anyway. Links written inside text stay and point into the PDF.

Limits: the ZIP may have up to 100 MB, and up to 400 MB once unpacked. The export may have up
to 500 pages and 30 MB of merged HTML, because printing time and memory grow with the amount
of text, not with the size of the ZIP: a 2 MB archive of a few thousand text pages would run
the server out of time. A bigger export is refused before printing starts, with a message
that says how many pages it has; export a smaller part, for example one subpage at a time.
Conversion usually takes a few seconds; an export full of large images, or with hundreds of
pages, can take a minute or two. When there is no time left to print the document twice, the
table of contents comes without page numbers instead of the conversion failing.

## What happens to your notes

The app keeps nothing after a conversion. In detail:

- **An archive up to 4 MB** travels inside the conversion request and stays in the memory of
  the server function. The pages are merged and printed in memory, the PDF goes back in the
  response, and nothing is written to disk or to any storage. The headless browser that prints
  the PDF has its cache off and gets every file from memory; its temporary profile is deleted
  when it closes after each conversion.
- **An archive above 4 MB** cannot travel inside a request, because Vercel Functions accept at
  most 4.5 MB. The browser first uploads it to a private
  [Vercel Blob](https://vercel.com/docs/vercel-blob) store under a random name. Private means
  no public address: only the app's server can read it. The conversion reads the archive and
  deletes it right after, whether the conversion worked or not. If the conversion never runs,
  for example because the tab was closed during the upload, the file deletes itself: every
  upload carries a one day expiry, which Vercel applies at midnight UTC, so it is gone within
  2 days at most.
- **The PDF** is sent to your browser and kept only there, in memory, until you download it
  or close the page.
- **No accounts, no cookies, no analytics.** The app writes nothing to its logs about a
  conversion that works. An unexpected server error logs a technical error message, without
  the file's name or contents.
- **What the hosting sees.** Vercel keeps its standard request logs, such as time, address and
  response status, for as long as its plan defines. The functions and the Blob store run in
  the `iad1` region (Washington, D.C., USA).
- **Images the export only links to.** Images inside the ZIP are read from it. An image that
  the export references by its web address (one embedded from a URL in Notion) is downloaded
  by the server while the PDF is printed, so that host sees a request from Vercel, not from
  you. The same goes for the KaTeX stylesheet when the export contains equations. Nothing else
  leaves: the archive is treated as untrusted, so its scripts never run and every other
  request is blocked.

For full control, run the app on your own computer or deploy your own copy, see below.

## How it works

1. **Unpack.** The ZIP is unpacked in memory with [fflate](https://github.com/101arrowz/fflate).
   Only pages and images are kept; attachments and the CSV copies of databases are skipped.
   Nested export parts are opened, paths that leave the archive are rejected, and the size and
   file count are checked against the limits.
2. **Rebuild the tree.** Notion keeps the subpages of `Page abc123.html` in the folder
   `Page abc123/`, so the parent of each page is the nearest folder that has an HTML file of
   the same name. Exports without folders fall back to the subpage links. Subpages are ordered
   the way their parent links to them; pages nobody links to go last.
3. **Merge.** All pages go into one HTML document, each page as a section with a number and an
   id. Headings inside a page move below the level of its title, links between pages become
   links to those ids, and scripts, frames, forms and event handlers are removed.
4. **Print.** Headless Chromium prints the document, with
   [@sparticuz/chromium](https://github.com/Sparticuz/chromium) on Vercel and your installed
   Chrome locally. JavaScript is off and every request is answered from memory. Fonts are
   bundled (Inter, JetBrains Mono and Twemoji for page icons), so the PDF looks the same
   everywhere.
5. **Number the pages.** The first print only measures: the PDF's named destinations tell on
   which page each section starts. Those numbers go into the table of contents, the document
   is printed again, and [pdf-lib](https://pdf-lib.js.org) adds bookmarks built from the
   section tree.

| Path | What it does |
|---|---|
| `app/page.tsx` | the upload page and its settings |
| `app/api/upload/route.ts` | short-lived tokens for uploads to Vercel Blob |
| `app/api/convert/route.ts` | the conversion: reads the archive, returns the PDF, deletes the upload |
| `lib/unzip.ts` | unpacking with limits |
| `lib/notion.ts` | the page tree and the merged document |
| `lib/print-css.ts` | print styles: page size, cover, table of contents, sections |
| `lib/pdf.ts` | printing in Chromium, page numbers in the table of contents, bookmarks |
| `lib/fonts.ts` | bundled fonts served to the browser from memory |
| `scripts/make-fixture.mjs` | builds a sample export for testing |
| `scripts/stress.mjs` | builds large synthetic exports and times their conversion |
| `scripts/version.mjs` | the release number and the files that repeat it |
| `scripts/social-post.mjs` | drafts the post about a release in the Notion calendar |
| `test/` | unit tests ([Vitest](https://vitest.dev)) |

## Run it locally

Needs Node.js 22 and Google Chrome.

```powershell
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). If Chrome is not found, point `CHROME_PATH`
in `.env.local` to Chrome or Edge. Locally there is no 4 MB limit and no Blob store is needed.
`npm run fixture` writes a sample export to `fixtures/notion-export.zip`.

`npm test` runs the unit tests and `npm run typecheck` the type check. `npm run stress` builds
large synthetic exports in `fixtures/`, and with `--url` sends them to a running app and times
each conversion, for example `npm run stress -- --pages 200,500 --url http://localhost:3000`.
It is meant to be run by hand: a big export takes minutes and gigabytes of memory.

## Deploy your own copy

1. Import the repository in Vercel. Next.js is detected; no settings are needed.
2. Archives up to 4 MB work right away. For larger ones, create a private Blob store and connect
   it to the project, which sets `BLOB_READ_WRITE_TOKEN`:

   ```powershell
   vercel blob create-store notion-zip-uploads --access private --yes
   ```

3. Optionally change the limits with `MAX_ZIP_MB`, `MAX_UNZIPPED_MB`, `MAX_PAGES` and
   `MAX_HTML_MB`, see [.env.example](.env.example). On Vercel's default 2 GB of memory, keep
   `MAX_PAGES` at 500 or lower.

The conversion function may run for up to 300 seconds (`maxDuration` in
`app/api/convert/route.ts`).

## Releases

Work goes to `develop`. A release gets its own branch `release/X.Y.Z`, cut from `develop`, and
a pull request from that branch into `main`.

1. Write the changes under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) as you go.
2. Raise the version with `node scripts/version.mjs bump patch` (or `minor`, `major`). It
   updates [VERSION.md](VERSION.md), `package.json` and `package-lock.json`, and dates the
   Unreleased section. Add a sentence or two on what the release is about at the top of it.
3. Create `release/X.Y.Z` from `develop` and open the pull request from it into `main`.
   [CI](.github/workflows/ci.yml) checks that the version is consistent and higher than on
   `main`, then runs the type check, the tests and the build. At the same time
   [Social post](.github/workflows/social-post.yml) adds an entry to the Notion calendar with
   the post about the release ready to copy, dated at least a day ahead and three days after
   the previous post, so the post can be prepared before the merge. It needs the repository
   secrets `NOTION_TOKEN` and `NOTION_CALENDAR_DATA_SOURCE_ID`; without them it only warns.
4. After the merge, [Release](.github/workflows/release.yml) runs the checks again, tags
   `v<version>`, publishes the GitHub release with the changelog section as its notes, and
   points the Notion entry at the release. Vercel deploys `main` by itself.

## Known limitations

- Code blocks lose their syntax colours: Notion's export colours them with a script, and
  scripts do not run here.
- On Vercel there are no fonts for Chinese, Japanese or Korean, so such text may not print.

## Credits

[Inter](https://rsms.me/inter/) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/) under
the SIL Open Font License 1.1, [Twemoji](https://github.com/jdecked/twemoji) graphics under
CC BY 4.0 (as the [twemoji-colr-font](https://github.com/mrdrogdrog/twemoji-color-font) build),
[@sparticuz/chromium](https://github.com/Sparticuz/chromium) under MIT.

Not affiliated with or endorsed by Notion Labs, Inc. Notion is a trademark of Notion Labs, Inc.

## License

MIT, see [LICENSE](LICENSE).
