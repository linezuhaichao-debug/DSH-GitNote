# 游戏笔记 · DSH 插件

源码仓库：<https://github.com/linezuhaichao-debug/GameNote>

把本机 Tolaria 的**笔记增删改**和**自动 GitHub 同步**复刻进 DeepSeek Harness。插件直接读写原 Tolaria 知识库里的 Markdown 文件，不导入、不复制、不建立第二份数据库；在 DSH 里保存的文章，Tolaria 也能直接看到。

## 保留了什么

- 左侧栏底部「游戏笔记」入口，打开一个 Markdown 笔记工作台：搜索、列表、新建、原文编辑、删除。
- 自动保存（800 ms 防抖）与 `Ctrl+S` 立即保存。
- 离开面板前先等待保存成功；保存失败会留在编辑器并显示错误。切换笔记时锁住旧编辑器，避免旧稿输入覆盖新笔记。若面板被意外卸载，当前草稿备份在 DSH 页面所属的 localStorage，重新打开时自动恢复并按原 `revision` 重试保存。
- 保存后自动 `git add` → `commit` → `fetch` → 必要且无冲突时合并 → `push`。
- 定时拉取/推送（默认 5 分钟）和文件系统监听，Tolaria 本体的改动、附件新增也会触发同步。
- 6 个 DSH Agent 工具：`tolaria_list`、`tolaria_read`、`tolaria_create`、`tolaria_update`、`tolaria_delete`、`tolaria_sync`。Agent 和网页界面调用的是**同一套 Host 操作**。
- Tolaria 原生约定：Markdown 文件是唯一事实来源，首个 H1 是标题，YAML frontmatter 与 `[[wikilink]]` 原样保留。

## 没有包含

按“只保留笔记增删改 + 自动与 GitHub 同步”的范围，不含 Tolaria 的富文本块编辑器、关系图、自定义类型管理、模板、表格/白板、HTML 表达式、AI 面板和多库合并。编辑器是**原文模式**，适合 DSH 整理和精确改写 Markdown。

根目录 `AGENTS.md`、`CLAUDE.md`、`GEMINI.md` 是 Tolaria 的指引文件，附件目录 `attachments/` 不是笔记，它们不会出现在笔记列表中，也不能通过本插件的 CRUD 修改。同步仍会提交知识库中的附件和其他已跟踪/未忽略文件。

## 使用

### 网页界面

1. 在 DSH 左侧栏底部点击 **游戏笔记**（设置上方）。
2. 左侧搜索标题或正文；点一篇笔记，在右侧直接改 Markdown 原文。停止输入约 0.8 秒后自动保存，约 2.5 秒后自动提交并推送到 GitHub。
3. **新建笔记**只输入标题，创建后继续编辑；**删除笔记**需要二次确认。删除也会同步到 GitHub，旧版本可从 Git 历史恢复。
4. 顶部状态胶囊显示 已同步 / 等待同步 / 同步中 / 同步失败 / 需要解决冲突。**立即同步**可手动检查并处理一次；标题可查看上次同步、待同步文件数、领先/落后提交数。

### 对 DSH 说

可以直接在对话里说：

> 把这篇文章整理成笔记保存到游戏笔记。先搜索有没有重复，保留原有的 frontmatter，并和已有笔记用 wikilink 建立关联。

> 帮我把「游戏设计原理之反馈循环」这篇笔记的第二部分重写得更简洁，保存并确认已经推送到 GitHub。

Agent 会被引导：先用 `tolaria_list` 查重/找相关笔记 → `tolaria_read` 获取原文与 `revision` → `tolaria_update` 时必须带最新 `expectedRevision` → 保存后自动排队同步。并发修改会返回 `revision_conflict`，不会覆盖别处的改动。`tolaria_delete` 仅在用户明确要求删除时使用；`tolaria_sync` 只在需要立即确认同步时调用。

## 自动 GitHub 同步

- 使用**本机系统 Git 和现有 GitHub 凭据**（本机 `credential.helper=manager`），插件不保存、不读取、不展示 token。Git 命令禁止交互式询问凭据；没有凭据时显示失败状态。
- 默认操作原 Tolaria 的当前知识库 `E:\祖海潮的知识库`，上游为 `origin/main`。
- 每次同步由插件内的串行队列执行，不会同时跑两个 Git 写操作：
  1. 暂存知识库范围内的改动（`git add -A -- .`），按改动类型生成像 Tolaria 的简洁提交信息，例如 `Add 4 notes`、`Update <标题>`。
  2. `git fetch` 后比较本地与上游。只领先时 push；只落后且工作区干净时 fast-forward；两边都有提交时尝试普通 merge，可以干净合并就 push。
  3. 合并冲突时立即 `git merge --abort`，**保留本地提交、保留远端提交、绝不 force push**，自动同步停下并显示冲突文件。请先在终端进入知识库执行 `git pull --no-rebase` 手工解决并提交，再点「立即同步」。
  4. 网络/认证/锁文件错误会把最近错误和失败阶段显示在界面上，并指数退避重试（最多 10 分钟）；手动同步可随时立即重试。
