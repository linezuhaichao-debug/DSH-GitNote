# 发布与收录指南

本文面向维护者，说明如何把「云端笔记」作为标准 DSH 插件包发布到 npm、完善 GitHub 仓库元数据，并向社区目录提交收录。普通用户安装请看 [README](README.md)。

## 发布物一览

| 用途 | 文件 / 字段 |
| --- | --- |
| DSH bundle 声明 | `package.json` → `dsh.bundle.patch: "./cordis.patch.yml"` |
| DSH 安装行 | `cordis.patch.yml` → `id: tolaria-notes`、`name: dsh-plugin-cloud-notes` |
| Host 运行时入口 | `package.json` → `main` / `exports["."]` → `dist/index.js`（由 `scripts/build-host.mjs` 打包，已提交） |
| Web 客户端入口 | `exports["./client"]` → `client.js`（由 `scripts/build-client.mjs` 打包，已提交） |
| 本地化与图标 | `locale/*.json`、`icon.svg`、`assets/icon.png` |
| 市场截图 | `screenshots.json` → `assets/screenshots/*.png` |
| 许可证与声明 | `LICENSE`、`THIRD_PARTY_NOTICES.md` |

发布的 npm 包只含 `dist/`、`client.js`、`cordis.patch.yml`、locale、图标、截图、README、LICENSE 与 notices；不包含 `src/`、`scripts/`、`test/`、`docs/`、`node_modules/` 或 `.tmp/`。用户安装后无需本地构建。

## 1. 发布前自检

```bash
npm install
npm test
npm run build
npm pack --dry-run
```

检查项：

- `npm test` 全绿（Host、首次引导、manifest、打包产物语法等）。
- `npm run build` 重新生成 `dist/index.js` 与 `client.js`；如产物有变化，要和源码一起提交。
- `npm pack --dry-run` 的文件列表只包含预期发布物，没有 `.env`、token、`node_modules/`、`src/`、`test/` 或 `.tmp/`。
- `package.json`：`name` 为 `dsh-plugin-cloud-notes`，`version` 与计划发布的 tag 一致，`private` 为 `false`，`repository.url` 指向 `DSH-GitNote`，`license` 为 `MIT`。
- `cordis.patch.yml` 中的 `name` 与 npm 包名完全一致；行 id `tolaria-notes` 与配置兼容性保持不变。
- `README.md`、`README.en.md`、本地化元数据与截图均为当前版本；截图来自真实 `client.js`，示例数据不含个人信息。
- GitHub 仓库公开，至少 1 天龄，并已有 `dsh-plugin` topic。

## 2. 发布到 npm

首次发布需要维护者自己的 npm 账号登录；不要把 token 写进仓库。

```bash
npm login
npm whoami
npm publish --access public
```

注意事项：

- 包名是公开的无 scope 名称 `dsh-plugin-cloud-notes`，首次发布前可在 <https://www.npmjs.com/package/dsh-plugin-cloud-notes> 确认未被占用。
- `prepublishOnly` 会再跑一次测试，`prepack` 会重建 Host 与 Client 产物；无需提交 `node_modules/`。
- 如果 1.0.0 已发布，后续发版先更新 `package.json` 的 `version`（例如 `npm version patch`），再发布；不要重复发布相同版本。
- 新包刚发布时，npm 可能出现短暂的占位版本或 tarball 尚未就绪。以 registry 产物为准：

  ```bash
  npm view dsh-plugin-cloud-notes version dist.tarball repository --json
  curl -I "<dist.tarball 的地址>"
  ```

  确认 `version` 是 `1.0.0`、`repository.url` 指回 `https://github.com/linezuhaichao-debug/DSH-GitNote.git`，且 tarball 可下载。
- 中国大陆镜像可能延迟同步。必要时触发镜像刷新：

  ```bash
  curl -X PUT https://registry.npmmirror.com/dsh-plugin-cloud-notes/sync
  ```

- 用干净环境验证包名安装，不要用当前正在开发的 profile：

  ```bash
  dsh plugin --profile cloud-notes-smoke add dsh-plugin-cloud-notes@1.0.0
  dsh --profile cloud-notes-smoke --dump-config
  ```

  或在 DSH 的 **插件 → 添加插件** 输入 `dsh-plugin-cloud-notes`，确认列表出现「云端笔记」并能打开。试用后可删除临时 profile。
- 刚发布的版本在 24 小时内可能被某些 pnpm 解析策略跳过；自测时像上面一样明确带上 `@1.0.0`。
- 第三方插件更新通常需要先在 DSH 中移除旧版，再安装新版。

## 3. GitHub 仓库元数据

仓库：<https://github.com/linezuhaichao-debug/DSH-GitNote>（公开）。

```bash
gh repo edit linezuhaichao-debug/DSH-GitNote \
  --add-topic dsh-plugin,dsh,deepseek-harness,markdown-notes,git-sync,local-first \
  --description "Cloud notes (云端笔记): local Markdown notes workspace for DeepSeek Harness with rich reading, source editing, and automatic Git/GitHub sync." \
  --homepage "https://github.com/linezuhaichao-debug/DSH-GitNote#readme"
```

