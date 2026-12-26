// src/config.js
import path from "node:path";
var DEFAULT_PULL_INTERVAL_MS = 5 * 60 * 1e3;
var DEFAULT_DEBOUNCE_MS = 2500;
var DEFAULT_MAX_NOTE_BYTES = 5 * 1024 * 1024;
function asPositiveInteger(value, fallback, min = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.floor(n));
}
function resolveConfig(raw = {}) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) raw = {};
  const requestedVault = typeof raw.vaultPath === "string" ? raw.vaultPath.trim() : "";
  return {
    vaultPath: requestedVault ? path.resolve(requestedVault) : "",
    autoSync: raw.autoSync !== false,
    syncDebounceMs: asPositiveInteger(raw.syncDebounceMs, DEFAULT_DEBOUNCE_MS, 50),
    pullIntervalMs: asPositiveInteger(raw.pullIntervalMs, DEFAULT_PULL_INTERVAL_MS, 1e3),
    syncOnStart: raw.syncOnStart !== false,
    watchVault: raw.watchVault !== false,
    remoteName: typeof raw.remoteName === "string" && raw.remoteName.trim() ? raw.remoteName.trim() : "origin",
    gitBinary: typeof raw.gitBinary === "string" && raw.gitBinary.trim() ? raw.gitBinary.trim() : "git",
    maxNoteBytes: asPositiveInteger(raw.maxNoteBytes, DEFAULT_MAX_NOTE_BYTES, 1024),
    commitMessage: typeof raw.commitMessage === "string" && raw.commitMessage.trim() ? raw.commitMessage.trim() : void 0,
    gitTimeoutMs: asPositiveInteger(raw.gitTimeoutMs, 12e4, 5e3)
  };
}

// src/git-sync.js
import { execFile } from "node:child_process";
import { watch as watchFs } from "node:fs";
import fs from "node:fs/promises";
import path2 from "node:path";
import { promisify } from "node:util";

// src/errors.js
var NoteError = class extends Error {
  constructor(code, message, details = void 0, httpStatus = void 0) {
    super(message);
    this.name = "NoteError";
    this.code = code;
    if (details !== void 0) this.details = details;
    this.httpStatus = httpStatus ?? noteErrorStatus(code);
  }
};
function noteErrorStatus(code) {
  switch (code) {
    case "invalid_input":
    case "invalid_path":
    case "reserved":
      return 400;
    case "not_found":
      return 404;
    case "revision_conflict":
    case "already_exists":
      return 409;
    case "too_large":
      return 413;
    case "unsupported_attachment":
      return 415;
    case "vault_unavailable":
      return 503;
    default:
      return 500;
  }
}
var SyncError = class extends Error {
  constructor(code, message, details = void 0, httpStatus = 502) {
    super(message);
    this.name = "SyncError";
    this.code = code;
    if (details !== void 0) this.details = details;
    this.httpStatus = httpStatus;
  }
};
function errorPayload(error, status = void 0) {
  const code = typeof error?.code === "string" ? error.code : "internal_error";
  const payload = {
    code,
    message: error?.message ? String(error.message) : String(error)
  };
  if (error?.details !== void 0) payload.details = error.details;
  if (status !== void 0) payload.status = status;
  return payload;
}

