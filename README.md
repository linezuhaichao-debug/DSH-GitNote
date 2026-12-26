# 云端笔记 · DeepSeek Harness 插件

简体中文 | [English](README.en.md)

一个运行在 DeepSeek Harness（DSH）里的本地 Markdown 笔记工作台：在侧栏顶部直接打开，像使用原生面板一样搜索、筛选、阅读和编辑笔记，并通过系统 Git 自动与 GitHub 同步。

- **本地文件是唯一数据源**：直接读写你选择的 Git 仓库里的 `.md` 文件，不导入、不复制、不建立第二份数据库。
- **不写死目录**：第一次打开时由你选择已有的本地 Git 仓库，或粘贴 GitHub 仓库链接克隆到本机。
- **不保存 Token**：Git 操作复用系统 Git 和已有凭据，不读取、不记录、不展示密码或 Token。

![云端笔记工作台：侧栏按类型筛选与 Markdown 富文本阅读](assets/screenshots/workspace-reading.png)

![云端笔记首次使用引导：选择本地 Git 仓库或从 GitHub 克隆](assets/screenshots/onboarding.png)

## 功能亮点

- **一级入口**：在左侧栏顶部导航「新会话」下方直接进入「云端笔记」，而不是藏在底部设置附近。
- **首次使用引导**：选择本地 Git 仓库或从 GitHub 克隆，附带路径校验、错误提示和自动同步风险说明。
- **富文本阅读（默认）**：标题、粗体、斜体、高亮、删除线、引用、列表、任务复选框、表格、代码块语法高亮与一键复制、图片预览、`[[wikilink]]`、frontmatter 属性卡片。
- **搜索与类型筛选**：按标题、正文或路径搜索；按 frontmatter 的 `type` 精确筛选并显示各类型篇数，两者可叠加。无结果时可一键清除。
- **阅读 / 源码双模式**：默认富文本阅读，点右上角「源码」或按 `Ctrl+\`（macOS 为 `Cmd+\`）切换；只有源码模式可以修改正文，任务复选框可在阅读模式直接勾选并保存。
- **自动保存与防丢稿**：停止输入约 0.8 秒后自动保存，`Ctrl+S`（macOS 为 `Cmd+S`）立即保存；切换或离开前会先保存，失败时留在编辑器并提示；意外卸载的草稿会备份并在重新打开时恢复。
- **自动 GitHub 同步**：保存后自动提交，并定时拉取、合并、推送；冲突时安全停止，不覆盖任何一侧。
- **Agent 协作**：注册 6 个 `tolaria_*` 工具，网页界面和 Agent 共用同一套笔记读写与同步逻辑。

## 环境要求

- **DeepSeek Harness**：`0.3.0-rc.5` 或满足插件声明 `^0.3.0-rc.5` 的兼容版本。
- **Git**：已安装并在 `PATH` 中可用。若 Git 不在 `PATH`，可在插件配置中用 `gitBinary` 指定可执行文件。
- **GitHub 凭据（按需）**：克隆公开仓库不需要登录；克隆私有仓库或推送时，需要本机 Git 已配置好可用的 GitHub HTTPS 凭据。建议先在终端执行一次 `git fetch` / `git push` 确认无需交互登录，因为插件会禁止 Git 弹出交互式凭据询问。
- **DSH Desktop 推荐**：可直接调用系统文件夹选择器。普通 Web 界面没有本地原生选择器时，仍可手动填写绝对路径或使用 GitHub 链接克隆。
- **不要求安装 Tolaria**：任何 Markdown 文件夹放进 Git 仓库后都可以使用；已有 Tolaria 知识库如果本身是 Git 仓库，可以直接选择它，双方共享同一批文件。

## 安装

### 从 DSH「添加插件」安装（推荐）

打开 DSH 左侧栏的 **插件** 页面，选择「添加插件」，按界面支持的方式任选一种输入：

| 安装方式 | 填写内容 | 说明 |
| --- | --- | --- |
| **npm 包名**（推荐） | `dsh-plugin-cloud-notes` | 从 npm 或其中国大陆镜像安装预构建包，安装快，不需要本地构建或放行构建脚本。 |
| **GitHub 仓库地址** | `https://github.com/linezuhaichao-debug/DSH-GitNote` | 仓库已提交构建好的 `dist/index.js` 与 `client.js`，不需要安装开发依赖。 |
| **本地目录路径** | 本机 `DSH-GitNote` 文件夹的绝对路径 | 适合本地开发或自测。克隆命令见下。 |