- 知识库在父 Git 仓库的子目录中时，`status`/`add`/`commit` 仅覆盖知识库目录；`fetch`/合并/推送属于整个仓库。
- 为避免抢 `.git/index.lock`，不要在 Tolaria 和本插件里同时开启两套自动提交。Tolaria 当前 `autogit_enabled=false`，可保持；两边的普通读取和本插件的自动同步可以共存。

## 配置

安装时 `cordis.patch.yml` 已写入适配这台电脑的配置；字段都在插件行 `config` 中：

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `vaultPath` | 检测 Tolaria 的活动知识库 | 要管理的本地知识库目录 |
| `autoSync` | `true` | 是否在变更后自动提交/拉取/推送 |
| `syncDebounceMs` | `2500` | 最后一次改动后等待多久再同步 |
| `pullIntervalMs` | `300000` | 定时拉取/同步间隔（5 分钟） |
| `syncOnStart` | `true` | 启动时同步已经存在的未提交改动 |
| `watchVault` | `true` | 监听知识库变化（包括 Tolaria 的改动与附件） |
| `remoteName` | `origin` | 推送目标 remote |
| `gitBinary` | `git` | Git 可执行文件 |
| `commitMessage` | 自动生成 | 可选的固定提交信息 |
| `gitTimeoutMs` | `120000` | 单条 Git 命令超时 |

要换知识库或关闭自动同步，编辑本插件目录的 `cordis.patch.yml` 中的 `config:`，再在 DSH 插件管理里重新启用「游戏笔记」让配置重载（本机也能通过 `plugin_manager` 的 `set_plugin` 对 `include:tolaria-notes` 传 `enabled: true`）。修改 `vaultPath` 不会移动/复制文件，只改变指向。

## 安装与验证

本机 DSH profile：`desktop`。本机已经安装并启用；工作区源码在 `D:\ZHCKnowledge\dsh-tolaria-notes`。要在别的 profile 安装，用插件管理器安装这个本地目录（不要手工改 profile 的 `package.json`），插件即生效：

```powershell
# 在 DSH 中由插件管理器安装 D:\ZHCKnowledge\dsh-tolaria-notes（不是手工 pnpm 安装）
# 然后确认 Host 工具已注册：
# tolaria_list / tolaria_read / tolaria_create / tolaria_update / tolaria_delete / tolaria_sync
```

开发测试（不触摸真实知识库，Git 用临时 bare 仓库）：

```powershell
cd D:\ZHCKnowledge\dsh-tolaria-notes
node --test test/*.test.js
```

测试覆盖：标题/路径解析、查重、CRUD、revision 冲突、目录穿越与受限文件、六工具注册、带 owner 认证的 HTTP API、自动 commit/push、远端领先 fast-forward、分叉冲突安全停止、无 remote 时本地保留提交。真实知识库的安装后联调见仓库 `docs/VERIFICATION.md`。

可选的网页/DOM 安全回归脚本（需要临时安装 React/jsdom，安装方法见 `scripts/README.md`）及更详细的结果见 `docs/VERIFICATION.md`。

## 数据与电源安全

- 笔记原文每次写入都是同目录临时文件 + rename（失败重试、清理临时文件）；测试与界面都不修改 `attachments/`。
- 网页接口位于 `/api/game-notes/*`，强制 DSH `auth: required`，且校验 `peer.principal.kind === owner` 和自定义请求头；不开放 CORS。界面仅与 DSH 同源。
- 所有 Git 子进程都设置了 `GIT_TERMINAL_PROMPT=0`、`GCM_INTERACTIVE=never`；错误文字和远程 URL 会去掉可能的凭据片段。

## Agent 工具速查

| 工具 | 用途 |
| --- | --- |
| `tolaria_list` | 搜索/列出笔记，返回 `path`、标题、摘要、`revision` |
| `tolaria_read` | 读完整 Markdown、标题、元数据与 `revision` |
| `tolaria_create` | 创建完整 Markdown 新笔记（不给 path 时按 H1 生成文件名） |
| `tolaria_update` | 按 `expectedRevision` 整体替换原文并排队同步 |
| `tolaria_delete` | 按 `expectedRevision` 删除并排队同步（仅明确要求时） |
| `tolaria_sync` | 立即提交/合并/推送并返回同步状态 |