// src/git-sync.js
var execFileAsync = promisify(execFile);
var MAX_OUTPUT = 24 * 1024 * 1024;
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function redactGitText(input) {
  return String(input ?? "").replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, "$1<redacted>@").replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g, "<redacted-token>").replace(/((?:token|password|passwd|secret)\s*[:=]\s*)\S+/gi, "$1<redacted>").slice(0, 2e3);
}
function safeRemoteUrl(url) {
  const value = String(url ?? "").trim();
  if (!value) return "";
  return redactGitText(value).replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]+@/i, "$1");
}
function remoteDisplay(url) {
  const value = String(url ?? "").trim();
  const github = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(value);
  if (github) return `${github[1]}/${github[2]}`;
  const cleaned = safeRemoteUrl(value).replace(/\.git$/, "");
  return cleaned || "Git remote";
}
function statusEntries(porcelain) {
  const entries = [];
  for (const rawLine of String(porcelain ?? "").split(/\r?\n/)) {
    const line = rawLine.replace(/\r$/, "");
    if (!line) continue;
    const x = line[0] ?? " ";
    const y = line[1] ?? " ";
    let file = line.slice(3).trim();
    if (file.includes(" -> ")) file = file.split(" -> ").pop();
    if (file.startsWith('"') && file.endsWith('"')) file = file.slice(1, -1);
    entries.push({ x, y, path: file });
  }
  return entries;
}
function isNewEntry(entry) {
  return entry.x === "?" || entry.x === "A" || entry.y === "A";
}
function isDeletedEntry(entry) {
  return entry.x === "D" || entry.y === "D";
}
function noteName(rel) {
  return path2.posix.basename(rel, path2.posix.extname(rel));
}
var GitSync = class {
  constructor({
    vaultPath,
    gitBinary = "git",
    autoSync = true,
    debounceMs = 2500,
    pullIntervalMs = 3e5,
    syncOnStart = true,
    watchVault = true,
    remoteName = "origin",
    commitMessage = void 0,
    gitTimeoutMs = 12e4,
    logger = void 0
  }) {
    this.vaultPath = vaultPath ? path2.resolve(vaultPath) : "";
    this.gitBinary = gitBinary;
    this.autoSync = autoSync;
    this.debounceMs = debounceMs;
    this.pullIntervalMs = pullIntervalMs;
    this.syncOnStart = syncOnStart;
    this.watchVault = watchVault;
    this.remoteName = remoteName;
    this.commitMessage = commitMessage;
    this.gitTimeoutMs = gitTimeoutMs;
    this.logger = logger;
    this.started = false;
    this.disposed = false;
    this._tail = Promise.resolve();
    this._scheduleTimer = null;
    this._retryTimer = null;
    this._pollTimer = null;
    this._watcher = null;
    this._conflictBlocked = false;
    this._failures = 0;
    this._status = {
      state: "initializing",
      step: "init",
      enabled: autoSync,
      vaultPath: this.vaultPath,
      branch: null,
      remote: null,
      ahead: 0,
      behind: 0,
      pendingFiles: 0,
      lastSyncAt: null,
      lastAttemptAt: null,
      lastFetchAt: null,
      lastCommit: null,
      lastError: null,
      conflict: null,
      nextScheduledAt: null,
      debounceMs,
      pollIntervalMs: pullIntervalMs,
      updatedAt: nowIso()
    };
  }
  snapshot() {
    return structuredClone(this._status);
  }
  _patch(patch) {
    this._status = { ...this._status, ...patch, updatedAt: nowIso() };
  }
  _log(level, message) {
    try {
      this.logger?.[level]?.(`[gitnote-notes] ${message}`);
    } catch {
    }
  }
  _enqueue(task) {
    const run = this._tail.then(task, task);
    this._tail = run.then(() => void 0, () => void 0);
    return run;
  }
  async _git(args, { allowFailure = false, timeoutMs = this.gitTimeoutMs } = {}) {
    const fullArgs = ["-C", this.vaultPath, "-c", "core.quotepath=false", "-c", "color.ui=false", ...args];
    const env = {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      GCM_INTERACTIVE: "never",
      GIT_PAGER: "cat",
      PAGER: "cat",
      LANG: "C",
      LC_ALL: "C"
    };
    try {
      const { stdout = "", stderr = "" } = await execFileAsync(this.gitBinary, fullArgs, {
        cwd: this.vaultPath,
        env,
        windowsHide: true,
        timeout: timeoutMs,
        maxBuffer: MAX_OUTPUT,
        encoding: "utf8"
      });
      return { ok: true, code: 0, stdout: String(stdout), stderr: String(stderr) };
    } catch (error) {
      const code = typeof error?.code === "number" ? error.code : 1;
      const stderr = String(error?.stderr ?? "");
      const stdout = String(error?.stdout ?? "");
      const timedOut = error?.killed === true || error?.signal === "SIGTERM";
      const detail = timedOut ? `Git \u547D\u4EE4\u8D85\u65F6\uFF08${Math.round(timeoutMs / 1e3)} \u79D2\uFF09` : redactGitText(stderr.trim() || stdout.trim() || error?.message || "Git \u547D\u4EE4\u5931\u8D25");
      if (allowFailure) return { ok: false, code, stdout, stderr: detail };
      const wrapped = new Error(detail);
      wrapped.code = "git_command_failed";
      wrapped.exitCode = code;
      wrapped.stderr = detail;
      throw wrapped;
    }
  }
  async _repoInfo() {
    const inside = await this._git(["rev-parse", "--is-inside-work-tree"], { allowFailure: true });
    if (!inside.ok || inside.stdout.trim() !== "true") return { ok: false };
    let branch = null;
    const sym = await this._git(["symbolic-ref", "--quiet", "--short", "HEAD"], { allowFailure: true });
    if (sym.ok) branch = sym.stdout.trim() || null;
    const top = await this._git(["rev-parse", "--show-toplevel"], { allowFailure: true });
    let isRoot = true;
    if (top.ok) {
      try {
        const topReal = await fs.realpath(top.stdout.trim());
        const vaultReal = await fs.realpath(this.vaultPath);
        isRoot = path2.relative(topReal, vaultReal) === "";
      } catch {
        isRoot = true;
      }
    }
    const urlResult = await this._git(["remote", "get-url", this.remoteName], { allowFailure: true });
    const remote = urlResult.ok && urlResult.stdout.trim() ? { name: this.remoteName, url: safeRemoteUrl(urlResult.stdout.trim()), display: remoteDisplay(urlResult.stdout.trim()) } : null;
    return { ok: true, branch, remote, hasRemote: Boolean(remote), isRoot };
  }
  async _entries() {
    const result = await this._git(["status", "--porcelain=v1", "--untracked-files=normal", "--", "."]);
    return statusEntries(result.stdout);
  }
  async _upstream() {
    const result = await this._git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], { allowFailure: true });
    return result.ok && result.stdout.trim() ? result.stdout.trim() : null;
  }
  async _refExists(ref) {
    const result = await this._git(["show-ref", "--verify", "--quiet", ref], { allowFailure: true });
    return result.ok;
  }
  async _counts() {
    const upstream = await this._upstream();
    if (!upstream) return { ahead: 0, behind: 0 };
    const result = await this._git(["rev-list", "--left-right", "--count", "HEAD...@{u}"], { allowFailure: true });
    if (!result.ok) return { ahead: 0, behind: 0 };
    const [aheadRaw, behindRaw] = result.stdout.trim().split(/\s+/);
    const ahead = Number(aheadRaw);
    const behind = Number(behindRaw);
    return {
      ahead: Number.isFinite(ahead) ? ahead : 0,
      behind: Number.isFinite(behind) ? behind : 0
    };
  }
  async _commitMessageFor(entries) {
    if (this.commitMessage) return this.commitMessage;
    const allMarkdown = entries.length > 0 && entries.every((entry) => entry.path.toLowerCase().endsWith(".md"));
    if (entries.length === 1) {
      const entry = entries[0];
      if (allMarkdown) {
        if (isNewEntry(entry)) return `Add ${noteName(entry.path)}`;
        if (isDeletedEntry(entry)) return `Delete ${noteName(entry.path)}`;
        return `Update ${noteName(entry.path)}`;
      }
      return `Update ${path2.posix.basename(entry.path)}`;
    }
    if (allMarkdown) {
      if (entries.every(isNewEntry)) return `Add ${entries.length} notes`;
      if (entries.every(isDeletedEntry)) return `Delete ${entries.length} notes`;
      return `Update ${entries.length} notes`;
    }
    return `Sync ${entries.length} files from DSH`;
  }
  async _commitNow(entries, isRoot) {
    const message = await this._commitMessageFor(entries);
    await this._git(["add", "-A", "--", "."]);
    const staged = await this._git(["diff", "--cached", "--quiet", "--", "."], { allowFailure: true });
    if (staged.ok) return null;
    if (staged.code !== 1) throw new Error(staged.stderr || "\u65E0\u6CD5\u68C0\u67E5 Git \u6682\u5B58\u533A");
    const args = ["commit", "-m", message];
    if (!isRoot) args.push("--", ".");
    await this._git(args);
    const id = (await this._git(["rev-parse", "--short", "HEAD"])).stdout.trim();
    const subject = (await this._git(["log", "-1", "--pretty=%s"])).stdout.trim();
    return { id, subject, at: nowIso() };
  }
  _scheduleSync(reason = "change", delayMs = this.debounceMs) {
    if (!this.autoSync || this.disposed || this._conflictBlocked) return;
    if (this._scheduleTimer) clearTimeout(this._scheduleTimer);
    if (this._retryTimer) {
      clearTimeout(this._retryTimer);
      this._retryTimer = null;
    }
    const at = new Date(Date.now() + delayMs).toISOString();
    if (this._status.state !== "syncing") {
      this._patch({ state: "pending", step: "waiting", nextScheduledAt: at });
    } else {
      this._patch({ nextScheduledAt: at });
    }
    this._scheduleTimer = setTimeout(() => {
      this._scheduleTimer = null;
      void this.syncNow({ reason, throwOnError: false });
    }, delayMs);
    this._scheduleTimer.unref?.();
  }
  /** Called after a note mutation or any other vault-level change. */
  schedule(reason = "change") {
    this._scheduleSync(reason);
  }
  _scheduleRetry() {
    if (!this.autoSync || this.disposed || this._conflictBlocked) return;
    if (this._retryTimer) clearTimeout(this._retryTimer);
    const wait = Math.min(10 * 60 * 1e3, 30 * 1e3 * 2 ** Math.min(this._failures, 4));
    const at = new Date(Date.now() + wait).toISOString();
    this._patch({ nextScheduledAt: at });
    this._retryTimer = setTimeout(() => {
      this._retryTimer = null;
      void this.syncNow({ reason: "retry", throwOnError: false });
    }, wait);
    this._retryTimer.unref?.();
  }
  _clearScheduleTimers() {
    if (this._scheduleTimer) clearTimeout(this._scheduleTimer);
    if (this._retryTimer) clearTimeout(this._retryTimer);
    this._scheduleTimer = null;
    this._retryTimer = null;
  }
  _attachWatcher() {
    if (!this.watchVault || this._watcher) return;
    try {
      this._watcher = watchFs(this.vaultPath, { recursive: true }, (_event, filename) => {
        if (this.disposed) return;
        const rel = String(filename ?? "").replace(/\\/g, "/");
        if (rel === ".git" || rel.startsWith(".git/")) return;
        if (rel === ".laputa/settings.json") return;
        if (rel.endsWith(".tmp")) return;
        this._scheduleSync("watch");
      });
      this._watcher.on("error", (error) => {
        this._log("warn", `\u6587\u4EF6\u76D1\u89C6\u5931\u8D25\uFF1A${redactGitText(error?.message || error)}`);
      });
    } catch (error) {
      this._log("warn", `\u6587\u4EF6\u76D1\u89C6\u4E0D\u53EF\u7528\uFF0C\u5C06\u4EC5\u4F9D\u8D56\u5B9A\u65F6\u540C\u6B65\uFF1A${redactGitText(error?.message || error)}`);
    }
  }
  start() {
    if (this.started || this.disposed) return;
    this.started = true;
    if (!this.vaultPath) {
      this._patch({ state: "unconfigured", step: "unconfigured", branch: null, remote: null, pendingFiles: 0 });
      return;
    }
    this._attachWatcher();
    if (this.autoSync) {
      this._pollTimer = setInterval(() => {
        if (this.disposed || this._conflictBlocked || this._retryTimer || this._scheduleTimer) return;
        void this.syncNow({ reason: "poll", throwOnError: false });
      }, this.pullIntervalMs);
      this._pollTimer.unref?.();
    }
    this._enqueue(async () => {
      try {
        await this._initialProbe();
      } catch (error) {
        this._log("warn", `Git \u72B6\u6001\u8BFB\u53D6\u5931\u8D25\uFF1A${redactGitText(error?.message || error)}`);
        this._patch({
          state: "error",
          step: "checking",
          lastError: { stage: "checking", message: redactGitText(error?.message || error), at: nowIso() }
        });
      }
    }).then(() => {
      if (this.autoSync && this.syncOnStart && !this.disposed) {
        this._scheduleSync("startup", Math.max(600, Math.min(this.debounceMs, 1500)));
      }
    });
  }
  async _initialProbe() {
    const repo = await this._repoInfo();
    if (!repo.ok) {
      this._patch({ state: "no_repo", step: "no_repo", branch: null, remote: null });
      return;
    }
    const entries = await this._entries();
    const counts = await this._counts();
    this._patch({
      state: "pending",
      step: "ready",
      branch: repo.branch,
      remote: repo.remote,
      pendingFiles: entries.length,
      ahead: counts.ahead,
      behind: counts.behind
    });
  }
  async refresh() {
    if (!this.vaultPath) return this.snapshot();
    return this._enqueue(async () => {
      if (this.disposed) return this.snapshot();
      if (this._status.state === "syncing") return this.snapshot();
      try {
        await this._initialProbe();
      } catch (error) {
        this._patch({
          state: "error",
          step: "checking",
          lastError: { stage: "checking", message: redactGitText(error?.message || error), at: nowIso() }
        });
      }
      return this.snapshot();
    });
  }
  async syncNow({ reason = "manual", throwOnError = true } = {}) {
    if (this.disposed) throw new SyncError("disposed", "\u7B14\u8BB0\u540C\u6B65\u5DF2\u505C\u6B62\u3002");
    if (this._conflictBlocked && reason !== "manual") return this.snapshot();
    if (reason === "manual") {
      this._conflictBlocked = false;
      this._clearScheduleTimers();
    }
    const task = this._enqueue(() => this._performSync(reason));
    try {
      return await task;
    } catch (error) {
      if (throwOnError) throw error;
      return this.snapshot();
    }
  }
  async _performSync(reason) {
    if (this.disposed) return this.snapshot();
    if (!this.vaultPath) {
      this._patch({ state: "unconfigured", step: "unconfigured", branch: null, remote: null, pendingFiles: 0 });
      const error = new SyncError("not_configured", "\u5C1A\u672A\u914D\u7F6E\u4E91\u7AEF\u7B14\u8BB0\u7684\u77E5\u8BC6\u5E93\uFF0C\u8BF7\u5148\u5728\u4E91\u7AEF\u7B14\u8BB0\u9875\u9762\u9009\u62E9 Git \u4ED3\u5E93\u6216\u514B\u9686 GitHub \u4ED3\u5E93\u3002", void 0, 409);
      if (reason === "manual") throw error;
      return this.snapshot();
    }
    this._clearScheduleTimers();
    this._patch({
      state: "syncing",
      step: "checking",
      lastAttemptAt: nowIso(),
      lastError: null,
      nextScheduledAt: null
    });
    let stage = "checking";
    try {
      const repo = await this._repoInfo();
      if (!repo.ok) {
        this._patch({ state: "no_repo", step: "no_repo", branch: null, remote: null });
        const error = new SyncError("not_a_repo", `\u77E5\u8BC6\u5E93\u4E0D\u662F Git \u4ED3\u5E93\uFF1A${this.vaultPath}`, void 0, 400);
        if (reason === "manual") throw error;
        return this.snapshot();
      }
      this._patch({ branch: repo.branch, remote: repo.remote });
      if (!repo.branch) {
        throw new SyncError("detached_head", "Git \u5F53\u524D\u4E0D\u5728\u4EFB\u4F55\u5206\u652F\u4E0A\uFF08detached HEAD\uFF09\uFF0C\u8BF7\u5148\u5207\u56DE\u5206\u652F\u3002", void 0, 409);
      }
      stage = "committing";
      const entries = await this._entries();
      this._patch({ step: "committing", pendingFiles: entries.length });
      let committed;
      if (entries.length > 0) {
        committed = await this._commitNow(entries, repo.isRoot);
        if (committed) this._patch({ lastCommit: committed });
      }
      if (!repo.hasRemote) {
        this._patch({ state: "no_remote", step: "no_remote", pendingFiles: 0, ahead: 0, behind: 0 });
        const error = new SyncError("no_remote", `\u77E5\u8BC6\u5E93\u8FD8\u6CA1\u6709\u540D\u4E3A ${this.remoteName} \u7684 Git \u8FDC\u7A0B\u4ED3\u5E93\uFF0C\u65E0\u6CD5\u63A8\u9001\u5230 GitHub\u3002`, { status: this.snapshot() }, 409);
        if (reason === "manual") throw error;
        return this.snapshot();
      }
      stage = "fetching";
      this._patch({ step: "fetching" });
      await this._git(["fetch", "--prune", this.remoteName]);
      this._patch({ lastFetchAt: nowIso() });
      let upstream = await this._upstream();
      if (!upstream) {
        const remoteRef = `${this.remoteName}/${repo.branch}`;
        if (await this._refExists(`refs/remotes/${remoteRef}`)) {
          await this._git(["branch", `--set-upstream-to=${remoteRef}`, repo.branch]);
          upstream = remoteRef;
        } else {
          stage = "pushing";
          this._patch({ step: "pushing" });
          await this._git(["push", "-u", this.remoteName, `HEAD:refs/heads/${repo.branch}`]);
        }
      }
      if (upstream) {
        let counts2 = await this._counts();
        if (counts2.behind > 0) {
          if (counts2.ahead === 0) {
            stage = "pulling";
            this._patch({ step: "pulling" });
            await this._git(["merge", "--ff-only", "@{u}"]);
          } else {
            stage = "merging";
            this._patch({ step: "merging", ...counts2 });
            const merged = await this._git(["merge", "--no-edit", "@{u}"], { allowFailure: true });
            if (!merged.ok) {
              const conflictResult = await this._git(["diff", "--name-only", "--diff-filter=U"], { allowFailure: true });
              const files = conflictResult.ok ? conflictResult.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [];
              await this._git(["merge", "--abort"], { allowFailure: true });
              const after = await this._counts().catch(() => counts2);
              const message = files.length ? `\u672C\u5730\u548C GitHub \u90FD\u4FEE\u6539\u4E86\u540C\u4E00\u5904\uFF1A${files.join("\u3001")}\u3002\u5DF2\u5B89\u5168\u505C\u6B62\u5E76\u4FDD\u7559\u672C\u5730\u63D0\u4EA4\uFF1B\u8BF7\u5148\u5728 Git \u4E2D\u89E3\u51B3\u51B2\u7A81\uFF0C\u518D\u70B9\u300C\u7ACB\u5373\u540C\u6B65\u300D\u3002` : "\u672C\u5730\u548C GitHub \u51FA\u73B0\u4E86\u5206\u53C9\u4E14\u65E0\u6CD5\u81EA\u52A8\u5408\u5E76\u3002\u5DF2\u5B89\u5168\u505C\u6B62\u5E76\u4FDD\u7559\u672C\u5730\u63D0\u4EA4\uFF0C\u8BF7\u5148\u5728 Git \u4E2D\u89E3\u51B3\uFF0C\u518D\u70B9\u300C\u7ACB\u5373\u540C\u6B65\u300D\u3002";
              this._conflictBlocked = true;
              this._patch({
                state: "conflict",
                step: "conflict",
                conflict: { files, message, at: nowIso() },
                ahead: after.ahead,
                behind: after.behind,
                lastError: null
              });
              const error = new SyncError("sync_conflict", message, { status: this.snapshot(), files }, 409);
              if (reason === "manual") throw error;
              return this.snapshot();
            }
          }
          counts2 = await this._counts();
        }
        if (counts2.ahead > 0) {
          stage = "pushing";
          this._patch({ step: "pushing", ...counts2 });
          await this._git(["push"]);
        }
      }
      stage = "finishing";
      const remaining = await this._entries();
      const counts = await this._counts();
      this._failures = 0;
      this._conflictBlocked = false;
      this._patch({
        state: remaining.length > 0 ? "pending" : "synced",
        step: remaining.length > 0 ? "waiting" : "done",
        lastSyncAt: nowIso(),
        lastError: null,
        conflict: null,
        pendingFiles: remaining.length,
        ...counts
      });
      if (remaining.length > 0) this._scheduleSync("follow-up");
      this._log("info", `\u5DF2\u540C\u6B65\u5230 GitHub\uFF08${reason}\uFF09`);
      return this.snapshot();
    } catch (error) {
      if (error instanceof SyncError && error.code === "sync_conflict") throw error;
      const message = redactGitText(error?.message || error);
      this._failures++;
      const state = error instanceof SyncError && ["detached_head", "no_remote", "not_a_repo"].includes(error.code) ? error.code === "not_a_repo" ? "no_repo" : error.code === "no_remote" ? "no_remote" : "error" : "error";
      this._clearScheduleTimers();
      this._patch({
        state,
        step: stage,
        lastError: { stage, message, at: nowIso() }
      });
      this._log("warn", `\u540C\u6B65\u5931\u8D25\uFF08${stage}\uFF09\uFF1A${message}`);
      if (this.autoSync && state === "error") this._scheduleRetry();
      const wrapped = new SyncError(error?.code || "sync_failed", message, { status: this.snapshot(), stage }, error?.httpStatus || 502);
      if (reason === "manual") throw wrapped;
      return this.snapshot();
    }
  }
  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._clearScheduleTimers();
    if (this._pollTimer) clearInterval(this._pollTimer);
    this._pollTimer = null;
    try {
      this._watcher?.close();
    } catch {
    }
    this._watcher = null;
    await Promise.race([this._tail.catch(() => void 0), delay(5e3)]);
  }
};