```bash
git clone https://github.com/linezuhaichao-debug/DSH-GitNote.git DSH-GitNote
```

安装后在插件列表中确认 **云端笔记**（包名 `dsh-plugin-cloud-notes`）已启用；如果没有立即出现，重新打开 DSH 即可。不需要手工修改 profile 的 `package.json`，也不需要为了日常使用单独执行 `npm install` 或 `npm run build`。若通过本地目录路径安装，请保留该文件夹，不要移动或删除。

> **升级提示**：DSH 的第三方插件更新通常需要先在插件页移除旧版，再重新添加新版。需要固定版本时可填写 `dsh-plugin-cloud-notes@1.0.0`。
>
> 为兼容已有配置，内部面板行 id `tolaria-notes`、`tolaria_*` 工具名与 `/api/game-notes/*` 接口路径保持不变；界面与文档中的产品名称为「云端笔记」。
>
> 插件安装后若尚未连接任何仓库，打开「云端笔记」只会看到首次使用引导；配置好仓库前，Agent 的笔记工具会提示先完成首次设置。

## 首次使用：连接笔记仓库

点击左侧栏顶部 **云端笔记**。如果还没有配置知识库，或之前配置的目录已不存在，会进入引导页，在两种方式中选一种。

> **重要：连接前请留意自动同步范围**
>
> 插件默认开启自动同步。连接一个已有的本地仓库后，插件会按默认设置自动提交并推送该仓库中的改动，**包括你之前尚未提交或未跟踪的其他文件**。
>
> 请只选择专门用来存笔记的仓库；如果仓库里还有代码或其他重要未提交内容，请先提交、清理或改用专门的笔记仓库，也可以在插件配置中关闭 `autoSync`。

### 方式一：选择本地 Git 仓库

适合已有笔记仓库，或想自己决定仓库位置的情况。

1. 点 **选择文件夹…**，在系统目录选择器中选择仓库根目录；也可以直接在下方输入框填写仓库的绝对路径，然后点 **连接**。
2. 插件会检查该目录是否存在、是否为 Git 工作树。普通文件夹会被拒绝并提示另选，不会擅自初始化或修改。
3. 校验通过后会保存路径、重载插件，并直接进入笔记工作台。

如果现有 Markdown 笔记文件夹还不是 Git 仓库，可以先自行初始化（请在确认目录内容后执行）：

```bash
cd "你的笔记文件夹"
git init
git add .
git commit -m "Initial notes"
git remote add origin https://github.com/你的用户名/你的笔记仓库.git
git push -u origin HEAD
```

完成后再回到引导页选择这个文件夹即可。没有配置远程仓库时，插件仍可当本地笔记使用并保留本地提交，但无法推送；配置好 `origin` 后点「立即同步」即可继续。

### 方式二：从 GitHub 克隆

适合把 GitHub 上的笔记仓库直接拉到本机，或在新电脑上恢复笔记环境。

1. 在 **从 GitHub 克隆** 卡片粘贴仓库主页链接，例如 `https://github.com/用户名/仓库名`。以下形式也可以：
   - 省略协议：`github.com/用户名/仓库名`
   - 带 `.git` 后缀或末尾 `/`
2. 默认保存到当前用户主目录下的 `DSH-GitNote/仓库名`，克隆时会自动创建。也可以直接在保存位置输入框填写本机父目录的绝对路径，或点 **更改位置…** 选择。留空表示使用默认位置。
3. 点 **克隆并连接**。克隆期间界面会显示进度状态并锁定重复提交。
4. 克隆成功后会保存新仓库路径并自动打开笔记；若目标文件夹已存在，插件会拒绝覆盖。克隆失败会清理本次尝试创建的目录。

