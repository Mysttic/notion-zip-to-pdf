# Changelog

Everything worth knowing about each release of Notion ZIP → PDF. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the
numbering follows [semantic versioning](https://semver.org/spec/v2.0.0.html).

The release number lives in [VERSION.md](VERSION.md) and is what triggers a
release: the workflow starts only when that file was among the changes merged
into `main`.

## [Unreleased]

## [1.0.1] - 2026-12-12

Large exports now get a clear answer instead of a generic server error. A ZIP
of a few megabytes can hold thousands of text pages, and printing time grows
with the pages, not with the megabytes, so such an export used to run the
server out of time and end in "Server error (500)".

### Added

- A limit of 500 pages and 30 MB of merged HTML per export, checked before
  printing starts. A bigger export is refused at once with a message that says
  how many pages it has and suggests exporting one subpage at a time. Both
  limits can be changed with `MAX_PAGES` and `MAX_HTML_MB`.
- Automated tests (`npm test`) for unpacking: the size, unpacked size and file
  count limits, nested `Export-...-Part-N.zip` parts, and paths that try to
  leave the archive.
- `npm run stress`, which builds large synthetic exports and times their
  conversion against a running app.

### Changed

- Printing works to the time the server function has left. When there is no
  time for the second print, the one that fills in page numbers, the PDF comes
  with a table of contents without page numbers instead of failing.
- An export that still runs out of time or memory gets a message saying so
  (HTTP 504 or 413) instead of a generic server error.

## [1.0.0] - 2026-12-12

The first public release: a page with all its subpages, from a Notion HTML
export, in one PDF with numbered sections, a table of contents with page
numbers and bookmarks. Nothing is stored after the conversion.

[Unreleased]: https://github.com/Mysttic/notion-zip-to-pdf/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/Mysttic/notion-zip-to-pdf/releases/tag/v1.0.1
[1.0.0]: https://github.com/Mysttic/notion-zip-to-pdf/tree/89b0580