// src/note-vault.js
import { createHash, randomBytes } from "node:crypto";
import fs2 from "node:fs/promises";
import path3 from "node:path";
var IGNORED_DIRS = /* @__PURE__ */ new Set([".git", ".laputa", ".obsidian", ".dsh", "node_modules", "attachments"]);
var RESERVED_ROOT_FILES = /* @__PURE__ */ new Set(["agents.md", "claude.md", "gemini.md"]);
var MAX_GENERATED_SLUG = 84;
var ATTACHMENT_TYPES = /* @__PURE__ */ new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".gif", "image/gif"],
  [".webp", "image/webp"],
  [".avif", "image/avif"],
  [".bmp", "image/bmp"],
  [".svg", "image/svg+xml"]
]);
var BLOCKED_ATTACHMENT_DIRS = /* @__PURE__ */ new Set([".git", ".laputa", ".obsidian", ".dsh", "node_modules"]);
var MAX_ATTACHMENT_BYTES = 64 * 1024 * 1024;
function delay2(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function revisionOf(content) {
  return createHash("sha256").update(content, "utf8").digest("hex");
}
function lineArray(text2) {
  return text2.replace(/^\uFEFF/, "").split(/\r?\n/);
}
function frontmatterRange(lines) {
  if (lines[0]?.trim() !== "---") return { start: 0, end: 0, has: false };
  for (let i = 1; i < lines.length; i++) {
    if (/^(---|\.\.\.)\s*$/.test(lines[i])) return { start: 1, end: i, has: true };
  }
  return { start: 0, end: 0, has: false };
}
function toggleFence(state, line) {
  const m = /^\s*(`{3,}|~{3,})/.exec(line);
  if (!m) return state;
  const marker = m[1];
  if (!state) return { char: marker[0], length: marker.length };
  if (state.char === marker[0] && marker.length >= state.length) return null;
  return state;
}
function extractTitle(content, fallback = "Untitled") {
  const lines = lineArray(String(content ?? ""));
  const fm = frontmatterRange(lines);
  let fence = null;
  for (let i = fm.has ? fm.end + 1 : 0; i < lines.length; i++) {
    fence = toggleFence(fence, lines[i]);
    if (fence) continue;
    const m = /^#\s+(.+?)(?:\s+#+)?\s*$/.exec(lines[i]);
    if (m) {
      const title = m[1].trim();
      if (title) return title;
    }
  }
  return fallback || "Untitled";
}
function simpleFrontmatterFields(lines, fm) {
  const fields = {};
  if (!fm.has) return fields;
  for (let i = fm.start; i < fm.end; i++) {
    const line = lines[i];
    if (!line || /^\s/.test(line)) continue;
    const m = /^([A-Za-z_][\w-]*):\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    let value = m[2];
    if (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    }
    fields[m[1]] = value;
  }
  return fields;
}
function makeExcerpt(content, fm) {
  const lines = lineArray(content);
  const parts = [];
  let fence = null;
  for (let i = fm.has ? fm.end + 1 : 0; i < lines.length; i++) {
    const line = lines[i];
    const nextFence = toggleFence(fence, line);
    if (fence || nextFence) {
      fence = nextFence;
      continue;
    }
    if (/^#\s+/.test(line)) continue;
    parts.push(line);
  }
  let text2 = parts.join(" ");
  text2 = text2.replace(/!\[([^\]]*)\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/<https?:\/\/[^>]+>/g, " ").replace(/<[^>]+>/g, " ").replace(/[`*_~>#]/g, "").replace(/^\s*(?:[-+*]|\d+[.)])\s+/gm, "").replace(/\s+/g, " ").trim();
  return Array.from(text2).slice(0, 180).join("");
}
function normalizeNotePath(input, { appendExtension = true } = {}) {
  if (typeof input !== "string") throw new NoteError("invalid_path", "\u7B14\u8BB0\u8DEF\u5F84\u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002");
  let raw = input.trim();
  if (!raw) throw new NoteError("invalid_path", "\u7B14\u8BB0\u8DEF\u5F84\u4E0D\u80FD\u4E3A\u7A7A\u3002");
  if (raw.includes("\0")) throw new NoteError("invalid_path", "\u7B14\u8BB0\u8DEF\u5F84\u5305\u542B\u975E\u6CD5\u5B57\u7B26\u3002");
  raw = raw.replace(/\\/g, "/");
  if (raw.startsWith("/") || /^[A-Za-z]:/.test(raw) || raw.endsWith("/")) {
    throw new NoteError("invalid_path", "\u7B14\u8BB0\u8DEF\u5F84\u5FC5\u987B\u662F\u77E5\u8BC6\u5E93\u5185\u7684\u76F8\u5BF9\u8DEF\u5F84\u3002");
  }
  const rawParts = raw.split("/").filter((part) => part !== ".");
  if (rawParts.length === 0 || rawParts.some((part) => part === ".." || part === "")) {
    throw new NoteError("invalid_path", '\u7B14\u8BB0\u8DEF\u5F84\u4E0D\u80FD\u5305\u542B ".." \u6216\u7A7A\u8DEF\u5F84\u6BB5\u3002');
  }
  if (rawParts.some((part) => /[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part))) {
    throw new NoteError("invalid_path", "\u7B14\u8BB0\u8DEF\u5F84\u5305\u542B Windows \u4E0D\u5141\u8BB8\u7684\u5B57\u7B26\u6216\u7ED3\u5C3E\u3002");
  }
  let normalized = rawParts.join("/");
  if (appendExtension && !normalized.toLowerCase().endsWith(".md")) normalized += ".md";
  if (!normalized.toLowerCase().endsWith(".md")) {
    throw new NoteError("invalid_path", "\u53EA\u80FD\u7BA1\u7406 Markdown\uFF08.md\uFF09\u7B14\u8BB0\u3002");
  }
  return normalized;
}
function normalizeAttachmentPath(input) {
  if (typeof input !== "string") throw new NoteError("invalid_path", "\u9644\u4EF6\u8DEF\u5F84\u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002");
  let raw = input.trim();
  if (!raw) throw new NoteError("invalid_path", "\u9644\u4EF6\u8DEF\u5F84\u4E0D\u80FD\u4E3A\u7A7A\u3002");
  if (raw.includes("\0")) throw new NoteError("invalid_path", "\u9644\u4EF6\u8DEF\u5F84\u5305\u542B\u975E\u6CD5\u5B57\u7B26\u3002");
  raw = raw.replace(/\\/g, "/");
  if (raw.startsWith("/") || /^[A-Za-z]:/.test(raw) || raw.endsWith("/")) {
    throw new NoteError("invalid_path", "\u9644\u4EF6\u8DEF\u5F84\u5FC5\u987B\u662F\u77E5\u8BC6\u5E93\u5185\u7684\u76F8\u5BF9\u8DEF\u5F84\u3002");
  }
  const rawParts = raw.split("/").filter((part) => part !== ".");
  if (rawParts.length === 0 || rawParts.some((part) => part === ".." || part === "")) {
    throw new NoteError("invalid_path", '\u9644\u4EF6\u8DEF\u5F84\u4E0D\u80FD\u5305\u542B ".." \u6216\u7A7A\u8DEF\u5F84\u6BB5\u3002');
  }
  if (rawParts.some((part) => /[<>:"|?*\u0000-\u001f]/.test(part) || /[. ]$/.test(part))) {
    throw new NoteError("invalid_path", "\u9644\u4EF6\u8DEF\u5F84\u5305\u542B Windows \u4E0D\u5141\u8BB8\u7684\u5B57\u7B26\u6216\u7ED3\u5C3E\u3002");
  }
  if (rawParts.some((part) => part.startsWith(".") || BLOCKED_ATTACHMENT_DIRS.has(part.toLowerCase()))) {
    throw new NoteError("reserved", "\u4E0D\u80FD\u8BFB\u53D6\u9690\u85CF\u76EE\u5F55\u6216\u7CFB\u7EDF\u76EE\u5F55\u4E2D\u7684\u9644\u4EF6\u3002");
  }
  const rel = rawParts.join("/");
  const contentType = ATTACHMENT_TYPES.get(path3.posix.extname(rel).toLowerCase());
  if (!contentType) throw new NoteError("unsupported_attachment", "\u53EA\u80FD\u8BFB\u53D6\u5E38\u89C1\u56FE\u7247\u9644\u4EF6\u3002");
  return { rel, contentType };
}
function isManagedNotePath(rel) {
  if (typeof rel !== "string" || !rel.toLowerCase().endsWith(".md")) return false;
  const parts = rel.split("/");
  const basename = parts[parts.length - 1].toLowerCase();
  if (parts.length === 1 && RESERVED_ROOT_FILES.has(basename)) return false;
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (part.startsWith(".") || IGNORED_DIRS.has(lower)) return false;
  }
  return true;
}
function isInside(root, target) {
  const rel = path3.relative(root, target);
  return rel === "" || !rel.startsWith("..") && !path3.isAbsolute(rel);
}
function slugifyTitle(title) {
  let text2 = String(title ?? "").normalize("NFC").toLowerCase();
  text2 = text2.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/_+/g, "_").replace(/-+/g, "-").replace(/^[._-]+|[._-]+$/g, "");
  text2 = Array.from(text2).slice(0, MAX_GENERATED_SLUG).join("").replace(/[._-]+$/g, "");
  if (!text2) text2 = `note-${Date.now().toString(36)}`;
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(text2)) text2 = `note-${text2}`;
  return text2;
}
function conflictError(currentRevision) {
  return new NoteError(
    "revision_conflict",
    "\u7B14\u8BB0\u5DF2\u88AB\u5176\u4ED6\u7A0B\u5E8F\u4FEE\u6539\u3002\u8BF7\u91CD\u65B0\u8BFB\u53D6\u6700\u65B0\u5185\u5BB9\uFF0C\u518D\u5E26\u7740\u65B0\u7684 revision \u91CD\u8BD5\u3002",
    { currentRevision },
    409
  );
}
var NoteVault = class {
  constructor({ vaultPath, maxNoteBytes = 5 * 1024 * 1024, onChange = void 0 }) {
    this.vaultPath = vaultPath ? path3.resolve(vaultPath) : "";
    this.maxNoteBytes = maxNoteBytes;
    this.onChange = onChange;
  }
  get vaultName() {
    return path3.basename(this.vaultPath);
  }
  async _rootReal() {
    if (!this.vaultPath) {
      throw new NoteError("vault_unavailable", "\u5C1A\u672A\u914D\u7F6E\u4E91\u7AEF\u7B14\u8BB0\u7684\u77E5\u8BC6\u5E93\u3002\u8BF7\u5148\u5728\u4E91\u7AEF\u7B14\u8BB0\u9875\u9762\u9009\u62E9\u4E00\u4E2A Git \u4ED3\u5E93\uFF0C\u6216\u514B\u9686 GitHub \u4ED3\u5E93\u3002", void 0, 503);
    }
    try {
      const stat = await fs2.stat(this.vaultPath);
      if (!stat.isDirectory()) throw new Error("not a directory");
      return await fs2.realpath(this.vaultPath);
    } catch (error) {
      throw new NoteError("vault_unavailable", `\u65E0\u6CD5\u8BFB\u53D6\u77E5\u8BC6\u5E93\u76EE\u5F55\uFF1A${this.vaultPath}\u3002\u8BF7\u5728\u4E91\u7AEF\u7B14\u8BB0\u9875\u9762\u91CD\u65B0\u9009\u62E9 Git \u4ED3\u5E93\uFF0C\u6216\u514B\u9686 GitHub \u4ED3\u5E93\u3002`, void 0, 503);
    }
  }
  _abs(rel) {
    return path3.join(this.vaultPath, ...rel.split("/"));
  }
  _notify(action, rel) {
    try {
      this.onChange?.({ action, path: rel, at: (/* @__PURE__ */ new Date()).toISOString() });
    } catch {
    }
  }
  _relativeReal(rootReal, realPath) {
    return path3.relative(rootReal, realPath).split(path3.sep).join("/");
  }
  async _existing(relInput) {
    const requested = normalizeNotePath(relInput);
    if (!isManagedNotePath(requested)) {
      throw new NoteError("reserved", "\u8BE5\u8DEF\u5F84\u4E0D\u662F\u53EF\u7BA1\u7406\u7684\u7B14\u8BB0\uFF08GitNote \u6307\u5F15\u6587\u4EF6\u3001\u9644\u4EF6\u548C\u9690\u85CF\u6587\u4EF6\u4E0D\u5728\u7B14\u8BB0\u6E05\u5355\u5185\uFF09\u3002");
    }
    const rootReal = await this._rootReal();
    const abs = this._abs(requested);
    let realPath;
    try {
      realPath = await fs2.realpath(abs);
    } catch (error) {
      if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
        throw new NoteError("not_found", `\u627E\u4E0D\u5230\u7B14\u8BB0\uFF1A${requested}`);
      }
      throw error;
    }
    if (!isInside(rootReal, realPath)) throw new NoteError("invalid_path", "\u7B14\u8BB0\u8DEF\u5F84\u8D85\u51FA\u4E86\u77E5\u8BC6\u5E93\u76EE\u5F55\u3002");
    const stat = await fs2.stat(realPath);
    if (!stat.isFile()) throw new NoteError("not_found", `\u627E\u4E0D\u5230\u7B14\u8BB0\uFF1A${requested}`);
    const rel = this._relativeReal(rootReal, realPath);
    if (!isManagedNotePath(rel)) throw new NoteError("reserved", "\u8BE5\u8DEF\u5F84\u4E0D\u662F\u53EF\u7BA1\u7406\u7684\u7B14\u8BB0\u3002");
    return { rel, realPath, stat };
  }
  _metadata(rel, content, stat, includeContent) {
    const lines = lineArray(content);
    const fm = frontmatterRange(lines);
    const fields = simpleFrontmatterFields(lines, fm);
    const base = {
      path: rel,
      title: extractTitle(content, path3.posix.basename(rel, path3.posix.extname(rel))),
      excerpt: makeExcerpt(content, fm),
      type: fields.type || null,
      status: fields.status || null,
      revision: revisionOf(content),
      size: stat.size,
      createdAt: stat.birthtime.toISOString(),
      modifiedAt: stat.mtime.toISOString()
    };
    return includeContent ? { ...base, content } : base;
  }
  async getNote(relInput) {
    const { rel, realPath, stat } = await this._existing(relInput);
    if (stat.size > this.maxNoteBytes) {
      throw new NoteError("too_large", `\u7B14\u8BB0\u8D85\u8FC7\u8BFB\u53D6\u4E0A\u9650 ${this.maxNoteBytes} \u5B57\u8282\uFF1A${rel}`);
    }
    let content;
    try {
      content = await fs2.readFile(realPath, "utf8");
    } catch (error) {
      if (error?.code === "ENOENT") throw new NoteError("not_found", `\u627E\u4E0D\u5230\u7B14\u8BB0\uFF1A${rel}`);
      throw error;
    }
    return this._metadata(rel, content, stat, true);
  }
  /**
   * Read an image referenced by a note. Attachments are served only for
   * display; they never enter the note list or any write path.
   */
  async getAttachment(relInput, { ifNoneMatch = "" } = {}) {
    const { rel } = normalizeAttachmentPath(relInput);
    const rootReal = await this._rootReal();
    const abs = this._abs(rel);
    let realPath;
    try {
      realPath = await fs2.realpath(abs);
    } catch (error) {
      if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
        throw new NoteError("not_found", `\u627E\u4E0D\u5230\u9644\u4EF6\uFF1A${rel}`);
      }
      throw error;
    }
    if (!isInside(rootReal, realPath)) throw new NoteError("invalid_path", "\u9644\u4EF6\u8DEF\u5F84\u8D85\u51FA\u4E86\u77E5\u8BC6\u5E93\u76EE\u5F55\u3002");
    const realRel = this._relativeReal(rootReal, realPath);
    if (realRel.split("/").some((part) => part.startsWith(".") || BLOCKED_ATTACHMENT_DIRS.has(part.toLowerCase()))) {
      throw new NoteError("reserved", "\u4E0D\u80FD\u8BFB\u53D6\u9690\u85CF\u76EE\u5F55\u6216\u7CFB\u7EDF\u76EE\u5F55\u4E2D\u7684\u9644\u4EF6\u3002");
    }
    const contentType = ATTACHMENT_TYPES.get(path3.posix.extname(realRel).toLowerCase());
    if (!contentType) throw new NoteError("unsupported_attachment", "\u53EA\u80FD\u8BFB\u53D6\u5E38\u89C1\u56FE\u7247\u9644\u4EF6\u3002");
    const stat = await fs2.stat(realPath);
    if (!stat.isFile()) throw new NoteError("not_found", `\u627E\u4E0D\u5230\u9644\u4EF6\uFF1A${rel}`);
    if (stat.size > MAX_ATTACHMENT_BYTES) {
      throw new NoteError("too_large", `\u9644\u4EF6\u8D85\u8FC7\u8BFB\u53D6\u4E0A\u9650 ${MAX_ATTACHMENT_BYTES} \u5B57\u8282\uFF1A${rel}`);
    }
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const base = { path: realRel, contentType, size: stat.size, mtimeMs: stat.mtimeMs, etag };
    if (ifNoneMatch && ifNoneMatch === etag) return { ...base, notModified: true };
    const buffer = await fs2.readFile(realPath);
    return { ...base, buffer };
  }
  async _collect(dirAbs, rootReal, out) {
    let entries;
    try {
      entries = await fs2.readdir(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const abs = path3.join(dirAbs, entry.name);
      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase();
        if (entry.name.startsWith(".") || IGNORED_DIRS.has(lower)) continue;
        await this._collect(abs, rootReal, out);
      } else if (entry.isFile()) {
        if (!entry.name.toLowerCase().endsWith(".md")) continue;
        const rel = path3.relative(rootReal, abs).split(path3.sep).join("/");
        if (isManagedNotePath(rel)) out.push({ rel, abs });
      }
    }
  }
  async listNotes({ query = "", type = void 0, limit = 50 } = {}) {
    if (type !== void 0 && type !== null && typeof type !== "string") {
      throw new NoteError("invalid_input", "type \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002");
    }
    const typeFilter = typeof type === "string" ? type : void 0;
    const rootReal = await this._rootReal();
    const found = [];
    await this._collect(rootReal, rootReal, found);
    const all = [];
    let skipped = 0;
    for (const file of found) {
      try {
        const stat = await fs2.stat(file.abs);
        if (stat.size > this.maxNoteBytes) {
          skipped++;
          continue;
        }
        const content = await fs2.readFile(file.abs, "utf8");
        all.push({ ...this._metadata(file.rel, content, stat, false), _searchText: `${file.rel}
${content}`.toLowerCase() });
      } catch {
      }
    }
    const typeCounts = /* @__PURE__ */ new Map();
    for (const note of all) {
      const key = note.type ?? "";
      typeCounts.set(key, (typeCounts.get(key) || 0) + 1);
    }
    const types = [...typeCounts].map(([key, count]) => ({ type: key === "" ? null : key, count }));
    types.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (a.type === null) return 1;
      if (b.type === null) return -1;
      return a.type.localeCompare(b.type, "zh-Hans-CN", { sensitivity: "base" });
    });
    const byModifiedDesc = (a, b) => {
      if (b.modifiedAt !== a.modifiedAt) return b.modifiedAt.localeCompare(a.modifiedAt);
      return a.title.localeCompare(b.title, "zh-Hans-CN", { sensitivity: "base" });
    };
    const noteIndex = [...all].sort(byModifiedDesc).map(({ path: notePath, title }) => ({ path: notePath, title }));
    const terms = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matched = all.filter((note) => {
      if (typeFilter !== void 0) {
        if (typeFilter === "") {
          if (note.type) return false;
        } else if (note.type !== typeFilter) {
          return false;
        }
      }
      return terms.length === 0 || terms.every((term) => note._searchText.includes(term));
    });
    matched.sort(byModifiedDesc);
    const n = Number(limit);
    const safeLimit = Number.isFinite(n) ? Math.min(1e3, Math.max(1, Math.floor(n))) : 50;
    return {
      vault: { name: this.vaultName, path: this.vaultPath },
      total: all.length,
      matched: matched.length,
      skipped,
      limit: safeLimit,
      query: String(query ?? ""),
      type: typeFilter === void 0 ? null : typeFilter,
      types,
      noteIndex,
      notes: matched.slice(0, safeLimit).map(({ _searchText, ...summary }) => summary)
    };
  }
  async _newAbs(rel) {
    const rootReal = await this._rootReal();
    const parent = path3.dirname(this._abs(rel));
    let parentReal;
    try {
      parentReal = await fs2.realpath(parent);
    } catch {
      throw new NoteError("invalid_path", "\u65B0\u7B14\u8BB0\u7684\u7236\u76EE\u5F55\u4E0D\u5B58\u5728\uFF08\u8BF7\u5148\u5728\u77E5\u8BC6\u5E93\u4E2D\u521B\u5EFA\u76EE\u5F55\uFF09\u3002");
    }
    if (!isInside(rootReal, parentReal)) throw new NoteError("invalid_path", "\u7B14\u8BB0\u8DEF\u5F84\u8D85\u51FA\u4E86\u77E5\u8BC6\u5E93\u76EE\u5F55\u3002");
    const filename = rel.split("/").pop();
    return path3.join(parentReal, filename);
  }
  async _createExclusive(abs, content) {
    let handle;
    try {
      handle = await fs2.open(abs, "wx");
      await handle.writeFile(content, "utf8");
    } finally {
      if (handle) await handle.close().catch(() => {
      });
    }
  }
  async createNote({ content, path: requestedPath = void 0 }) {
    if (typeof content !== "string") throw new NoteError("invalid_input", "content \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002");
    const bytes = Buffer.byteLength(content, "utf8");
    if (bytes > this.maxNoteBytes) throw new NoteError("too_large", `\u7B14\u8BB0\u8D85\u8FC7\u5927\u5C0F\u4E0A\u9650 ${this.maxNoteBytes} \u5B57\u8282\u3002`);
    const rootReal = await this._rootReal();
    if (requestedPath !== void 0 && requestedPath !== null && requestedPath !== "") {
      const rel = normalizeNotePath(requestedPath);
      if (!isManagedNotePath(rel)) throw new NoteError("reserved", "\u4E0D\u80FD\u5728\u8BE5\u8DEF\u5F84\u521B\u5EFA\u7B14\u8BB0\u3002");
      const abs = await this._newAbs(rel);
      try {
        await this._createExclusive(abs, content);
      } catch (error) {
        if (error?.code === "EEXIST") throw new NoteError("already_exists", `\u7B14\u8BB0\u5DF2\u5B58\u5728\uFF1A${rel}`);
        throw error;
      }
      const stat = await fs2.stat(abs);
      const canonical = this._relativeReal(rootReal, abs);
      this._notify("create", canonical);
      return this._metadata(canonical, content, stat, true);
    }
    const title = extractTitle(content, "\u672A\u547D\u540D\u7B14\u8BB0");
    const base = slugifyTitle(title);
    for (let i = 1; i <= 9999; i++) {
      const rel = `${i === 1 ? base : `${base}-${i}`}.md`;
      const abs = path3.join(rootReal, ...rel.split("/"));
      try {
        await this._createExclusive(abs, content);
        const stat = await fs2.stat(abs);
        this._notify("create", rel);
        return this._metadata(rel, content, stat, true);
      } catch (error) {
        if (error?.code === "EEXIST") continue;
        throw error;
      }
    }
    throw new NoteError("already_exists", "\u65E0\u6CD5\u4E3A\u8FD9\u7BC7\u7B14\u8BB0\u627E\u5230\u53EF\u7528\u7684\u6587\u4EF6\u540D\u3002");
  }
  async _atomicWrite(abs, content) {
    const dir = path3.dirname(abs);
    const base = path3.basename(abs);
    const tmp = path3.join(dir, `.${base}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
    let handle;
    try {
      handle = await fs2.open(tmp, "wx");
      await handle.writeFile(content, "utf8");
      await handle.close();
      handle = void 0;
      let lastError;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          await fs2.rename(tmp, abs);
          return;
        } catch (error) {
          lastError = error;
          if (!["EPERM", "EBUSY", "EACCES", "EEXIST"].includes(error?.code)) break;
          await delay2(35 * (attempt + 1));
        }
      }
      throw lastError;
    } finally {
      if (handle) await handle.close().catch(() => {
      });
      await fs2.unlink(tmp).catch(() => {
      });
    }
  }
  async updateNote({ path: relInput, content, expectedRevision }) {
    if (typeof content !== "string") throw new NoteError("invalid_input", "content \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002");
    if (typeof expectedRevision !== "string" || !expectedRevision) {
      throw new NoteError("invalid_input", "expectedRevision \u5FC5\u586B\uFF1A\u5148\u8BFB\u53D6\u7B14\u8BB0\uFF0C\u518D\u7528\u8FD4\u56DE\u7684 revision \u66F4\u65B0\u3002");
    }
    if (Buffer.byteLength(content, "utf8") > this.maxNoteBytes) {
      throw new NoteError("too_large", `\u7B14\u8BB0\u8D85\u8FC7\u5927\u5C0F\u4E0A\u9650 ${this.maxNoteBytes} \u5B57\u8282\u3002`);
    }
    const { rel, realPath } = await this._existing(relInput);
    const before = await fs2.readFile(realPath, "utf8");
    const beforeRev = revisionOf(before);
    if (beforeRev !== expectedRevision) throw conflictError(beforeRev);
    if (before === content) {
      const stat2 = await fs2.stat(realPath);
      return { ...this._metadata(rel, content, stat2, true), changed: false };
    }
    await this._atomicWrite(realPath, content);
    const stat = await fs2.stat(realPath);
    this._notify("update", rel);
    return { ...this._metadata(rel, content, stat, true), changed: true };
  }
  async deleteNote({ path: relInput, expectedRevision }) {
    if (typeof expectedRevision !== "string" || !expectedRevision) {
      throw new NoteError("invalid_input", "expectedRevision \u5FC5\u586B\uFF1A\u5148\u8BFB\u53D6\u7B14\u8BB0\uFF0C\u518D\u7528\u8FD4\u56DE\u7684 revision \u5220\u9664\u3002");
    }
    const { rel, realPath } = await this._existing(relInput);
    const before = await fs2.readFile(realPath, "utf8");
    const beforeRev = revisionOf(before);
    if (beforeRev !== expectedRevision) throw conflictError(beforeRev);
    const title = extractTitle(before, path3.posix.basename(rel, path3.posix.extname(rel)));
    try {
      await fs2.unlink(realPath);
    } catch (error) {
      if (error?.code === "ENOENT") throw new NoteError("not_found", `\u627E\u4E0D\u5230\u7B14\u8BB0\uFF1A${rel}`);
      throw error;
    }
    this._notify("delete", rel);
    return { path: rel, title, deletedAt: (/* @__PURE__ */ new Date()).toISOString() };
  }
};

// src/engine.js
var NotesEngine = class {
  constructor(config, { logger = void 0 } = {}) {
    this.config = config;
    this.sync = new GitSync({
      vaultPath: config.vaultPath,
      gitBinary: config.gitBinary,
      autoSync: config.autoSync,
      debounceMs: config.syncDebounceMs,
      pullIntervalMs: config.pullIntervalMs,
      syncOnStart: config.syncOnStart,
      watchVault: config.watchVault,
      remoteName: config.remoteName,
      commitMessage: config.commitMessage,
      gitTimeoutMs: config.gitTimeoutMs,
      logger
    });
    this.vault = new NoteVault({
      vaultPath: config.vaultPath,
      maxNoteBytes: config.maxNoteBytes,
      onChange: (event) => this.sync.schedule(`vault:${event.action}`)
    });
  }
  start() {
    this.sync.start();
  }
  async dispose() {
    await this.sync.dispose();
  }
  listNotes({ query = "", type = void 0, limit = 50 } = {}) {
    return this.vault.listNotes({ query, type, limit });
  }
  getNote(path5) {
    return this.vault.getNote(path5);
  }
  getAttachment(path5, options) {
    return this.vault.getAttachment(path5, options);
  }
  createNote(input) {
    return this.vault.createNote(input);
  }
  updateNote(input) {
    return this.vault.updateNote(input);
  }
  deleteNote(input) {
    return this.vault.deleteNote(input);
  }
  status() {
    return this.sync.snapshot();
  }
  syncNow() {
    return this.sync.syncNow({ reason: "manual", throwOnError: true });
  }
};

// src/setup.js
import { execFile as execFile2 } from "node:child_process";
import fs3 from "node:fs/promises";
import os from "node:os";
import path4 from "node:path";
import { promisify as promisify2 } from "node:util";
var execFileAsync2 = promisify2(execFile2);
var MAX_GIT_OUTPUT = 8 * 1024 * 1024;
var PROBE_TIMEOUT_MS = 15e3;
var CLONE_TIMEOUT_MS = 18e4;
var GITHUB_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
var GITHUB_REPO = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
var WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
function invalidGitHubUrl() {
  return new NoteError(
    "invalid_github_url",
    "\u8BF7\u8F93\u5165\u6709\u6548\u7684 GitHub \u4ED3\u5E93\u94FE\u63A5\uFF0C\u4F8B\u5982 https://github.com/\u7528\u6237\u540D/\u4ED3\u5E93\u540D\u3002",
    void 0,
    400
  );
}
function parseGitHubRepoUrl(input) {
  if (typeof input !== "string") throw invalidGitHubUrl();
  let raw = input.trim();
  if (!raw || raw.length > 500) throw invalidGitHubUrl();
  if (/^(?:www\.)?github\.com[\\/]/i.test(raw)) raw = `https://${raw}`;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw invalidGitHubUrl();
  }
  if (url.protocol !== "https:" && url.protocol !== "http:" || url.username || url.password || url.port) throw invalidGitHubUrl();
  if (url.hostname.toLowerCase() !== "github.com" && url.hostname.toLowerCase() !== "www.github.com") throw invalidGitHubUrl();
  if (url.search || url.hash) throw invalidGitHubUrl();
  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length !== 2) throw invalidGitHubUrl();
  const owner = segments[0];
  let repo = segments[1];
  if (repo.toLowerCase().endsWith(".git")) repo = repo.slice(0, -4);
  if (!GITHUB_OWNER.test(owner) || !GITHUB_REPO.test(repo)) throw invalidGitHubUrl();
  if (repo.endsWith(".") || WINDOWS_RESERVED_NAME.test(repo)) throw invalidGitHubUrl();
  return {
    owner,
    name: repo,
    cloneUrl: `https://github.com/${owner}/${repo}.git`,
    webUrl: `https://github.com/${owner}/${repo}`
  };
}
function defaultCloneParent(homeDir = os.homedir()) {
  return path4.join(homeDir, "DSH-GitNote");
}
function requireAbsolutePath(value, message) {
  if (typeof value !== "string" || !value.trim()) throw new NoteError("invalid_path", message, void 0, 400);
  let raw = value.trim();
  if (raw.length >= 2 && (raw.startsWith('"') && raw.endsWith('"') || raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1).trim();
  }
  if (!raw || !path4.isAbsolute(raw)) throw new NoteError("invalid_path", message, void 0, 400);
  return path4.resolve(raw);
}
async function runGit(gitBinary, args, { cwd = void 0, timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  const fullArgs = cwd ? ["-C", cwd, ...args] : args;
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    GIT_PAGER: "cat",
    PAGER: "cat",
    LANG: "C",
    LC_ALL: "C"
  };
  try {
    const { stdout = "", stderr = "" } = await execFileAsync2(gitBinary, fullArgs, {
      cwd,
      env,
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: MAX_GIT_OUTPUT,
      encoding: "utf8"
    });
    return { ok: true, code: 0, stdout: String(stdout), stderr: String(stderr), timedOut: false, notFound: false };
  } catch (error) {
    const stdout = String(error?.stdout ?? "");
    const stderr = String(error?.stderr ?? "");
    return {
      ok: false,
      code: typeof error?.code === "number" ? error.code : null,
      stdout,
      stderr: redactGitText(stderr.trim() || stdout.trim() || error?.message || "Git \u547D\u4EE4\u5931\u8D25"),
      timedOut: error?.killed === true || error?.signal === "SIGTERM",
      notFound: error?.code === "ENOENT"
    };
  }
}
async function probeWorkTree(directory, config) {
  return runGit(config.gitBinary || "git", ["rev-parse", "--is-inside-work-tree"], {
    cwd: directory,
    timeoutMs: Math.min(PROBE_TIMEOUT_MS, Math.max(5e3, Number(config.gitTimeoutMs) || PROBE_TIMEOUT_MS))
  });
}
async function inspectVaultSetup(config, { homeDir = os.homedir() } = {}) {
  const configuredPath = typeof config?.vaultPath === "string" ? config.vaultPath : "";
  const defaultParent = defaultCloneParent(homeDir);
  if (!configuredPath) {
    return { state: "unconfigured", configuredPath: "", defaultCloneParent: defaultParent };
  }
  let stat;
  try {
    stat = await fs3.stat(configuredPath);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      return { state: "missing", configuredPath, defaultCloneParent: defaultParent };
    }
    return { state: "unavailable", configuredPath, defaultCloneParent: defaultParent, message: redactGitText(error?.message || error) };
  }
  if (!stat.isDirectory()) {
    return { state: "not_directory", configuredPath, defaultCloneParent: defaultParent };
  }
  const inside = await probeWorkTree(configuredPath, config || {});
  if (inside.notFound) {
    return { state: "git_unavailable", configuredPath, defaultCloneParent: defaultParent };
  }
  if (!inside.ok || inside.stdout.trim() !== "true") {
    return { state: "not_git", configuredPath, defaultCloneParent: defaultParent };
  }
  return { state: "ready", configuredPath, vaultPath: configuredPath, defaultCloneParent: defaultParent };
}
async function validateLocalVault(input, config = {}) {
  const message = "\u8BF7\u9009\u62E9\u4E00\u4E2A\u672C\u673A Git \u4ED3\u5E93\u76EE\u5F55\uFF08\u9700\u8981\u7EDD\u5BF9\u8DEF\u5F84\uFF09\u3002";
  const resolved = requireAbsolutePath(input, message);
  let stat;
  try {
    stat = await fs3.stat(resolved);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      throw new NoteError("not_directory", `\u627E\u4E0D\u5230\u6240\u9009\u76EE\u5F55\uFF1A${resolved}`, void 0, 400);
    }
    throw new NoteError("not_directory", `\u65E0\u6CD5\u8BFB\u53D6\u6240\u9009\u76EE\u5F55\uFF1A${redactGitText(error?.message || error)}`, void 0, 400);
  }
  if (!stat.isDirectory()) throw new NoteError("not_directory", `\u6240\u9009\u8DEF\u5F84\u4E0D\u662F\u6587\u4EF6\u5939\uFF1A${resolved}`, void 0, 400);
  const inside = await probeWorkTree(resolved, config);
  if (inside.notFound) {
    throw new NoteError("git_unavailable", "\u627E\u4E0D\u5230\u53EF\u7528\u7684 Git\u3002\u8BF7\u5148\u5B89\u88C5 Git\uFF0C\u5E76\u786E\u4FDD\u5B83\u5DF2\u52A0\u5165 PATH\u3002", void 0, 503);
  }
  if (!inside.ok || inside.stdout.trim() !== "true") {
    throw new NoteError("not_git", `\u6240\u9009\u76EE\u5F55\u300C${resolved}\u300D\u4E0D\u662F Git \u4ED3\u5E93\u3002\u8BF7\u9009\u62E9 Git \u4ED3\u5E93\u76EE\u5F55\uFF0C\u6216\u6539\u7528 GitHub \u94FE\u63A5\u514B\u9686\u3002`, void 0, 400);
  }
  return { vaultPath: resolved };
}
async function cloneGitRepository({
  source,
  repoName,
  parentDir,
  gitBinary = "git",
  timeoutMs = CLONE_TIMEOUT_MS
}) {
  if (typeof source !== "string" || !source.trim()) throw new NoteError("invalid_input", "\u7F3A\u5C11\u8981\u514B\u9686\u7684\u4ED3\u5E93\u5730\u5740\u3002", void 0, 400);
  if (typeof repoName !== "string" || !GITHUB_REPO.test(repoName) || WINDOWS_RESERVED_NAME.test(repoName)) {
    throw new NoteError("invalid_input", "\u65E0\u6548\u7684\u4ED3\u5E93\u76EE\u5F55\u540D\u3002", void 0, 400);
  }
  const base = requireAbsolutePath(parentDir, "\u4FDD\u5B58\u514B\u9686\u4ED3\u5E93\u7684\u4F4D\u7F6E\u5FC5\u987B\u662F\u7EDD\u5BF9\u8DEF\u5F84\u3002");
  try {
    await fs3.mkdir(base, { recursive: true });
    const stat = await fs3.stat(base);
    if (!stat.isDirectory()) throw new NoteError("not_directory", `\u4FDD\u5B58\u4F4D\u7F6E\u4E0D\u662F\u6587\u4EF6\u5939\uFF1A${base}`, void 0, 400);
  } catch (error) {
    if (error instanceof NoteError) throw error;
    throw new NoteError("not_directory", `\u65E0\u6CD5\u4F7F\u7528\u4FDD\u5B58\u4F4D\u7F6E ${base}\uFF1A${redactGitText(error?.message || error)}`, void 0, 400);
  }
  const destination = path4.join(base, repoName);
  try {
    await fs3.lstat(destination);
    throw new NoteError("already_exists", `\u76EE\u6807\u6587\u4EF6\u5939\u5DF2\u5B58\u5728\uFF1A${destination}\u3002\u8BF7\u66F4\u6362\u4FDD\u5B58\u4F4D\u7F6E\uFF0C\u6216\u76F4\u63A5\u9009\u62E9\u8BE5\u6587\u4EF6\u5939\uFF08\u5982\u679C\u5B83\u5DF2\u7ECF\u662F Git \u4ED3\u5E93\uFF09\u3002`, void 0, 409);
  } catch (error) {
    if (error instanceof NoteError) throw error;
    if (error?.code !== "ENOENT") throw error;
  }
  const result = await runGit(gitBinary, ["clone", "--origin", "origin", "--", source, destination], { timeoutMs });
  if (!result.ok) {
    await fs3.rm(destination, { recursive: true, force: true }).catch(() => {
    });
    const detail = result.stderr || "Git clone failed";
    throw new SyncError("clone_failed", detail, { destination, timedOut: result.timedOut, detail, notFound: result.notFound }, result.notFound ? 503 : 502);
  }
  return { vaultPath: destination, parentDir: base, repoName };
}
function cloneFailureMessage(repo, error) {
  const detail = String(error?.details?.detail || "");
  if (error?.details?.timedOut) return `\u514B\u9686 ${repo.webUrl} \u8D85\u65F6\u3002\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5\u3002`;
  if (error?.details?.notFound) return "\u627E\u4E0D\u5230\u53EF\u7528\u7684 Git\u3002\u8BF7\u5148\u5B89\u88C5 Git\uFF0C\u5E76\u786E\u4FDD\u5B83\u5DF2\u52A0\u5165 PATH\u3002";
  if (/Authentication failed|could not read Username|could not read Password|terminal prompts disabled|Repository not found|The requested URL returned error: 40[13]/i.test(detail)) {
    return `\u65E0\u6CD5\u8BBF\u95EE ${repo.webUrl}\u3002\u8BF7\u786E\u8BA4\u94FE\u63A5\u6B63\u786E\u4E14\u4ED3\u5E93\u5DF2\u516C\u5F00\uFF1B\u5982\u679C\u662F\u79C1\u6709\u4ED3\u5E93\uFF0C\u8BF7\u5148\u5728\u672C\u673A Git \u4E2D\u767B\u5F55\u6709\u6743\u9650\u7684 GitHub \u8D26\u53F7\u3002`;
  }
  if (/Could not resolve host|Failed to connect|unable to access|Could not resolve/i.test(detail)) {
    return `\u65E0\u6CD5\u8FDE\u63A5 GitHub \u514B\u9686 ${repo.webUrl}\u3002\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5\u3002`;
  }
  return `\u514B\u9686 ${repo.webUrl} \u5931\u8D25\uFF1A${detail || "\u672A\u77E5 Git \u9519\u8BEF"}`;
}
async function cloneGitHubVault({
  url,
  parentDir = void 0,
  gitBinary = "git",
  timeoutMs = CLONE_TIMEOUT_MS,
  homeDir = os.homedir()
} = {}) {
  const repo = parseGitHubRepoUrl(url);
  const parent = typeof parentDir === "string" && parentDir.trim() ? parentDir : defaultCloneParent(homeDir);
  try {
    const result = await cloneGitRepository({ source: repo.cloneUrl, repoName: repo.name, parentDir: parent, gitBinary, timeoutMs });
    return { ...result, webUrl: repo.webUrl };
  } catch (error) {
    if (error?.code !== "clone_failed") throw error;
    const message = cloneFailureMessage(repo, error);
    const status = error.details?.notFound ? 503 : error.details?.timedOut ? 504 : 502;
    throw new SyncError("clone_failed", message, { detail: error.details?.detail || "", destination: error.details?.destination }, status);
  }
}