**链接限制**：为安全起见，只接受 `github.com` / `www.github.com` 的 HTTP(S) 仓库主页链接并规范化成 HTTPS；`file://`、`ext::`、SSH 地址、其他域名、带用户名密码或带多余路径的链接都会被拒绝。如果只能通过 SSH 克隆，请先用系统 Git 自己克隆，再用「选择本地 Git 仓库」。

若保存已生效但界面连接中断，插件会向新启动的 Host 确认状态并自动进入工作台；如果新 Host 暂时还没就绪，界面会显示等待卡片，只提供「重新检查」和「返回」，避免误以为失败而重复克隆。

### 保存位置与下次启动

连接成功后，仓库路径保存在当前 DSH profile 的插件配置中。以后启动 DSH 或再次点击「云端笔记」会直接进入工作台，无需重复设置。需要更换仓库时见下方 [配置](#配置)。

## 日常使用

### 网页工作台

1. 在左侧栏顶部点击 **云端笔记**。标题下方会显示当前仓库名和分支。
2. 左侧搜索标题或正文；搜索框下方的「类型」下拉可按 `type` 筛选并显示各类型篇数，与搜索条件同时生效。
3. 点击一篇笔记，右侧默认以 **阅读** 视图显示。图片可点击放大（`Esc` 关闭），`[[wikilink]]` 可跳转，代码块可复制，任务复选框可直接勾选，顶部「属性」可展开查看 frontmatter。
4. 要修改正文，切换到 **源码** 模式编辑 Markdown；改动会自动保存，约 2.5 秒后自动提交并同步。切回阅读模式会保留滚动位置和编辑草稿。
5. **新建笔记** 只需输入标题，文件创建在仓库根目录，之后可在源码模式继续写正文。**删除笔记** 需要二次确认，删除也会同步到 GitHub，旧版本可从 Git 历史找回。
6. 顶部的状态胶囊显示已同步 / 等待同步 / 同步中 / 同步失败 / 需要解决冲突。点击状态胶囊会临时展开同步详情（上次同步、远程、待同步文件数、领先/落后提交数），约 **5 秒后自动收起**；再次点击可立即收起。**立即同步** 可手动触发一次同步。同步出错时会有单独的告警条说明原因。

### 在对话中让 Agent 整理笔记

可以直接对 DSH 说：

> 把这篇文章整理成笔记保存到云端笔记。先搜索有没有重复，保留原有的 frontmatter，并和已有笔记用 wikilink 建立关联。

> 帮我把「游戏设计原理之反馈循环」这篇笔记的第二部分重写得更简洁，保存并确认已经推送到 GitHub。

Agent 会按流程先查重、读取原文和 `revision`，再带着最新的 `expectedRevision` 更新；若笔记在你阅读后被其他程序或 Tolaria 修改，会返回 `revision_conflict`，不会覆盖别处的改动。保存后自动排队同步，通常不需要额外调用 `tolaria_sync`。

## 自动 GitHub 同步

- 使用本机系统 Git 和已有凭据，插件不保存、不读取、不展示 Token；所有 Git 命令都设置为非交互模式。
- 操作首次引导中选择或克隆的仓库，默认上游为 `origin` 当前分支。
- 每次同步在插件内串行执行，不会同时运行两个 Git 写操作：
  1. 暂存知识库范围内的改动（`git add -A -- .`），按改动生成简洁提交信息，例如 `Add 4 notes`、`Update <标题>`。
  2. `git fetch` 后比较本地与上游：只领先时 push；只落后且工作区干净时 fast-forward；两边都有提交时尝试普通 merge，能干净合并就 push。
  3. 合并冲突时立即 `git merge --abort`，**保留本地提交、保留远端提交、绝不 force push**，自动同步停下并显示冲突文件。请先在仓库中手动解决并提交：
     ```bash
     cd "你的笔记仓库"
     git pull --no-rebase
     # 编辑冲突文件，解决后：
     git add .
     git commit
     ```
     然后回到云端笔记点「立即同步」。
  4. 网络、认证或锁文件等错误会显示最近错误和失败阶段，并自动指数退避重试（最长间隔 10 分钟）；也可以随时手动重试。
- 还包括：保存后约 2.5 秒的防抖同步、默认每 5 分钟一次的定时同步，以及文件系统监听（Tolaria 本体或其他编辑器保存的改动、附件新增也会触发同步）。
- 知识库位于父 Git 仓库的子目录时，`status`/`add`/`commit` 只覆盖知识库目录；`fetch`/合并/推送仍属于整个仓库。
- 若同时使用 Tolaria 或其他工具的自动提交，请避免多套自动提交同时操作同一仓库，以免争抢 `.git/index.lock`；只保留一套自动提交即可。

## 配置

插件的 `config` 字段保存当前 DSH profile 中。首次引导只写入 `vaultPath`，其余使用默认值；有需要时可在插件配置中覆盖：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `vaultPath` | 空（首次打开进入引导） | 要管理的本地 Git 仓库目录；由首次引导保存，也可手动指定 |
| `autoSync` | `true` | 是否在改动后自动提交、拉取、推送；设为 `false` 后仅保存到本地，可手动「立即同步」 |
| `syncDebounceMs` | `2500` | 最后一次改动后等待多久再同步（毫秒） |
| `pullIntervalMs` | `300000` | 定时拉取/推送间隔，默认 5 分钟（毫秒） |
| `syncOnStart` | `true` | 插件启动时是否同步仓库中已存在的未提交改动 |
| `watchVault` | `true` | 是否监听仓库文件变化（包括 Tolaria 或其他编辑器的改动、附件新增） |
| `remoteName` | `origin` | 推送到哪个 Git remote |
| `gitBinary` | `git` | Git 可执行文件；不在 `PATH` 时可填绝对路径 |
| `commitMessage` | 自动生成 | 可选，固定使用同一提交信息 |
| `gitTimeoutMs` | `120000` | 单条 Git 命令超时（毫秒） |

**更换仓库**：在 DSH 插件配置中把 `vaultPath` 改成新的本地 Git 仓库绝对路径并让插件重载；或者先把 `vaultPath` 指向一个不存在的目录再重新打开「云端笔记」，界面会提示原路径不可用并重新进入首次引导，选择/克隆新仓库即可覆盖保存。修改路径只改变指向，不会移动、复制或删除原仓库文件。

**升级插件**：DSH 的第三方插件更新通常需要先在插件页移除旧版，再重新添加新版（例如 `dsh-plugin-cloud-notes@1.0.0`）。通过本地目录路径安装时，也可以在 `git pull` 后按 DSH 提示重新启用；升级不会清除已保存的仓库路径与配置。

## 数据与安全

- **文件优先**：笔记原文每次写入都使用同目录临时文件加原子替换，失败会清理临时文件；测试和界面都不会修改 `attachments/` 目录。
- **接口仅限 owner**：网页接口位于 `/api/game-notes/*`，强制 DSH 登录鉴权且只允许 owner 访问；除只读图片附件外都要求自定义请求头，不开放跨域。
- **附件只读且受限**：图片接口仍要求 owner，只接受仓库内常见图片扩展名，拒绝路径穿越、绝对路径、隐藏/系统目录及指向仓库外的符号链接；单文件上限 64 MB，支持 `ETag`，SVG 额外加 CSP sandbox。
- **首次引导安全**：本地目录必须存在且是 Git 工作树；GitHub 克隆仅接受白名单链接、写入全新目录，失败清理本次目标目录，不覆盖已有文件。
- **凭据不外泄**：Git 子进程禁止交互式询问，错误文字和远程 URL 会脱敏，不会把凭据片段写入日志或界面。

## 范围与已知限制

本插件聚焦「笔记增删改 + 自动 GitHub 同步」，不包含 Tolaria 的块级富文本编辑（slash 菜单、块选择/拖动、折叠章节、直接排版输入）、关系图、自定义类型管理、模板、表格编辑、白板、HTML 表达式、AI 面板和多库合并。

- 阅读模式是排版渲染，除任务复选框外只读；正文编辑仍在源码模式完成。
- 原始 HTML 会按文本转义显示；LaTeX 数学、Mermaid 暂不渲染为富文本。
- 根目录的 `AGENTS.md`、`CLAUDE.md`、`GEMINI.md` 是 Tolaria 指引文件，`attachments/` 是非笔记附件目录；它们不会出现在笔记列表，也不能通过笔记 CRUD 修改，但同步仍会提交知识库中的附件及其他已跟踪/未忽略文件。
- 克隆在极慢网络下最长等待约 3 分钟；等待期间可以返回，但当前版本没有取消进行中克隆的按钮。
- 英文界面的常规文案已本地化；部分由 Host 返回的具体校验/克隆错误信息目前为中文。

## 开发与测试

以下内容面向修改或验证插件源码的贡献者，普通安装使用不需要执行。

```bash
git clone https://github.com/linezuhaichao-debug/DSH-GitNote.git
cd DSH-GitNote
npm install          # 安装 esbuild、markdown-it、highlight.js 等开发依赖
npm test             # 运行自动化测试
npm run build        # 重新生成 dist/index.js（Host）与 client.js（Web 端）
```

- 开发测试建议使用 Node.js 22 或更高版本；DSH 运行插件时使用其自带运行时，不依赖这里的开发依赖。
- `npm test` 当前包含 **33 项测试**，覆盖首次引导状态与本地/GitHub 链接校验、临时 Git 仓库克隆、原子 CRUD、revision 冲突、路由与 owner 鉴权、自动 commit/push、远端领先 fast-forward、分叉冲突安全停止、附件权限与 ETag、富文本与 XSS 处理、类型筛选等。测试只操作临时目录与临时仓库，不会接触你的真实笔记或 GitHub。
- 发布的 Host 入口是 `dist/index.js`，由 `index.js` 和 `src/*.js` 经 `scripts/build-host.mjs` 打包；修改 Host 源码后运行 `npm run build:host`。网页端源码在 `src/client/entry.js`（界面与状态）和 `src/client/rich.js`（Markdown → 富文本 HTML），运行 `npm run build:client` 重建 `client.js`。不要直接手改生成的 `client.js` 或 `dist/index.js`。
- 可选的真实 DOM / 冒烟脚本需要临时安装 React、jsdom 等运行时包，说明见 [`scripts/README.md`](https://github.com/linezuhaichao-debug/DSH-GitNote/blob/main/scripts/README.md)。最近一次开发机验证摘要见 [`docs/VERIFICATION.md`](https://github.com/linezuhaichao-debug/DSH-GitNote/blob/main/docs/VERIFICATION.md)；该文件是开发记录，可能包含维护者本机的测试路径，不是使用说明。
- npm 发布、GitHub topic、社区市场投稿与完整自检步骤见 [`PUBLISHING.md`](https://github.com/linezuhaichao-debug/DSH-GitNote/blob/main/PUBLISHING.md)。许可证为 [MIT](LICENSE)，第三方组件声明见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。

## Agent 工具速查

| 工具 | 用途 |
| --- | --- |
| `tolaria_list` | 搜索/列出笔记，支持 `query` 与 `type` 筛选，返回 `path`、标题、摘要、`type`、`revision` 及类型计数 |
| `tolaria_read` | 读取完整 Markdown、标题、元数据与用于并发保护的 `revision` |
| `tolaria_create` | 创建完整 Markdown 新笔记（不给 `path` 时按首个 H1 生成文件名）并排队同步 |
| `tolaria_update` | 按最新 `expectedRevision` 整体替换原文并排队同步 |
| `tolaria_delete` | 按 `expectedRevision` 删除并排队同步；仅在用户明确要求删除时使用 |
| `tolaria_sync` | 立即提交/合并/推送并返回同步状态；通常无需每次保存后调用 |
