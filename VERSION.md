# Version

1.0.1

---

The release number of Notion ZIP → PDF, and the single source of truth for it.
`package.json` and `package-lock.json` repeat it, and
`node scripts/version.mjs check` fails when any of them disagrees.

A release happens only when this file changes on `main`, in practice through a
`release/X.Y.Z` → `main` pull request, the release branch cut from `develop`. Raise it with
`node scripts/version.mjs bump patch` (or `minor`, `major`): that updates every
copy and dates the `Unreleased` section of CHANGELOG.md, which then gets a
sentence or two on what the release is about.
