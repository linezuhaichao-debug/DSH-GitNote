# Cloud notes · DeepSeek Harness plugin

[简体中文](README.md) | English

Cloud notes is a local Markdown notes workspace for DeepSeek Harness (DSH). Open it directly from the top of the sidebar to search, filter, read and edit notes, with automatic Git and GitHub synchronization through your system Git installation.

- **Local files are the source of truth.** The plugin reads and writes `.md` files directly inside your chosen Git repository. There is no import step, no duplicate database, and no vendor lock-in.
- **No hard-coded folder.** On first use, choose an existing local Git repository or paste a GitHub repository URL to clone it.
- **No stored tokens.** Git operations reuse system Git and its existing credentials. The plugin never reads, records, or displays passwords or tokens.

![Cloud notes workspace with type filter and rich Markdown reading](assets/screenshots/workspace-reading.png)

![Cloud notes first-run setup: choose a local Git repository or clone from GitHub](assets/screenshots/onboarding.png)

## Highlights

- **First-class entry:** open Cloud notes near the top of the left sidebar, below New session.
- **Guided first run:** pick a local Git repository or clone from GitHub, with validation, inline error messages, and a clear auto-sync warning.
- **Rich reading mode (default):** headings, bold/italic/highlight/strikethrough, quotes, lists, task checkboxes, tables, syntax-highlighted code blocks with copy, image preview, `[[wikilinks]]`, and a collapsible frontmatter panel.
- **Search and type filters:** search titles, content, or paths; filter by the frontmatter `type` with counts; combine both. Clear both with one click from an empty result.
- **Reading / source modes:** switch with the toolbar or `Ctrl+\` (`Cmd+\` on macOS). In reading mode, task checkboxes can be toggled and saved; edit text in source mode.
- **Autosave and draft protection:** save about 0.8 seconds after typing stops; `Ctrl+S` (`Cmd+S` on macOS) saves immediately. Switching notes or leaving the panel saves first; failed saves stay visible with a retry action; drafts survive an unexpected unmount.
- **Automatic GitHub sync:** commits local changes, fetches, merges when possible, and pushes. Conflicts stop safely without overwriting either side.
- **Agent collaboration:** six `gitnote_*` tools share the same note operations with the web UI.
- **Self-cleaning uninstall:** a normal uninstall removes the entry; if the current window misses that notification, the client detects the Host route returning 404 and removes its own entry (and returns to the conversation if the notes panel is open).

## Requirements

- **DeepSeek Harness** `0.4.0-rc.1` or a compatible version satisfying `^0.4.0-rc.1` in the plugin manifest. Users still on DSH `0.3.x` should install plugin `1.1.1`.
- **Git** installed and available on `PATH`. If it is elsewhere, set the `gitBinary` config field.
- **GitHub credentials when needed:** public clones need none; private clones and pushes require credentials already configured for system Git. Run a successful `git fetch` / `git push` once in a terminal first. The plugin disables interactive Git credential prompts.
- **DSH Desktop is recommended** for the native folder picker. On plain Web you can still enter an absolute path manually or clone from GitHub.
- **GitNote is not required.** Any Markdown folder inside a Git repository works. An existing GitNote vault that is itself a Git work tree can be selected directly.

## Install

### From DSH's Add plugin UI

Open **Plugins** in DSH's left sidebar, choose **Add plugin**, and use any supported input:

| Input | Value | Notes |
| --- | --- | --- |
| **npm package name** (recommended) | `dsh-plugin-cloud-notes` | Installs the prebuilt package from npm or the selected China mirror. No local build or build-script approval is needed. |
| **GitHub repository URL** | `https://github.com/linezuhaichao-debug/DSH-GitNote` | The repository already contains built `dist/index.js` and `client.js`; no dev dependencies are needed to install it. |
| **Local directory path** | Absolute path to your cloned `DSH-GitNote` folder | Intended for local development and testing: `git clone https://github.com/linezuhaichao-debug/DSH-GitNote.git DSH-GitNote`. |

