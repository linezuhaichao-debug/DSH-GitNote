# 验证记录

验证日期：2026-12-25。运行环境：DSH `0.3.0-rc.5`，profile `desktop`；本机 Tolaria 知识库 `E:\祖海潮的知识库`，远程 `linezuhaichao-debug/MyKnowledge`（`origin/main`）。测试 Node 为 `v24.15.0`；DSH 自带 Electron Node 为 `24.22.3`。

## 自动化与集成测试

- 命令：`cd D:\ZHCKnowledge\dsh-tolaria-notes; node --test test/*.test.js`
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
8. 侧栏底部动作点击后 `layout.selectPanel('tolaria-notes')`。

## 当前 DSH 实例安装验证

- `plugin_manager install_bundle` 结果为 `enabled:true`、`application:"applied"`；bundle 列表显示 `@local/dsh-tolaria-notes` 为 `installed:true`、`enabled:true`，源码以 `link:D:\ZHCKnowledge\dsh-tolaria-notes` 安装。
- 安装后真实 Client slot：`sidebar.footer.action` 的 `tolaria-notes-open` 为 active；`main` 的 `tolaria-notes` 为 active（同一 page 的 Host 连接；后续重新启用插件后再次检查仍为 active）。
- 安装后模型侧出现游戏笔记（`tolaria_*`）工具的 guidance，说明 Host 注册成功。
- 另起只读验证子代理，只调用已安装工具：
  - `tolaria_list`：真实知识库共 98 篇；`query=像素, limit=3` 匹配 5 篇并返回 3 篇摘要；`技术笔记.md` 可查到。
  - `tolaria_read("技术笔记.md")`：返回 title `技术笔记`，revision 前 12 位 `3d6add57a8b4`，含完整原文（frontmatter/H1）。
  - `tolaria_sync`：`state=已同步`、`branch=main`、remote `linezuhaichao-debug/MyKnowledge`、`pendingFiles=0`、`lastSyncAt=2026-12-25T05:57:30.421Z`、无 lastError、ahead/behind `0/0`。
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

- 用户要求把显示名「Tolaria 笔记」改为「游戏笔记」。已更新 `client.js` 的侧栏入口/工作台标题/空态提示、`locale/*.json` 的插件管理器标题与描述、`package.json` 描述、Agent 工具描述与引导中的名称、README 和验证脚本断言。
- 为避免破坏已安装的 profile link、会话中的工具引用和已有数据，内部包名 `@local/dsh-tolaria-notes`、目录名、入口 id `include:tolaria-notes`、工具名 `tolaria_*` 保持不变。
- 改名热重载时发现旧 HTTP 路由 `/api/tolaria-notes` 仍在进程路由表中。已把网页接口迁到 `/api/game-notes`，并在 `index.js` 中把路由、工具和引擎清理注册为 `ctx.effect`（Cordis 管理的生命周期效果），避免下次重载在异步引擎清理期间再次看到旧路由。重新启用后 `application:"applied"`，`sidebar.footer.action` 的入口仍为 active，模型侧 guidance 已显示「游戏笔记」。
- 改名后 `node --test test/*.test.js`：15 / 15 通过。真实知识库仍为 `0 0`、HEAD `277064f`、远端一致。
- 当前正在运行的 DSH 进程仍建议重启一次，以清掉改名热重载期间留下的旧进程内路由/实例状态；重启后会以干净的 `/api/game-notes` 路由加载新代码。
