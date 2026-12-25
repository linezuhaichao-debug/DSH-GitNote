# 可选 UI 回归脚本

这两个脚本不属于运行时依赖；它们用真实 `client.js` 配合 React 运行时验证网页交互。插件安装本身不需要它们。

在插件外的临时目录准备依赖（不要把这些装进插件运行依赖）：

```powershell
$rt = "$env:TEMP\tolaria-notes-ui-runtime"
New-Item -ItemType Directory -Force $rt | Out-Null
pnpm --dir $rt add react@19.1.1 react-dom@19.1.1 react-test-renderer@19.1.1 jsdom@26.1.0
$env:TOLARIA_UI_TEST_RUNTIME = $rt
cd D:\ZHCKnowledge\dsh-tolaria-notes
node scripts\client-smoke.mjs .
node scripts\client-dom-focus.mjs .
```

- `client-smoke.mjs`：临时知识库 + bare Git remote + 实际 Host HTTP/`NotesEngine`；覆盖自动保存、自动提交/推送、手动同步、新建、删除、切换锁编辑、返回前保存、离线卸载后的草稿恢复、保存期间继续输入的 revision 重算、footer 打开面板。
- `client-dom-focus.mjs`：ReactDOM + jsdom；覆盖弹窗 autoFocus、Tab/Shift+Tab 焦点闭环、Esc/取消关闭后的焦点恢复、弹窗期间背景 `inert`。

高层的可交付测试仍是 `node --test test/*.test.js`（15 项，自带零 UI 测试依赖）。
