## Summary

- Add `linezuhaichao-debug/DSH-GitNote` to `docs`.
- DSH plugin package: `dsh-plugin-cloud-notes` (local Markdown notes workspace with rich reading, source editing, type filters, agent tools, and automatic Git/GitHub sync).
- Declares `dsh.bundle.patch` in `package.json`; the default branch ships prebuilt `dist/index.js` and `client.js`.
- `icon` points to a GitHub-hosted 512×512 PNG; screenshots are declared in the repository's `screenshots.json`.

## Screenshots

The repository root `screenshots.json` lists both screenshots. They were rendered from the actual built client bundle with sample data; no personal notes are shown.

## Verification

- [x] Public repository with `dsh-plugin` topic and default branch `main`.
- [x] Continuous test suite (36 tests) and browser/DOM regressions pass.
- [x] `npm pack --dry-run` checked: only runtime artifacts, metadata, docs, screenshots and licenses are published.
- [x] npm package `dsh-plugin-cloud-notes@1.2.0` is published for DSH 0.4 and the tarball is downloadable.
