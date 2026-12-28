# 验证记录

验证日期：2026-12-25。运行环境：DSH `0.3.0-rc.5`，profile `desktop`；本机 GitNote 知识库 `E:\祖海潮的知识库`，远程 `linezuhaichao-debug/MyKnowledge`（`origin/main`）。测试 Node 为 `v24.15.0`；DSH 自带 Electron Node 为 `24.22.3`。

## 自动化与集成测试

- 命令：`cd D:\ZHCKnowledge\dsh-gitnote-notes; node --test test/*.test.js`
- 结果：**15 / 15 通过**（约 19 秒）。
- 覆盖：标题/路径解析、中文与 kebab-case 文件名、查重、搜索、CRUD、`revision` 冲突、拒绝目录穿越、受限文件、六个工具注册、owner 认证 HTTP API、自动 commit/push、外部文件监听自动同步、远端领先 fast-forward、分叉冲突安全停止且双方内容都保留、无 remote 时本地保留提交、清单/图标/本地化元数据与客户端语法。
- 所有 Git 测试使用临时 bare 仓库，未写入真实知识库。

另外用 React 19.1.1 `react-test-renderer` 对**实际 Client 组件** + **实际 Host HTTP 路由** + **实际 NotesEngine** + 临时 bare Git 仓库做了交互冒烟（未用模拟 React 逻辑；脚本在 `scripts/client-smoke.mjs`）。连续两次通过（`CLIENT_SMOKE_OK`），覆盖：

1. 初始渲染、列表与原文 textarea；修改正文后 800 ms 自动保存，随后自动 commit/push（远端提交 `Update 界面测试`）。
2. 点击「立即同步」。
3. 新建笔记弹窗 → 创建 → 选中新笔记。
4. 删除按钮 → 二次确认弹窗 → 删除；弹窗打开时背景 `.tn-shell` 的 `inert=true`。
5. 给目标笔记的 GET 人为加延迟：切换期间 `textarea.readOnly=true`，尝试触发的输入被忽略，响应到达后显示目标笔记而不是竞态输入。
6. 在未自动保存前点击「返回对话」：先写入磁盘并保存成功，再收到 `layout.selectPanel(null)`。
7. 模拟离线（让 `/update` 拒绝）后卸载面板：草稿保留在 localStorage；重新挂载后按原 `baseRevision` 恢复草稿并在自动保存成功后清除备份。
8. 侧栏底部动作点击后 `layout.selectPanel('gitnote-notes')`。

## 当前 DSH 实例安装验证

- `plugin_manager install_bundle` 结果为 `enabled:true`、`application:"applied"`；bundle 列表显示 `@local/dsh-gitnote-notes` 为 `installed:true`、`enabled:true`，源码以 `link:D:\ZHCKnowledge\dsh-gitnote-notes` 安装。
- 安装后真实 Client slot：`sidebar.footer.action` 的 `gitnote-notes-open` 为 active；`main` 的 `gitnote-notes` 为 active（同一 page 的 Host 连接；后续重新启用插件后再次检查仍为 active）。
- 安装后模型侧出现游戏笔记（`gitnote_*`）工具的 guidance，说明 Host 注册成功。
- 另起只读验证子代理，只调用已安装工具：
  - `gitnote_list`：真实知识库共 98 篇；`query=像素, limit=3` 匹配 5 篇并返回 3 篇摘要；`技术笔记.md` 可查到。
  - `gitnote_read("技术笔记.md")`：返回 title `技术笔记`，revision 前 12 位 `3d6add57a8b4`，含完整原文（frontmatter/H1）。
  - `gitnote_sync`：`state=已同步`、`branch=main`、remote `linezuhaichao-debug/MyKnowledge`、`pendingFiles=0`、`lastSyncAt=2026-12-25T05:57:30.421Z`、无 lastError、ahead/behind `0/0`。
  - 为不在你的 GitHub 历史里留下“验证临时笔记”，真实知识库上未调用 create/update/delete；写路径由上述实际 UI 组件 + 实际 Host 引擎的临时仓库集成测试覆盖，并与 Agent 工具共享同一套 Host 方法。

## 真实 GitHub 同步

- 安装前知识库状态：`## main...origin/main`，只有 `?? 如何用-ai-制作真正的像素风游戏.md` 一个未跟踪文件。
- 安装后插件启动同步自动完成：
  - 本地提交 `277064f`，时间 `2026-12-25 13:54:09 +0800`，message `Add 如何用-ai-制作真正的像素风游戏`。
  - 生成的提交与远端一致：`git ls-remote origin refs/heads/main` = local HEAD = `277064fc3f5b44852b9fac5bdcb909a65f0e4c37`。
  - `git status --porcelain` 空，`git rev-list --left-right --count HEAD...origin/main` = `0 0`。
- 验证时使用的 PowerShell 检查命令没有修改笔记；真实自动写入来自插件的 `GitSync`。

## UX 审查与修复

- 按 DSH 插件验证要求，另起只读 UX 审查子代理审查了 client.js/CSS/README/locale 与运行证据。
- 初评发现 3 项必须修：离开主面板时保存失败可能静默丢稿；切换笔记的异步窗口还能编辑旧稿、失败重试会重读旧笔记；弹窗无焦点闭环且删除目标未快照。
- 已修：返回按钮 await 保存成功才切换；草稿 localStorage 备份与重开恢复；切换/重读期间锁编辑并用 pendingTarget 重试正确目标；两个弹窗均有 Tab/Shift+Tab focus trap、Esc、关闭后恢复焦点；背景 `inert`；删除 {path,title,revision} 快照；并采纳可选项：列表改回原生按钮语义、按 stage 给出中文同步错误提示与可聚焦的状态详情按钮、窄屏（<620 px）单列堆叠布局。
- 复评又发现两处需要补强：`autoFocus` 在 commit 阶段抢在 passive effect 之前改变 activeElement，导致“关闭后恢复焦点”实际上会恢复失败；以及保存 A 在途时用户继续输入 B，B 的备份 baseRevision 会停留在旧 revision。已修：打开弹窗前显式快照触发元素引用并交给 focus trap 清理时恢复；保存 A 成功但草稿已变 B 时用 A 的新 revision 重写 B 的备份。
- 新增真实 DOM 焦点回归（ReactDOM + jsdom，而非 test renderer；脚本在 `scripts/client-dom-focus.mjs`）：打开新建弹窗后 `autoFocus` 落在标题输入框；焦点在最后一个控件 Tab → 首控件、首控件 Shift+Tab → 末控件；Esc 和「取消」关闭后焦点都回到「新建笔记」触发按钮；弹窗打开期间 `.tn-shell` 带 `inert`，关闭后移除。结果：`CLIENT_DOM_FOCUS_OK`。
- 新增交错时序回归：人为延迟 `/update` 响应，A 保存请求在途输入 B，再释放响应并让卸载时的保存离线失败；重新挂载后恢复 B 并成功自动保存（无错误 revision_conflict），随后清除备份。主 UI 冒烟测试连续通过。
- 视觉像素级对比因本机 CUA 的 `getScreenshot` 持续报 `WINDOW_CHANGED` 未能取得真实 DSH 窗口截图，故不声称做过像素级或亮/暗主题的运行时对比。

**验证边界**：真实 DSH 页面截图/像素级视觉回归未完成；真实知识库的实时写操作只在临时仓库完整回归，真实库只做了只读工具调用、slot 检查与启动自动同步。其余核心链路（共享 CRUD、自动保存、GitHub 提交/推送）有自动化或真实运行证据。

## 后续显示名调整（2026-12-25）

