# 可选 UI 回归脚本

这些脚本不属于运行时依赖；它们用真实 `client.js` 配合 React 运行时验证网页交互。插件安装本身不需要它们。

在插件外的临时目录准备依赖（不要把这些装进插件运行依赖）：

```powershell
$rt = "$env:TEMP\tolaria-notes-ui-runtime"
New-Item -ItemType Directory -Force $rt | Out-Null
pnpm --dir $rt add react@19.1.1 react-dom@19.1.1 react-test-renderer@19.1.1 jsdom@26.1.0
$env:TOLARIA_UI_TEST_RUNTIME = $rt
cd D:\ZHCKnowledge\dsh-tolaria-notes
node scripts\client-smoke.mjs .
node scripts\client-dom-focus.mjs .
node scripts\client-rich-dom.mjs .
node scripts\client-type-filter-dom.mjs .
```

- `client-smoke.mjs`：临时知识库 + bare Git remote + 实际 Host HTTP/`NotesEngine`；覆盖默认阅读视图、阅读/源码切换与 `Ctrl+\` 快捷键，以及自动保存、自动提交/推送、手动同步、新建、删除、切换锁编辑、返回前保存、离线卸载后的草稿恢复、保存期间继续输入的 revision 重算、footer 打开面板。
- `client-dom-focus.mjs`：ReactDOM + jsdom；覆盖弹窗 autoFocus、Tab/Shift+Tab 焦点闭环、Esc/取消关闭后的焦点恢复、弹窗期间背景 `inert`。
- `client-rich-dom.mjs`：ReactDOM + jsdom + 实际 Host HTTP/`NotesEngine`；覆盖默认富文本阅读（属性卡片、标题、callout、图片、任务列表）、wikilink 跳转、勾选任务后自动保存、代码复制、图片灯箱与 Esc 关闭、阅读/源码切换保留缓冲区和偏好。
- `client-type-filter-dom.mjs`：ReactDOM + jsdom + 实际 Host HTTP/`NotesEngine`；覆盖左侧类型筛选（类型选项与篇数、筛选请求、与搜索叠加、当前打开笔记不被关闭、无匹配空态与一键清除、新建笔记时清除命名类型筛选）。

高层的可交付测试仍是 `node --test test/*.test.js`（25 项，自带零 UI 测试依赖）。