// src/http.js
var HTTP_PREFIX = "/api/game-notes";
var HTTP_HEADER = "x-dsh-gitnote-notes";
var MAX_BODY_BYTES = 8 * 1024 * 1024;
function sendJson(res, status, payload) {
  if (res.headersSent) {
    try {
      res.end();
    } catch {
    }
    return;
  }
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("content-length", String(body.byteLength));
  res.end(body);
}
function sendError(res, error, engine) {
  const status = engine?.status?.();
  sendJson(res, error?.httpStatus || 500, {
    ok: false,
    error: errorPayload(error, status),
    ...status ? { status } : {}
  });
}
async function readJson(req) {
  const contentType = String(req.headers?.["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new NoteError("invalid_input", "content-type \u5FC5\u987B\u662F application/json\u3002", void 0, 415);
  }
  const declared = Number(req.headers?.["content-length"] || 0);
  if (declared > MAX_BODY_BYTES) throw new NoteError("too_large", "\u8BF7\u6C42\u4F53\u8FC7\u5927\u3002", void 0, 413);
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.byteLength;
      if (size > MAX_BODY_BYTES) throw new NoteError("too_large", "\u8BF7\u6C42\u4F53\u8FC7\u5927\u3002", void 0, 413);
      chunks.push(buffer);
    }
  } catch (error) {
    if (error instanceof NoteError) throw error;
    throw new NoteError("invalid_input", "\u8BF7\u6C42\u4F53\u8BFB\u53D6\u5931\u8D25\u3002", void 0, 400);
  }
  if (size === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new NoteError("invalid_input", "\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61\u3002", void 0, 400);
    }
    return parsed;
  } catch (error) {
    if (error instanceof NoteError) throw error;
    throw new NoteError("invalid_input", "\u8BF7\u6C42\u4F53\u4E0D\u662F\u5408\u6CD5\u7684 JSON\u3002", void 0, 400);
  }
}
function requireString(body, key) {
  if (typeof body[key] !== "string" || body[key].length === 0) {
    throw new NoteError("invalid_input", `${key} \u5FC5\u987B\u662F\u975E\u7A7A\u5B57\u7B26\u4E32\u3002`, void 0, 400);
  }
  return body[key];
}
function createGitNoteHttpHandler(engine, {
  logger = void 0,
  saveVaultPath = void 0,
  cloneGitHub = cloneGitHubVault,
  inspectSetup = inspectVaultSetup
} = {}) {
  async function persistVaultPath(vaultPath) {
    if (typeof saveVaultPath !== "function") {
      throw new NoteError("setup_unavailable", "\u5F53\u524D DSH \u73AF\u5883\u65E0\u6CD5\u4FDD\u5B58\u77E5\u8BC6\u5E93\u4F4D\u7F6E\u3002", void 0, 503);
    }
    try {
      await saveVaultPath(vaultPath);
    } catch (error) {
      if (error instanceof NoteError) throw error;
      throw new NoteError("setup_save_failed", `\u65E0\u6CD5\u4FDD\u5B58\u77E5\u8BC6\u5E93\u4F4D\u7F6E\uFF1A${error?.message || error}`, void 0, 409);
    }
  }
  return async function handleGitNoteRequest(req, res, peer) {
    try {
      if (peer?.principal?.kind !== "owner") {
        sendJson(res, 403, { ok: false, error: { code: "forbidden", message: "\u53EA\u5141\u8BB8\u5DF2\u767B\u5F55\u7684\u672C\u673A owner \u64CD\u4F5C\u7B14\u8BB0\u3002" } });
        return;
      }
      const url = new URL(req.url || "/", "http://gitnote-notes.invalid");
      const suffix = url.pathname.startsWith(HTTP_PREFIX) ? url.pathname.slice(HTTP_PREFIX.length) : "";
      const method = String(req.method || "GET").toUpperCase();
      const isAttachmentRead = method === "GET" && suffix === "/attachment";
      if (req.headers?.[HTTP_HEADER] !== "1" && !isAttachmentRead) {
        sendJson(res, 403, { ok: false, error: { code: "forbidden", message: "\u7F3A\u5C11\u672C\u63D2\u4EF6\u8BF7\u6C42\u6807\u8BB0\u3002" } });
        return;
      }
      if (method === "GET" && suffix === "/setup") {
        const setup = await inspectSetup(engine.config);
        sendJson(res, 200, { ok: true, setup });
        return;
      }
      if (method === "POST" && suffix === "/setup/local") {
        const body = await readJson(req);
        if (typeof body.path !== "string" || !body.path.trim()) {
          throw new NoteError("invalid_input", "path \u5FC5\u987B\u662F\u4ED3\u5E93\u76EE\u5F55\u7684\u7EDD\u5BF9\u8DEF\u5F84\u3002", void 0, 400);
        }
        const validated = await validateLocalVault(body.path, engine.config);
        await persistVaultPath(validated.vaultPath);
        sendJson(res, 200, { ok: true, vaultPath: validated.vaultPath });
        return;
      }
      if (method === "POST" && suffix === "/setup/clone") {
        const body = await readJson(req);
        if (typeof body.url !== "string") {
          throw new NoteError("invalid_input", "url \u5FC5\u987B\u662F GitHub \u4ED3\u5E93\u94FE\u63A5\u3002", void 0, 400);
        }
        if (body.parentDir !== void 0 && body.parentDir !== null && typeof body.parentDir !== "string") {
          throw new NoteError("invalid_input", "parentDir \u5FC5\u987B\u662F\u6587\u4EF6\u5939\u8DEF\u5F84\u3002", void 0, 400);
        }
        const repository = parseGitHubRepoUrl(body.url);
        const cloned = await cloneGitHub({
          url: repository.webUrl,
          parentDir: typeof body.parentDir === "string" && body.parentDir.trim() ? body.parentDir : void 0,
          gitBinary: engine.config.gitBinary,
          timeoutMs: Math.max(18e4, Number(engine.config.gitTimeoutMs) || 0)
        });
        try {
          await persistVaultPath(cloned.vaultPath);
        } catch (error) {
          if (error && typeof error === "object") {
            error.message = `${error.message || error}\uFF08\u4ED3\u5E93\u5DF2\u514B\u9686\u5230 ${cloned.vaultPath}\uFF0C\u4E5F\u53EF\u4EE5\u76F4\u63A5\u9009\u62E9\u8BE5\u6587\u4EF6\u5939\u3002\uFF09`;
          }
          throw error;
        }
        sendJson(res, 200, { ok: true, vaultPath: cloned.vaultPath, repository: cloned.webUrl || null });
        return;
      }
      if (method === "GET" && suffix === "/status") {
        sendJson(res, 200, { ok: true, status: engine.status() });
        return;
      }
      if (method === "GET" && suffix === "/notes") {
        const limitRaw = url.searchParams.get("limit");
        const limit = limitRaw === null ? 500 : Number(limitRaw);
        if (!Number.isFinite(limit)) throw new NoteError("invalid_input", "limit \u5FC5\u987B\u662F\u6570\u5B57\u3002", void 0, 400);
        const type = url.searchParams.has("type") ? url.searchParams.get("type") : void 0;
        const list = await engine.listNotes({ query: url.searchParams.get("query") || "", type, limit });
        sendJson(res, 200, { ok: true, ...list });
        return;
      }
      if (method === "GET" && suffix === "/note") {
        const notePath = url.searchParams.get("path");
        if (!notePath) throw new NoteError("invalid_input", "path \u5FC5\u586B\u3002", void 0, 400);
        const note = await engine.getNote(notePath);
        sendJson(res, 200, { ok: true, note });
        return;
      }
      if (isAttachmentRead) {
        const attachmentPath = url.searchParams.get("path");
        if (!attachmentPath) throw new NoteError("invalid_input", "path \u5FC5\u586B\u3002", void 0, 400);
        const attachment = await engine.getAttachment(attachmentPath, {
          ifNoneMatch: req.headers?.["if-none-match"] || ""
        });
        res.setHeader("etag", attachment.etag);
        res.setHeader("cache-control", "private, no-cache");
        res.setHeader("x-content-type-options", "nosniff");
        if (attachment.contentType === "image/svg+xml") {
          res.setHeader("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
        }
        if (attachment.notModified) {
          res.statusCode = 304;
          res.end();
          return;
        }
        res.statusCode = 200;
        res.setHeader("content-type", attachment.contentType);
        res.setHeader("content-length", String(attachment.size));
        res.end(attachment.buffer);
        return;
      }
      if (method === "POST" && suffix === "/sync") {
        await readJson(req);
        const status = await engine.syncNow();
        sendJson(res, 200, { ok: true, status });
        return;
      }
      if (method === "POST" && suffix === "/create") {
        const body = await readJson(req);
        const content = typeof body.content === "string" ? body.content : "";
        if (typeof body.content !== "string") throw new NoteError("invalid_input", "content \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002", void 0, 400);
        if (body.path !== void 0 && body.path !== null && typeof body.path !== "string") {
          throw new NoteError("invalid_input", "path \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002", void 0, 400);
        }
        const note = await engine.createNote({ content, path: body.path ?? void 0 });
        sendJson(res, 200, { ok: true, note, status: engine.status() });
        return;
      }
      if (method === "POST" && suffix === "/update") {
        const body = await readJson(req);
        if (typeof body.content !== "string") throw new NoteError("invalid_input", "content \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002", void 0, 400);
        const note = await engine.updateNote({
          path: requireString(body, "path"),
          content: body.content,
          expectedRevision: requireString(body, "expectedRevision")
        });
        sendJson(res, 200, { ok: true, note, changed: note.changed, status: engine.status() });
        return;
      }
      if (method === "POST" && suffix === "/delete") {
        const body = await readJson(req);
        const deletion = await engine.deleteNote({
          path: requireString(body, "path"),
          expectedRevision: requireString(body, "expectedRevision")
        });
        sendJson(res, 200, { ok: true, deletion, status: engine.status() });
        return;
      }
      if (method === "GET" || method === "POST") {
        sendJson(res, 404, { ok: false, error: { code: "not_found", message: "\u672A\u77E5\u7684\u4E91\u7AEF\u7B14\u8BB0\u63A5\u53E3\u3002" } });
        return;
      }
      res.setHeader("allow", "GET, POST");
      sendJson(res, 405, { ok: false, error: { code: "method_not_allowed", message: "\u4E0D\u652F\u6301\u7684 HTTP \u65B9\u6CD5\u3002" } });
    } catch (error) {
      logger?.warn?.(`[gitnote-notes] HTTP \u8BF7\u6C42\u5931\u8D25\uFF1A${error?.message || error}`);
      sendError(res, error, engine);
    }
  };
}
function registerGitNoteRoutes(ctx, engine, { logger = void 0, ...options } = {}) {
  return ctx.webServer.register({
    kind: "prefix",
    path: HTTP_PREFIX,
    auth: "required",
    handler: createGitNoteHttpHandler(engine, { logger, ...options })
  });
}

// src/tools.js
function assertObject(args) {
  if (args === null || typeof args !== "object" || Array.isArray(args)) throw new Error("\u53C2\u6570\u5FC5\u987B\u662F\u5BF9\u8C61\u3002");
}
function stringArg(args, key, { required = true, allowEmpty = false } = {}) {
  const value = args[key];
  if (value === void 0 && !required) return void 0;
  if (typeof value !== "string" || !allowEmpty && value.trim() === "") {
    throw new Error(`${key} \u5FC5\u987B\u662F${required ? "" : "\u53EF\u9009\u7684"}\u975E\u7A7A\u5B57\u7B26\u4E32\u3002`);
  }
  return value;
}
function text(value) {
  return [{ type: "text", text: value }];
}
function stateText(status) {
  const states = {
    initializing: "\u6B63\u5728\u8FDE\u63A5",
    pending: "\u7B49\u5F85\u540C\u6B65",
    syncing: "\u540C\u6B65\u4E2D",
    synced: "\u5DF2\u540C\u6B65",
    error: "\u540C\u6B65\u5931\u8D25",
    conflict: "\u540C\u6B65\u51B2\u7A81\uFF0C\u5DF2\u5B89\u5168\u505C\u6B62",
    no_remote: "\u672A\u914D\u7F6E Git \u8FDC\u7A0B",
    no_repo: "\u77E5\u8BC6\u5E93\u4E0D\u662F Git \u4ED3\u5E93"
  };
  return states[status?.state] || status?.state || "\u672A\u77E5";
}
function renderStatus(status) {
  const lines = [
    `\u540C\u6B65\u72B6\u6001\uFF1A${stateText(status)}${status?.enabled === false ? "\uFF08\u81EA\u52A8\u540C\u6B65\u5DF2\u5173\u95ED\uFF09" : ""}`,
    `\u77E5\u8BC6\u5E93\uFF1A${status?.vaultPath || ""}`,
    `\u5206\u652F\uFF1A${status?.branch || "\u672A\u77E5"}`,
    `\u8FDC\u7A0B\uFF1A${status?.remote?.display || status?.remote?.url || "\u672A\u914D\u7F6E"}`,
    `\u5F85\u540C\u6B65\u6587\u4EF6\uFF1A${status?.pendingFiles ?? 0}`,
    `\u672C\u5730\u9886\u5148 / \u8FDC\u7A0B\u9886\u5148\uFF1A${status?.ahead ?? 0} / ${status?.behind ?? 0}`,
    `\u4E0A\u6B21\u540C\u6B65\uFF1A${status?.lastSyncAt || "\u4ECE\u672A"}`
  ];
  if (status?.lastCommit) lines.push(`\u6700\u8FD1\u63D0\u4EA4\uFF1A${status.lastCommit.id} ${status.lastCommit.subject}`);
  if (status?.lastError) lines.push(`\u6700\u8FD1\u9519\u8BEF\uFF08${status.lastError.stage}\uFF09\uFF1A${status.lastError.message}`);
  if (status?.conflict?.files?.length) lines.push(`\u51B2\u7A81\u6587\u4EF6\uFF1A${status.conflict.files.join("\u3001")}`);
  if (status?.nextScheduledAt) lines.push(`\u4E0B\u6B21\u8BA1\u5212\uFF1A${status.nextScheduledAt}`);
  return lines.join("\n");
}
var noteSummarySchema = {
  type: "object",
  properties: {
    path: { type: "string" },
    title: { type: "string" },
    excerpt: { type: "string" },
    type: { oneOf: [{ type: "string" }, { type: "null" }] },
    status: { oneOf: [{ type: "string" }, { type: "null" }] },
    revision: { type: "string" },
    size: { type: "number" },
    createdAt: { type: "string" },
    modifiedAt: { type: "string" }
  },
  required: ["path", "title", "revision"],
  additionalProperties: true
};
var noteSchema = {
  ...noteSummarySchema,
  properties: { ...noteSummarySchema.properties, content: { type: "string" } },
  required: [...noteSummarySchema.required, "content"]
};
function registerTools(ctx, engine) {
  const disposers = [];
  disposers.push(ctx.tools.register({
    name: "gitnote_list",
    description: "\u5217\u51FA\u6216\u641C\u7D22\u7528\u6237\u7684\u4E91\u7AEF\u7B14\u8BB0\u5E93\uFF08\u53EA\u542B Markdown \u7B14\u8BB0\uFF09\uFF0C\u53EF\u6309 frontmatter \u7684 type \u7B5B\u9009\u3002\u8FD4\u56DE path\u3001\u6807\u9898\u3001\u6458\u8981\u3001\u4FEE\u6539\u65F6\u95F4\u548C revision\u3002\u6574\u7406\u6587\u7AE0\u524D\u5148\u7528\u5B83\u67E5\u91CD\u3001\u627E\u76F8\u5173\u7B14\u8BB0\u3002",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "\u53EF\u9009\u3002\u7A7A\u683C\u5206\u9694\u7684\u591A\u4E2A\u8BCD\u9700\u540C\u65F6\u51FA\u73B0\u5728\u6807\u9898\u3001\u6B63\u6587\u6216\u8DEF\u5F84\u4E2D\uFF1B\u4E0D\u533A\u5206\u5927\u5C0F\u5199\u3002" },
        type: { type: "string", description: "\u53EF\u9009\u3002\u6309 frontmatter \u7684 type \u7CBE\u786E\u7B5B\u9009\uFF1B\u4F20\u7A7A\u5B57\u7B26\u4E32\u7B5B\u9009\u6CA1\u6709 type \u7684\u7B14\u8BB0\u3002" },
        limit: { type: "integer", minimum: 1, maximum: 200, description: "\u6700\u591A\u8FD4\u56DE\u591A\u5C11\u6761\uFF0C\u9ED8\u8BA4 40\u3002" }
      },
      additionalProperties: false
    },
    output: {
      schema: { type: "object", additionalProperties: true },
      render: (_args, value) => {
        const lines = [`\u4E91\u7AEF\u7B14\u8BB0\u5E93\uFF1A${value.vault?.path || ""}`];
        lines.push(`\u5171 ${value.total} \u7BC7\uFF0C\u5339\u914D ${value.matched} \u7BC7\uFF0C\u672C\u9875 ${value.notes?.length ?? 0} \u7BC7\u3002`);
        for (const note of value.notes || []) {
          const tags = [note.type, note.status].filter(Boolean).join(" / ");
          lines.push(`- ${note.path} | ${note.title}${tags ? ` | ${tags}` : ""} | ${note.modifiedAt} | revision ${note.revision}`);
          if (note.excerpt) lines.push(`  \u6458\u8981\uFF1A${note.excerpt.slice(0, 140)}`);
        }
        if (!value.notes?.length) lines.push("\u6CA1\u6709\u5339\u914D\u7684\u7B14\u8BB0\u3002");
        return text(lines.join("\n"));
      }
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      assertObject(args);
      const query = args.query ?? "";
      if (typeof query !== "string") throw new Error("query \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002");
      if (args.type !== void 0 && typeof args.type !== "string") throw new Error("type \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002");
      const limit = args.limit ?? 40;
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error("limit \u5FC5\u987B\u662F 1\u2013200 \u7684\u6574\u6570\u3002");
      return engine.listNotes({ query, type: args.type, limit });
    }
  }));
  disposers.push(ctx.tools.register({
    name: "gitnote_read",
    description: "\u8BFB\u53D6\u4E00\u7BC7\u4E91\u7AEF\u7B14\u8BB0\u7684\u5B8C\u6574 Markdown \u539F\u6587\u3001\u6807\u9898\u3001\u5143\u6570\u636E\u548C\u7528\u4E8E\u5E76\u53D1\u4FDD\u62A4\u7684 revision\u3002\u4FEE\u6539\u6216\u5220\u9664\u524D\u5148\u8BFB\u53D6\u3002",
    guidance: {
      order: "TOOLS_SDK",
      text: "\u7528\u6237\u7684\u7B14\u8BB0\u5E93\u662F\u4E91\u7AEF\u7B14\u8BB0\uFF08GitNote \u517C\u5BB9\u7684\u672C\u5730 Markdown \u77E5\u8BC6\u5E93\uFF09\u3002\u6574\u7406\u6587\u7AE0\u6216\u4FDD\u5B58\u5230\u7B14\u8BB0\u5E93\u65F6\uFF0C\u4F7F\u7528 gitnote_* \u5DE5\u5177\uFF0C\u800C\u4E0D\u662F\u76F4\u63A5\u5199 .md \u6587\u4EF6\u3002\u5148\u7528 gitnote_list \u641C\u7D22\u67E5\u91CD\u4E0E\u76F8\u5173\u7B14\u8BB0\uFF0C\u518D\u7528 gitnote_read \u8BFB\u53D6\u539F\u6587\u548C revision\u3002gitnote_update \u4F1A\u6574\u4F53\u66FF\u6362\u539F\u6587\uFF0C\u5FC5\u987B\u5E26\u6700\u65B0\u7684 expectedRevision\uFF1B\u4FDD\u7559\u4E0E\u672C\u6B21\u6574\u7406\u65E0\u5173\u7684 YAML frontmatter\u3001H1 \u548C [[wikilink]]\u3002\u65B0\u6587\u7AE0\u7528 gitnote_create\uFF0Ccontent \u662F\u5B8C\u6574 Markdown\uFF08\u53EF\u542B frontmatter \u548C H1\uFF09\u3002\u53EA\u6709\u7528\u6237\u660E\u786E\u8981\u6C42\u5220\u9664\u65F6\u624D\u7528 gitnote_delete\u3002\u4FDD\u5B58\u540E\u4F1A\u81EA\u52A8\u6392\u961F\u63D0\u4EA4\u5E76\u63A8\u9001\u5230 GitHub\uFF0C\u4E0D\u9700\u8981\u6BCF\u6B21\u8C03\u7528 gitnote_sync\uFF1B\u4EC5\u5728\u7528\u6237\u8981\u7ACB\u5373\u540C\u6B65\u6216\u68C0\u67E5\u540C\u6B65\u72B6\u6001\u65F6\u4F7F\u7528\u5B83\u3002"
    },
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "\u77E5\u8BC6\u5E93\u5185\u76F8\u5BF9\u8DEF\u5F84\uFF0C\u4F8B\u5982 \u201C\u6E38\u620F\u8BBE\u8BA1\u539F\u7406.md\u201D \u6216 \u201Cnotes/xxx.md\u201D\u3002" }
      },
      required: ["path"],
      additionalProperties: false
    },
    output: {
      schema: noteSchema,
      render: (_args, note) => text([
        `\u8DEF\u5F84\uFF1A${note.path}`,
        `\u6807\u9898\uFF1A${note.title}`,
        `\u4FEE\u6539\u65F6\u95F4\uFF1A${note.modifiedAt}`,
        `revision\uFF1A${note.revision}`,
        "--- \u539F\u6587\u5F00\u59CB ---",
        note.content,
        "--- \u539F\u6587\u7ED3\u675F ---"
      ].join("\n"))
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      assertObject(args);
      return engine.getNote(stringArg(args, "path"));
    }
  }));
  disposers.push(ctx.tools.register({
    name: "gitnote_create",
    description: "\u5728\u4E91\u7AEF\u7B14\u8BB0\u5E93\u4E2D\u65B0\u5EFA\u4E00\u7BC7 Markdown \u7B14\u8BB0\uFF0C\u5E76\u6392\u961F\u81EA\u52A8\u540C\u6B65\u5230 GitHub\u3002content \u662F\u5B8C\u6574\u539F\u6587\uFF08\u53EF\u542B YAML frontmatter \u548C\u4F5C\u4E3A\u6807\u9898\u7684\u7B2C\u4E00\u4E2A H1\uFF09\uFF1B\u4E0D\u7ED9 path \u65F6\u7528 H1 \u6807\u9898\u751F\u6210\u6587\u4EF6\u540D\u3002",
    parameters: {
      type: "object",
      properties: {
        content: { type: "string", description: "\u5B8C\u6574 Markdown \u539F\u6587\u3002\u5EFA\u8BAE\u4EE5\u4E00\u7EA7\u6807\u9898 \u201C# \u6807\u9898\u201D \u5F00\u5934\uFF0C\u6B63\u6587\u4FDD\u6301\u6E05\u6670\u7ED3\u6784\u3002" },
        path: { type: "string", description: "\u53EF\u9009\uFF0C\u77E5\u8BC6\u5E93\u6839\u76EE\u5F55\u5185\u7684\u76F8\u5BF9 .md \u8DEF\u5F84\uFF1B\u7701\u7565\u65F6\u81EA\u52A8\u7528\u6807\u9898\u751F\u6210\u4E0D\u51B2\u7A81\u7684\u6587\u4EF6\u540D\u3002" }
      },
      required: ["content"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: { note: noteSchema, syncScheduled: { type: "boolean" } },
        required: ["note", "syncScheduled"],
        additionalProperties: false
      },
      render: (_args, value) => text([
        `\u5DF2\u521B\u5EFA\uFF1A${value.note.path}`,
        `\u6807\u9898\uFF1A${value.note.title}`,
        `revision\uFF1A${value.note.revision}`,
        value.syncScheduled ? "\u5DF2\u6392\u961F\u81EA\u52A8\u540C\u6B65\u5230 GitHub\u3002" : "\u81EA\u52A8\u540C\u6B65\u5DF2\u5173\u95ED\uFF0C\u4EC5\u4FDD\u5B58\u5728\u672C\u5730\u3002"
      ].join("\n"))
    },
    async execute(args) {
      assertObject(args);
      const note = await engine.createNote({
        content: stringArg(args, "content", { allowEmpty: true }),
        path: args.path === void 0 ? void 0 : stringArg(args, "path")
      });
      return { note, syncScheduled: Boolean(engine.status().enabled) };
    }
  }));
  disposers.push(ctx.tools.register({
    name: "gitnote_update",
    description: "\u6574\u4F53\u66FF\u6362\u4E00\u7BC7\u4E91\u7AEF\u7B14\u8BB0\u7684 Markdown \u539F\u6587\uFF0C\u5E76\u6392\u961F\u81EA\u52A8\u540C\u6B65\u5230 GitHub\u3002\u5FC5\u987B\u5148\u8BFB\u53D6\u7B14\u8BB0\uFF1BexpectedRevision \u4F20\u4E0A\u6B21\u8BFB\u53D6\u5F97\u5230\u7684 revision\u3002",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "\u8981\u66F4\u65B0\u7684\u7B14\u8BB0\u8DEF\u5F84\u3002" },
        content: { type: "string", description: "\u5B8C\u6574\u7684\u65B0 Markdown \u539F\u6587\u3002\u8BF7\u4FDD\u7559\u65E0\u5173\u7684 frontmatter\u3001H1 \u548C wikilink\u3002" },
        expectedRevision: { type: "string", description: "gitnote_read \u6216 gitnote_list \u8FD4\u56DE\u7684\u6700\u65B0 revision\uFF0C\u7528\u4E8E\u9632\u6B62\u8986\u76D6\u522B\u5904\u7684\u4FEE\u6539\u3002" }
      },
      required: ["path", "content", "expectedRevision"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: { note: noteSchema, changed: { type: "boolean" }, syncScheduled: { type: "boolean" } },
        required: ["note", "changed", "syncScheduled"],
        additionalProperties: false
      },
      render: (_args, value) => text([
        `${value.changed ? "\u5DF2\u66F4\u65B0" : "\u5185\u5BB9\u672A\u53D8\u5316"}\uFF1A${value.note.path}`,
        `\u6807\u9898\uFF1A${value.note.title}`,
        `\u65B0\u7684 revision\uFF1A${value.note.revision}`,
        value.changed && value.syncScheduled ? "\u5DF2\u6392\u961F\u81EA\u52A8\u540C\u6B65\u5230 GitHub\u3002" : ""
      ].filter(Boolean).join("\n"))
    },
    async execute(args) {
      assertObject(args);
      const note = await engine.updateNote({
        path: stringArg(args, "path"),
        content: stringArg(args, "content", { allowEmpty: true }),
        expectedRevision: stringArg(args, "expectedRevision")
      });
      return { note, changed: note.changed, syncScheduled: Boolean(engine.status().enabled) };
    }
  }));
  disposers.push(ctx.tools.register({
    name: "gitnote_delete",
    description: "\u6C38\u4E45\u5220\u9664\u4E91\u7AEF\u7B14\u8BB0\u5E93\u4E2D\u7684\u4E00\u7BC7 Markdown \u7B14\u8BB0\uFF0C\u5E76\u6392\u961F\u81EA\u52A8\u540C\u6B65\u5230 GitHub\u3002\u4EC5\u5728\u7528\u6237\u660E\u786E\u8981\u6C42\u5220\u9664\u65F6\u4F7F\u7528\u3002\u5148\u7528 gitnote_read \u83B7\u53D6\u6700\u65B0 revision\u3002",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "\u8981\u5220\u9664\u7684\u7B14\u8BB0\u8DEF\u5F84\u3002" },
        expectedRevision: { type: "string", description: "gitnote_read \u8FD4\u56DE\u7684\u6700\u65B0 revision\u3002" }
      },
      required: ["path", "expectedRevision"],
      additionalProperties: false
    },
    output: {
      schema: {
        type: "object",
        properties: {
          path: { type: "string" },
          title: { type: "string" },
          deletedAt: { type: "string" },
          syncScheduled: { type: "boolean" }
        },
        required: ["path", "title", "deletedAt", "syncScheduled"],
        additionalProperties: false
      },
      render: (_args, value) => text([
        `\u5DF2\u5220\u9664\uFF1A${value.path}`,
        `\u6807\u9898\uFF1A${value.title}`,
        value.syncScheduled ? "\u5DF2\u6392\u961F\u81EA\u52A8\u540C\u6B65\uFF1BGit \u5386\u53F2\u4E2D\u4ECD\u53EF\u627E\u56DE\u6B64\u524D\u7684\u7248\u672C\u3002" : "\u81EA\u52A8\u540C\u6B65\u5DF2\u5173\u95ED\u3002"
      ].join("\n"))
    },
    async execute(args) {
      assertObject(args);
      const deletion = await engine.deleteNote({
        path: stringArg(args, "path"),
        expectedRevision: stringArg(args, "expectedRevision")
      });
      return { ...deletion, syncScheduled: Boolean(engine.status().enabled) };
    }
  }));
  disposers.push(ctx.tools.register({
    name: "gitnote_sync",
    description: "\u7ACB\u5373\u6267\u884C\u4E00\u6B21\u4E91\u7AEF\u7B14\u8BB0\u5E93\u7684 Git \u540C\u6B65\uFF08\u63D0\u4EA4\u672C\u5730\u66F4\u6539\u3001\u62C9\u53D6/\u5408\u5E76 GitHub \u66F4\u65B0\u3001\u63A8\u9001\uFF09\uFF0C\u8FD4\u56DE\u6700\u65B0\u72B6\u6001\u3002\u4FDD\u5B58\u540E\u672C\u5DF2\u81EA\u52A8\u6392\u961F\u540C\u6B65\uFF0C\u901A\u5E38\u65E0\u9700\u8C03\u7528\u3002",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    output: {
      schema: { type: "object", additionalProperties: true },
      render: (_args, status) => text(renderStatus(status))
    },
    timeoutMs: 18e4,
    async execute(args) {
      assertObject(args);
      return engine.syncNow();
    }
  }));
  return disposers;
}