- 用户要求把显示名「GitNote 笔记」改为「游戏笔记」。已更新 `client.js` 的侧栏入口/工作台标题/空态提示、`locale/*.json` 的插件管理器标题与描述、`package.json` 描述、Agent 工具描述与引导中的名称、README 和验证脚本断言。
- 为避免破坏已安装的 profile link、会话中的工具引用和已有数据，内部包名 `@local/dsh-gitnote-notes`、目录名、入口 id `include:gitnote-notes`、工具名 `gitnote_*` 保持不变。
- 改名热重载时发现旧 HTTP 路由 `/api/gitnote-notes` 仍在进程路由表中。已把网页接口迁到 `/api/game-notes`，并在 `index.js` 中把路由、工具和引擎清理注册为 `ctx.effect`（Cordis 管理的生命周期效果），避免下次重载在异步引擎清理期间再次看到旧路由。重新启用后 `application:"applied"`，`sidebar.footer.action` 的入口仍为 active，模型侧 guidance 已显示「游戏笔记」。
- 改名后 `node --test test/*.test.js`：15 / 15 通过。真实知识库仍为 `0 0`、HEAD `277064f`、远端一致。
- 当前正在运行的 DSH 进程仍建议重启一次，以清掉改名热重载期间留下的旧进程内路由/实例状态；重启后会以干净的 `/api/game-notes` 路由加载新代码。

## 富文本阅读模式（2026-12-25）