Confirm that **Cloud notes** (`dsh-plugin-cloud-notes`) is enabled in the plugin list. If it does not appear immediately, reopen DSH. Do not edit the profile's `package.json` by hand, and do not run `npm install` or `npm run build` just to use the plugin.

> **Updating:** third-party DSH plugins usually need to be removed in the Plugins page and then added again at the new version. To pin the current release, enter `dsh-plugin-cloud-notes@1.2.1`.
>
> Internal identifiers such as the panel row id `gitnote-notes`, the `gitnote_*` tool names, and `/api/game-notes/*` routes stay stable for existing configurations. The visible product name is Cloud notes (云端笔记).
>
> Until a repository is connected, opening Cloud notes shows the first-run guide and agent note tools will ask you to complete setup.

## First run: connect a notes repository

Click **Cloud notes** at the top of the left sidebar. If no vault is configured, or the previous folder no longer exists, the setup guide offers two options.

> **Important — auto-sync scope**
>
> Auto-sync is enabled by default. When you connect an existing local repository, the plugin automatically commits and pushes changes in that repository, **including other files you had not committed or tracked yet**. Use a repository dedicated to notes, or commit and clean up unrelated changes first. You can also disable `autoSync` in the plugin configuration.

### Option 1: choose a local Git repository

1. Click **Choose folder…** and pick the repository folder, or type its absolute path below and click **Connect**.
2. The plugin verifies that the folder exists and is a Git work tree. Plain folders are rejected with an inline error and are never initialized or modified automatically.
3. On success the path is saved, the plugin reloads, and the notes workspace opens.

If your Markdown notes are not a Git repository yet, initialize it yourself first:

```bash
cd "your-notes-folder"
git init
git add .
git commit -m "Initial notes"
git remote add origin https://github.com/your-name/your-notes-repo.git
git push -u origin HEAD
```

Then return to the guide and select that folder. Without a remote, the plugin still works locally and keeps local commits, but cannot push; add `origin` and click **Sync now**.

### Option 2: clone from GitHub

1. Paste a repository homepage URL such as `https://github.com/user/repository`. Without a scheme (`github.com/user/repository`), with a `.git` suffix, or with a trailing slash also works.
2. The default destination is `DSH-GitNote/<repository-name>` under your home directory and is created automatically. You may type another absolute parent path in the save-location field or click **Change location…**. Leave it empty for the default.
3. Click **Clone and connect**. The UI shows a busy state and prevents duplicate submissions while cloning.
4. Existing destination folders are never overwritten. A failed clone cleans up the directory it tried to create.

**Link restrictions:** for safety, only HTTP(S) repository home page URLs on `github.com` / `www.github.com` are accepted and normalized to HTTPS. `file://`, `ext::`, SSH URLs, other hosts, embedded credentials, and extra path segments are rejected. If you can only clone over SSH, clone with system Git yourself and use the local-folder option.

If saving succeeded but the response was interrupted, the plugin checks the restarted Host and enters the workspace automatically when ready. If the new Host is slow, a waiting card offers only **Check again** and **Back**, so you won't accidentally clone twice.

