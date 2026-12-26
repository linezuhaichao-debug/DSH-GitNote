# 可选 UI 回归脚本

这些脚本不属于运行时依赖；它们用真实 `client.js` 配合 React 运行时验证网页交互。插件安装本身不需要它们。

在插件外的临时目录准备依赖（不要把这些装进插件运行依赖）：

```powershell
$rt = "$env:TEMP\gitnote-notes-ui-runtime"
New-Item -ItemType Directory -Force $rt | Out-Null
pnpm --dir $rt add react@19.1.1 react-dom@19.1.1 react-test-renderer@19.1.1 jsdom@26.1.0
$env:GITNOTE_UI_TEST_RUNTIME = $rt
# 以下命令在 DSH-GitNote 仓库根目录执行
node scripts/client-smoke.mjs .
node scripts/client-dom-focus.mjs .
node scripts/client-rich-dom.mjs .
node scripts/client-type-filter-dom.mjs .
node scripts/client-setup-dom.mjs .
node scripts/client-presence-dom.mjs .
```

- `client-smoke.mjs`：临时知识库 + bare Git remote + 实际 Host HTTP/`NotesEngine`；覆盖默认阅读视图、阅读/源码切换与 `Ctrl+\` 快捷键，以及自动保存、自动提交/推送、手动同步、新建、删除、切换锁编辑、返回前保存、离线卸载后的草稿恢复、保存期间继续输入的 revision 重算、侧栏全局面板图标注册（`sidebar.panellist`、顶部排序、仅图标、与主面板同 id）。
- `client-dom-focus.mjs`：ReactDOM + jsdom；覆盖弹窗 autoFocus、Tab/Shift+Tab 焦点闭环、Esc/取消关闭后的焦点恢复、弹窗期间背景 `inert`，以及同步详情提示自动收起（约 5 秒）和再次点击立即收起。
- `client-rich-dom.mjs`：ReactDOM + jsdom + 实际 Host HTTP/`NotesEngine`；覆盖默认富文本阅读（属性卡片、标题、callout、图片、任务列表）、wikilink 跳转、勾选任务后自动保存、代码复制、图片灯箱与 Esc 关闭、阅读/源码切换保留缓冲区和偏好。
- `client-type-filter-dom.mjs`：ReactDOM + jsdom + 实际 Host HTTP/`NotesEngine`；覆盖左侧类型筛选（类型选项与篇数、筛选请求、与搜索叠加、当前打开笔记不被关闭、无匹配空态与一键清除、新建笔记时清除命名类型筛选）。
- `client-setup-dom.mjs`：ReactDOM + jsdom + 实际 `client.js` + 实际 Host HTTP/`NotesEngine`；覆盖缺失旧路径提示、首次未配置引导、显眼自动同步警示、Desktop 预加载桥优先/普通 Web `uiWorkspace` 回退/原始选择器错误本地化、克隆保存位置手动输入、普通文件夹被拒绝并就地报错、选择真实 Git 仓库后保存并重载进入工作台、非法链接拒绝、克隆中忙碌态、克隆成功保存并打开仓库内笔记；还模拟 POST 响应丢失后通过 `/setup` 恢复、重载超时进入只读等待卡、重检不重复提交或克隆、网络失败结果未确认的中立等待态。仅操作系统目录选择器与远端克隆网络边界使用测试替身。
- `client-presence-dom.mjs`：真实 `client.js` 在 jsdom 中检测 Host 接口连续返回 404 后撤销侧栏与主面板注册、退出已打开的笔记面板并清理 locale；验证 `apply` 返回的清理函数幂等。

高层的可交付测试仍是 `node --test test/*.test.js`（36 项，自带零 UI 测试依赖）。