// index.js
var inject = ["tools", "webServer"];
function apply(ctx, rawConfig = {}) {
  const config = resolveConfig(rawConfig);
  const logger = {
    info: (message) => ctx.logger?.info?.(message),
    warn: (message) => ctx.logger?.warn?.(message),
    error: (message) => ctx.logger?.error?.(message)
  };
  const engine = new NotesEngine(config, { logger });
  const saveVaultPath = async (vaultPath) => {
    const entry = ctx.fiber?.entry;
    const editor = ctx.get?.("configEditor");
    if (!entry || typeof editor?.edit !== "function") {
      throw new NoteError("setup_unavailable", "\u5F53\u524D DSH \u914D\u7F6E\u4E0D\u652F\u6301\u4FDD\u5B58\u77E5\u8BC6\u5E93\u4F4D\u7F6E\u3002", void 0, 503);
    }
    try {
      await editor.edit(entry, (current) => {
        const base = current && typeof current === "object" && !Array.isArray(current) ? current : {};
        return { ...base, vaultPath };
      });
    } catch (error) {
      if (error instanceof NoteError) throw error;
      throw new NoteError("setup_save_failed", `\u65E0\u6CD5\u4FDD\u5B58\u77E5\u8BC6\u5E93\u4F4D\u7F6E\uFF1A${error?.message || error}`, void 0, 409);
    }
  };
  ctx.effect(() => () => engine.dispose(), "gitnote-notes: engine");
  ctx.effect(() => registerGitNoteRoutes(ctx, engine, { logger, saveVaultPath }), "gitnote-notes: HTTP routes");
  ctx.effect(() => {
    const disposers = registerTools(ctx, engine);
    return () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (error) {
          logger.warn(`[gitnote-notes] \u5DE5\u5177\u6E05\u7406\u5931\u8D25\uFF1A${error?.message || error}`);
        }
      }
    };
  }, "gitnote-notes: agent tools");
  engine.start();
}
export {
  apply,
  inject
};