- 新增默认的 GitNote 风格富文本阅读视图（除任务复选框外只读）与「阅读 / 源码」分段开关；源码模式保留原有 textarea、自动保存和全部并发保护。快捷键 `Ctrl+\`（与 GitNote 的 raw mode 一致）在两种模式间切换，偏好保存在 `localStorage` 的 `dsh.gitnote-notes.viewMode`。
- 阅读视图支持：标题、段落、粗体/斜体/删除线/高亮、行内代码、有序/无序/任务列表、表格、引用、Obsidian callout（`> [!NOTE]` 等）、带语言标签与 highlight.js 语法高亮的代码块（复制按钮）、图片（灯箱预览）、`[[wikilink]]`（按标题/文件名/路径跳转）、折叠的 frontmatter 属性卡片。正文首个 H1 与标题栏重复时只在正文中隐藏；原始 HTML 转义显示（`html:false`），不执行笔记内脚本。
- 任务复选框在阅读视图可直接勾选，只切换源 Markdown 对应行的 `[ ]` / `[x]`，随后走原有 800 ms 自动保存、草稿备份和自动同步；其余文字编辑仍在源码模式完成。
- 新增 `GET /api/game-notes/attachment?path=…` 只读图片接口（owner 认证，不要求自定义请求头），按扩展名限制为常见图片，拒绝路径穿越、绝对路径、隐藏/系统目录与库外符号链接，单文件上限 64 MB；支持 ETag/304，SVG 加 CSP sandbox 响应头。
- 网页端改为由 `src/client/entry.js` + `src/client/rich.js` 经 esbuild 构建 `client.js`（`npm run build:client`）；`package-lock.json` 锁定构建依赖。已重新构建并通过 DSH 插件管理器停用/启用 `include:gitnote-notes`（`application:"applied"`），Host 工具重新可用，Client `main` 的 `gitnote-notes` slot 为 active。

### 验证结果

- `node --test test/*.test.js`：**23 / 23 通过**（该阶段记录；加入类型筛选后的最新一轮为 **25 / 25**，见文末）。新增 `test/rich-markdown.test.js`（7 项：富文本渲染、XSS/协议转义、图片路径与越界拒绝、wikilink 解析、frontmatter 属性解析、任务行切换与 CRLF）以及附件 HTTP 测试（owner 限制、路径穿越、类型、ETag/304）。
- 当时三个真实 Client 回归脚本均通过（加入类型筛选后新增第四个脚本，最新结果见文末）：
  - `client-smoke.mjs`：`CLIENT_SMOKE_OK`（默认阅读视图 → 源码切换 → `Ctrl+\` 两次切回源码，之后全部原有自动保存/同步/新建/删除/并发/草稿恢复流程继续通过）。
  - `client-dom-focus.mjs`：`CLIENT_DOM_FOCUS_OK`（弹窗焦点与 `inert` 无回归）。
  - `client-rich-dom.mjs`：`CLIENT_RICH_DOM_OK`（真实 `client.js` + ReactDOM + jsdom + 实际 Host HTTP/`NotesEngine`：属性卡片、标题、callout、图片、任务列表、wikilink 跳转与 `#heading` 定位、勾选任务/引用内任务后自动保存、勾选后焦点回到同一 `data-tn-task-line`、任务文本 aria-label、代码复制与语言 aria-label、图片点击/Enter 灯箱与 `Esc` 回焦、阅读/源码切换保留缓冲区、偏好、滚动与 textarea 选区）。
- 真实知识库全量只读巡检：98 篇笔记全部渲染成功（0 异常）；370 张图片全部解析到存在的 `attachments/` 文件，25 个正文 `[[wikilink]]` 全部解析到笔记；另有 16 个任务复选框、48 个代码块、87 个表格。最大笔记（约 214 KB）渲染约 17 ms（预热后约 6 ms）。巡检未写入知识库。
- 巡检后真实知识库：`main...origin/main`、`HEAD d4de384`、ahead/behind `0 0`、`git status --short` 为空；本次改动没有触碰真实笔记或提交。

**验证边界**：本机 CUA 对 DSH 窗口的 `getScreenshot` 再次持续返回 `WINDOW_CHANGED`（窗口实际尺寸从 1282×821 变为 1920×1040），因此未能取得真实 DSH 窗口截图，也未做亮/暗主题的像素级对比。运行时行为证据来自上述真实 Client 模块 + ReactDOM/jsdom + 实际 Host HTTP 的交互测试、真实笔记全量渲染巡检、DSH 插件管理器重新启用结果和 live slot 检查。

### UX 审查与修复

- 按 DSH 插件验证要求另起只读 UX 审查子代理，审查 `src/client/entry.js`、`src/client/rich.js`、README 与验证证据。最终结论：**无必须修**；主流程、数据写回、安全、可访问性核心项通过，剩余为低优先级建议。
- 审查过程中发现并已修复：
  1. 引用块/callout 里的任务复选框点击无效；`toggleTaskAtLine` 现在支持 `> - [ ]`、列表标记与任务标记分两行（`-\n  [ ] a`、`1.\n   [ ] a`、`> -\n>   [ ] a`），并逐行保留原 EOL（混合换行只改目标 marker）。真实库当前无 callout 任务，但测试已覆盖。
  2. React 19 在父组件每次渲染时都会重设 `dangerouslySetInnerHTML`，即使字符串相同；状态轮询/自动保存会替换正文 DOM，导致任务复选框焦点丢失。已把正文抽成 `React.memo` 的 `RichArticle`，只在 `html` 或稳定回调变化时重渲染；任务勾选后由 `useLayoutEffect` 按 `data-tn-task-line` 恢复焦点。`client-rich-dom.mjs` 的焦点断言连续通过。
  3. 任务复选框 `aria-label` 改为任务文本；`.tn-editor-status` 加 `role="status"` 与 `aria-live="polite"`。
  4. 图片有 `role="button"`、`tabindex="0"`、`aria-label`，支持 Enter/Space 打开灯箱，关闭后焦点回到触发的图片；链接内的图片不加嵌套交互属性。
  5. 文案改为「阅读模式 · 任务可勾选」，提示明确任务会保存并同步，避免“只读”与可勾选写盘矛盾。
  6. 源码↔阅读往返保留 textarea 的选区/光标；`[[note#heading]]` 现在打开后滚动并短暂高亮对应标题；混合普通/任务列表时普通条目保留 bullet。
  7. 补充低优先级优化：已有笔记切换时在 meta 行显示 spinner/读取中；代码复制按钮 aria-label 带语言（如“复制 js 代码”），复制失败有短暂“复制失败”反馈。
- 未处理的低优先级建议：协议相对链接与相对 `.md` 链接仍可能当前窗口导航（真实库当前链接均为绝对 https）；灯箱遮罩/阴影含局部黑色混合，未找到对应 DSH token；嵌套 frontmatter/块标量属性只显示支持的简单字段，无“部分属性未展示”提示。

## 左侧列表按 type 筛选（2026-12-25）

### 实现

- 网页端：搜索框下方新增「类型」下拉。最终实现为自绘的可访问 combobox（`button[role=combobox]` + `role=listbox`/`role=option`、`aria-expanded`/`aria-controls`/`aria-activedescendant`，键盘支持 Enter/Space/Arrow/Home/End/Escape/Tab，点外关闭）；选项为「全部类型 (N)」+ 服务端返回的各 frontmatter `type` 篇数（按篇数降序，并列按名称，无 type 归入「未分类」），选中项带对勾，当前值显示在触发按钮上。有筛选时触发按钮高亮（`data-active`），列表头显示「匹配 X / Y 篇」；类型与搜索关键词按 AND 叠加。第一版曾用原生 `<select>`，因系统弹层配色问题（见文末）改为自绘。
- 筛选只收窄左侧列表，不关闭当前打开/编辑的笔记；若选中的类型已无笔记，下拉保留该选项并显示 `(0)`。无匹配时显示说明与「清除搜索和筛选」按钮。新建笔记会清除命名类型筛选（保留「未分类」），让新笔记立即可见。
- 服务端：`NoteVault.listNotes({ query, type, limit })` 支持 `type`（`undefined`=全部，`''`=无 type，其他字符串=精确匹配）；`/api/game-notes/notes` 透传 `type` 查询参数（省略=全部，存在但为空=未分类）；响应新增 `types: [{ type, count }]`（全库类型计数，不随搜索变化）和 `noteIndex: [{ path, title }]`（全库 wikilink 索引，不受筛选、搜索与 `limit` 影响）。`NotesEngine` 与 `gitnote_list` 增加可选 `type` 参数。
- 客户端改用 `noteIndex` 构建 wikilink resolver（旧 Host 没有该字段时回退到 `notes`）。这修复了筛选后跨 type 的 `[[wikilink]]` 被误判为缺失的问题；列表自动选择仍只使用筛选后的 `notes`。
- 窄屏（≤620px）侧栏高度调整为 `height:48%` / `min-height:330px` / `max-height:460px`，且该断点继续隐藏摘要（不再重新显示），为新增筛选行和滚动列表留出高度；原先 `height:34%` / `max-height:250px` 在加入筛选行后列表几乎不可见。
- 新增真实 DOM 回归脚本 `scripts/client-type-filter-dom.mjs`；README、scripts/README 与 locale 描述同步更新。

### 验证结果

- `npm run build:client` 重建 `client.js`（最新为 750 KiB）。
- `node --test test/*.test.js`：**25 / 25 通过**。新增 `listNotes` 的 type 筛选、types facets、noteIndex 单测，HTTP `?type=` / `?type` 与鉴权回归，以及 `gitnote_list({ type })` 用例。
- 四个真实 `client.js` DOM 回归脚本全部通过：
  - `client-type-filter-dom.mjs`：`CLIENT_TYPE_FILTER_DOM_OK`（自绘下拉 DOM/CSS token、无原生 `select`、展开/Escape/点外关闭、ArrowDown/Enter 键盘选择、活动项 `scrollIntoView({block:'nearest'})`、选项与篇数、筛选请求、搜索 AND 类型、当前打开笔记保留、筛选下跨类型 wikilink 仍可打开、空态「清除搜索和筛选」、新建笔记重置命名类型筛选并显示新笔记）。
  - `client-smoke.mjs`：`CLIENT_SMOKE_OK`。
  - `client-dom-focus.mjs`：`CLIENT_DOM_FOCUS_OK`。
  - `client-rich-dom.mjs`：`CLIENT_RICH_DOM_OK`。
- 通过 `plugin_manager set_plugin include:gitnote-notes` 停用再启用（`application:"applied"`）加载新 `client.js` 与 Host 工具；真实只读 `gitnote_list({ type: "运营分析", limit: 2 })` 返回共 98 篇、匹配 16 篇。
- 运行中的 DSH 窗口（CUA 可访问性树，验证后已还原）：第一版原生下拉已在运行界面验证类型选项、篇数、运营分析 16 / 98、搜索「留存」+ 类型「运营分析」8 / 98 与恢复。最终自绘 combobox 在运行界面验证：`ComboBox` 名称「类型 全部类型 (98)」、值「全部类型 (98)」、`automationId=tn-type-filter`；展开后为 10 个 `ListItem`（`tn-type-option-0…9`，全部类型 (98)、运营分析 (16)、设计理论 (15)、数值设计 (15)、技术笔记 (11)、游戏拆解 (11)、系统策划 (10)、AI相关 (10)、Type (9)、未分类 (1)）；Invoke「运营分析 (16)」后 `ComboBox` 值为「运营分析 (16)」、「匹配 16 / 98 篇」、列表 16 篇；恢复「全部类型 (98)」后「共 98 篇」并返回对话。
- 截图：CUA `getScreenshot` 仍返回 `WINDOW_CHANGED`，故未做真实窗口像素级或亮暗主题对比；视觉证据限于可访问性树、主题 token/CSS 审查与 DOM 回归。真实知识库未写入，未提交。

### UX 审查与修复

- 按 DSH 插件验证要求另起只读 UX 审查子代理，审查 `src/client/entry.js`、`src/note-vault.js`、`README.md` 与本文件。结论：主流程、状态/竞态、服务端筛选与 facets、`noteIndex` 修复、主题 token 与当时原生选择器的可访问性通过；提出 2 项必须修（后续因系统 hover 配色问题改为自绘 combobox，见下）。
- 已修：
  1. 窄屏（≤620px）加入筛选行后列表区域过小。侧栏改为 `height:48%; min-height:330px; max-height:460px`，并移除该断点重新显示摘要的规则，让 ≤650px 的摘要隐藏继续生效，为筛选行和至少约两条紧凑条目留出高度。
  2. 验证文档与脚本清单的旧计数不一致。已在本文件旧段落标注阶段记录并补充本节 25/25 与第四个脚本；README 的测试覆盖也补上类型筛选、types 计数与 `noteIndex`。
- 采纳建议：列表头计数增加 `role="status"` / `aria-live="polite"`，筛选或搜索改变结果数量时可被读屏播报。
- 未采纳（现有或低优先级）：列表固定 `limit=500` 的截断提示与分页（此前已存在，当前 98 篇不受影响）；“未分类”与真实同名 `type` 冲突的理论情形（真实库不存在，未增加额外措辞分支）。
- 验证边界：窄屏结论基于 CSS 盒模型计算与 DOM 回归，未在真实窄窗中做像素级测量；窗口截图仍受 `WINDOW_CHANGED` 限制。

### 深色主题下拉配色修复：最终改为自绘可访问下拉（2026-12-25）

- 反馈与定位：第一版使用原生 `<select>`。收起时选择框用 DSH token 正常；展开后 Windows 原生弹层的选项底色不跟主题，出现白底浅字（用户截图 1）。给 `option` 设置 DSH token 底色/文字色并在 `body[data-ds-dark-theme]` 下设置 `color-scheme: dark` 后，静态选项可读；但用户再次截图显示，鼠标滑过时 hover/选中行仍由系统绘制成白色/浅蓝高亮（用户截图 2），无法用 CSS 稳定覆盖。
- 最终修复：移除原生 `<select>`，改为 `TypeFilterControl` 自绘下拉：触发按钮 `button[role=combobox]`，菜单 `div[role=listbox]`，选项 `button[role=option]`；使用 `aria-expanded`、`aria-controls`、`aria-activedescendant`、`aria-labelledby`（类型 + 当前值）。键盘支持 ArrowUp/Down/Home/End/Enter/Space/Escape/Tab，点击外部或焦点离开关闭；活动项通过 `scrollIntoView({ block: 'nearest' })` 滚入菜单可视区；菜单打开时若后台刷新导致类型顺序变化，激活位置会重置到当前选中项，避免 Enter 误选；触发按钮与选项带完整 `title`。hover/键盘激活行与选中项全部由 `--dsw-alias-interactive-bg-hover`、`--dsw-alias-bg-overlay`、`--dsw-alias-label-primary`、`--dsw-alias-brand-primary` 等 DSH token 控制，不再有原生系统高亮。
- 验证：`npm run build:client`（750 KiB）；`node --test test/*.test.js` 25 / 25；四个真实 Client DOM 回归全部通过；`client-type-filter-dom.mjs` 已改为验证自绘下拉（DOM 中不存在原生 `select`、菜单与选项 token 样式、展开/关闭、Escape、点外关闭、ArrowDown/Enter 键盘选择、活动项滚动断言、点击选项、空态、新建笔记等）。
- 运行中的 DSH 窗口验证：`ComboBox` 名称「类型 全部类型 (98)」、`automationId=tn-type-filter`；展开后出现 10 个 `ListItem`（`tn-type-option-0…9`），Invoke「运营分析 (16)」后 `ComboBox` 值「运营分析 (16)」、「匹配 16 / 98 篇」、列表 16 篇；恢复「全部类型 (98)」后「共 98 篇」并返回对话。
- 验证边界：CUA `getScreenshot` 仍返回 `WINDOW_CHANGED`，无法截取修复后的真实下拉；用户的第二张截图确认了系统 hover 白色高亮问题，最终自绘方案从 DOM/CSS token 与键盘回归上验证，建议用户展开下拉实际确认视觉。真实知识库未写入。

## 首次安装引导：选择本地 Git 仓库或填写 GitHub 链接（2026-12-26）

### 改动

- 移除 [../cordis.patch.yml](../cordis.patch.yml) 中写死的 `E:\祖海潮的知识库` 及 `src/config.js` 的自动探测。新安装 `vaultPath` 为空，`NotesEngine`/`GitSync`/`NoteVault` 在未配置时保持惰性，不再把空路径解析成 DSH 进程工作目录。
- `src/setup.js`：只读检查 `unconfigured / missing / not_directory / not_git / git_unavailable / ready`；本地目录校验；GitHub 仓库 URL 白名单（仅 `github.com` / `www.github.com` 的 HTTP(S) 仓库主页，规范化为 HTTPS），默认克隆到 `~/GameNotes/<仓库名>`；克隆到新目录，不覆盖已有目录，失败清理本次目标目录，Git 子进程禁交互并脱敏错误。
- `src/http.js`：新增 owner-only 的 `GET /api/game-notes/setup`、`POST /api/game-notes/setup/local`、`POST /api/game-notes/setup/clone`，沿用自定义请求头与 JSON content-type 检查。`index.js` 只通过 DSH `configEditor.edit(ctx.fiber.entry, …)` 保存自己的 `vaultPath`，不手改 profile 文件。
- `src/client/entry.js` 与重建的 `client.js`：首次打开或旧路径不可用时展示引导页。左卡「选择本地 Git 仓库」在 DSH Desktop 优先走与官方 native picker 相同的预加载桥 `globalThis.__DSH_DIRECTORY_PICKER__.pick()`；没有桥的普通 Web 回退到 `uiWorkspace.pickDirectory()`；选择器不可用/被拒绝时给出本地化提示，也可手填绝对路径。右卡「从 GitHub 克隆」可填链接，保存位置是可编辑的绝对路径输入（留空用默认 `~/GameNotes`），并带「更改位置…」按钮；选择器失败时给出克隆卡专属提示而不误导到不存在的本地路径框。连接后等待新 Host 报告 `ready` 再进入工作台。中英文文案、主题 token 样式、返回按钮齐全。
- 恢复与披露：POST 结果不确定时先只读探测 `/setup`，保存已生效则直接进入工作台；仍未就绪或响应丢失时进入独立的「已提交/结果未确认」等待卡，只保留「重新检查」和「返回」，不再显示可重复克隆的表单。自动同步风险从页脚弱提示改为卡片下方 `role="note"` 的警示框，明确说明会提交并推送包括之前未提交/未跟踪的其他文件，建议只用笔记专用仓库或先清理改动。

### 验证结果

- `node --test test/*.test.js`（DSH 自带 Electron Node `v24.22.3`）：**33 / 33 通过**。新增 `test/setup.test.js` 8 项，覆盖恶意/非 GitHub 链接拒绝、六种配置状态、本地仓库校验、真实临时 Git 仓库克隆/不覆盖/失败清理、未配置引擎不触碰当前目录、引导 API owner/header/content-type 校验及保存失败，以及 `index.js` 的 `apply` 用 `configEditor.edit(entry, …)` 合并保存 `vaultPath` 的接线。
- `node scripts/build-client.mjs`：重建 `client.js`（随后移除旧 footer 样式后为 785 KiB）；`test/manifest.test.js` 通过语法、清单、本地化和图标检查。
- 真实 `client.js` + ReactDOM + jsdom + 实际 Host HTTP/`NotesEngine` 的 `node scripts/client-setup-dom.mjs .`：**`CLIENT_SETUP_DOM_OK`**。覆盖旧路径缺失提示、未配置初始页、警示框文案与样式、Desktop 预加载桥优先（`bridgeCalls:4`）而 `uiWorkspace` 未被调用、无桥时回退 `uiWorkspace.pickDirectory()`（`workspacePickerCalls:1`）、桥抛出原始 `directory-picker/unavailable` 时只显示本地化提示并聚焦手动路径框、选普通目录就地报错、选真实临时 Git 仓库后保存并切换新引擎进入工作台并显示仓库内笔记、GitHub 父目录通过桥选择并可手动改写、克隆位置选择器失败时给出专属提示、非 GitHub 链接拒绝不发克隆、克隆中按钮/输入禁用与忙碌文案、克隆完成后保存并打开克隆仓库中的笔记。
- 同一脚本还覆盖恢复路径：① Host 已持久化并重启但 POST 响应丢失（fetch 在收到真实响应后抛网络错误），客户端通过 `GET /setup` 发现新实例 ready 并进入工作台，无错误提示；② POST 已被接受但新 Host 超过轮询期限仍未 ready，只显示「正在等待新知识库就绪」等待卡、隐藏两张表单，点击「重新检查」后 Host 变 ready 并进入工作台，模拟 POST 只发生 1 次且没有再次克隆；③ 请求在到达 Host 前网络失败且无法确认就绪，只显示「暂时无法确认连接结果」中立等待卡，没有把未确认写成失败，也没有留下可重复提交的表单。仅目录选择和远端克隆网络边界使用测试替身，持久化以切换到新配置的 `NotesEngine` 模拟 DSH 重启。
- 原有四个可选回归脚本重新运行全部通过：`CLIENT_SMOKE_OK`、`CLIENT_DOM_FOCUS_OK`、`CLIENT_RICH_DOM_OK`、`CLIENT_TYPE_FILTER_DOM_OK`。
- 运行中的 DSH `0.3.0-rc.5` 通过 `plugin_manager set_plugin(include:gitnote-notes, enabled:true)` 重新组合成功（`application:"applied"`，无警告），Host 新代码生效：`gitnote_list` 现在返回「尚未配置游戏笔记的知识库。请先在游戏笔记页面选择一个 Git 仓库，或克隆 GitHub 仓库。」；当时 `sidebar.footer.action` 的 `gitnote-notes-open` 仍为 active（该入口随后已迁至侧栏顶部的全局面板，见下一节）。

### UX 审查与修复

- 另起只读 UX 审查子代理核对 DSH 安装包的 native picker 实现、`src/client/entry.js`、`src/setup.js`、`src/http.js`、`index.js` 与 DOM 回归，结论为整体两选一结构、错误提示、可访问标签与主题 token 正确，但提出 3 项必须修复；已全部处理：
  1. **原生选择器桥**：优先使用 Desktop 的 `__DSH_DIRECTORY_PICKER__.pick()`（与已安装 DSH 的 native surface 一致），再回退 `uiWorkspace.pickDirectory()`；拒绝/不可用统一转为本地化提示并聚焦手动输入。克隆父目录新增可编辑路径框与克隆专属失败文案。
  2. **保存后响应丢失/重载超时**：HTTP 层失败先只读探测 `/setup`；网络错误先等新实例确认。确认成功即进入工作台；已接受但未就绪或结果未知进入只读等待卡，仅允许重新检查/返回，在当前界面内避免重复提交或重复克隆。
  3. **自动同步披露**：由低对比页脚小字升级为卡片下方的警示框，准确说明默认自动提交并推送包括之前未提交/未跟踪的其他文件，覆盖“选择本地仓库”和“克隆”两种连接方式。
- 未处理的可选项（低优先级，不影响主流程）：英文界面下部分 Host 返回的具体错误仍为中文；克隆最长 180 秒期间不可取消。

### 验证边界

- 本次尝试用 CUA 读取运行中的 DSH 窗口时，`getApp("DeepSeek Harness")` 的访问许可请求超时（`APP_ACCESS_TIMED_OUT`），按规则没有重试，也没有绕过权限；因此未取得引导页在真实 Electron 窗口中的截图或像素级亮/暗主题对比。视觉结构、文案、禁用态和真实客户端模块行为由上述真实 bundle 的 DOM 回归验证。
- 真实 `configEditor.edit` 的落盘重启链路在代码中按已安装 DSH 的官方约定实现并经过核对；自动化用替身验证了前后端交互与保存请求，未在真实 profile 里写入临时测试路径，也没有实际点击原生文件夹选择器或向真实 GitHub 发起克隆。用户首次选择仓库/粘贴自己的 GitHub 链接时才会真正写入其 `vaultPath`。
- 等待态是组件内状态：已覆盖同一次操作中的响应丢失、重载缓慢与结果未确认；若在克隆进行中立刻离开再重开面板（或另开标签），新挂载的页面可能在旧 Host 仍未切换时再次显示表单。跨标签/提前重开的服务端幂等保护不在本次范围。

## 侧栏入口移至顶部全局面板（2026-12-26）

### 改动

- 用户反馈：底部「游戏笔记」入口离常用的上方导航太远，要求放到上面。
- `src/client/entry.js` 移除旧的 `sidebar.footer.action` 按钮组件、`gitnote-notes-open` id、专用 `FOOTER_CSS`/`tn-footer-*` 样式与 `footerLabel` 键；不再由插件自己绘制底部按钮或调用 `layout.selectPanel`。
- 改用 DSH 一等全局面板协议（见已安装的 `@deepseek-ai/dsh-client-ui-sidebar` README「Global panel entries」）：在根级 `sidebar.panellist` 列表注册 `id: 'gitnote-notes'`、`order: -10`、locale-aware `label: () => '游戏笔记' / 'Game notes'`，组件 `PanelEntryIcon({ size, active })` 只输出按 `size` 缩放的 SVG 图标。相同 id 已注册在根级 `main` keyed slot。侧栏统一提供行按钮、标签、选中态、折叠轨、键盘行为、悬停取消固定/固定等。
- `scripts/client-smoke.mjs` 更新为断言新 slot、同 id、顶部 `order: -10`、本地化标签、图标尺寸与无嵌套 button；其余界面回归共用真实 `client.js` 自动覆盖新注册。`README.md`、`scripts/README.md` 同步位置说明。

### 验证结果

- `node scripts/build-client.mjs`：重建 `client.js`（785 KiB）；`node --test test/*.test.js`：**33 / 33 通过**。
- 重新组合当前运行的 DSH（`changed:true`、`application:"applied"`、`warnings:[]`）后，`cordis_inspect` 实时读取 `sidebar.panellist.occupants`：`gitnote-notes`（`order:-10`, `active:true`）排在 `plugins`（`0`, `active:true`）与 `schedules`（`10`, `active:true`）之前，是顶部第一个全局面板行。
- 同一实时检查中 `sidebar.footer.action.occupants` 只剩内置 `cordis-panel` 与 `opencode-go-sidebar-quota`，旧的 `gitnote-notes-open` 已消失；`main.occupants` 仍含 `gitnote-notes`（`active:true`），与侧栏 id 对应。
- 五个真实构建产物 UI 回归全部通过：`CLIENT_SMOKE_OK`（`registeredSlots: ["sidebar.panellist:gitnote-notes","main:gitnote-notes"]`）、`CLIENT_DOM_FOCUS_OK`、`CLIENT_RICH_DOM_OK`、`CLIENT_TYPE_FILTER_DOM_OK`、`CLIENT_SETUP_DOM_OK`。

### 验证边界

- 运行中 Electron 窗口的截图仍受此前 CUA 授权超时限制；未取得新位置像素截图，也未实际点击新行。位置由 DSH 实时 slot 排序、官方 sidebar 契约与真实客户端 bundle 的渲染断言共同确认。

## 同步详情提示自动收起（2026-12-26）

### 改动

- 用户反馈截图中的「上次同步 / 远程」横条一直停留在标题下方；它原本是点击同步状态胶囊展开的详情提示，但只能再次点击才收起，长期占用页面高度。
- `src/client/entry.js` 保留点击状态胶囊查看同步详情的能力，并新增 `SYNC_INFO_AUTO_HIDE_MS = 5000` 与 `useEffect` 定时器：展开后 5 秒自动把 `showSyncInfo` 设回 `false`，提示条从 DOM 移除并恢复 `aria-expanded="false"`。再次点击可提前收起；隐藏后重新点击会重新计时；组件卸载或提前关闭由 effect cleanup 清理定时器。同步失败/冲突的错误告警条不受影响，仍会持续显示直到问题处理。
- `README.md` 与 `scripts/README.md` 更新说明；`scripts/client-dom-focus.mjs` 增加真实客户端 DOM 断言：初始不显示、点击后显示同步详情（含远程 `test/repo`）、约 5 秒后自动消失、再次点击可立即收起。

### 验证结果

- `node scripts/build-client.mjs`：`client.js` 重建成功（785 KiB）。
- `node --test test/*.test.js`：**33 / 33 通过**。
- `node scripts/client-dom-focus.mjs .`：**`CLIENT_DOM_FOCUS_OK`**，输出新增 `"syncInfoAutoHidden": true`。
- 其余四个真实客户端回归重新运行全部通过：`CLIENT_SMOKE_OK`、`CLIENT_RICH_DOM_OK`、`CLIENT_TYPE_FILTER_DOM_OK`、`CLIENT_SETUP_DOM_OK`。
- 当前运行中的 DSH 重新启用/组合返回 `application:"applied"`、无警告；构建产物中可检索到 `SYNC_INFO_AUTO_HIDE_MS`/5000ms 自动收起逻辑。

### 验证边界

- 自动收起行为由真实 `client.js` 在 jsdom 中按真实 5 秒墙钟等待验证；未取得运行中 Electron 窗口的录屏或截图。提示条仍只在用户点击状态胶囊时出现，不是自动弹出的通知。
- 为运行测试，`D:\UGit\GameNote` 的忽略目录 `node_modules` 安装了 devDependencies；临时 UI 运行时与所有测试仓库都位于系统临时目录/临时 pnpm store，不属于插件产物。未提交 Git commit。

## 更名：入口「云端笔记」、GitHub 仓库 `DSH-GitNote`（2026-12-26）

### 改动

- 用户要求入口名称由「游戏笔记」改为「云端笔记」，Git 仓库名由 `GameNote` 改为 `DSH-GitNote`。
- 界面与面向用户的文案统一更名：侧栏全局面板 `entryLabel`、主面板标题、首次引导说明、空态提示、Agent 工具描述/guidance、Host 错误提示、插件元数据 `locale/zh.json` 与 `locale/en.json`（英文显示名改为 `Cloud notes`）、`package.json` 描述与仓库 URL。`README.md` 的标题、使用步骤、克隆 URL、开发命令和默认克隆父目录也全部改为新名称；默认克隆位置由 `~/GameNotes` 改为 `~/DSH-GitNote`。
- 为兼容已有安装、配置和会话，保留内部标识：npm 包名 `@local/dsh-gitnote-notes`、bundle row id `gitnote-notes`、`gitnote_*` 工具名、`/api/game-notes/*` 路径、localStorage 键 `dsh.gitnote-notes.*` 和 `tn-*` CSS 前缀不变。`README.md` 新增说明，避免用户误以为这些也需要改。
- 历史验证记录中「游戏笔记」是当时的称呼，保留原文以如实保留历史；本节是当前名称。

### GitHub 仓库改名与链接

- 通过已登录的 GitHub CLI 执行 `gh repo rename DSH-GitNote -R linezuhaichao-debug/GameNote --yes`，再以 `gh repo view linezuhaichao-debug/DSH-GitNote` 确认 `name` 为 `DSH-GitNote`、`nameWithOwner` 为 `linezuhaichao-debug/DSH-GitNote`、`url` 为 `https://github.com/linezuhaichao-debug/DSH-GitNote`、默认分支仍为 `main`；旧地址在 GitHub 上重定向到新地址。
- 本地 `origin` 已由 `git remote set-url origin` 更新为 `https://github.com/linezuhaichao-debug/DSH-GitNote.git`；README 与 `package.json.repository.url` 同步更新。本地工作目录仍为 `D:\UGit\GameNote`，没有移动目录，以免破坏当前 DSH profile 指向该目录的 link；目录名不属于 GitHub 仓库标识。

### 验证结果

- `node scripts/build-client.mjs`：重建 `client.js`（785 KiB）；`node --test test/*.test.js`：**33 / 33 通过**，其中本地化元数据断言已更新为 `云端笔记` / `Cloud notes`，默认克隆父目录断言已更新为 `DSH-GitNote`。
- 五个真实客户端回归通过：`CLIENT_DOM_FOCUS_OK`（含同步提示自动收起）、`CLIENT_RICH_DOM_OK`、`CLIENT_TYPE_FILTER_DOM_OK`、`CLIENT_SETUP_DOM_OK`（新的默认克隆目录 `DSH-GitNote`）、`CLIENT_SMOKE_OK`。`CLIENT_SMOKE_OK` 首次与其他重测试并行时在既有的临时 Git `fetching` 等待处超时，单独重跑通过；未改动同步代码或测试断言。`CLIENT_SMOKE_OK` 同时确认侧栏 `sidebar.panellist` 的标签返回「云端笔记」。
- 全仓库检索（排除生成文件 `client.js`、无旧品牌引用的 `package-lock.json` 和明确为历史记录的本文件）已无 `游戏笔记`、`Game notes`、`GameNote`、`GameNotes` 残留；内部 `/api/game-notes/*`、`gitnote_*` 等兼容标识按设计保留。
- 本地提交并推送到更新后的 `origin/main`；提交哈希与远端校验结果见最终交付说明。

## 标准发布包与社区分发准备（2026-12-26）

### 打包改动

- 公开包名改为 `dsh-plugin-cloud-notes`，`private:false`，新增 `license: MIT`、`author`、`homepage`、`bugs`、`keywords`、`publishConfig.access: public`、`main: ./dist/index.js` 与完整 `exports`（`.`、`./client`、`./locale/*.json`、`./icon`、`./package.json`）。
- Host 新增 `scripts/build-host.mjs`（esbuild，Node ESM，内置模块外置），产物 `dist/index.js`（约 87 KiB）与 `client.js` 一起提交，安装者无需构建。`scripts/build-client.mjs` 的模块加载器 id 同步改为公开包名。
- `cordis.patch.yml` 的 `name` 改为 `dsh-plugin-cloud-notes`；保留 `id: gitnote-notes` 以兼容已保存的配置。发布清单 `files` 只包含 `dist`、`client.js`、补丁、locale、图标、截图、中英文 README、`screenshots.json`、`LICENSE`、`THIRD_PARTY_NOTICES.md`；不打包 `src/`、`scripts/`、`test/`、`docs/`、`contrib/` 或 `node_modules/`。
- 新增 MIT `LICENSE`、由实际打包进 `client.js` 的 8 个第三方库原始许可文本生成的 `THIRD_PARTY_NOTICES.md`、英文 `README.en.md`、发布手册 `PUBLISHING.md`、社区投稿 YAML 与 PR 说明。
- 新增 `assets/icon.png`（由原 `icon.svg` 栅格化的 512×512 PNG）与两张 1600×1000 截图：工作台阅读视图、首次引导。截图用真实 `client.js` 在实际 Chrome 无头浏览器中渲染，数据是明确标为 demo 的测试笔记，没有使用用户真实知识库内容，也没有修改运行中的 DSH 页面。`screenshots.json` 以仓库相对路径列出两张截图。

### 发布前验证

- 分段运行全部测试：`git-sync.test.js` 5/5；其余 6 个测试文件 28/28（合计 **33 / 33**）。测试在重负载并行执行时首次在既有 Git 测试等待处超时；单独或拆分重跑均通过，未改动同步逻辑。
- `scripts/client-smoke.mjs` 在公开包名重建后重新通过：`CLIENT_SMOKE_OK`，`registeredSlots` 仍为 `sidebar.panellist:gitnote-notes` / `main:gitnote-notes`，模块加载器 id 断言为 `dsh-plugin-cloud-notes`。
- 因为系统 PATH 上的 Hermes npm 缺失内部模块，临时在 `%TEMP%\dsh-publish-tools` 安装 npm 12.2.3 并用 DSH 自带 Node 运行打包命令。`npm pack --dry-run --json` 与真实 `npm pack --pack-destination .tmp/release` 成功：**15 个文件**、package size 498,485 bytes、unpacked 1,224,758 bytes、SHA-1 shasum `1710c089eb8d382166003af31ab09607de6dcec1`、integrity `sha512-k6zHx3E1twUtfQJqLAvcjYh+gL3c1Ke3Gdnd88Ck0xksptYsn8Bd201S2iiCkJ+OmijpkGzfLYzttD7ctut8Hw==`。列表与预期完全一致，无 `.env`、token、个人路径、`src/`、`test/`、`scripts/`、`docs/`、`contrib/`。
- 在隔离的临时 `DSH_HOME` 中执行 `dsh plugin --profile cloudnotes-smoke add <tarball>` 成功，`--dump-config` 显示 `# == dsh-plugin-cloud-notes` 与 `name: dsh-plugin-cloud-notes`；安装后的包解析 `.`→`dist/index.js`、`./client`→`client.js`、locale、icon、package.json 全部成功，ESM 导入导出 `apply`/`inject:["tools","webServer"]`。隔离 profile 与临时工具目录仅用于测试，不改变用户真实 DSH_HOME。
- 本机真实 profile 的旧本地链接 `@local/dsh-gitnote-notes` 已用 `plugin_manager remove_bundle` 移除，并以 `plugin_manager install_bundle D:\UGit\GameNote` 安装新包 `dsh-plugin-cloud-notes`；用户已保存的 `gitnote-notes` 配置块中 `name` 同步迁移为新包名（`vaultPath` 保持原值，备份位于忽略目录 `.tmp/profile-backup`）。随后只读 `gitnote_list(limit:1)` 成功读取已配置的知识库，确认原配置未丢失；`total=98`。旧 junction 清理后工作区与 profile 链接均有效。
- 敏感信息扫描（`gh[pousr]_...`、`github_pat_...`、`npm_...`、`sk-...`、私钥头、个人路径）在待发布文本/产物中均为 0 命中。

### 分发状态

- **已完成**：GitHub 仓库设为公开（原已公开），通过 `gh repo edit` 添加 topics `dsh-plugin`、`dsh`、`deepseek-harness`、`markdown-notes`、`git-sync`、`local-first`，设置项目简介与 homepage，并回读验证。
- **npm 已发布并验证**：用户完成 npm 网页登录并提供仅用于发布的 Granular Access Token 后，`npm whoami` 返回 `musacn`。首次直接 `npm publish --access public` 因 `prepublishOnly` 中既有临时 Git 测试的 Windows `EBUSY` 清理抖动失败（未上传）；随后在已分别跑过 33 项测试、已由 `prepublish` 重建并核对过 tarball 的前提下以 `npm publish --access public --ignore-scripts` 上传成功。registry 经过短暂的 `0.0.0-stage` 处理后确认 `dist-tags.latest = 1.0.0`，`npm view dsh-plugin-cloud-notes version dist.tarball dist.shasum repository license` 返回 `1.0.0`、`https://registry.npmjs.org/dsh-plugin-cloud-notes/-/dsh-plugin-cloud-notes-1.0.0.tgz`、`1710c089eb8d382166003af31ab09607de6dcec1`、`git+https://github.com/linezuhaichao-debug/DSH-GitNote.git`、`MIT`，tarball HEAD 为 HTTP 200。npm 自动把发布的 repository URL 规范成 `git+https`，属于等价写法。
- **新 npm 包安装实测**：在隔离 `DSH_HOME` 临时 profile 中执行 `dsh plugin --profile npm-smoke add dsh-plugin-cloud-notes@1.0.0` 成功。pnpm 因版本刚发布不足 24 小时自动把该版本加入临时 profile 的 `minimumReleaseAgeExclude`；`--dump-config` 显示 `# == dsh-plugin-cloud-notes` 与正确安装行。发布包未被写入真实笔记目录。
- **社区 PR 已提交并通过检查**：仓库 `created_at=2026-12-25T06:40:06Z`，到 `2026-12-26T14:50 HKT` 已满 24 小时；fork `linezuhaichao-debug/awesome-dsh-plugin` 的 `add-dsh-gitnote` 分支只新增 `data/plugins/linezuhaichao-debug__DSH-GitNote.yml`。已创建 [awesome-dsh-plugin PR #26770](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/26770)，GitHub Actions `check` 于 14:54 HKT 通过，`mergeable=MERGEABLE`、`mergeStateStatus=CLEAN`，等待维护者合并。`icon` 与截图 raw URL 已验证 HTTP 200；npmmirror 同步接口已返回 ok，且镜像元数据 HTTP 200。

## 内部标识统一更名为 gitnote（2026-12-26）

- 用户要求：全仓中旧品牌名的相关引用全部改为 `gitnote`。对全部 28 个受版本控制的文本文件执行大小写变体替换，随后重建 `dist/index.js` 与 `client.js`：小写标识/工具名/键改为 `gitnote`，标识符中的首字母大写改为 `GitNote`，环境变量全大写改为 `GITNOTE`。旧名称在受版本控制的工作树文本中零残留，仅已发布的历史 Git 提交和 npm 上已发布的 1.0.0 tarball 保留旧内容（本次未重写历史、未发布新版本）。
- 关键契约同步更新：`cordis.patch.yml` 的插件行 id 为 `gitnote-notes`；六个工具改为 `gitnote_list`、`gitnote_read`、`gitnote_create`、`gitnote_update`、`gitnote_delete`、`gitnote_sync`；HTTP 请求头为 `x-dsh-gitnote-notes`；Host 处理函数/路由注册函数改为 `createGitNoteHttpHandler` / `registerGitNoteRoutes`；localStorage 键前缀为 `dsh.gitnote-notes.*`。公开 npm 包名 `dsh-plugin-cloud-notes`、云端笔记显示名、`/api/game-notes/*` 路由与 `tn-*` CSS 类保持不变（其中本就不含旧品牌名）。
- 实际 DSH profile 的 `cordis.patch.yml` 中旧行 id 已迁移为 `gitnote-notes`，`vaultPath` 保持原值；热重载后 `gitnote_list(limit:1)` 直接成功，说明工具注册、引擎配置与原知识库访问均正常。
- 截图渲染示例中的工具名同步改为 `gitnote_list`，并重新生成 `assets/screenshots/workspace-reading.png`（1600×1000）；第一方截图内不再出现旧品牌名。
- 验证：拆分运行 `node --test` 共 **33 / 33 通过**（非 Git 测试 28 项 + Git 测试 5 项）；五个真实客户端回归（smoke 输出槽位为 `sidebar.panellist:gitnote-notes` / `main:gitnote-notes`、焦点、富文本、类型筛选、首次引导）全部通过。
- 版本与发布说明：更名提交时本地 `package.json` 版本仍为 `1.0.0`。npm registry 上已发布的 `dsh-plugin-cloud-notes@1.0.0` 是更名前的构建；随后按用户要求升到 `1.1.0` 并正式发布，见下节。

## gitnote 改名版 1.1.0 发布（2026-12-26）

- 版本从 `1.0.0` 升到 `1.1.0`，同步更新 `package-lock.json`、README / README.en 与发布手册中的固定版本示例、社区 PR 说明。
- 修复发布前测试钩子的 Windows 清理顺序：`test/git-sync.test.js` 的临时目录不再在 `setup()` 中先于引擎清理注册；新的 `cleanup(t, root, engine)` 先 `await engine.dispose()` 再 `fs.rm(root)`，避免 watcher 仍占用目录导致 `EBUSY` 阻断 `prepublishOnly`。
- `npm whoami` 为 `musacn`；`npm test`：**33 / 33 通过**（24.5 秒）。随后原生执行 `npm publish --access public`（未加 `--ignore-scripts`），`prepublishOnly` 再次 33/33 通过、约 29 秒；`prepack` 重建 Host 与 Client；上传成功。
- registry 确认 `dist-tags.latest = 1.1.0`，版本列表含 `0.0.0-stage`、`1.0.0`、`1.1.0`。`npm view dsh-plugin-cloud-notes@1.1.0 version dist.tarball dist.shasum repository license` 返回 `1.1.0`、`https://registry.npmjs.org/dsh-plugin-cloud-notes/-/dsh-plugin-cloud-notes-1.1.0.tgz`、`38bedfd21c4478cb46049ce0f77467b68beb66a6`、`git+https://github.com/linezuhaichao-debug/DSH-GitNote.git`、`MIT`。包大小约 498.5 kB，仍为 15 个预期文件。
- 在全新隔离 `DSH_HOME` 临时 profile 中执行 `dsh plugin --profile npm-smoke add dsh-plugin-cloud-notes@1.1.0` 成功；`--dump-config` 显示 `# == dsh-plugin-cloud-notes`、`id: gitnote-notes`。对已安装包文本扫描旧名称为 0 命中，`dist/index.js` 的工具以 `gitnote_` 开头。npmmirror 同步返回 ok，并确认镜像 `latest = 1.1.0`。

## 1.1.1 卸载后入口自清理（2026-12-26）

### 问题与根因

- 用户卸载后截图显示侧栏仍保留「云端笔记」，点开报「无法读取知识库设置：HTTP 404」。检查证实 profile `package.json` 的 dependencies 与 bundles、pnpm-lock 均已不含插件，旧 Host 工具也已消失；只有运行中的旧客户端模块仍注册 `sidebar.panellist` 的 `gitnote-notes`，其请求落到已移除的 `/api/game-notes/setup` 路由。卸载还留下孤儿 `node_modules/dsh-plugin-cloud-notes` junction 和 profile patch 中 `gitnote-notes` 配置块。
- 已将真实 profile 的孤儿 junction 与孤立配置块清除，确认依赖/bundle/lock 无插件、工作区源码不受影响；当前页面内存中的旧客户端仍需重启一次 DSH 才会消失。

### 插件侧修复

- 新增 `src/client/presence.js`：`watchHostPresence({ probe, onAbsent, intervalMs, missThreshold })` 每 4 秒只在浏览器侧探测一次 `GET /api/game-notes/setup`。仅连续两次明确的 HTTP 404 才认定 Host 插件已消失；其他状态、网络异常、短暂 404 后恢复都会把计数清零，避免把 DSH 插件自身重启误判为卸载。清理只触发一次，`stop()` 幂等，Node 下 timer.unref 防止测试进程悬挂。
- `src/client/entry.js` 的 `apply(ctx)` 现在返回幂等 `dispose()`：先停监视器，再逆序撤销 locale、sidebar.panellist 与 main 注册。若卸载时笔记主面板仍在文档中（`.tn-root`），先调用 `ctx.layout.selectPanel(null)` 回对话，再撤销；用户在其他面板时不会强抢导航。旧 1.1.0 客户端没有这段代码，无法被追溯修改，所以现有残留必须重启一次；安装 1.1.1 后未来的卸载可自动恢复。
- 新增 3 个 `test/presence.test.js` 单元测试（连续404才清理且只清理一次、成功响应清零、网络错误/非404不清理）；测试总数由 33 增至 **36**。新增 `scripts/client-presence-dom.mjs` 用真实构建的 `client.js` + jsdom 模拟 Host 404，断言约 8 秒后侧栏与主面板注册均撤销、locale 清理、`layout.selectPanel(null)` 被调用一次、重复调用 `dispose()` 安全。

### 验证与发布

- `node scripts/build-client.mjs`：`client.js` 787 KiB（含监视/清理逻辑）；`npm test`：**36 / 36 通过**（26.5 秒）；`client-presence-dom.mjs`：`CLIENT_PRESENCE_DOM_OK {"probes":2,"registrations":0,"layoutCalls":[null]}`。原有五个 UI 回归（smoke、焦点、富文本、类型筛选、首次引导）全部再次通过。
- 版本从 `1.1.0` 升为 `1.1.1`；同步更新 README / README.en 的卸载自清理说明与当前版本号、PR 说明、测试计数。原生 `npm publish --access public` 成功：`prepublishOnly` 重跑 36/36 通过，`prepack` 重建 Host 与 Client（787 KiB）。
- registry 确认 `latest=1.1.1`，版本列表含 `0.0.0-stage`、`1.0.0`、`1.1.0`、`1.1.1`；`1.1.1` tarball 为 498.5 kB、shasum `9c17e91d3eb0c6592bba1830f56e1b430d61b2db`、15 个文件。npmmirror 同步成功且 `latest=1.1.1`。
- 在隔离 `DSH_HOME` 临时 profile 实际安装 `dsh-plugin-cloud-notes@1.1.1` 成功，`--dump-config` 正常；已安装 `client.js`（806,337 bytes）含 `watchHostPresence`。真实用户 profile 中该插件保持卸载状态，没有为了验证重新装回。

## 适配 DSH 0.4.0-rc.1：发布 1.2.0（2026-12-28）

- 运行中的 DSH 通过 `cordis_inspect` 获取 `version = 0.4.0-rc.1`。profile 中 registry 安装的旧插件为 1.1.1，manifest `engines.dsh = "^0.3.0-rc.5"`。升级后它被兼容性检查拒绝：Host Config 目录无该插件项，客户端 `sidebar.panellist` / `main` 均无 `gitnote-notes`，但 profile 配置仍保留 `vaultPath`。
- 按 `dsh-upgrade-plugin` 指引核对新安装的 `docs/upgrade-guide`：从旧基线 0.3.0-rc.5 到目标 0.4.0-rc.1 只需检查 `v0.4.0-alpha.1`、`v0.4.0-alpha.2`、`v0.4.0-alpha.3`（无 v0.3.0-rc.5 目录）。逐项看目录摘要并阅读涉及的 `workspace-client-environments`（仅目录选择器提供方、`workspace/follow`/`IWorkspaces` 实现受影响）与 `cordis-std-timer`（timer 服务键迁移）。插件不注入 timer、不实现 Workspace provider、不注册 Workspace action，使用原生定时器；`ctx.uiWorkspace.pickDirectory()` 在运行中的 0.4 契约仍存在，`sidebar.panellist` / `main` Slot 契约、`ctx.tools.register()`、`ctx.webServer.register()`、`ctx.configEditor.edit()` 签名均保持兼容；`dsh-client-ui-conversation` 等依赖与 `__DSH_DIRECTORY_PICKER__` 仍存在。其余指南（agent/LLM、Compaction、PTC、Forge、Session search、transcript 宽度等）涉及本插件未使用的表面，跳过。
- 修改：`package.json` 版本 `1.1.1 → 1.2.0`、`engines.dsh = "^0.4.0-rc.1"`；`package-lock.json`、manifest 测试、README / README.en 兼容版本与固定版本示例、PR 正文和 PUBLISHING 当前版本示例同步更新。旧 DSH 0.3.x 用户继续用 1.1.1。业务代码未变，prepack 仍重建 Host/Client。
- 验证：`npm test` **36 / 36 通过**；`CLIENT_SMOKE_OK`（`sidebar.panellist:gitnote-notes`、`main:gitnote-notes`）和 `CLIENT_PRESENCE_DOM_OK` 均通过。`npm publish --access public` 成功（`prepublishOnly` 36/36、`prepack` 成功），registry `latest=1.2.0`，`engines.dsh=^0.4.0-rc.1`，tarball `.../dsh-plugin-cloud-notes-1.2.0.tgz`、shasum `c02db8cc78f4805128bef54dcd95caa4f21eea2a`、约 499.5 kB / 15 文件。
- 在隔离 DSH 0.4 临时 profile 用 `dsh plugin --profile npm-smoke add dsh-plugin-cloud-notes@1.2.0` 安装成功，`--dump-config` 含 `# == dsh-plugin-cloud-notes`、`id: gitnote-notes`。随后把真实 profile 从临时本地测试链接换回 registry 安装：当前 `node_modules/dsh-plugin-cloud-notes` 非链接、`package.json` 依赖 `1.2.0`、engines 为 `^0.4.0-rc.1`。只读 `gitnote_list(limit:1)` 成功读取原有 98 篇知识库，`cordis_inspect` 确认 `sidebar.panellist` 的 `gitnote-notes` 重新 active，且原 `vaultPath` 配置未丢。npmmirror 同步接口初次遇到 schannel TLS 握手失败，随后用 PowerShell 重试成功（HTTP 201），确认镜像 `latest=1.2.0` 且包含 `1.2.0`。

## 补丁发布 1.2.1（2026-12-28）

- 用户再次要求升版本重新发布。核对时源码、npm `latest` 与已安装版本均为 `1.2.0`，DSH 仍为 `0.4.0-rc.1`；因此发布补丁版 `1.2.1`，行为与兼容范围不变（`engines.dsh = ^0.4.0-rc.1`）。
- 同时把 `package.json.repository.url` 写入 npm 历来自动规范化的 `git+https://github.com/linezuhaichao-debug/DSH-GitNote.git`，manifest 测试同步更新；之后发布不再出现 `npm auto-corrected ... repository.url` 警告。README / README.en、PUBLISHING 的固定版本示例与 PR 正文更新为 `1.2.1`。
- `npm test`：**36 / 36 通过**；`npm publish --access public` 成功（`prepublishOnly` 再次全过、`prepack` 重建 Host/Client 且无 repository 规范化警告）。registry 在短暂处理后确认 `latest=1.2.1`，版本含 `0.0.0-stage`、`1.0.0`、`1.1.0`、`1.1.1`、`1.2.0`、`1.2.1`；tarball `dsh-plugin-cloud-notes-1.2.1.tgz`、shasum `901308ca64fe5220ff0cfb689de5e4e0e6f7ce0c`、engines `^0.4.0-rc.1`。npmmirror 同步成功（HTTP 201），确认 `latest=1.2.1` 且包含该版本。
- 真实 profile 已从 registry 的1.2.0切换到 registry 的 **1.2.1**（非本地链接），`package.json` 依赖为 `1.2.1`、安装 manifest 的 engines/repository 正确；原 `vaultPath` 未变。实际只读 `gitnote_list(limit:1)` 成功，返回 98 篇知识库的相同结果。