The chosen path is stored in the plugin configuration of the current DSH profile. Later starts open the workspace directly. See [Configuration](#configuration) to change repositories.

## Daily use

1. Click **Cloud notes** at the top of the left sidebar. The current repository and branch appear under the title.
2. Search the list, or use the **Type** dropdown to filter by frontmatter `type` with per-type counts. Search and type filters combine.
3. Select a note to read it in the default **Read** view. Click images to enlarge (`Esc` closes), follow `[[wikilinks]]`, copy code blocks, toggle task checkboxes, or expand **Properties** for frontmatter.
4. Click **Source** or press `Ctrl+\` to edit Markdown. Changes autosave; commits and pushes follow about 2.5 seconds after the last change. Switching back preserves scroll position and draft state.
5. **New note** asks only for a title and creates the file in the repository root. **Delete note** requires confirmation; deletions sync too and old versions remain in Git history.
6. The status pill shows Synced / Waiting to sync / Syncing / Sync failed / Conflict. Click it for a temporary details strip (last sync, pending files, ahead/behind counts, remote). It collapses automatically after about 5 seconds; click again to close it immediately. **Sync now** runs one manual pass. Failures also appear in a persistent alert with retry controls.

### Ask DSH's agent

You can say:

> Turn this article into a note in Cloud notes. Search for duplicates first, keep the existing frontmatter, and link related notes with wikilinks.

> Rewrite the second part of the note "Feedback loops in game design" more concisely, save it, and confirm it was pushed to GitHub.

The agent is guided to search first, read the note and its `revision`, then update with the latest `expectedRevision`. Concurrent changes return `revision_conflict` instead of overwriting another editor. Saves queue an automatic sync, so `gitnote_sync` is normally unnecessary.

## Automatic Git/GitHub sync

- Uses local system Git and existing credentials; no tokens are stored, read, or shown. Git runs non-interactively.
- Syncs the repository chosen during onboarding, with the current branch of `origin` as upstream.
- All Git writes are serialized inside one plugin queue:
  1. Stage changes inside the vault (`git add -A -- .`) and generate a concise commit message such as `Add 4 notes` or `Update <title>`.
  2. Fetch, then compare with upstream. Push when only ahead; fast-forward when only behind and clean; otherwise try a normal merge and push if it succeeds.
  3. On conflict, abort the merge immediately. **Both local and remote commits are preserved; the plugin never force-pushes.** Resolve manually in the repository (`git pull --no-rebase`, edit, `git add`, `git commit`), then click **Sync now**.
  4. Network, auth, or lock errors show the failing stage and retry with exponential backoff up to 10 minutes. Manual sync retries immediately.
- Also includes a 2.5-second post-save debounce, a 5-minute poll, and a filesystem watcher for changes made by GitNote, other editors, or new attachments.
- If the vault is a subdirectory of a parent Git repository, `status` / `add` / `commit` cover only the vault; fetch, merge, and push apply to the whole repository.
- Do not run another automatic committer (for example GitNote's auto-commit) on the same repository at the same time; multiple writers can contend for `.git/index.lock`.

## Configuration

Settings live in the plugin row `config` inside the current DSH profile. Onboarding writes only `vaultPath`; other fields keep these defaults and may be overridden:

| Field | Default | Meaning |
| --- | --- | --- |
| `vaultPath` | empty (opens setup) | Local Git repository managed by the plugin |
| `autoSync` | `true` | Automatically commit, fetch, merge, and push after changes; `false` saves locally only and still allows manual Sync now |
| `syncDebounceMs` | `2500` | Delay after the last change before syncing, in milliseconds |
| `pullIntervalMs` | `300000` | Periodic sync interval, 5 minutes by default |
| `syncOnStart` | `true` | Sync existing uncommitted changes when the plugin starts |
| `watchVault` | `true` | Watch filesystem changes including GitNote/other editors and new attachments |
| `remoteName` | `origin` | Git remote to push to |
| `gitBinary` | `git` | Git executable; set an absolute path if it is not on `PATH` |
| `commitMessage` | generated | Optional fixed commit message |
| `gitTimeoutMs` | `120000` | Per-command Git timeout in milliseconds |

**Change repository:** edit `vaultPath` in the DSH plugin configuration and let the plugin reload, or temporarily point `vaultPath` at a missing folder and reopen Cloud notes. The guide explains that the previous path is unavailable; choose or clone a new repository to overwrite the setting. Only the path changes; no files are moved or deleted.

## Data and security

- Notes are written with a temporary file in the same directory followed by an atomic rename; failures clean up temporary files. The UI and tests never modify `attachments/`.
- Web routes under `/api/game-notes/*` require DSH owner authentication. All but the read-only image attachment route also require a custom request header. No cross-origin access is opened.
- The read-only attachment route accepts common image extensions and is limited to the vault. It rejects traversal, absolute paths, hidden/system folders, symlinks leaving the vault, and files over 64 MB. Responses include `ETag`; SVG is served with a CSP sandbox.
- Onboarding validates local folders as Git work trees, allowlists GitHub clone URLs, and writes clones only into new folders. Failures remove only the directory created by that attempt.
- Git runs with interactive prompting disabled; error text and remote URLs are redacted before display.

## Scope and known limits

Cloud notes focuses on note CRUD plus automatic GitHub sync. It does not include GitNote's block editor (slash menu, block selection/dragging, foldable sections, direct rich-text input), graph view, custom type manager, templates, table editor, whiteboard, HTML expressions, AI panel, or multi-vault merging.

- Reading mode is rendered HTML; only task checkboxes are writable there. Edit text in source mode.
- Raw HTML is displayed as escaped text; LaTeX math and Mermaid are not rendered specially.
- Root `AGENTS.md`, `CLAUDE.md`, and `GEMINI.md` are GitNote guidance files and `attachments/` is not a notes folder. They are excluded from note CRUD and lists, but sync still commits attachments and other tracked/non-ignored files in the vault.
- A very slow clone may wait up to about 3 minutes. You can go back while it runs, but this version has no button to cancel an in-progress clone.
- Routine UI copy is localized in Chinese and English; some specific validation or clone errors returned by the Host are currently Chinese only.

## Development and testing

Only contributors modifying the source need these steps:

```bash
git clone https://github.com/linezuhaichao-debug/DSH-GitNote.git
cd DSH-GitNote
npm install
npm test
npm run build
```

- Development/testing recommends Node.js 22 or newer. DSH runs the installed plugin with its own runtime; runtime consumers do not install these dev dependencies.
- `npm test` currently runs 36 tests covering first-run state and validation, temporary Git repository cloning, atomic CRUD, revisions, route ownership checks, automatic commit/push, fast-forward, conflict safety, attachments, rich rendering/XSS, type filters, and client self-cleanup after uninstall. Tests use temporary directories and repositories only.
- Edit `src/client/entry.js` (UI/state) and `src/client/rich.js` (Markdown → rich HTML), then run `npm run build` to regenerate `client.js`. Do not edit generated files by hand. `npm run build` also bundles the Host entry into `dist/index.js`.
- Optional real-DOM/smoke scripts need temporary React/jsdom packages; see [`scripts/README.md`](https://github.com/linezuhaichao-debug/DSH-GitNote/blob/main/scripts/README.md). The latest developer-machine verification log is [`docs/VERIFICATION.md`](https://github.com/linezuhaichao-debug/DSH-GitNote/blob/main/docs/VERIFICATION.md); it is an internal record and may mention maintainer-local paths.
- Release and community-listing steps for maintainers are documented in [`PUBLISHING.md`](https://github.com/linezuhaichao-debug/DSH-GitNote/blob/main/PUBLISHING.md).

## Agent tool reference

| Tool | Purpose |
| --- | --- |
| `gitnote_list` | List/search notes; supports `query` and `type`; returns `path`, title, excerpt, `type`, `revision`, and type counts |
| `gitnote_read` | Read full Markdown, title, metadata, and the `revision` used for optimistic concurrency |
| `gitnote_create` | Create a full Markdown note (filename derived from the first H1 unless `path` is supplied) and queue sync |
| `gitnote_update` | Replace the full note text using the latest `expectedRevision` and queue sync |
| `gitnote_delete` | Delete by `expectedRevision` and queue sync; only for explicit user deletion requests |
| `gitnote_sync` | Run commit/merge/push now and return sync status; normally unnecessary after each save |

## License

[MIT](LICENSE). Third-party components bundled into `client.js` are acknowledged in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