`dsh-plugin` 是社区发现的关键 topic；其余 topic 便于搜索。切勿在截图、配置示例、commit 或错误信息中写入个人笔记内容或 token。

## 4. 向 awesome-dsh-plugin 提交收录

唯一数据源是 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 的 `data/plugins/`。不要编辑生成的 README，也不要在投稿里手写 `npm:` 字段——npm 映射会根据 `package.json.repository` 自动采集。

### 4.1 收录条目

本仓库已准备好可复制的条目：[`contrib/awesome-dsh-plugin/linezuhaichao-debug__DSH-GitNote.yml`](contrib/awesome-dsh-plugin/linezuhaichao-debug__DSH-GitNote.yml)。

```yaml
url: https://github.com/linezuhaichao-debug/DSH-GitNote
name: linezuhaichao-debug/DSH-GitNote
category: docs
description:
  en: Local Markdown notes workspace for DeepSeek Harness with type filters, rich reading, source editing, and automatic Git/GitHub sync.
  zh: DeepSeek Harness 的本地 Markdown 笔记工作台，支持类型筛选、富文本阅读、源码编辑和自动 Git/GitHub 同步。
icon: https://raw.githubusercontent.com/linezuhaichao-debug/DSH-GitNote/main/assets/icon.png
```

`category` 选 `docs`（笔记/文档工作台）。`icon` 是 GitHub 托管的 512×512 PNG；条目不需要截图字段，市场会从本仓库根目录的 `screenshots.json` 自动读取两张截图。

### 4.2 提交 PR

先等待仓库创建满 24 小时，并确保 npm 包已能正常安装、本仓库最新改动已推送。

```bash
gh repo fork awesome-dsh-plugin/awesome-dsh-plugin --clone=false
git clone https://github.com/linezuhaichao-debug/awesome-dsh-plugin.git
cd awesome-dsh-plugin
git remote add upstream https://github.com/awesome-dsh-plugin/awesome-dsh-plugin.git
git checkout -b add-dsh-gitnote
mkdir -p data/plugins
cp /path/to/DSH-GitNote/contrib/awesome-dsh-plugin/linezuhaichao-debug__DSH-GitNote.yml data/plugins/
npm ci
node scripts/generate-readme.mjs   # 运行与 CI 相同的条目校验/生成，预览输出
git restore README.md README.zh.md # 按投稿约定只提交 data/plugins 下的一个文件
git add data/plugins/linezuhaichao-debug__DSH-GitNote.yml
git commit -m "Add DSH-GitNote (Cloud notes)"
git push -u origin add-dsh-gitnote
gh pr create --repo awesome-dsh-plugin/awesome-dsh-plugin \
  --head linezuhaichao-debug:add-dsh-gitnote \
  --title "Add DSH-GitNote (Cloud notes)" \
  --body-file /path/to/DSH-GitNote/contrib/awesome-dsh-plugin/PR_BODY.md
```

说明：

- 仓库创建时间以 GitHub API 的 `created_at` 为准；`DSH-GitNote` 创建于 `2026-12-25T06:40:06Z`，最早满足「1 天龄」的时间是 `2026-12-26T06:40:06Z`（香港时间 14:40）。早于此提交会被自动检查拒绝。
- 一个 PR 只新增这一个 YAML 文件，最多 3 条；文件名必须与 `url` 的 `owner__repo` 完全一致。
- `description.en` / `zh` 各一行、句号结尾，只写实际功能，不用营销词。YAML 中不要有注释。
- 自动检查会读取默认分支 `package.json` 的 `dsh.bundle`，核对仓库年龄、filename/url/category，并重建站点。合并后会自动出现在 awesome-dsh-plugin、dsh-market 与官方「发现」索引；市场展示 npm 下载量后会按 `repository` 自动关联本包。
- 如果 CI 提示标题有 `held: author`，把修复推到同一分支并留一条说明即可，不需要反复评论。

## 5. 本地目录自测

```bash
npm install
npm run build
node --test test/*.test.js
```

在 DSH 的 **插件 → 添加插件** 中填写本地仓库绝对路径（例如 Windows 用 `D:\your-path\DSH-GitNote`，macOS/Linux 用 `/your-path/DSH-GitNote`），确认可打开面板并完成首次仓库选择。本地链接用于开发；分发给用户请使用 npm 包名或 GitHub 地址。

## 6. 发布后巡检

- [ ] `npm view dsh-plugin-cloud-notes version dist.tarball repository` 返回 1.0.0 与正确仓库。
- [ ] 在干净 profile 中按包名安装成功，插件列表显示「云端笔记」。
- [ ] GitHub 仓库公开、默认分支 `main`、包含 `dsh-plugin` topic。
- [ ] `package.json`、`cordis.patch.yml` 和 `client.js` 中的包名均为 `dsh-plugin-cloud-notes`。
- [ ] `screenshots.json` 中两张图片在 GitHub raw 地址可访问。
- [ ] awesome-dsh-plugin PR 的自动检查通过并合并。
