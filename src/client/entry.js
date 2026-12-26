import * as ReactNS from 'react'
import {
  renderRichNote,
  createNoteResolver,
  toggleTaskAtLine,
} from './rich.js'
import { watchHostPresence } from './presence.js'

const React = ReactNS.default || ReactNS
const h = React.createElement
const { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, useReducer } = React

function createPlugin() {

    const NS = 'gitnoteNotes'
    const API_PREFIX = '/api/game-notes'
    const API_HEADER = 'X-DSH-GitNote-Notes'
    const MAIN_KEY = 'gitnote-notes'
    const LAST_NOTE_KEY = 'dsh.gitnote-notes.last'
    const DRAFT_KEY = 'dsh.gitnote-notes.draft'
    const VIEW_MODE_KEY = 'dsh.gitnote-notes.viewMode'
    const AUTOSAVE_MS = 800
    const SYNC_INFO_AUTO_HIDE_MS = 5000
    const ATTACHMENT_BASE = API_PREFIX + '/attachment'

    const TEXT = {
      entryLabel: ['云端笔记', 'Cloud notes'],
      title: ['云端笔记', 'Cloud notes'],
      back: ['返回对话', 'Back to conversation'],
      setupChecking: ['正在检查知识库设置…', 'Checking note vault settings…'],
      setupLoadFailed: ['无法读取知识库设置：{message}', 'Could not read note vault settings: {message}'],
      setupTitle: ['先连接一个笔记仓库', 'Connect a notes repository'],
      setupIntro: ['云端笔记会直接读写本地 Markdown 文件，并通过 Git 与 GitHub 同步。首次使用，请选择一个已有的 Git 仓库目录，或粘贴 GitHub 仓库链接克隆到本机。', 'Cloud notes reads and writes local Markdown files directly and syncs them through Git and GitHub. To get started, choose an existing Git repository folder, or paste a GitHub repository link to clone it to this computer.'],
      setupNoticeMissing: ['之前配置的知识库目录不存在：{path}。请重新选择 Git 仓库，或用 GitHub 链接克隆。', 'The previously configured vault folder does not exist: {path}. Choose a Git repository or clone one from GitHub to continue.'],
      setupNoticeNotDirectory: ['之前配置的路径不是文件夹：{path}。请重新选择 Git 仓库，或用 GitHub 链接克隆。', 'The previously configured path is not a folder: {path}. Choose a Git repository or clone one from GitHub to continue.'],
      setupNoticeNotGit: ['目录「{path}」不是 Git 仓库。请选择 Git 仓库目录，或改用 GitHub 链接克隆。', 'The folder “{path}” is not a Git repository. Choose a Git repository folder or clone one from GitHub instead.'],
      setupNoticeGitUnavailable: ['找不到可用的 Git。请先安装 Git，并确保它已加入 PATH。', 'Git is not available. Install Git and make sure it is on PATH.'],
      setupNoticeUnavailable: ['无法读取之前配置的知识库目录：{path}。请重新选择 Git 仓库，或改用 GitHub 链接克隆。', 'The previously configured vault folder cannot be read: {path}. Choose a Git repository or clone one from GitHub instead.'],
      setupLocalTitle: ['选择本地 Git 仓库', 'Use a local Git repository'],
      setupLocalDesc: ['如果已经在本机克隆了笔记仓库，请选择它的文件夹。插件会在该仓库内读写笔记并执行 Git 同步。', 'If you already have a notes repository on this computer, choose its folder. The plugin reads and writes notes and runs Git sync inside that repository.'],
      setupChooseFolder: ['选择文件夹…', 'Choose folder…'],
      setupCheckingFolder: ['正在检查目录…', 'Checking folder…'],
      setupOr: ['或者直接填写本机仓库的绝对路径', 'Or enter the absolute path of a local repository'],
      setupManualPlaceholder: ['例如 D:\\Notes\\cloud-notes', 'For example C:\\Users\\you\\DSH-GitNote\\my-notes'],
      setupUsePath: ['连接', 'Connect'],
      setupManualRequired: ['请先填写仓库目录的绝对路径。', 'Enter the absolute path of the repository folder.'],
      setupPickerUnavailable: ['当前界面无法打开系统文件夹选择器，请在下方手动填写仓库的绝对路径。', 'The system folder picker is not available here. Enter the repository’s absolute path below instead.'],
      setupParentPickerUnavailable: ['当前界面无法打开系统文件夹选择器，请直接在输入框中填写保存位置的绝对路径，或留空使用默认位置。', 'The system folder picker is not available here. Enter an absolute save location in the field instead, or leave it empty to use the default.'],
      setupGithubTitle: ['从 GitHub 克隆', 'Clone from GitHub'],
      setupGithubDesc: ['粘贴 GitHub 仓库主页链接。插件会调用本机 Git 克隆仓库，并使用本机已有的 GitHub 凭据。', 'Paste a GitHub repository link. Cloud notes clones it with local Git and your existing GitHub credentials.'],
      setupGithubLabel: ['GitHub 仓库链接', 'GitHub repository link'],
      setupGithubPlaceholder: ['https://github.com/用户名/仓库名', 'https://github.com/user/repository'],
      setupGithubRequired: ['请粘贴 GitHub 仓库链接。', 'Paste a GitHub repository link.'],
      setupCloneLocation: ['保存位置（留空使用默认位置）', 'Save location (leave empty for default)'],
      setupCloneParent: ['将在此位置创建以仓库名命名的文件夹：{path}', 'A folder named after the repository will be created here: {path}'],
      setupChangeLocation: ['更改位置…', 'Change location…'],
      setupCloneAction: ['克隆并连接', 'Clone and connect'],
      setupCloning: ['正在克隆…', 'Cloning…'],
      setupOpeningVault: ['正在打开知识库…', 'Opening vault…'],
      setupReadyTimeout: ['设置已提交，但新知识库尚未就绪。请稍等片刻后重新检查，或重新打开「云端笔记」。', 'The settings were submitted, but the new vault is not ready yet. Wait a moment and check again, or reopen Cloud notes.'],
      setupPendingTitle: ['正在等待新知识库就绪', 'Waiting for the new vault'],
      setupPendingBody: ['配置已提交，DSH 正在重新加载知识库。请点击「重新检查」；在确认之前请不要重复克隆同一个仓库。', 'The settings were submitted and DSH is reloading the vault. Choose “Check again”; do not clone the same repository again until it is confirmed.'],
      setupPendingUncertainTitle: ['暂时无法确认连接结果', 'Connection result not confirmed yet'],
      setupPendingUncertainBody: ['保存设置的请求在确认前中断。请点击「重新检查」查看状态；如果仍未连接，请返回后重新打开「云端笔记」，再重新尝试连接。', 'The save request was interrupted before it could be confirmed. Choose “Check again”. If it is still not connected, go back, reopen Cloud notes, and try connecting again.'],
      setupRecheck: ['重新检查', 'Check again'],
      setupRechecking: ['正在检查状态…', 'Checking status…'],
      setupSafetyTitle: ['连接前请留意自动同步范围', 'Important: auto-sync covers the whole repository'],
      setupSafety: ['从 GitHub 克隆会将仓库写入你选择的保存位置。连接仓库后（默认开启自动同步），插件会自动提交并推送该仓库中的改动，包括你之前尚未提交或未跟踪的其他文件。请只选择专门用于笔记的仓库，或先提交/清理无关改动。', 'Cloning from GitHub writes the repository to the save location you choose. Once a repository is connected, auto-sync is on by default: the plugin automatically commits and pushes changes in that repository, including other files you had not committed or tracked yet. Choose a repository dedicated to notes, or commit and clean up unrelated changes first.'],
      setupErrorGeneric: ['操作没有完成，请重试。', 'The operation did not finish. Try again.'],
      refreshList: ['刷新列表', 'Refresh list'],
      syncNow: ['立即同步', 'Sync now'],
      retry: ['重试', 'Retry'],
      retrySync: ['重试同步', 'Retry sync'],
      stateInitializing: ['正在连接…', 'Connecting…'],
      statePending: ['等待同步', 'Waiting to sync'],
      stateSyncing: ['同步中…', 'Syncing…'],
      stateSynced: ['已同步', 'Synced'],
      stateError: ['同步失败', 'Sync failed'],
      stateConflict: ['需要解决冲突', 'Conflict'],
      stateNoRemote: ['未配置 GitHub 远程', 'No GitHub remote'],
      stateNoRepo: ['不是 Git 仓库', 'Not a Git repository'],
      stateDisabled: ['自动同步已关闭', 'Auto-sync is off'],
      statusUnknown: ['状态未知', 'Unknown status'],
      never: ['从未', 'never'],
      justNow: ['刚刚', 'just now'],
      minutesAgo: ['{count} 分钟前', '{count} min ago'],
      hoursAgo: ['{count} 小时前', '{count} h ago'],
      daysAgo: ['{count} 天前', '{count} d ago'],
      lastSyncLine: ['上次同步：{time}', 'Last sync: {time}'],
      pendingLine: ['{count} 个文件待同步', '{count} files waiting to sync'],
      aheadLine: ['本地领先 {count} 个提交', '{count} commits ahead'],
      behindLine: ['远程领先 {count} 个提交', '{count} commits behind'],
      remoteLine: ['远程：{remote}', 'Remote: {remote}'],
      syncFailedGeneric: ['同步失败，请稍后重试。', 'Sync failed. Try again shortly.'],
      conflictGeneric: ['本地与 GitHub 有冲突，自动同步已停下。', 'Local and GitHub edits conflict. Auto-sync is paused.'],
      syncErrorRetry: ['同步没有完成：{message}', 'Sync did not finish: {message}'],
      statusPollError: ['暂时读不到同步状态：{message}', 'Cannot read sync status: {message}'],
      searchPlaceholder: ['搜索标题或正文…', 'Search titles and content…'],
      searchLabel: ['搜索笔记', 'Search notes'],
      clearSearch: ['清除搜索', 'Clear search'],
      typeFilterLabel: ['类型', 'Type'],
      typeFilterAria: ['按类型筛选笔记', 'Filter notes by type'],
      allTypes: ['全部类型', 'All types'],
      untypedType: ['未分类', 'Uncategorized'],
      clearFilters: ['清除搜索和筛选', 'Clear search and filters'],
      newNote: ['新建笔记', 'New note'],
      listLabel: ['笔记列表', 'Note list'],
      notesCount: ['共 {count} 篇', '{count} notes'],
      matchedCount: ['匹配 {matched} / {total} 篇', '{matched} of {total} notes'],
      listLoading: ['读取笔记中…', 'Loading notes…'],
      noNotesTitle: ['还没有笔记', 'No notes yet'],
      noNotesHint: ['点击「新建笔记」开始，或在对话里让 DSH 整理文章并保存。', 'Create a note, or ask DSH in chat to organize an article and save it.'],
      noMatchesTitle: ['没有匹配的笔记', 'No matching notes'],
      noMatchesHint: ['换个关键词，或调整类型筛选。', 'Try another phrase or adjust the type filter.'],
      loadFailed: ['加载失败：{message}', 'Could not load: {message}'],
      untitled: ['未命名笔记', 'Untitled note'],
      charsCount: ['{count} 字', '{count} chars'],
      updatedAt: ['更新于 {time}', 'Updated {time}'],
      saveNow: ['立即保存', 'Save now'],
      saving: ['保存中…', 'Saving…'],
      saved: ['已保存', 'Saved'],
      unsaved: ['有未保存更改', 'Unsaved changes'],
      saveFailedShort: ['保存失败', 'Save failed'],
      saveConflictShort: ['保存冲突', 'Save conflict'],
      deleteNote: ['删除笔记', 'Delete note'],
      deleteConfirmTitle: ['删除这篇笔记？', 'Delete this note?'],
      deleteConfirmBody: ['将删除「{title}」。删除会随自动同步从 GitHub 仓库中移除；之前的版本仍可从 Git 历史找回。', 'Delete “{title}”? Auto-sync will remove it from GitHub; earlier versions remain recoverable from Git history.'],
      cancel: ['取消', 'Cancel'],
      deleteAction: ['删除', 'Delete'],
      deleting: ['正在删除…', 'Deleting…'],
      newNoteTitle: ['新建笔记', 'New note'],
      newNoteHint: ['输入标题，正文创建后再编辑。文件会保存到知识库根目录。', 'Enter a title; you can edit the body after creation. The file is saved in the vault root.'],
      newNotePlaceholder: ['例如：游戏设计要点', 'For example: Game design notes'],
      createAction: ['创建', 'Create'],
      creating: ['创建中…', 'Creating…'],
      titleRequired: ['请输入笔记标题。', 'Enter a note title.'],
      editorPlaceholder: ['用 Markdown 写下正文…', 'Write in Markdown…'],
      markdownAria: ['Markdown 原文', 'Markdown source'],
      noNoteTitle: ['选择一篇笔记开始整理', 'Select a note to start'],
      noNoteHint: ['从左侧打开一篇笔记，直接在原文里修改；改动会自动保存。', 'Open a note on the left and edit its source. Changes save automatically.'],
      noNoteAsk: ['也可以对 DSH 说：「把这篇文章整理成笔记并保存到云端笔记。」', 'Or tell DSH: “Turn this article into a note and save it to Cloud notes.”'],
      revisionConflict: ['这篇笔记已在别处被修改，自动保存已暂停。先复制需要的内容；或者重新载入最新版，丢弃本地草稿。', 'This note changed elsewhere, so auto-save is paused. Copy anything you need, or reload the latest version and discard your local draft.'],
      reloadFromDisk: ['从磁盘重新读取', 'Reload from disk'],
      discardDraftAndReload: ['重新载入（丢弃本地草稿）', 'Reload and discard draft'],
      saveErrorRetry: ['保存失败：{message}', 'Save failed: {message}'],
      reloading: ['读取中…', 'Loading…'],
      close: ['关闭', 'Close'],
      editorMode: ['Markdown 原文', 'Markdown source'],
      viewModeLabel: ['笔记显示模式', 'Note view mode'],
      richMode: ['阅读', 'Read'],
      sourceMode: ['源码', 'Source'],
      richModeHint: ['阅读模式：排版显示笔记；任务复选框可直接勾选并保存', 'Reading mode: formatted view; task checkboxes toggle and save'],
      sourceModeHint: ['源码模式：编辑 Markdown 原文 (Ctrl+\\)', 'Source mode: edit Markdown source (Ctrl+\\)'],
      richModePill: ['阅读模式 · 任务可勾选', 'Reading mode · tasks can be toggled'],
      sourceModePill: ['源码模式 · 可编辑', 'Source mode · editable'],
      richViewAria: ['笔记正文（阅读模式）', 'Note body (reading mode)'],
      richEmptyTitle: ['这篇笔记还没有正文', 'This note has no body yet'],
      richEmptyHint: ['切换到源码模式开始写 Markdown，或在对话里让 DSH 整理。', 'Switch to Source mode to write Markdown, or ask DSH in chat to organize it.'],
      editInSource: ['在源码中编辑', 'Edit in source'],
      properties: ['属性', 'Properties'],
      copyCode: ['复制', 'Copy'],
      copiedCode: ['已复制', 'Copied'],
      copyFailed: ['复制失败', 'Copy failed'],
      copyCodeAria: ['复制代码', 'Copy code'],
      copyCodeAriaLanguage: ['复制 {language} 代码', 'Copy {language} code'],
      taskToggle: ['切换任务完成状态', 'Toggle task completion'],
      missingNote: ['未找到笔记：{target}', 'Note not found: {target}'],
      closeImagePreview: ['关闭图片预览', 'Close image preview'],
      imagePreview: ['图片预览', 'Image preview'],
      imageZoom: ['放大查看图片', 'Zoom image'],
      calloutNote: ['备注', 'Note'],
      calloutAbstract: ['摘要', 'Abstract'],
      calloutInfo: ['信息', 'Info'],
      calloutTodo: ['待办', 'Todo'],
      calloutTip: ['提示', 'Tip'],
      calloutSuccess: ['完成', 'Success'],
      calloutQuestion: ['问题', 'Question'],
      calloutWarning: ['注意', 'Warning'],
      calloutFailure: ['失败', 'Failure'],
      calloutDanger: ['危险', 'Danger'],
      calloutBug: ['缺陷', 'Bug'],
      calloutExample: ['示例', 'Example'],
      calloutQuote: ['引用', 'Quote'],
      syncHintCommitting: ['提交失败。请检查仓库的 Git 用户名/邮箱，或是否有其他程序占用了 Git。原始信息：{message}', 'Commit failed. Check the repository user.name/user.email or whether another Git process holds a lock. Details: {message}'],
      syncHintFetching: ['拉取 GitHub 更新失败。请检查网络、GitHub 凭据和 remote 权限。原始信息：{message}', 'Could not fetch GitHub updates. Check the network, GitHub credentials, and remote permissions. Details: {message}'],
      syncHintPulling: ['无法快进到远端版本。请检查本地未跟踪文件或 Git 状态。原始信息：{message}', 'Could not fast-forward to the remote version. Check untracked files or Git state. Details: {message}'],
      syncHintMerging: ['自动合并失败。请检查 Git 状态，或手动解决冲突后再重试。原始信息：{message}', 'Automatic merge failed. Check Git state or resolve the conflict manually and retry. Details: {message}'],
      syncHintPushing: ['推送到 GitHub 失败。请检查网络、GitHub 推送凭据和分支权限。原始信息：{message}', 'Could not push to GitHub. Check the network, GitHub push credentials, and branch permissions. Details: {message}'],
      syncHintFinishing: ['同步收尾失败。请查看原始信息并重试。原始信息：{message}', 'Finishing sync failed. Check the details and retry. Details: {message}'],
    }

    const zh = {}
    const en = {}
    for (const [key, pair] of Object.entries(TEXT)) {
      zh[key] = pair[0]
      en[key] = pair[1]
    }

    const CSS = `
.tn-root{position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:0;overflow:hidden;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit}
.tn-root *{box-sizing:border-box}
.tn-shell{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;position:relative}
.tn-shell[inert]{pointer-events:none}
.tn-header{flex:0 0 auto;min-height:62px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 18px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.tn-header-left{display:flex;align-items:center;gap:8px;min-width:0}
.tn-header-right{display:flex;align-items:center;justify-content:flex-end;gap:7px;flex:0 0 auto}
.tn-brand{display:flex;align-items:center;gap:10px;min-width:0}
.tn-brand-mark{width:32px;height:32px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}
.tn-brand-text{min-width:0}
.tn-title{margin:0;font-size:15px;font-weight:650;line-height:1.3;letter-spacing:.01em}
.tn-subtitle{margin-top:2px;font-size:11px;line-height:1.3;color:var(--dsw-alias-label-tertiary);max-width:420px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.tn-body{display:flex;flex:1;min-height:0;overflow:hidden}
.tn-sidebar{flex:0 0 300px;width:300px;max-width:38%;min-height:0;display:flex;flex-direction:column;border-right:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.tn-sidebar-top{display:flex;flex-direction:column;gap:9px;padding:14px 14px 9px;flex:0 0 auto}
.tn-search{display:flex;align-items:center;gap:7px;height:34px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-tertiary)}
.tn-search:focus-within{border-color:var(--dsw-alias-border-l2);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.tn-search input{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px}
.tn-search input::placeholder{color:var(--dsw-alias-label-tertiary)}
.tn-search-clear{appearance:none;border:0;background:transparent;padding:2px;color:var(--dsw-alias-label-tertiary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;border-radius:6px}
.tn-search-clear:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.tn-type-filter{display:flex;align-items:center;gap:8px;min-width:0}
.tn-type-filter-label{display:inline-flex;align-items:center;gap:4px;flex:0 0 auto;color:var(--dsw-alias-label-tertiary);font-size:11.5px;line-height:1.2;white-space:nowrap}
.tn-type-select-wrap{position:relative;display:flex;align-items:center;flex:1;min-width:0}
.tn-type-trigger{appearance:none;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;height:30px;padding:0 28px 0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1.2;text-align:left;cursor:pointer}
.tn-type-trigger:hover{background:var(--dsw-alias-interactive-bg-hover)}
.tn-type-trigger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.tn-type-trigger[data-active="true"]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:600}
.tn-type-trigger-label{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tn-type-chevron{position:absolute;right:8px;display:inline-flex;align-items:center;pointer-events:none;color:var(--dsw-alias-label-tertiary)}
.tn-type-menu{position:absolute;z-index:20;top:calc(100% + 4px);left:0;right:0;display:flex;flex-direction:column;gap:1px;max-height:280px;padding:4px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-overlay);box-shadow:0 12px 36px color-mix(in srgb,var(--dsw-alias-bg-base) 55%,transparent);overflow-y:auto;scrollbar-width:thin}
.tn-type-option{appearance:none;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:28px;padding:4px 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1.3;text-align:left;cursor:pointer}
.tn-type-option:hover,.tn-type-option.is-active{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.tn-type-option[aria-selected="true"]{color:var(--dsw-alias-brand-primary);font-weight:600}
.tn-type-option-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tn-type-option-check{display:inline-flex;flex:0 0 auto;opacity:0;color:var(--dsw-alias-brand-primary)}
.tn-type-option[aria-selected="true"] .tn-type-option-check{opacity:1}
.tn-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:6px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1.2;cursor:pointer;white-space:nowrap}
.tn-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.tn-btn:disabled{opacity:.5;cursor:not-allowed}
.tn-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.tn-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover)}
.tn-btn-danger{border-color:var(--dsw-alias-state-error-primary);background:transparent;color:var(--dsw-alias-state-error-primary)}
.tn-btn-danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger)}
.tn-new-btn{width:100%;min-height:36px}
.tn-icon-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;flex:0 0 auto;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.tn-icon-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.tn-icon-btn:disabled{opacity:.4;cursor:not-allowed}
.tn-icon-btn.tn-danger-icon:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary)}
.tn-root button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.tn-root textarea:focus-visible{outline:none}
.tn-list-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 16px 7px;min-height:20px;flex:0 0 auto;color:var(--dsw-alias-label-tertiary);font-size:10.5px;line-height:1.4}
.tn-list-head .tn-spinner{width:12px;height:12px;border-width:1.5px}
.tn-note-list{display:flex;flex-direction:column;gap:2px;flex:1;min-height:0;overflow-y:auto;padding:0 8px 14px;scrollbar-width:thin}
.tn-note-item{appearance:none;display:flex;flex-direction:column;align-items:flex-start;gap:5px;width:100%;flex:0 0 auto;padding:10px 11px;border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.tn-note-item:hover{background:var(--dsw-alias-interactive-bg-hover)}
.tn-note-item.is-active{background:var(--dsw-alias-interactive-bg-active);border-color:var(--dsw-alias-border-l2)}
.tn-note-title{width:100%;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:13.5px;font-weight:600;line-height:1.45;word-break:break-word}
.tn-note-excerpt{width:100%;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-tertiary);word-break:break-word}
.tn-note-meta{display:flex;align-items:center;gap:6px;max-width:100%;min-width:0;font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.tn-badge{display:inline-flex;align-items:center;max-width:130px;padding:0 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:1.65}
.tn-list-empty{display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:28px 22px;text-align:center;color:var(--dsw-alias-label-tertiary)}
.tn-list-empty-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.tn-list-empty-hint{font-size:11.5px;line-height:1.65;max-width:230px}
.tn-editor-pane{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base)}
.tn-editor-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex:0 0 auto;padding:20px 24px 10px}
.tn-editor-heading{min-width:0;flex:1}
.tn-crumbs{display:flex;align-items:center;gap:6px;min-width:0;margin-bottom:5px;color:var(--dsw-alias-label-tertiary);font-size:11.5px}
.tn-crumbs span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.tn-editor-title{margin:0;font-size:22px;line-height:1.35;font-weight:680;letter-spacing:-.01em;word-break:break-word}
.tn-editor-meta{margin-top:5px;display:flex;align-items:center;flex-wrap:wrap;gap:5px 9px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.5}
.tn-mode-pill{border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:0 7px;font-size:10px;line-height:1.7;color:var(--dsw-alias-label-tertiary)}
.tn-editor-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:5px;flex:0 0 auto}
.tn-editor-status{display:inline-flex;align-items:center;gap:5px;margin-right:3px;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.tn-editor-status[data-state="unsaved"]{color:var(--dsw-alias-state-warn-primary)}
.tn-editor-status[data-state="error"],.tn-editor-status[data-state="conflict"]{color:var(--dsw-alias-state-error-primary)}
.tn-editor-loading{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-label-secondary)}
.tn-editor-loading .tn-spinner{width:11px;height:11px;border-width:1.5px}
.tn-textarea{flex:1;min-height:0;width:100%;padding:8px 24px 36px;border:0;outline:0;resize:none;background:transparent;color:var(--dsw-alias-label-primary);caret-color:var(--dsw-alias-brand-primary);font-family:"Cascadia Code","JetBrains Mono",Consolas,"Microsoft YaHei",monospace;font-size:14px;line-height:1.8;tab-size:2;white-space:pre-wrap;overflow:auto}
.tn-textarea::placeholder{color:var(--dsw-alias-markdown-placeholder)}
.tn-empty{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;padding:32px 28px;text-align:center;color:var(--dsw-alias-label-secondary)}
.tn-empty-icon{width:54px;height:54px;display:flex;align-items:center;justify-content:center;margin-bottom:2px;border-radius:17px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}
.tn-empty-title{font-size:17px;font-weight:600;color:var(--dsw-alias-label-primary)}
.tn-empty-hint{max-width:420px;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-tertiary)}
.tn-empty-ask{max-width:440px;margin-top:2px;padding:8px 12px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary)}
.tn-sync-status{appearance:none;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1;white-space:nowrap}
.tn-sync-status:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.tn-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);flex:0 0 auto}
.tn-sync-status[data-state="synced"] .tn-dot{background:var(--dsw-alias-state-success-primary)}
.tn-sync-status[data-state="pending"] .tn-dot{background:var(--dsw-alias-state-warn-primary)}
.tn-sync-status[data-state="syncing"] .tn-dot{background:var(--dsw-alias-brand-primary);animation:tn-pulse 1.2s ease-in-out infinite}
.tn-sync-status[data-state="error"] .tn-dot,.tn-sync-status[data-state="conflict"] .tn-dot,.tn-sync-status[data-state="no_remote"] .tn-dot,.tn-sync-status[data-state="no_repo"] .tn-dot{background:var(--dsw-alias-state-error-primary)}
.tn-banners{display:flex;flex-direction:column;flex:0 0 auto;border-bottom:1px solid var(--dsw-alias-border-l1)}
.tn-sync-info{flex:0 0 auto;padding:10px 18px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.65;white-space:pre-line;word-break:break-word}
.tn-banner{display:flex;align-items:flex-start;gap:8px;padding:9px 18px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.55}
.tn-banner.is-error{color:var(--dsw-alias-state-error-primary)}
.tn-banner.is-warn{color:var(--dsw-alias-state-warn-label)}
.tn-banner-icon{flex:0 0 auto;margin-top:1px}
.tn-banner-text{flex:1;min-width:0;word-break:break-word}
.tn-banner .tn-btn{min-height:26px;padding:3px 9px;font-size:11px}
.tn-note-banner{margin:0 24px 9px;padding:8px 10px;display:flex;align-items:flex-start;gap:8px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-layer-2);font-size:11.5px;line-height:1.6;color:var(--dsw-alias-state-error-primary)}
.tn-note-banner.is-warn{color:var(--dsw-alias-state-warn-label)}
.tn-note-banner .tn-banner-text{flex:1;min-width:0}
.tn-note-banner .tn-btn{min-height:26px;padding:3px 8px;font-size:11px}
.tn-empty-wrap{display:flex;flex-direction:column;flex:1;min-height:0}
.tn-spinner{display:inline-block;width:14px;height:14px;flex:0 0 auto;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);border-radius:50%;animation:tn-spin .8s linear infinite}
.tn-center-loading{display:flex;align-items:center;justify-content:center;gap:8px;flex:1;min-height:0;padding:30px;color:var(--dsw-alias-label-tertiary);font-size:12px}
.tn-modal-backdrop{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;padding:20px;background:color-mix(in srgb,var(--dsw-alias-bg-base) 62%,transparent);backdrop-filter:blur(2px)}
.tn-modal{width:min(440px,100%);display:flex;flex-direction:column;gap:11px;padding:20px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-overlay);box-shadow:0 20px 70px color-mix(in srgb,var(--dsw-alias-bg-base) 58%,transparent)}
.tn-modal-title{margin:0;font-size:17px;font-weight:650;line-height:1.4}
.tn-modal-desc{margin:0;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.65;word-break:break-word}
.tn-input{width:100%;height:38px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none}
.tn-input:focus{border-color:var(--dsw-alias-brand-primary)}
.tn-modal-error{margin:0;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:1.55;word-break:break-word}
.tn-modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:2px}
.tn-setup{flex:1;min-height:0;overflow-y:auto;display:flex;justify-content:center;align-items:flex-start;padding:38px 24px 44px;scrollbar-width:thin}
.tn-setup-inner{width:100%;max-width:840px;display:flex;flex-direction:column;gap:20px}
.tn-setup-hero{display:flex;flex-direction:column;align-items:center;gap:9px;text-align:center}
.tn-setup-badge{width:54px;height:54px;display:flex;align-items:center;justify-content:center;border-radius:17px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);margin-bottom:2px}
.tn-setup-title{margin:0;font-size:24px;line-height:1.35;font-weight:680;letter-spacing:-.01em}
.tn-setup-intro{max-width:650px;margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.75}
.tn-setup-notice{display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,transparent);border-radius:11px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-state-warn-label);font-size:12.5px;line-height:1.65;overflow-wrap:anywhere}
.tn-setup-notice-icon{display:inline-flex;flex:0 0 auto;margin-top:2px}
.tn-setup-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:stretch}
.tn-setup-card{display:flex;flex-direction:column;gap:10px;min-width:0;padding:20px;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 10px 32px color-mix(in srgb,var(--dsw-alias-bg-base) 28%,transparent)}
.tn-setup-card-icon{width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:11px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}
.tn-setup-card-title{margin:2px 0 0;font-size:15.5px;line-height:1.4;font-weight:650}
.tn-setup-card-desc{margin:0;flex:1;color:var(--dsw-alias-label-tertiary);font-size:12.5px;line-height:1.7}
.tn-setup-primary{width:100%;min-height:38px;font-size:13px;font-weight:600}
.tn-setup-form{display:flex;flex-direction:column;gap:9px}
.tn-setup-label{display:block;color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.5;font-weight:550}
.tn-setup-form .tn-input{height:36px;font-size:12.5px}
.tn-setup-form .tn-input::placeholder,.tn-setup-path .tn-input::placeholder{color:var(--dsw-alias-label-tertiary)}
.tn-setup-form .tn-input:disabled,.tn-setup-path .tn-input:disabled{opacity:.6;cursor:not-allowed}
.tn-setup-hint{display:block;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.6;overflow-wrap:anywhere}
.tn-setup-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.tn-setup-path{display:flex;align-items:center;gap:7px}
.tn-setup-path .tn-input{flex:1;min-width:0;height:34px;font-size:12px}
.tn-setup-path .tn-btn{flex:0 0 auto;min-height:34px;padding:6px 10px;font-size:11.5px}
.tn-setup-error{margin:0;display:flex;align-items:flex-start;gap:6px;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:1.6;overflow-wrap:anywhere}
.tn-setup-error-icon{display:inline-flex;flex:0 0 auto;margin-top:2px}
.tn-setup-warning{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 38%,transparent);border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 11%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:1.7}
.tn-setup-warning-icon{display:inline-flex;flex:0 0 auto;margin-top:3px;color:var(--dsw-alias-state-warn-primary)}
.tn-setup-warning-title{display:block;margin-bottom:1px;color:var(--dsw-alias-state-warn-label);font-weight:650}
.tn-setup-pending{display:flex;flex-direction:column;align-items:center;gap:10px;padding:28px 24px;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-1);text-align:center}
.tn-setup-pending-icon{width:42px;height:42px;display:flex;align-items:center;justify-content:center;border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-warn-primary)}
.tn-setup-pending-title{margin:2px 0 0;font-size:16px;line-height:1.4;font-weight:650}
.tn-setup-pending-desc{max-width:560px;margin:0;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.75}
.tn-setup-pending-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:4px}
.tn-setup-card .tn-spinner{width:13px;height:13px;border-width:1.5px}
.tn-setup-loading{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:32px;color:var(--dsw-alias-label-tertiary);font-size:12.5px;text-align:center}
.tn-setup-loading-title{color:var(--dsw-alias-label-secondary);font-size:13.5px;font-weight:600}
.tn-setup-loading .tn-spinner{width:18px;height:18px}
@keyframes tn-spin{to{transform:rotate(360deg)}}
@keyframes tn-pulse{50%{opacity:.32}}
@media (max-width:820px){.tn-sidebar{flex-basis:252px;width:252px}.tn-subtitle{max-width:200px}.tn-editor-head{padding:16px 18px 8px}.tn-textarea{padding:8px 18px 28px}.tn-note-banner{margin-left:18px;margin-right:18px}}
@media (max-width:650px){.tn-sidebar{flex-basis:210px;width:210px}.tn-header{padding:10px 12px}.tn-header-right{gap:4px}.tn-sync-status{padding:0 8px}.tn-note-excerpt{display:none}.tn-editor-title{font-size:19px}}
@media (max-width:760px){.tn-setup{padding:26px 16px 32px}.tn-setup-grid{grid-template-columns:1fr}.tn-setup-title{font-size:21px}.tn-setup-card-desc{flex:0 0 auto}}
@media (max-width:620px){.tn-body{flex-direction:column}.tn-sidebar{flex:0 0 auto;width:100%;max-width:none;height:48%;min-height:330px;max-height:460px;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1)}.tn-header{flex-wrap:wrap;align-items:flex-start}.tn-header-left{flex:1 1 180px}.tn-header-right{flex-wrap:wrap;justify-content:flex-start}.tn-editor-head{flex-wrap:wrap}.tn-editor-actions{justify-content:flex-start;flex-wrap:wrap}}
@media (prefers-reduced-motion:reduce){.tn-spinner,.tn-sync-status[data-state="syncing"] .tn-dot{animation:none}}
`

    const RICH_CSS = `
.tn-mode-switch{display:inline-flex;align-items:center;gap:2px;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);flex:0 0 auto}
.tn-mode-btn{appearance:none;display:inline-flex;align-items:center;gap:4px;min-height:26px;padding:3px 8px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;line-height:1.2;cursor:pointer;white-space:nowrap}
.tn-mode-btn:hover:not(:disabled){color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
.tn-mode-btn[aria-pressed="true"]{background:var(--dsw-alias-bg-base);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.tn-mode-btn:disabled{opacity:.5;cursor:not-allowed}
.tn-rich-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:4px 0 64px;scrollbar-width:thin;outline:none}
.tn-rich-doc{width:100%;max-width:920px;min-width:0;margin:0 auto;padding:8px 32px 0}
.tn-rich-body{color:var(--dsw-alias-label-primary);font-size:15px;line-height:1.82;overflow-wrap:anywhere;word-break:break-word}
.tn-rich-body > :first-child{margin-top:0}
.tn-rich-body > :last-child{margin-bottom:0}
.tn-rich-body p{margin:0 0 15px}
.tn-rich-body h1,.tn-rich-body h2,.tn-rich-body h3,.tn-rich-body h4,.tn-rich-body h5,.tn-rich-body h6{color:var(--dsw-alias-label-primary);line-height:1.4;font-weight:680;letter-spacing:-.01em;margin:1.6em 0 .6em}
.tn-rich-body h1{font-size:30px;margin-top:1.2em}
.tn-rich-body h2{font-size:23px;padding-bottom:7px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-top:1.7em}
.tn-rich-body h3{font-size:19px;margin-top:1.6em}
.tn-rich-body h4{font-size:16.5px;margin-top:1.5em}
.tn-rich-body h5{font-size:15px}
.tn-rich-body h6{font-size:14px;color:var(--dsw-alias-label-secondary)}
.tn-rich-body strong{font-weight:680}
.tn-rich-body em{font-style:italic}
.tn-rich-body del,.tn-rich-body s{text-decoration:line-through;color:var(--dsw-alias-label-tertiary)}
.tn-rich-body mark{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 30%,transparent);color:inherit;padding:0 2px;border-radius:3px}
.tn-rich-body a{color:var(--dsw-alias-link);text-decoration:none;font-weight:500;cursor:pointer}
.tn-rich-body a:hover{text-decoration:underline dotted;text-underline-offset:3px}
.tn-rich-body a:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:3px}
.tn-rich-body :not(pre) > code{font-family:"Cascadia Code","JetBrains Mono",Consolas,"Microsoft YaHei",monospace;font-size:.875em;background:var(--dsw-alias-markdown-inline-code);border:.5px solid var(--dsw-alias-border-l1);border-radius:5px;padding:1px 5px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.tn-rich-body ul,.tn-rich-body ol{margin:0 0 15px;padding-left:24px}
.tn-rich-body li{margin:5px 0}
.tn-rich-body li > p{margin:0 0 8px}
.tn-rich-body li > p:last-child{margin-bottom:0}
.tn-rich-body li::marker{color:var(--dsw-alias-label-tertiary)}
.tn-rich-body li > ul,.tn-rich-body li > ol{margin-top:4px;margin-bottom:4px}
.tn-rich-body ul.tn-task-list{padding-left:22px}
.tn-rich-body ul.tn-task-list > li:not(.tn-task-item){list-style:disc}
.tn-rich-body ul.tn-task-list:not(:has(> li:not(.tn-task-item))){list-style:none;padding-left:2px}
.tn-rich-body li.tn-task-item{list-style:none;position:relative;padding-left:2px}
.tn-rich-body .tn-task-checkbox{appearance:none;-webkit-appearance:none;width:15px;height:15px;margin:0 8px 0 0;vertical-align:-2px;border:1.5px solid var(--dsw-alias-border-l3,var(--dsw-alias-border-l2));border-radius:4px;background:transparent;cursor:pointer;display:inline-grid;place-content:center;flex:0 0 auto;transition:background .12s,border-color .12s}
.tn-rich-body .tn-task-checkbox:hover{border-color:var(--dsw-alias-brand-primary)}
.tn-rich-body .tn-task-checkbox:checked{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.tn-rich-body .tn-task-checkbox:checked::after{content:"";width:8px;height:4px;border-left:2px solid var(--dsw-alias-label-primary-foreground);border-bottom:2px solid var(--dsw-alias-label-primary-foreground);transform:rotate(-45deg) translate(1px,-1px)}
.tn-rich-body .tn-task-checkbox:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.tn-rich-body li.tn-task-item:has(.tn-task-checkbox:checked){color:var(--dsw-alias-label-tertiary)}
.tn-rich-body blockquote{margin:16px 0;padding:2px 0 2px 16px;border-left:3px solid var(--dsw-alias-border-l3,var(--dsw-alias-border-l2));color:var(--dsw-alias-label-secondary)}
.tn-rich-body blockquote > :first-child{margin-top:0}
.tn-rich-body blockquote > :last-child{margin-bottom:0}
.tn-callout{--tn-callout-color:var(--dsw-alias-brand-primary);margin:16px 0;padding:12px 16px 12px 14px;border:1px solid color-mix(in srgb,var(--tn-callout-color) 26%,transparent);border-left:3px solid var(--tn-callout-color);border-radius:10px;background:color-mix(in srgb,var(--tn-callout-color) 9%,transparent)}
.tn-callout-head{display:flex;align-items:center;gap:7px;margin:0 0 6px;color:var(--tn-callout-color);font-weight:650;font-size:13.5px;line-height:1.5}
.tn-callout-icon{display:inline-flex;flex:0 0 auto}
.tn-callout-title{color:var(--dsw-alias-label-primary)}
.tn-callout > p{margin:6px 0}
.tn-callout > :last-child{margin-bottom:0}
.tn-callout-note,.tn-callout-abstract,.tn-callout-info,.tn-callout-todo,.tn-callout-example{--tn-callout-color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary))}
.tn-callout-tip,.tn-callout-success{--tn-callout-color:var(--dsw-alias-state-success-primary)}
.tn-callout-warning{--tn-callout-color:var(--dsw-alias-state-warn-primary)}
.tn-callout-failure,.tn-callout-danger,.tn-callout-bug{--tn-callout-color:var(--dsw-alias-state-error-primary)}
.tn-callout-question{--tn-callout-color:var(--dsw-alias-brand-primary)}
.tn-callout-quote{--tn-callout-color:var(--dsw-alias-label-tertiary)}
.tn-table-wrap{max-width:100%;overflow-x:auto;margin:16px 0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.tn-rich-body table{border-collapse:collapse;min-width:100%;font-size:13.5px;line-height:1.65}
.tn-rich-body th,.tn-rich-body td{padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);text-align:left;vertical-align:top}
.tn-rich-body th{background:var(--dsw-alias-bg-layer-2);font-weight:650;white-space:nowrap}
.tn-rich-body tr:last-child td{border-bottom:0}
.tn-rich-body tbody tr:nth-child(even){background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 45%,transparent)}
.tn-codeblock{margin:16px 0;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:hidden;background:var(--dsw-alias-markdown-code-block,var(--dsw-alias-bg-layer-2))}
.tn-codeblock-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 10px 5px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-markdown-code-block-banner,var(--dsw-alias-bg-layer-2));font-size:11px;color:var(--dsw-alias-label-tertiary)}
.tn-codeblock-lang{font-family:"Cascadia Code","JetBrains Mono",Consolas,"Microsoft YaHei",monospace;letter-spacing:.02em}
.tn-copy-code{appearance:none;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:1.2;padding:3px 8px;cursor:pointer}
.tn-copy-code:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.tn-codeblock pre{margin:0;padding:12px 14px;overflow-x:auto;font-family:"Cascadia Code","JetBrains Mono",Consolas,"Microsoft YaHei",monospace;font-size:12.8px;line-height:1.7;tab-size:2;color:var(--shiki-foreground,var(--dsw-alias-label-primary));background:transparent}
.tn-codeblock pre code{font:inherit;background:transparent;border:0;padding:0;white-space:pre}
.tn-rich-body .hljs-comment,.tn-rich-body .hljs-quote{color:var(--shiki-token-comment,var(--dsw-alias-label-tertiary))}
.tn-rich-body .hljs-keyword,.tn-rich-body .hljs-selector-tag,.tn-rich-body .hljs-literal,.tn-rich-body .hljs-section,.tn-rich-body .hljs-doctag{color:var(--shiki-token-keyword,var(--dsw-alias-brand-primary))}
.tn-rich-body .hljs-string,.tn-rich-body .hljs-regexp,.tn-rich-body .hljs-addition,.tn-rich-body .hljs-attribute,.tn-rich-body .hljs-meta .hljs-string{color:var(--shiki-token-string,var(--dsw-alias-state-success-primary))}
.tn-rich-body .hljs-number,.tn-rich-body .hljs-symbol,.tn-rich-body .hljs-bullet,.tn-rich-body .hljs-built_in,.tn-rich-body .hljs-type,.tn-rich-body .hljs-variable.language_{color:var(--shiki-token-constant,var(--dsw-alias-state-business-primary))}
.tn-rich-body .hljs-title,.tn-rich-body .hljs-title.function_,.tn-rich-body .hljs-title.class_{color:var(--shiki-token-function,var(--dsw-alias-brand-primary))}
.tn-rich-body .hljs-attr,.tn-rich-body .hljs-property,.tn-rich-body .hljs-variable,.tn-rich-body .hljs-template-variable,.tn-rich-body .hljs-params{color:var(--shiki-token-parameter,var(--dsw-alias-label-primary))}
.tn-rich-body .hljs-meta{color:var(--shiki-token-punctuation,var(--dsw-alias-label-tertiary))}
.tn-rich-body .hljs-link{color:var(--shiki-token-link,var(--dsw-alias-link))}
.tn-rich-body .hljs-emphasis{font-style:italic}
.tn-rich-body .hljs-strong{font-weight:700}
.tn-rich-body img.tn-rich-img{display:block;max-width:100%;height:auto;margin:18px auto;border-radius:8px;background:var(--dsw-alias-bg-layer-2);cursor:zoom-in}
.tn-rich-body a img.tn-rich-img{cursor:pointer}
.tn-rich-body img.tn-rich-img:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}
.tn-rich-body .tn-heading-target{scroll-margin-top:16px;animation:tn-heading-flash 1.6s ease-out}
@keyframes tn-heading-flash{0%{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent);border-radius:4px}100%{background:transparent}}
.tn-rich-body hr{border:0;height:1px;background:var(--dsw-alias-border-l1);margin:28px 0}
.tn-rich-body .tn-wikilink{color:var(--dsw-alias-link);text-decoration:none;border-bottom:1px solid color-mix(in srgb,var(--dsw-alias-link) 38%,transparent);cursor:pointer}
.tn-rich-body .tn-wikilink:hover{text-decoration:none;border-bottom-style:dashed}
.tn-rich-body .tn-wikilink.is-missing{color:var(--dsw-alias-label-tertiary);border-bottom:1px dotted var(--dsw-alias-border-l3,var(--dsw-alias-border-l2));cursor:help}
.tn-rich-body .tn-image-missing{display:inline-block;padding:2px 7px;border:1px dashed var(--dsw-alias-border-l2);border-radius:6px;color:var(--dsw-alias-label-tertiary);font-size:12px;font-style:italic}
.tn-rich-fallback{margin:0;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);font-family:"Cascadia Code","JetBrains Mono",Consolas,monospace;font-size:12.5px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.tn-props{margin:2px 0 18px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:1.6}
.tn-props > summary{list-style:none;display:flex;align-items:center;gap:7px;padding:7px 12px;cursor:pointer;color:var(--dsw-alias-label-tertiary);user-select:none;min-width:0}
.tn-props > summary::-webkit-details-marker{display:none}
.tn-props > summary::before{content:"▸";font-size:10px;color:var(--dsw-alias-label-tertiary);transition:transform .12s;flex:0 0 auto}
.tn-props[open] > summary::before{transform:rotate(90deg)}
.tn-props-title{font-weight:600;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.tn-props-chips{display:flex;align-items:center;gap:5px;min-width:0;overflow:hidden;flex-wrap:wrap}
.tn-prop-chip{display:inline-flex;align-items:center;max-width:280px;padding:1px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tn-prop-chip b{font-weight:500;color:var(--dsw-alias-label-tertiary);margin-right:3px}
.tn-props-body{padding:8px 12px 10px;border-top:1px solid var(--dsw-alias-border-l1);display:grid;grid-template-columns:minmax(86px,max-content) 1fr;gap:6px 14px;align-items:start}
.tn-prop-key{padding-top:2px;color:var(--dsw-alias-label-tertiary);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tn-prop-values{display:flex;flex-wrap:wrap;gap:4px 6px;min-width:0}
.tn-prop-value{color:var(--dsw-alias-label-secondary);word-break:break-word}
.tn-prop-wikilink{appearance:none;border:0;padding:0;background:none;color:var(--dsw-alias-link);font:inherit;cursor:pointer;text-align:left}
.tn-prop-wikilink:hover{text-decoration:underline dotted;text-underline-offset:3px}
.tn-prop-link{color:var(--dsw-alias-link);text-decoration:none}
.tn-prop-link:hover{text-decoration:underline}
.tn-prop-missing{color:var(--dsw-alias-label-tertiary);border-bottom:1px dotted var(--dsw-alias-border-l3,var(--dsw-alias-border-l2))}
.tn-rich-empty{display:flex;flex-direction:column;align-items:flex-start;gap:10px;margin:16px 0;padding:20px 22px;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.tn-rich-empty-title{font-size:15px;font-weight:600}
.tn-rich-empty-hint{font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-tertiary)}
.tn-lightbox{position:absolute;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:32px;background:color-mix(in srgb,var(--dsw-alias-bg-base) 86%,black);backdrop-filter:blur(4px)}
.tn-lightbox-panel{position:relative;display:flex;align-items:center;justify-content:center;max-width:100%;max-height:100%}
.tn-lightbox-img{display:block;max-width:100%;max-height:calc(100vh - 140px);object-fit:contain;border-radius:8px;box-shadow:0 20px 70px rgba(0,0,0,.45);background:var(--dsw-alias-bg-layer-2)}
.tn-lightbox-close{position:absolute;top:-14px;right:-14px;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border:1px solid var(--dsw-alias-border-l2);border-radius:50%;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25)}
.tn-lightbox-close:hover{background:var(--dsw-alias-interactive-bg-hover)}
@media (max-width:820px){.tn-rich-doc{padding:8px 20px 0}.tn-rich-body{font-size:14.5px}.tn-rich-body h1{font-size:26px}.tn-rich-body h2{font-size:21px}}
@media (max-width:620px){.tn-rich-doc{padding:8px 16px 0}.tn-rich-scroll{padding-bottom:40px}.tn-rich-body{font-size:14.5px}.tn-rich-body h1{font-size:23px}.tn-rich-body h2{font-size:19px}.tn-rich-body h3{font-size:17px}.tn-props-body{grid-template-columns:1fr;gap:2px}.tn-prop-key{padding-top:6px}.tn-lightbox{padding:16px}.tn-lightbox-close{top:-12px;right:-6px}}
`

    function Icon({ children, size = 18 }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        focusable: false, style: { display: 'block', flex: '0 0 auto' },
      }, children)
    }

    function IconBook({ size = 18 }) {
      return h(Icon, { size }, h('path', { d: 'M12 6.6C10.4 5.4 8 5.1 4 5.6v13c4-.5 6.4-.2 8 1 1.6-1.2 4-1.5 8-1v-13c-4-.5-6.4-.2-8 1Z' }), h('path', { d: 'M12 6.6v13' }))
    }
    function IconSearch({ size = 15 }) { return h(Icon, { size }, h('circle', { cx: 11, cy: 11, r: 6.5 }), h('path', { d: 'm16 16 4.5 4.5' })) }
    function IconFilter({ size = 13 }) { return h(Icon, { size }, h('path', { d: 'M4 5h16l-6 7.2V19l-4-2v-4.8L4 5Z' })) }
    function IconChevronDown({ size = 13 }) { return h(Icon, { size }, h('path', { d: 'm6 9 6 6 6-6' })) }
    function IconPlus({ size = 15 }) { return h(Icon, { size }, h('path', { d: 'M12 5v14M5 12h14' })) }
    function IconRefresh({ size = 16 }) { return h(Icon, { size }, h('path', { d: 'M20 11a8 8 0 0 0-14.8-3M4 4v4h4M4 13a8 8 0 0 0 14.8 3M20 20v-4h-4' })) }
    function IconTrash({ size = 16 }) { return h(Icon, { size }, h('path', { d: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5' })) }
    function IconX({ size = 15 }) { return h(Icon, { size }, h('path', { d: 'm6 6 12 12M18 6 6 18' })) }
    function IconBack({ size = 17 }) { return h(Icon, { size }, h('path', { d: 'M19 12H5M12 19l-7-7 7-7' })) }
    function IconCheck({ size = 15 }) { return h(Icon, { size }, h('path', { d: 'm5 12.5 4.5 4.5L19 7.5' })) }
    function IconAlert({ size = 16 }) { return h(Icon, { size }, h('path', { d: 'M12 3 2.8 19.2a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5L12 3Z' }), h('path', { d: 'M12 9v4.8M12 17h.01' })) }
    function IconDoc({ size = 15 }) { return h(Icon, { size }, h('path', { d: 'M6 3.5h7.5L18 8v12.5H6zM13.5 3.5V8H18M9 12h6M9 15.5h6' })) }
    function IconSave({ size = 16 }) { return h(Icon, { size }, h('path', { d: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6' })) }
    function IconEye({ size = 14 }) { return h(Icon, { size }, h('path', { d: 'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z' }), h('circle', { cx: 12, cy: 12, r: 2.6 })) }
    function IconCode({ size = 14 }) { return h(Icon, { size }, h('path', { d: 'm8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 4l-3 16' })) }
    function IconFolder({ size = 17 }) { return h(Icon, { size }, h('path', { d: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z' })) }
    function IconDownload({ size = 17 }) { return h(Icon, { size }, h('path', { d: 'M12 4v11m0 0 4-4m-4 4-4-4M5 20h14' })) }

    function Spinner() { return h('span', { className: 'tn-spinner', 'aria-hidden': true }) }

    function basenameNoExt(p) {
      const base = String(p || '').split('/').pop() || ''
      return base.replace(/\.md$/i, '')
    }

    function clientTitle(content, fallback) {
      const lines = String(content || '').replace(/^\uFEFF/, '').split(/\r?\n/)
      let start = 0
      if (lines[0]?.trim() === '---') {
        for (let i = 1; i < lines.length; i++) {
          if (/^(---|\.\.\.)\s*$/.test(lines[i])) { start = i + 1; break }
        }
      }
      let fence = null
      for (let i = start; i < lines.length; i++) {
        const m = /^\s*(`{3,}|~{3,})/.exec(lines[i])
        if (m) {
          const marker = m[1]
          if (!fence) fence = { char: marker[0], length: marker.length }
          else if (fence.char === marker[0] && marker.length >= fence.length) fence = null
          continue
        }
        if (fence) continue
        const h1 = /^#\s+(.+?)(?:\s+#+)?\s*$/.exec(lines[i])
        if (h1 && h1[1].trim()) return h1[1].trim()
      }
      return fallback || 'Untitled'
    }

    function formatRelative(iso, t) {
      if (!iso) return t('never')
      const ts = Date.parse(iso)
      if (!Number.isFinite(ts)) return t('never')
      const diff = Math.max(0, Date.now() - ts)
      if (diff < 45000) return t('justNow')
      if (diff < 3600000) return t('minutesAgo', { count: Math.max(1, Math.floor(diff / 60000)) })
      if (diff < 86400000) return t('hoursAgo', { count: Math.max(1, Math.floor(diff / 3600000)) })
      if (diff < 7 * 86400000) return t('daysAgo', { count: Math.max(1, Math.floor(diff / 86400000)) })
      const d = new Date(ts)
      const pad = (n) => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    }

    function dateTimeTitle(iso) {
      if (!iso) return ''
      const d = new Date(iso)
      return Number.isNaN(d.getTime()) ? '' : d.toLocaleString()
    }

    function readStorage(key) {
      try { return window.localStorage.getItem(key) } catch { return null }
    }
    function writeStorage(key, value) {
      try { window.localStorage.setItem(key, value) } catch { /* storage may be unavailable */ }
    }
    function clearStorage(key) {
      try { window.localStorage.removeItem(key) } catch { /* storage may be unavailable */ }
    }

    function readDraftBackup() {
      const raw = readStorage(DRAFT_KEY)
      if (!raw) return null
      try {
        const value = JSON.parse(raw)
        if (value && typeof value.path === 'string' && typeof value.content === 'string' && typeof value.baseRevision === 'string' && value.baseRevision) return value
      } catch {
        // A malformed backup must never prevent the editor from opening.
      }
      return null
    }

    function writeDraftBackup(path, content, baseRevision) {
      if (!path) return
      writeStorage(DRAFT_KEY, JSON.stringify({ path, content, baseRevision, savedAt: new Date().toISOString() }))
    }

    function clearDraftBackup(path = '') {
      if (!path) { clearStorage(DRAFT_KEY); return }
      const backup = readDraftBackup()
      if (!backup || backup.path === path) clearStorage(DRAFT_KEY)
    }

    async function apiRequest(path, { method = 'GET', body = undefined } = {}) {
      const headers = { accept: 'application/json', [API_HEADER]: '1' }
      const init = { method, headers, credentials: 'same-origin' }
      if (body !== undefined) {
        headers['content-type'] = 'application/json'
        init.body = JSON.stringify(body)
      }
      let response
      try {
        response = await fetch(API_PREFIX + path, init)
      } catch (error) {
        const wrapped = new Error(`连接 DSH 后端失败：${error?.message || error}`)
        wrapped.code = 'network_error'
        throw wrapped
      }
      let data = null
      try { data = await response.json() } catch { /* handled below */ }
      if (!response.ok || !data?.ok) {
        const failed = new Error(data?.error?.message || `HTTP ${response.status}`)
        failed.code = data?.error?.code || 'request_failed'
        failed.statusData = data?.status || null
        failed.details = data?.error?.details
        throw failed
      }
      return data
    }

    function stateLabel(status, t) {
      if (!status) return t('stateInitializing')
      if (status.enabled === false && status.state !== 'synced' && status.state !== 'syncing') return t('stateDisabled')
      const keys = {
        initializing: 'stateInitializing', pending: 'statePending', syncing: 'stateSyncing', synced: 'stateSynced',
        error: 'stateError', conflict: 'stateConflict', no_remote: 'stateNoRemote', no_repo: 'stateNoRepo',
      }
      return t(keys[status.state] || 'statusUnknown')
    }

    function statusTooltip(status, t) {
      if (!status) return ''
      const lines = [t('lastSyncLine', { time: formatRelative(status.lastSyncAt, t) })]
      if (status.enabled === false) lines.push(t('stateDisabled'))
      if (status.pendingFiles > 0) lines.push(t('pendingLine', { count: status.pendingFiles }))
      if (status.ahead > 0) lines.push(t('aheadLine', { count: status.ahead }))
      if (status.behind > 0) lines.push(t('behindLine', { count: status.behind }))
      if (status.remote?.display) lines.push(t('remoteLine', { remote: status.remote.display }))
      if (status.lastError?.message) lines.push(status.lastError.message)
      if (status.conflict?.message) lines.push(status.conflict.message)
      return lines.join('\n')
    }

    function syncProblemText(status, statusError, t) {
      if (!status) return statusError || null
      if (status.state === 'conflict') return status.conflict?.message || t('conflictGeneric')
      if (status.state === 'error') {
        const error = status.lastError
        const hintKeys = {
          committing: 'syncHintCommitting', fetching: 'syncHintFetching', pulling: 'syncHintPulling',
          merging: 'syncHintMerging', pushing: 'syncHintPushing', finishing: 'syncHintFinishing',
        }
        if (error?.stage && hintKeys[error.stage]) return t(hintKeys[error.stage], { message: error.message || statusError || '' })
        return error?.message || statusError || t('syncFailedGeneric')
      }
      if (status.state === 'no_remote' || status.state === 'no_repo') return status.lastError?.message || statusError || t('syncFailedGeneric')
      if (statusError) return t('syncErrorRetry', { message: statusError })
      return null
    }

    function noteSort(a, b) {
      if (a.modifiedAt !== b.modifiedAt) return String(b.modifiedAt).localeCompare(String(a.modifiedAt))
      return String(a.title).localeCompare(String(b.title), 'zh-Hans-CN', { sensitivity: 'base' })
    }

    // A type filter is `null` for all notes, `''` for notes without a type,
    // and any other string for an exact frontmatter `type` match.
    function typeFilterKey(filter) {
      if (filter === null) return 'all'
      if (filter === '') return 'untyped'
      return 'type:' + filter
    }

    function typeFilterOptions(facets, selected, total, t) {
      const options = [{ filter: null, label: `${t('allTypes')} (${total})` }]
      for (const facet of Array.isArray(facets) ? facets : []) {
        const filter = facet.type === null ? '' : facet.type
        const label = filter === '' ? t('untypedType') : filter
        options.push({ filter, label: `${label} (${facet.count})` })
      }
      // Keep a selected type visible even if the last note of that type was
      // renamed or deleted, instead of letting the native select go blank.
      if (selected !== null && !options.some((option) => option.filter === selected)) {
        const label = selected === '' ? t('untypedType') : selected
        options.push({ filter: selected, label: `${label} (0)` })
      }
      return options
    }

    function TypeFilterControl({ t, typeFilter, typeFacets, total, onChange }) {
      const [open, setOpen] = useState(false)
      const [activeIndex, setActiveIndex] = useState(0)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const options = typeFilterOptions(typeFacets, typeFilter, total, t)
      const selectedIndex = Math.max(0, options.findIndex((option) => option.filter === typeFilter))
      const current = options[selectedIndex] || options[0]
      const activeIndexSafe = Math.min(Math.max(activeIndex, 0), Math.max(options.length - 1, 0))
      const activeOption = open ? options[activeIndexSafe] : null
      const optionId = (index) => `tn-type-option-${index}`
      const optionKeys = options.map((option) => typeFilterKey(option.filter)).join('\u0000')
      const optionKeysRef = useRef('')

      const openMenu = useCallback((index) => {
        setActiveIndex(index)
        setOpen(true)
      }, [])

      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        return () => document.removeEventListener('pointerdown', onPointerDown, true)
      }, [open])

      useEffect(() => {
        if (open && activeIndex > options.length - 1) setActiveIndex(Math.max(0, options.length - 1))
      }, [open, activeIndex, options.length])

      useEffect(() => {
        if (!open) { optionKeysRef.current = optionKeys; return }
        // A background refresh can reorder types (counts changed). Do not let
        // the highlight silently land on a different type at the same index.
        if (optionKeysRef.current !== optionKeys) setActiveIndex(selectedIndex)
        optionKeysRef.current = optionKeys
      }, [open, optionKeys, selectedIndex])

      useEffect(() => {
        if (!open) return
        const active = document.getElementById(optionId(activeIndexSafe))
        if (active && typeof active.scrollIntoView === 'function') {
          try { active.scrollIntoView({ block: 'nearest' }) } catch { /* scrolling is best-effort */ }
        }
      }, [open, activeIndexSafe])

      const onTriggerKeyDown = (event) => {
        const key = event.key
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault()
          if (!open) { openMenu(selectedIndex); return }
          if (options.length === 0) return
          const delta = key === 'ArrowDown' ? 1 : -1
          setActiveIndex((activeIndexSafe + delta + options.length) % options.length)
          return
        }
        if (key === 'Home' || key === 'End') {
          if (!open) return
          event.preventDefault()
          setActiveIndex(key === 'Home' ? 0 : Math.max(0, options.length - 1))
          return
        }
        if (key === 'Enter' || key === ' ') {
          event.preventDefault()
          if (!open) { openMenu(selectedIndex); return }
          const option = options[activeIndexSafe]
          if (option) { onChange(option.filter); setOpen(false) }
          return
        }
        if (key === 'Escape' && open) { event.preventDefault(); setOpen(false); return }
        if (key === 'Tab' && open) setOpen(false)
      }

      const selectOption = (option) => {
        onChange(option.filter)
        setOpen(false)
        try { triggerRef.current?.focus() } catch { /* focus is best-effort */ }
      }

      return h('div', {
        ref: rootRef, className: 'tn-type-filter',
        onBlur: (event) => { if (open && !event.currentTarget.contains(event.relatedTarget)) setOpen(false) },
      },
        h('label', { id: 'tn-type-filter-label', className: 'tn-type-filter-label', htmlFor: 'tn-type-filter' },
          h(IconFilter, { size: 13 }), h('span', null, t('typeFilterLabel'))),
        h('div', { className: 'tn-type-select-wrap' },
          h('button', {
            ref: triggerRef, id: 'tn-type-filter', type: 'button', role: 'combobox', className: 'tn-type-trigger',
            'aria-labelledby': 'tn-type-filter-label tn-type-filter-value', 'aria-haspopup': 'listbox',
            'aria-expanded': open ? 'true' : 'false', 'aria-controls': open ? 'tn-type-listbox' : undefined,
            'aria-activedescendant': activeOption ? optionId(activeIndexSafe) : undefined,
            'data-active': typeFilter !== null ? 'true' : 'false',
            title: current?.label || '',
            onClick: () => { if (open) setOpen(false); else openMenu(selectedIndex) },
            onKeyDown: onTriggerKeyDown,
          },
            h('span', { id: 'tn-type-filter-value', className: 'tn-type-trigger-label' }, current?.label || ''),
            h('span', { className: 'tn-type-chevron', 'aria-hidden': true }, h(IconChevronDown, { size: 13 }))),
          open ? h('div', {
            id: 'tn-type-listbox', className: 'tn-type-menu', role: 'listbox', 'aria-labelledby': 'tn-type-filter-label',
          }, options.map((option, index) => h('button', {
            key: typeFilterKey(option.filter), id: optionId(index), type: 'button', role: 'option',
            className: 'tn-type-option' + (index === activeIndexSafe ? ' is-active' : ''),
            'aria-selected': option.filter === typeFilter ? 'true' : 'false', tabIndex: -1,
            title: option.label,
            onMouseEnter: () => setActiveIndex(index),
            onMouseDown: (event) => { event.preventDefault() },
            onClick: () => selectOption(option),
          },
          h('span', { className: 'tn-type-option-label' }, option.label),
          h('span', { className: 'tn-type-option-check', 'aria-hidden': true }, h(IconCheck, { size: 13 }))))) : null))
    }

    function NoteListItem({ item, active, t, onOpen, nowTick, localeKey }) {
      return h('button', {
        type: 'button', 'aria-current': active ? 'true' : undefined,
        className: 'tn-note-item' + (active ? ' is-active' : ''),
        title: item.path, onClick: () => onOpen(item.path),
      },
      h('span', { className: 'tn-note-title' }, item.title || t('untitled')),
      item.excerpt ? h('span', { className: 'tn-note-excerpt' }, item.excerpt) : null,
      h('span', { className: 'tn-note-meta' },
        item.type ? h('span', { className: 'tn-badge', title: item.type }, item.type) : null,
        h('span', { title: dateTimeTitle(item.modifiedAt) }, formatRelative(item.modifiedAt, t)),
      ))
    }

    const NoteListItemMemo = React.memo(NoteListItem)

    const SidebarView = React.memo(function SidebarView(props) {
      const {
        t, notes, query, typeFilter, typeFacets, hasFilters, selectedPath, summary, listBusy, listError,
        onQueryChange, onTypeChange, onClearFilters, onSelect, onNew, onRetry, nowTick, localeKey,
      } = props
      const searchRef = useRef(null)
      return h(React.Fragment, null,
        h('aside', { className: 'tn-sidebar' },
          h('div', { className: 'tn-sidebar-top' },
            h('div', { className: 'tn-search' },
              h(IconSearch, { size: 15 }),
              h('input', {
                ref: searchRef, type: 'text', value: query, 'aria-label': t('searchLabel'),
                placeholder: t('searchPlaceholder'), onChange: (e) => onQueryChange(e.target.value),
              }),
              query ? h('button', {
                type: 'button', className: 'tn-search-clear', 'aria-label': t('clearSearch'), title: t('clearSearch'),
                onClick: () => { onQueryChange(''); try { searchRef.current?.focus() } catch { /* ignore */ } },
              }, h(IconX, { size: 13 })) : null),
            h(TypeFilterControl, { t, typeFilter, typeFacets, total: summary.total, onChange: onTypeChange }),
            h('button', { type: 'button', className: 'tn-btn tn-btn-primary tn-new-btn', onClick: onNew },
              h(IconPlus, { size: 15 }), h('span', null, t('newNote'))),
          ),
          h('div', { className: 'tn-list-head' },
            h('span', { title: t('listLabel'), role: 'status', 'aria-live': 'polite' },
              (hasFilters ? t('matchedCount', { matched: summary.matched, total: summary.total }) : t('notesCount', { count: summary.total }))),
            listBusy ? h(Spinner) : null,
          ),
          listError
            ? h('div', { className: 'tn-list-empty' },
              h('div', { className: 'tn-list-empty-title' }, t('loadFailed', { message: listError })),
              h('button', { type: 'button', className: 'tn-btn', onClick: onRetry }, t('retry')))
            : notes.length === 0
              ? (listBusy
                ? h('div', { className: 'tn-list-empty' }, h(Spinner), h('span', null, t('listLoading')))
                : summary.total > 0 && hasFilters
                  ? h('div', { className: 'tn-list-empty' },
                    h('div', { className: 'tn-list-empty-title' }, t('noMatchesTitle')),
                    h('div', { className: 'tn-list-empty-hint' }, t('noMatchesHint')),
                    h('button', { type: 'button', className: 'tn-btn', onClick: onClearFilters }, t('clearFilters')))
                  : h('div', { className: 'tn-list-empty' },
                    h('div', { className: 'tn-list-empty-title' }, t('noNotesTitle')),
                    h('div', { className: 'tn-list-empty-hint' }, t('noNotesHint'))))
              : h('div', { className: 'tn-note-list' },
                notes.map((item) => h(NoteListItemMemo, {
                  key: item.path, item, active: item.path === selectedPath, t, onOpen: onSelect, nowTick, localeKey,
                }))),
        ),
      )
    })

    const FOCUSABLE_SELECTOR = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

    function useDialogFocusTrap(ref, returnFocusRef) {
      useEffect(() => {
        const doc = typeof document !== 'undefined' ? document : null
        const node = ref?.current
        if (!doc || !node || typeof node.querySelectorAll !== 'function') return undefined
        // The dialog's autoFocus runs during commit, before this passive
        // effect. Use the trigger captured before opening, not activeElement
        // (which by now already points inside the dialog).
        const previous = returnFocusRef?.current || doc.activeElement || null
        const focusable = () => Array.from(node.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => !el.hasAttribute('disabled'))
        const first = focusable()[0]
        if (first && typeof first.focus === 'function') first.focus()
        const onKeyDown = (event) => {
          if (event.key !== 'Tab') return
          const items = focusable()
          if (items.length === 0) { event.preventDefault(); return }
          const index = items.indexOf(doc.activeElement)
          if (index === -1) {
            event.preventDefault()
            if (typeof items[event.shiftKey ? items.length - 1 : 0].focus === 'function') items[event.shiftKey ? items.length - 1 : 0].focus()
            return
          }
          if (event.shiftKey) {
            if (index === 0) { event.preventDefault(); items[items.length - 1].focus() }
          } else if (index === items.length - 1) {
            event.preventDefault()
            items[0].focus()
          }
        }
        doc.addEventListener('keydown', onKeyDown, true)
        return () => {
          doc.removeEventListener('keydown', onKeyDown, true)
          if (previous && typeof previous.focus === 'function' && previous.isConnected !== false) previous.focus()
        }
      }, [])
    }

    function NewNoteDialog({ t, title, setTitle, error, busy, onClose, onSubmit, returnFocusRef }) {
      const formRef = useRef(null)
      useDialogFocusTrap(formRef, returnFocusRef)
      return h('div', {
        className: 'tn-modal-backdrop',
        onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onClose() },
      },
      h('form', {
        ref: formRef, className: 'tn-modal', role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'tn-new-title',
        onSubmit: (e) => { e.preventDefault(); if (!busy) onSubmit() },
      },
      h('h3', { id: 'tn-new-title', className: 'tn-modal-title' }, t('newNoteTitle')),
      h('p', { className: 'tn-modal-desc' }, t('newNoteHint')),
      h('input', {
        className: 'tn-input', type: 'text', value: title, autoFocus: true,
        placeholder: t('newNotePlaceholder'), 'aria-label': t('newNoteTitle'),
        maxLength: 160, onChange: (e) => setTitle(e.target.value),
      }),
      error ? h('p', { className: 'tn-modal-error', role: 'alert' }, error) : null,
      h('div', { className: 'tn-modal-actions' },
        h('button', { type: 'button', className: 'tn-btn', onClick: onClose, disabled: busy }, t('cancel')),
        h('button', { type: 'submit', className: 'tn-btn tn-btn-primary', disabled: busy },
          busy ? h(Spinner) : null, busy ? t('creating') : t('createAction')),
      )))
    }

    function DeleteNoteDialog({ t, title, error, busy, onClose, onConfirm, returnFocusRef }) {
      const dialogRef = useRef(null)
      useDialogFocusTrap(dialogRef, returnFocusRef)
      return h('div', {
        className: 'tn-modal-backdrop',
        onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onClose() },
      },
      h('div', {
        ref: dialogRef, className: 'tn-modal', role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'tn-delete-title',
      },
      h('h3', { id: 'tn-delete-title', className: 'tn-modal-title' }, t('deleteConfirmTitle')),
      h('p', { className: 'tn-modal-desc' }, t('deleteConfirmBody', { title: title || t('untitled') })),
      error ? h('p', { className: 'tn-modal-error', role: 'alert' }, error) : null,
      h('div', { className: 'tn-modal-actions' },
        h('button', { type: 'button', className: 'tn-btn', onClick: onClose, disabled: busy, autoFocus: true }, t('cancel')),
        h('button', { type: 'button', className: 'tn-btn tn-btn-danger', onClick: onConfirm, disabled: busy },
          busy ? h(Spinner) : h(IconTrash, { size: 14 }), busy ? t('deleting') : t('deleteAction')),
      )))
    }

    async function copyTextToClipboard(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch { /* try the selection fallback below */ }
      try {
        if (typeof document === 'undefined') return false
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const copied = document.execCommand('copy')
        area.remove()
        return copied
      } catch {
        return false
      }
    }

    function plainPropertyText(value) {
      return String(value ?? '').replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target)
    }

    function PropertyValueView({ value, resolve, onOpen, t }) {
      const nodes = []
      const re = /\[\[([^\]]+)\]\]/g
      let last = 0
      let match
      let index = 0
      const pushText = (text) => {
        if (!text) return
        if (/^https?:\/\/\S+$/i.test(text)) {
          nodes.push(h('a', { key: 'a' + index++, className: 'tn-prop-link', href: text, target: '_blank', rel: 'noopener noreferrer' }, text))
        } else {
          nodes.push(h(React.Fragment, { key: 't' + index++ }, text))
        }
      }
      while ((match = re.exec(value))) {
        pushText(value.slice(last, match.index))
        const inner = match[1]
        const pipe = inner.indexOf('|')
        const target = (pipe === -1 ? inner : inner.slice(0, pipe)).split('#')[0].trim()
        const alias = (pipe === -1 ? inner : inner.slice(pipe + 1)).trim() || target
        const resolved = resolve ? resolve(target) : null
        if (resolved) {
          nodes.push(h('button', {
            key: 'w' + index++, type: 'button', className: 'tn-prop-wikilink',
            title: '打开笔记：' + (resolved.title || target),
            onClick: () => onOpen(resolved.path),
          }, alias))
        } else {
          nodes.push(h('span', { key: 'm' + index++, className: 'tn-prop-missing', title: t('missingNote', { target }) }, alias))
        }
        last = re.lastIndex
      }
      pushText(value.slice(last))
      return h(React.Fragment, null, nodes)
    }

    function NoteProperties({ entries, resolve, onOpen, t }) {
      const visible = entries.filter((entry) => !entry.key.startsWith('_'))
      if (visible.length === 0) return null
      const chips = visible.filter((entry) => entry.values.length === 1 && !/^https?:\/\//i.test(entry.values[0])).slice(0, 3)
      return h('details', { className: 'tn-props' },
        h('summary', null,
          h('span', { className: 'tn-props-title' }, t('properties')),
          chips.length ? h('span', { className: 'tn-props-chips' }, chips.map((entry) => {
            const text = plainPropertyText(entry.values[0])
            return h('span', { className: 'tn-prop-chip', key: entry.key, title: entry.key + ': ' + text }, h('b', null, entry.key), text.length > 34 ? text.slice(0, 32) + '…' : text)
          })) : null),
        h('div', { className: 'tn-props-body' }, visible.flatMap((entry) => [
          h('span', { className: 'tn-prop-key', key: entry.key + ':k', title: entry.key }, entry.key),
          h('span', { className: 'tn-prop-values', key: entry.key + ':v' },
            entry.values.map((value, i) => h('span', { className: 'tn-prop-value', key: i },
              h(PropertyValueView, { value, resolve, onOpen, t })))),
        ])))
    }

    function ImageLightbox({ src, alt, t, onClose, returnFocusRef }) {
      const panelRef = useRef(null)
      useDialogFocusTrap(panelRef, returnFocusRef)
      return h('div', {
        className: 'tn-lightbox',
        onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() },
      },
      h('div', {
        ref: panelRef, className: 'tn-lightbox-panel', role: 'dialog', 'aria-modal': true,
        'aria-label': alt || t('imagePreview'),
      },
      h('button', {
        type: 'button', className: 'tn-lightbox-close', onClick: onClose,
        'aria-label': t('closeImagePreview'), title: t('closeImagePreview'),
      }, h(IconX, { size: 18 })),
      h('img', { className: 'tn-lightbox-img', src, alt: alt || '' })))
    }

    // React 19 resets dangerouslySetInnerHTML on every parent render, even
    // when the string is unchanged. Memoizing this leaf keeps status polls
    // and autosave state updates from replacing the article DOM and dropping
    // focus from a task checkbox (or scroll position).
    const RichArticle = React.memo(function RichArticle({ html, onClick, onKeyDown }) {
      return h('article', {
        className: 'tn-rich-body', onClick, onKeyDown,
        dangerouslySetInnerHTML: { __html: html },
      })
    })

    function setupNoticeText(setup, t) {
      if (!setup) return null
      switch (setup.state) {
        case 'missing': return t('setupNoticeMissing', { path: setup.configuredPath })
        case 'not_directory': return t('setupNoticeNotDirectory', { path: setup.configuredPath })
        case 'not_git': return t('setupNoticeNotGit', { path: setup.configuredPath })
        case 'git_unavailable': return t('setupNoticeGitUnavailable')
        case 'unavailable': return t('setupNoticeUnavailable', { path: setup.configuredPath })
        default: return null
      }
    }

    function SetupChrome({ t, onBack, backDisabled = false, children }) {
      return h('div', { className: 'tn-root' },
        h('style', null, CSS),
        h('div', { className: 'tn-shell' },
          h('header', { className: 'tn-header' },
            h('div', { className: 'tn-header-left' },
              h('button', {
                type: 'button', className: 'tn-icon-btn', title: t('back'), 'aria-label': t('back'),
                disabled: backDisabled, onClick: onBack,
              }, h(IconBack, { size: 17 })),
              h('div', { className: 'tn-brand' },
                h('div', { className: 'tn-brand-mark' }, h(IconBook, { size: 20 })),
                h('div', { className: 'tn-brand-text' },
                  h('h1', { className: 'tn-title' }, t('title')))))),
          children))
    }

    function SetupView({ t, setup, onBack, onConnected, onProbeReady, pickDirectory }) {
      const [localPath, setLocalPath] = useState('')
      const [githubUrl, setGithubUrl] = useState('')
      const [cloneParent, setCloneParent] = useState('')
      const [busy, setBusy] = useState('')
      const [localError, setLocalError] = useState(null)
      const [cloneError, setCloneError] = useState(null)
      // Set only after a save request that may have reached the Host. While
      // pending, the forms stay hidden so nobody repeats a clone that already
      // succeeded; the single action below only re-reads setup state.
      const [pending, setPending] = useState(null)
      const localInputRef = useRef(null)
      const githubInputRef = useRef(null)
      const parentInputRef = useRef(null)
      const locked = Boolean(busy)
      const notice = setupNoticeText(setup, t)
      const effectiveParent = cloneParent.trim() || setup.defaultCloneParent || ''
      const errorText = (error) => (error?.message ? String(error.message) : t('setupErrorGeneric'))

      const connectLocal = async (selectedPath) => {
        setLocalError(null)
        setCloneError(null)
        setPending(null)
        setBusy('local')
        let data
        try {
          data = await apiRequest('/setup/local', { method: 'POST', body: { path: selectedPath } })
        } catch (error) {
          if (error?.code === 'network_error') {
            // Saving restarts the plugin. A dropped response does not prove
            // failure, so ask the new instance; never resubmit automatically.
            setBusy('opening-local')
            try { await onConnected(); return } catch {
              setPending({ source: 'local', uncertain: true })
              setBusy('')
              return
            }
          }
          // Even an HTTP failure can race a successful restart. One read-only
          // probe decides whether the vault already became ready.
          if (typeof onProbeReady === 'function' && await onProbeReady()) return
          setLocalError(errorText(error))
          setBusy('')
          return
        }
        setBusy('opening-local')
        try {
          await onConnected(data)
          return
        } catch {
          // The POST returned success, so the path was accepted. If the new
          // Host is slow, keep that fact visible and offer only a re-check.
          setPending({ source: 'local', uncertain: false })
          setBusy('')
        }
      }

      const chooseLocal = async () => {
        if (busy) return
        setLocalError(null)
        setCloneError(null)
        if (typeof pickDirectory !== 'function') {
          setLocalError(t('setupPickerUnavailable'))
          try { localInputRef.current?.focus() } catch { /* focus is best-effort */ }
          return
        }
        setBusy('picking-local')
        let picked
        try {
          picked = await pickDirectory()
        } catch {
          setLocalError(t('setupPickerUnavailable'))
          setBusy('')
          // The input was disabled while the picker was pending. Focus it
          // after React has committed busy='' and re-enabled it.
          setTimeout(() => { try { localInputRef.current?.focus() } catch { /* focus is best-effort */ } }, 0)
          return
        }
        if (typeof picked !== 'string' || !picked.trim()) {
          setBusy('')
          return
        }
        await connectLocal(picked)
      }

      const submitLocal = (event) => {
        event.preventDefault()
        if (busy) return
        const value = localPath.trim()
        if (!value) {
          setLocalError(t('setupManualRequired'))
          try { localInputRef.current?.focus() } catch { /* focus is best-effort */ }
          return
        }
        void connectLocal(value)
      }

      const chooseCloneParent = async () => {
        if (busy) return
        setCloneError(null)
        if (typeof pickDirectory !== 'function') {
          setCloneError(t('setupParentPickerUnavailable'))
          try { parentInputRef.current?.focus() } catch { /* focus is best-effort */ }
          return
        }
        setBusy('parent')
        let picked
        try {
          picked = await pickDirectory()
        } catch {
          setCloneError(t('setupParentPickerUnavailable'))
          setBusy('')
          setTimeout(() => { try { parentInputRef.current?.focus() } catch { /* focus is best-effort */ } }, 0)
          return
        }
        if (typeof picked === 'string' && picked.trim()) setCloneParent(picked.trim())
        setBusy('')
      }

      const submitClone = async (event) => {
        event.preventDefault()
        if (busy) return
        const value = githubUrl.trim()
        if (!value) {
          setCloneError(t('setupGithubRequired'))
          try { githubInputRef.current?.focus() } catch { /* focus is best-effort */ }
          return
        }
        setLocalError(null)
        setCloneError(null)
        setPending(null)
        setBusy('clone')
        const body = { url: value }
        const parent = cloneParent.trim()
        if (parent) body.parentDir = parent
        let data
        try {
          data = await apiRequest('/setup/clone', { method: 'POST', body })
        } catch (error) {
          if (error?.code === 'network_error') {
            // The repository may already be cloned and saved even though the
            // restart interrupted this response. Confirm, never auto-retry.
            setBusy('opening-clone')
            try { await onConnected(); return } catch {
              setPending({ source: 'clone', uncertain: true })
              setBusy('')
              return
            }
          }
          if (typeof onProbeReady === 'function' && await onProbeReady()) return
          setCloneError(errorText(error))
          setBusy('')
          return
        }
        setBusy('opening-clone')
        try {
          await onConnected(data)
          return
        } catch {
          setPending({ source: 'clone', uncertain: false })
          setBusy('')
        }
      }

      const recheckPending = async () => {
        if (busy) return
        setBusy('recheck')
        try {
          await onConnected()
        } catch {
          setBusy('')
        }
      }

      let localLabel = t('setupChooseFolder')
      if (busy === 'local') localLabel = t('setupCheckingFolder')
      else if (busy === 'opening-local') localLabel = t('setupOpeningVault')
      let cloneLabel = t('setupCloneAction')
      if (busy === 'clone') cloneLabel = t('setupCloning')
      else if (busy === 'opening-clone') cloneLabel = t('setupOpeningVault')
      const localBusy = busy === 'picking-local' || busy === 'local' || busy === 'opening-local'
      const cloneBusy = busy === 'clone' || busy === 'opening-clone'
      const recheckBusy = busy === 'recheck'

      return h(SetupChrome, { t, onBack, backDisabled: locked },
        h('main', { className: 'tn-setup', 'aria-busy': locked ? 'true' : undefined },
          h('div', { className: 'tn-setup-inner' },
            h('div', { className: 'tn-setup-hero' },
              h('div', { className: 'tn-setup-badge' }, h(IconBook, { size: 28 })),
              h('h2', { id: 'tn-setup-title', className: 'tn-setup-title' }, t('setupTitle')),
              h('p', { className: 'tn-setup-intro' }, t('setupIntro'))),
            notice ? h('div', { className: 'tn-setup-notice', role: 'status' },
              h('span', { className: 'tn-setup-notice-icon' }, h(IconAlert, { size: 16 })),
              h('span', null, notice)) : null,
            pending
              ? h('div', { className: 'tn-setup-pending', role: 'status', 'aria-live': 'polite' },
                h('div', { className: 'tn-setup-pending-icon' }, recheckBusy ? h(Spinner) : h(IconAlert, { size: 22 })),
                h('h3', { className: 'tn-setup-pending-title' },
                  t(pending.uncertain ? 'setupPendingUncertainTitle' : 'setupPendingTitle')),
                h('p', { className: 'tn-setup-pending-desc' },
                  t(pending.uncertain ? 'setupPendingUncertainBody' : 'setupPendingBody')),
                h('div', { className: 'tn-setup-pending-actions' },
                  h('button', {
                    type: 'button', className: 'tn-btn tn-btn-primary', disabled: locked,
                    onClick: () => { void recheckPending() },
                  }, recheckBusy ? h(Spinner) : h(IconRefresh, { size: 15 }),
                    h('span', null, recheckBusy ? t('setupRechecking') : t('setupRecheck'))),
                  h('button', { type: 'button', className: 'tn-btn', disabled: locked, onClick: onBack }, t('back'))))
              : h(React.Fragment, null,
                h('div', { className: 'tn-setup-grid' },
                  h('section', { className: 'tn-setup-card', 'aria-labelledby': 'tn-setup-local-title' },
                    h('div', { className: 'tn-setup-card-icon' }, h(IconFolder, { size: 19 })),
                    h('h3', { id: 'tn-setup-local-title', className: 'tn-setup-card-title' }, t('setupLocalTitle')),
                    h('p', { className: 'tn-setup-card-desc' }, t('setupLocalDesc')),
                    h('button', {
                      type: 'button', className: 'tn-btn tn-btn-primary tn-setup-primary',
                      disabled: locked, onClick: () => { void chooseLocal() },
                    }, localBusy ? h(Spinner) : h(IconFolder, { size: 16 }), h('span', null, localLabel)),
                    localError ? h('p', { className: 'tn-setup-error', role: 'alert' },
                      h('span', { className: 'tn-setup-error-icon' }, h(IconAlert, { size: 14 })),
                      h('span', null, localError)) : null,
                    h('label', { className: 'tn-setup-label', htmlFor: 'tn-setup-local-path' }, t('setupOr')),
                    h('form', { className: 'tn-setup-path', onSubmit: submitLocal, noValidate: true },
                      h('input', {
                        ref: localInputRef, id: 'tn-setup-local-path', className: 'tn-input', type: 'text',
                        value: localPath, placeholder: t('setupManualPlaceholder'), disabled: locked,
                        autoComplete: 'off', spellCheck: false,
                        onChange: (event) => { setLocalPath(event.target.value); if (localError) setLocalError(null) },
                      }),
                      h('button', { type: 'submit', className: 'tn-btn', disabled: locked }, t('setupUsePath')))),
                  h('section', { className: 'tn-setup-card', 'aria-labelledby': 'tn-setup-github-title' },
                    h('div', { className: 'tn-setup-card-icon' }, h(IconDownload, { size: 19 })),
                    h('h3', { id: 'tn-setup-github-title', className: 'tn-setup-card-title' }, t('setupGithubTitle')),
                    h('p', { className: 'tn-setup-card-desc' }, t('setupGithubDesc')),
                    h('form', { className: 'tn-setup-form', onSubmit: submitClone, noValidate: true },
                      h('label', { className: 'tn-setup-label', htmlFor: 'tn-setup-github-url' }, t('setupGithubLabel')),
                      h('input', {
                        ref: githubInputRef, id: 'tn-setup-github-url', className: 'tn-input', type: 'url',
                        value: githubUrl, placeholder: t('setupGithubPlaceholder'), disabled: locked,
                        autoComplete: 'off', spellCheck: false,
                        onChange: (event) => { setGithubUrl(event.target.value); if (cloneError) setCloneError(null) },
                      }),
                      h('div', { className: 'tn-setup-field' },
                        h('label', { className: 'tn-setup-label', htmlFor: 'tn-setup-clone-parent' }, t('setupCloneLocation')),
                        h('div', { className: 'tn-setup-path' },
                          h('input', {
                            ref: parentInputRef, id: 'tn-setup-clone-parent', className: 'tn-input', type: 'text',
                            value: cloneParent, placeholder: setup.defaultCloneParent || '', disabled: locked,
                            autoComplete: 'off', spellCheck: false,
                            onChange: (event) => { setCloneParent(event.target.value); if (cloneError) setCloneError(null) },
                          }),
                          h('button', {
                            type: 'button', className: 'tn-btn', disabled: locked,
                            onClick: () => { void chooseCloneParent() },
                          }, busy === 'parent' ? h(Spinner) : h(IconFolder, { size: 15 }),
                            h('span', null, t('setupChangeLocation')))),
                        h('span', { className: 'tn-setup-hint', title: effectiveParent },
                          t('setupCloneParent', { path: effectiveParent }))),
                      cloneError ? h('p', { className: 'tn-setup-error', role: 'alert' },
                        h('span', { className: 'tn-setup-error-icon' }, h(IconAlert, { size: 14 })),
                        h('span', null, cloneError)) : null,
                      h('button', { type: 'submit', className: 'tn-btn tn-btn-primary tn-setup-primary', disabled: locked },
                        cloneBusy ? h(Spinner) : h(IconDownload, { size: 16 }), h('span', null, cloneLabel)))))),
                h('aside', { className: 'tn-setup-warning', role: 'note', 'aria-label': t('setupSafetyTitle') },
                  h('span', { className: 'tn-setup-warning-icon' }, h(IconAlert, { size: 17 })),
                  h('div', null,
                    h('strong', { className: 'tn-setup-warning-title' }, t('setupSafetyTitle')),
                    h('span', null, t('setupSafety')))))))
    }

    function NotesWorkspace({ t, layout }) {
      const [notes, setNotes] = useState([])
      const [noteIndex, setNoteIndex] = useState([])
      const [summary, setSummary] = useState({ total: 0, matched: 0, skipped: 0 })
      const [vaultInfo, setVaultInfo] = useState({ name: '', path: '' })
      const [query, setQuery] = useState('')
      const [typeFilter, setTypeFilter] = useState(null)
      const [typeFacets, setTypeFacets] = useState([])
      const [listBusy, setListBusy] = useState(true)
      const [listError, setListError] = useState(null)
      const [status, setStatus] = useState(null)
      const [statusError, setStatusError] = useState(null)
      const [syncBusy, setSyncBusy] = useState(false)
      const [showSyncInfo, setShowSyncInfo] = useState(false)
      const [nowTick, setNowTick] = useState(0)
      const [leaving, setLeaving] = useState(false)

      const [selectedPath, setSelectedPath] = useState('')
      const [draft, setDraft] = useState('')
      const [modifiedAt, setModifiedAt] = useState(null)
      const [dirty, setDirty] = useState(false)
      const [saveState, setSaveState] = useState('saved')
      const [saveError, setSaveError] = useState(null)
      const [editorLoading, setEditorLoading] = useState(false)
      const [loadError, setLoadError] = useState(null)

      const [newOpen, setNewOpen] = useState(false)
      const [newTitle, setNewTitle] = useState('')
      const [newBusy, setNewBusy] = useState(false)
      const [newError, setNewError] = useState(null)
      const [deleteTarget, setDeleteTarget] = useState(null)
      const [deleteBusy, setDeleteBusy] = useState(false)
      const [deleteError, setDeleteError] = useState(null)
      const [viewMode, setViewModeState] = useState(() => readStorage(VIEW_MODE_KEY) === 'source' ? 'source' : 'rich')
      const [lightbox, setLightbox] = useState(null)

      const selectedPathRef = useRef('')
      const draftRef = useRef('')
      const revRef = useRef('')
      const dirtyRef = useRef(false)
      const savingRef = useRef(null)
      const saveNowRef = useRef(null)
      const queryRef = useRef('')
      const typeFilterRef = useRef(null)
      const listSeqRef = useRef(0)
      const openSeqRef = useRef(0)
      const syncBusyRef = useRef(false)
      const conflictRef = useRef(false)
      const loadingRef = useRef(false)
      const leavingRef = useRef(false)
      const pendingTargetRef = useRef('')
      const dialogReturnFocusRef = useRef(null)
      const viewModeRef = useRef(viewMode)
      viewModeRef.current = viewMode
      const richScrollRef = useRef(null)
      const sourceRef = useRef(null)
      const scrollRestoreRef = useRef(null)
      const sourceSelectionRef = useRef(null)
      const pendingHeadingRef = useRef(null)
      const pendingTaskFocusRef = useRef(null)
      const focusModeRef = useRef(false)
      const lightboxReturnFocusRef = useRef(null)

      const refreshList = useCallback(async (q, { silent = false } = {}) => {
        const seq = ++listSeqRef.current
        if (!silent) setListBusy(true)
        try {
          const params = new URLSearchParams({ query: q || '', limit: '500' })
          const activeType = typeFilterRef.current
          if (activeType !== null) params.set('type', activeType)
          const data = await apiRequest(`/notes?${params.toString()}`)
          if (seq !== listSeqRef.current) return
          setNotes(data.notes || [])
          setNoteIndex(Array.isArray(data.noteIndex) ? data.noteIndex : (data.notes || []))
          setSummary({ total: data.total || 0, matched: data.matched || 0, skipped: data.skipped || 0 })
          setTypeFacets(Array.isArray(data.types) ? data.types : [])
          if (data.vault) setVaultInfo(data.vault)
          setListError(null)
        } catch (error) {
          if (seq === listSeqRef.current) setListError(error?.message || String(error))
        } finally {
          if (seq === listSeqRef.current) setListBusy(false)
        }
      }, [])

      const loadStatus = useCallback(async () => {
        try {
          const data = await apiRequest('/status')
          setStatus(data.status || null)
          setStatusError(null)
          return data.status || null
        } catch (error) {
          setStatusError(error?.message || String(error))
          return null
        }
      }, [])

      useEffect(() => {
        const timer = setTimeout(() => {
          queryRef.current = query
          void refreshList(query)
        }, query ? 220 : 0)
        return () => clearTimeout(timer)
      }, [query, typeFilter, refreshList])

      useEffect(() => {
        let stopped = false
        const poll = async () => {
          if (stopped || document.hidden) return
          try {
            const data = await apiRequest('/status')
            if (!stopped) { setStatus(data.status || null); setStatusError(null) }
          } catch (error) {
            if (!stopped) setStatusError(error?.message || String(error))
          }
        }
        void poll()
        const timer = setInterval(poll, 2000)
        const onFocus = () => { void poll() }
        window.addEventListener('focus', onFocus)
        const onVisibility = () => { if (!document.hidden) void poll() }
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          stopped = true
          clearInterval(timer)
          window.removeEventListener('focus', onFocus)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [])

      useEffect(() => {
        const timer = setInterval(() => setNowTick((value) => value + 1), 30000)
        return () => clearInterval(timer)
      }, [])

      // The sync-details strip is a transient hint, not a persistent banner.
      // It dismisses itself five seconds after opening; toggling it closed or
      // unmounting clears the pending timer through this effect's cleanup.
      useEffect(() => {
        if (!showSyncInfo) return undefined
        const timer = setTimeout(() => setShowSyncInfo(false), SYNC_INFO_AUTO_HIDE_MS)
        return () => clearTimeout(timer)
      }, [showSyncInfo])

      const saveNow = useCallback(async () => {
        if (!selectedPathRef.current || !dirtyRef.current) return true
        if (conflictRef.current) return false
        if (savingRef.current) {
          while (savingRef.current) {
            try { await savingRef.current } catch { /* handled by the saving call */ }
            await new Promise((resolve) => setTimeout(resolve, 0))
          }
          if (!dirtyRef.current) return true
          return saveNowRef.current ? saveNowRef.current() : true
        }
        const path = selectedPathRef.current
        const content = draftRef.current
        const expectedRevision = revRef.current
        if (!expectedRevision) return false
        setSaveState('saving')
        setSaveError(null)
        const task = (async () => {
          try {
            const data = await apiRequest('/update', { method: 'POST', body: { path, content, expectedRevision } })
            if (selectedPathRef.current !== path) return true
            revRef.current = data.note.revision
            if (draftRef.current === content) {
              dirtyRef.current = false
              setDirty(false)
              setSaveState('saved')
              clearDraftBackup(path)
            } else {
              setSaveState('unsaved')
              // The in-flight save advanced the server revision. Rebase the
              // still-dirty draft backup onto that revision so an unmount at
              // this interleaving can auto-save it on reopen without a false
              // conflict.
              writeDraftBackup(path, draftRef.current, revRef.current)
            }
            setSaveError(null)
            setModifiedAt(data.note.modifiedAt)
            setNotes((prev) => {
              const summaryNote = { ...data.note }
              delete summaryNote.content
              return prev.map((item) => item.path === path ? summaryNote : item).sort(noteSort)
            })
            if (data.status) setStatus(data.status)
            void refreshList(queryRef.current, { silent: true })
            return true
          } catch (error) {
            if (selectedPathRef.current !== path) return false
            if (error?.code === 'revision_conflict') {
              conflictRef.current = true
              setSaveState('conflict')
            } else {
              setSaveState('error')
            }
            setSaveError(error?.message || String(error))
            if (error?.statusData) setStatus(error.statusData)
            return false
          }
        })()
        savingRef.current = task
        try {
          return await task
        } finally {
          if (savingRef.current === task) savingRef.current = null
        }
      }, [refreshList])
      saveNowRef.current = saveNow

      const openNote = useCallback(async (path) => {
        if (!path || path === selectedPathRef.current || loadingRef.current || leavingRef.current) return
        // Lock editing before awaiting any save so keystrokes cannot race the
        // switch and be overwritten by the response for the target note.
        loadingRef.current = true
        setEditorLoading(true)
        setLoadError(null)
        const seq = ++openSeqRef.current
        try {
          if (dirtyRef.current) {
            const ok = await saveNowRef.current?.()
            if (!ok) return
          }
          pendingTargetRef.current = path
          const data = await apiRequest(`/note?path=${encodeURIComponent(path)}`)
          if (seq !== openSeqRef.current) return
          const backup = readDraftBackup()
          const restoreDraft = Boolean(backup && backup.path === data.note.path && backup.content !== data.note.content)
          selectedPathRef.current = data.note.path
          draftRef.current = restoreDraft ? backup.content : data.note.content
          revRef.current = restoreDraft ? backup.baseRevision : data.note.revision
          dirtyRef.current = restoreDraft
          conflictRef.current = false
          pendingTargetRef.current = ''
          setSelectedPath(data.note.path)
          setDraft(draftRef.current)
          setModifiedAt(data.note.modifiedAt)
          setDirty(restoreDraft)
          setSaveState(restoreDraft ? 'unsaved' : 'saved')
          setSaveError(null)
          if (!restoreDraft && backup && backup.path === data.note.path) clearDraftBackup(data.note.path)
          writeStorage(LAST_NOTE_KEY, data.note.path)
        } catch (error) {
          if (seq === openSeqRef.current) {
            pendingTargetRef.current = path
            setLoadError(error?.message || String(error))
          }
        } finally {
          loadingRef.current = false
          setEditorLoading(false)
        }
      }, [])
      const openNoteRef = useRef(null)
      openNoteRef.current = openNote

      useEffect(() => {
        if (selectedPathRef.current || notes.length === 0) return
        const backup = readDraftBackup()
        const last = readStorage(LAST_NOTE_KEY)
        const preferred = backup?.path && notes.some((item) => item.path === backup.path) ? backup.path : last
        const pick = notes.find((item) => item.path === preferred) || notes[0]
        if (pick) void openNoteRef.current(pick.path)
      }, [notes])

      const lastSeenSyncRef = useRef(null)
      useEffect(() => {
        const stamp = status?.lastSyncAt
        if (!stamp || stamp === lastSeenSyncRef.current) return
        const wasSeen = lastSeenSyncRef.current !== null
        lastSeenSyncRef.current = stamp
        if (wasSeen) void refreshList(queryRef.current, { silent: true })
      }, [status?.lastSyncAt, refreshList])

      useEffect(() => {
        if (!dirty || saveState !== 'unsaved') return undefined
        const timer = setTimeout(() => { void saveNowRef.current?.() }, AUTOSAVE_MS)
        return () => clearTimeout(timer)
      }, [draft, dirty, saveState])

      useEffect(() => {
        const onBeforeUnload = (event) => {
          if (dirtyRef.current || savingRef.current) {
            event.preventDefault()
            event.returnValue = ''
          }
        }
        window.addEventListener('beforeunload', onBeforeUnload)
        return () => {
          window.removeEventListener('beforeunload', onBeforeUnload)
          if (dirtyRef.current) void saveNowRef.current?.()
        }
      }, [])

      useEffect(() => {
        if (!newOpen && !deleteTarget) return undefined
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          if (newOpen && !newBusy) setNewOpen(false)
          if (deleteTarget && !deleteBusy) setDeleteTarget(null)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [newOpen, deleteTarget, newBusy, deleteBusy])

      const changeQuery = useCallback((value) => {
        queryRef.current = value
        setQuery(value)
      }, [])

      const changeTypeFilter = useCallback((value) => {
        typeFilterRef.current = value
        setTypeFilter(value)
      }, [])

      const clearFilters = useCallback(() => {
        changeQuery('')
        changeTypeFilter(null)
      }, [changeQuery, changeTypeFilter])

      const changeDraft = useCallback((value) => {
        if (loadingRef.current || leavingRef.current) return
        draftRef.current = value
        setDraft(value)
        writeDraftBackup(selectedPathRef.current, value, revRef.current)
        if (!dirtyRef.current) {
          dirtyRef.current = true
          setDirty(true)
        }
        if (!conflictRef.current) setSaveState('unsaved')
      }, [])

      const setViewMode = useCallback((next) => {
        if (next !== 'rich' && next !== 'source') return
        if (loadingRef.current || leavingRef.current) return
        if (viewModeRef.current === next) return
        if (viewModeRef.current === 'source' && sourceRef.current) {
          sourceSelectionRef.current = {
            path: selectedPathRef.current,
            start: sourceRef.current.selectionStart,
            end: sourceRef.current.selectionEnd,
          }
        }
        const currentEl = viewModeRef.current === 'rich' ? richScrollRef.current : sourceRef.current
        if (currentEl) {
          const max = currentEl.scrollHeight - currentEl.clientHeight
          scrollRestoreRef.current = { path: selectedPathRef.current, ratio: max > 0 ? currentEl.scrollTop / max : 0 }
        }
        focusModeRef.current = true
        viewModeRef.current = next
        setViewModeState(next)
        writeStorage(VIEW_MODE_KEY, next)
      }, [])

      useLayoutEffect(() => {
        const restore = scrollRestoreRef.current
        scrollRestoreRef.current = null
        const el = viewMode === 'rich' ? richScrollRef.current : sourceRef.current
        if (viewMode === 'source' && el && sourceSelectionRef.current && sourceSelectionRef.current.path === selectedPathRef.current) {
          const selection = sourceSelectionRef.current
          const start = Math.max(0, Math.min(selection.start ?? 0, el.value.length))
          const end = Math.max(start, Math.min(selection.end ?? start, el.value.length))
          try { el.setSelectionRange(start, end) } catch { /* selection is best-effort */ }
        }
        if (focusModeRef.current) {
          focusModeRef.current = false
          if (el && typeof el.focus === 'function') {
            try { el.focus({ preventScroll: true }) } catch { el.focus() }
          }
        }
        if (restore && restore.path === selectedPathRef.current && el) {
          el.scrollTop = Math.max(0, restore.ratio * Math.max(0, el.scrollHeight - el.clientHeight))
        }
      }, [viewMode, selectedPath])

      useEffect(() => {
        if (!lightbox) return undefined
        const onKey = (event) => { if (event.key === 'Escape') setLightbox(null) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [lightbox])

      const reloadCurrent = useCallback(async () => {
        const path = selectedPathRef.current
        if (!path || loadingRef.current || leavingRef.current) return
        loadingRef.current = true
        setEditorLoading(true)
        setLoadError(null)
        try {
          const data = await apiRequest(`/note?path=${encodeURIComponent(path)}`)
          if (selectedPathRef.current !== path) return
          draftRef.current = data.note.content
          revRef.current = data.note.revision
          dirtyRef.current = false
          conflictRef.current = false
          setDraft(data.note.content)
          setModifiedAt(data.note.modifiedAt)
          setDirty(false)
          setSaveState('saved')
          setSaveError(null)
          setLoadError(null)
          pendingTargetRef.current = ''
          clearDraftBackup(path)
        } catch (error) {
          pendingTargetRef.current = path
          setLoadError(error?.message || String(error))
        } finally {
          loadingRef.current = false
          setEditorLoading(false)
        }
      }, [])

      const retryEditorLoad = useCallback(() => {
        const target = pendingTargetRef.current
        if (target && target !== selectedPathRef.current) {
          void openNoteRef.current?.(target)
          return
        }
        void reloadCurrent()
      }, [reloadCurrent])

      const requestDelete = useCallback(async () => {
        if (!selectedPathRef.current || loadingRef.current || leavingRef.current) return
        const returnFocus = typeof document !== 'undefined' ? document.activeElement : null
        if (dirtyRef.current) {
          const ok = await saveNowRef.current?.()
          if (!ok) return
        }
        const path = selectedPathRef.current
        if (!path) return
        dialogReturnFocusRef.current = returnFocus
        setDeleteError(null)
        setDeleteTarget({ path, revision: revRef.current, title: clientTitle(draftRef.current, basenameNoExt(path)) })
      }, [])

      const confirmDelete = useCallback(async () => {
        const target = deleteTarget
        if (!target || deleteBusy) return
        setDeleteBusy(true)
        setDeleteError(null)
        try {
          const data = await apiRequest('/delete', {
            method: 'POST',
            body: { path: target.path, expectedRevision: target.revision },
          })
          if (data.status) setStatus(data.status)
          if (selectedPathRef.current === target.path) {
            openSeqRef.current++
            selectedPathRef.current = ''
            draftRef.current = ''
            revRef.current = ''
            dirtyRef.current = false
            conflictRef.current = false
            pendingTargetRef.current = ''
            setSelectedPath('')
            setDraft('')
            setModifiedAt(null)
            setDirty(false)
            setSaveState('saved')
            setSaveError(null)
            setLoadError(null)
          }
          clearDraftBackup(target.path)
          setDeleteTarget(null)
          void refreshList(queryRef.current, { silent: true })
        } catch (error) {
          setDeleteError(error?.message || String(error))
          if (error?.statusData) setStatus(error.statusData)
        } finally {
          setDeleteBusy(false)
        }
      }, [deleteTarget, deleteBusy, refreshList])

      const submitNew = useCallback(async () => {
        if (newBusy) return
        const title = newTitle.trim().replace(/\s+/g, ' ')
        if (!title) { setNewError(t('titleRequired')); return }
        setNewBusy(true)
        setNewError(null)
        try {
          const data = await apiRequest('/create', { method: 'POST', body: { content: `# ${title}\n\n` } })
          setNewOpen(false)
          setNewTitle('')
          if (data.status) setStatus(data.status)
          if (queryRef.current) changeQuery('')
          if (typeFilterRef.current) changeTypeFilter(null)
          await refreshList(queryRef.current, { silent: true })
          await openNoteRef.current?.(data.note.path)
        } catch (error) {
          setNewError(error?.message || String(error))
          if (error?.statusData) setStatus(error.statusData)
        } finally {
          setNewBusy(false)
        }
      }, [newBusy, newTitle, refreshList, changeQuery, changeTypeFilter, t])

      const handleSyncNow = useCallback(async () => {
        if (syncBusyRef.current || loadingRef.current || leavingRef.current) return
        if (dirtyRef.current) {
          const ok = await saveNowRef.current?.()
          if (!ok) return
        }
        syncBusyRef.current = true
        setSyncBusy(true)
        try {
          const data = await apiRequest('/sync', { method: 'POST', body: {} })
          setStatus(data.status || null)
          setStatusError(null)
          void refreshList(queryRef.current, { silent: true })
        } catch (error) {
          if (error?.statusData) setStatus(error.statusData)
          setStatusError(error?.message || String(error))
        } finally {
          syncBusyRef.current = false
          setSyncBusy(false)
        }
      }, [refreshList])

      const handleBack = useCallback(async () => {
        if (leavingRef.current) return
        leavingRef.current = true
        setLeaving(true)
        try {
          while (savingRef.current) {
            try { await savingRef.current } catch { /* handled by the saving call */ }
            await new Promise((resolve) => setTimeout(resolve, 0))
          }
          if (dirtyRef.current) {
            const ok = await saveNowRef.current?.()
            if (!ok) return
          }
          // A save triggered just before this handler may still be finishing.
          while (savingRef.current) {
            try { await savingRef.current } catch { /* handled by the saving call */ }
            await new Promise((resolve) => setTimeout(resolve, 0))
          }
          if (dirtyRef.current) return
          layout.selectPanel(null)
        } finally {
          leavingRef.current = false
          setLeaving(false)
        }
      }, [layout])

      const onRootKeyDown = (event) => {
        if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 's') {
          event.preventDefault()
          if (!newOpen && !deleteTarget && !loadingRef.current && !leavingRef.current) void saveNowRef.current?.()
        }
        if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === '\\' || event.code === 'Backslash')) {
          event.preventDefault()
          if (!newOpen && !deleteTarget && !lightbox && selectedPathRef.current && !loadingRef.current && !leavingRef.current) {
            setViewMode(viewModeRef.current === 'rich' ? 'source' : 'rich')
          }
        }
      }

      const title = useMemo(() => clientTitle(draft, selectedPath ? basenameNoExt(selectedPath) : ''), [draft, selectedPath])
      const charCount = useMemo(() => Array.from(draft.replace(/\s+/g, '')).length, [draft])
      const statusLabelText = stateLabel(status, t)
      const statusTip = statusTooltip(status, t)
      const syncState = status?.state || 'initializing'
      const syncDisabled = syncBusy || syncState === 'syncing' || leaving || editorLoading
      const vaultName = vaultInfo.name || (status?.vaultPath ? String(status.vaultPath).split(/[\\/]/).filter(Boolean).pop() : '')
      const subtitle = [vaultName, status?.branch].filter(Boolean).join(' · ')
      const syncProblem = syncProblemText(status, statusError, t)
      const canRetrySync = syncState === 'error' || syncState === 'conflict'
      const interactionsLocked = editorLoading || leaving
      const hasFilters = Boolean(query || typeFilter !== null)
      const localeKey = t('title')
      const richLabels = useMemo(() => ({
        copyCode: t('copyCode'),
        copiedCode: t('copiedCode'),
        copyFailed: t('copyFailed'),
        copyCodeAria: t('copyCodeAria'),
        copyCodeAriaLanguage: t('copyCodeAriaLanguage'),
        taskToggle: t('taskToggle'),
        imageZoom: t('imageZoom'),
        missingNote: t('missingNote'),
        calloutTitles: {
          note: t('calloutNote'), abstract: t('calloutAbstract'), info: t('calloutInfo'),
          todo: t('calloutTodo'), tip: t('calloutTip'), success: t('calloutSuccess'),
          question: t('calloutQuestion'), warning: t('calloutWarning'), failure: t('calloutFailure'),
          danger: t('calloutDanger'), bug: t('calloutBug'), example: t('calloutExample'), quote: t('calloutQuote'),
        },
      }), [localeKey])
      // Autosave refreshes note summaries (modifiedAt) every time. Wikilinks
      // only depend on path + title, so keep the resolver identity stable
      // across those refreshes and avoid replacing the rich HTML (which
      // would drop focus from a just-toggled task checkbox).
      const noteLinkIndex = useMemo(() => noteIndex.map((note) => `${note.path}\u0000${note.title || ''}`).join('\u0001'), [noteIndex])
      const resolveWikilink = useMemo(() => createNoteResolver(noteIndex), [noteLinkIndex])
      const rich = useMemo(() => (
        viewMode === 'rich' && selectedPath
          ? renderRichNote(draft, {
            notePath: selectedPath,
            title,
            resolveWikilink,
            labels: richLabels,
            attachmentBase: ATTACHMENT_BASE,
          })
          : null
      ), [viewMode, selectedPath, draft, title, resolveWikilink, richLabels])
      const richProperties = useMemo(() => (rich?.properties || []).filter((entry) => !entry.key.startsWith('_')), [rich])

      const openImageLightbox = useCallback((img) => {
        if (!img) return
        // Make the image the return target, so closing the lightbox puts
        // keyboard focus back where the preview was opened.
        lightboxReturnFocusRef.current = img
        if (typeof img.focus === 'function') {
          try { img.focus({ preventScroll: true }) } catch { /* focus is best-effort */ }
        }
        setLightbox({ src: img.currentSrc || img.src, alt: img.alt || '' })
      }, [])

      const scrollToHeading = useCallback((pending) => {
        const root = richScrollRef.current
        if (!root || !pending) return false
        const normalize = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase()
        const target = normalize(pending.heading)
        if (!target) return false
        const headings = Array.from(root.querySelectorAll(
          '.tn-rich-body h1, .tn-rich-body h2, .tn-rich-body h3, .tn-rich-body h4, .tn-rich-body h5, .tn-rich-body h6',
        ))
        let hit = headings.find((el) => normalize(el.textContent) === target)
        if (!hit) hit = headings.find((el) => normalize(el.textContent).includes(target))
        if (!hit) return false
        pendingHeadingRef.current = null
        if (typeof hit.scrollIntoView === 'function') {
          try { hit.scrollIntoView({ block: 'start', behavior: 'smooth' }) } catch { try { hit.scrollIntoView() } catch { /* ignore */ } }
        } else if (typeof hit.getBoundingClientRect === 'function' && typeof root.getBoundingClientRect === 'function') {
          root.scrollTop += hit.getBoundingClientRect().top - root.getBoundingClientRect().top - 16
        }
        hit.classList.add('tn-heading-target')
        setTimeout(() => { hit.classList.remove('tn-heading-target') }, 1600)
        return true
      }, [])

      useEffect(() => {
        if (viewMode !== 'rich') return undefined
        const pending = pendingHeadingRef.current
        if (!pending || selectedPathRef.current !== pending.path) return undefined
        let attempts = 0
        let timer = null
        const tick = () => {
          if (selectedPathRef.current !== pending.path) return
          if (scrollToHeading(pending)) return
          attempts++
          if (attempts < 20) timer = setTimeout(tick, 50)
          else if (pendingHeadingRef.current === pending) pendingHeadingRef.current = null
        }
        tick()
        return () => { if (timer) clearTimeout(timer) }
      }, [viewMode, selectedPath, rich, scrollToHeading])

      // The task checkbox is part of dangerouslySetInnerHTML, so a toggle
      // replaces that DOM node. Restore focus only after React has committed
      // the new HTML (not on a guessed timer), and only for the same note.
      useLayoutEffect(() => {
        const pending = pendingTaskFocusRef.current
        if (!pending) return
        if (viewMode !== 'rich') { pendingTaskFocusRef.current = null; return }
        if (selectedPathRef.current !== pending.path) { pendingTaskFocusRef.current = null; return }
        const box = richScrollRef.current?.querySelector(`input.tn-task-checkbox[data-tn-task-line="${pending.line}"]`)
        if (!box) return
        pendingTaskFocusRef.current = null
        if (typeof box.focus === 'function') {
          try { box.focus({ preventScroll: true }) } catch { box.focus() }
        }
      }, [rich, viewMode])

      const handleRichKeyDown = useCallback((event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        const target = event.target
        if (!target || typeof target.closest !== 'function') return
        const img = target.closest('img.tn-rich-img')
        if (!img || target.closest('a')) return
        event.preventDefault()
        openImageLightbox(img)
      }, [openImageLightbox])

      const handleRichClick = useCallback((event) => {
        const target = event.target
        if (!target || typeof target.closest !== 'function') return
        const task = target.closest('input.tn-task-checkbox')
        if (task) {
          event.preventDefault()
          if (loadingRef.current || leavingRef.current) return
          const lineAttr = task.getAttribute('data-tn-task-line')
          if (lineAttr === null || lineAttr === '') return
          const line = Number(lineAttr)
          if (!Number.isInteger(line)) return
          const next = toggleTaskAtLine(draftRef.current, line)
          if (next !== null) {
            pendingTaskFocusRef.current = { path: selectedPathRef.current, line }
            changeDraft(next)
          }
          return
        }
        const copy = target.closest('button[data-tn-copy-code]')
        if (copy) {
          event.preventDefault()
          const code = copy.closest('.tn-codeblock')?.querySelector('pre code')?.textContent || ''
          void copyTextToClipboard(code).then((ok) => {
            const previous = copy.textContent
            copy.textContent = ok ? richLabels.copiedCode : richLabels.copyFailed
            setTimeout(() => { if (copy.isConnected) copy.textContent = previous }, 1400)
          })
          return
        }
        const wiki = target.closest('[data-tn-wikilink]')
        if (wiki) {
          event.preventDefault()
          const path = wiki.getAttribute('data-tn-wikilink')
          if (!path) return
          const heading = wiki.getAttribute('data-tn-heading') || ''
          pendingHeadingRef.current = heading ? { path, heading } : null
          void openNoteRef.current?.(path)
          if (heading) {
            const pending = { path, heading }
            const kick = () => { if (selectedPathRef.current === path) scrollToHeading(pending) }
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(kick)
            else setTimeout(kick, 0)
          }
          return
        }
        const img = target.closest('img.tn-rich-img')
        if (img && !target.closest('a')) {
          openImageLightbox(img)
        }
      }, [changeDraft, richLabels, openImageLightbox, scrollToHeading])

      let saveLabelKey = 'saved'
      if (saveState === 'saving') saveLabelKey = 'saving'
      else if (saveState === 'unsaved' || dirty) saveLabelKey = 'unsaved'
      else if (saveState === 'error') saveLabelKey = 'saveFailedShort'
      else if (saveState === 'conflict') saveLabelKey = 'saveConflictShort'

      let editor
      if (selectedPath) {
        const noteBanner = saveState === 'conflict'
          ? h('div', { className: 'tn-note-banner is-warn', role: 'alert' },
            h('span', { className: 'tn-banner-icon' }, h(IconAlert, { size: 15 })),
            h('span', { className: 'tn-banner-text' }, t('revisionConflict')),
            h('button', { type: 'button', className: 'tn-btn', onClick: () => { void reloadCurrent() }, disabled: interactionsLocked }, t('discardDraftAndReload')))
          : saveError
            ? h('div', { className: 'tn-note-banner', role: 'alert' },
              h('span', { className: 'tn-banner-icon' }, h(IconAlert, { size: 15 })),
              h('span', { className: 'tn-banner-text' }, errorMessageForSave(saveError, t)),
              h('button', { type: 'button', className: 'tn-btn', onClick: () => { void saveNowRef.current?.() }, disabled: interactionsLocked }, t('retry')))
            : null
        editor = h('div', { className: 'tn-editor-pane', 'aria-busy': editorLoading ? 'true' : 'false' },
          h('div', { className: 'tn-editor-head' },
            h('div', { className: 'tn-editor-heading' },
              h('div', { className: 'tn-crumbs' }, h(IconDoc, { size: 13 }), h('span', { title: selectedPath }, selectedPath)),
              h('h2', { className: 'tn-editor-title' }, title || t('untitled')),
              h('div', { className: 'tn-editor-meta' },
                h('span', null, t('charsCount', { count: charCount })),
                h('span', null, t('updatedAt', { time: formatRelative(modifiedAt, t) })),
                h('span', { className: 'tn-mode-pill', title: viewMode === 'rich' ? t('richModeHint') : t('sourceModeHint') },
                  viewMode === 'rich' ? t('richModePill') : t('sourceModePill')),
                editorLoading
                  ? h('span', { className: 'tn-editor-loading', role: 'status' }, h(Spinner), h('span', null, t('reloading')))
                  : null,
              ),
            ),
            h('div', { className: 'tn-editor-actions' },
              h('div', { className: 'tn-mode-switch', role: 'group', 'aria-label': t('viewModeLabel') },
                h('button', {
                  type: 'button', className: 'tn-mode-btn', 'aria-pressed': viewMode === 'rich' ? 'true' : 'false',
                  title: t('richModeHint'), onClick: () => setViewMode('rich'), disabled: interactionsLocked,
                }, h(IconEye, { size: 14 }), h('span', null, t('richMode'))),
                h('button', {
                  type: 'button', className: 'tn-mode-btn', 'aria-pressed': viewMode === 'source' ? 'true' : 'false',
                  title: t('sourceModeHint'), onClick: () => setViewMode('source'), disabled: interactionsLocked,
                }, h(IconCode, { size: 14 }), h('span', null, t('sourceMode')))),
              h('span', {
                className: 'tn-editor-status', 'data-state': saveState, title: saveError || '',
                role: 'status', 'aria-live': 'polite',
              },
                saveState === 'saving' ? h(Spinner) : saveState === 'saved' && !dirty ? h(IconCheck, { size: 13 }) : h('span', { className: 'tn-dot' }),
                h('span', null, t(saveLabelKey))),
              h('button', { type: 'button', className: 'tn-btn', onClick: () => { void saveNowRef.current?.() }, disabled: !dirty || saveState === 'saving' || saveState === 'conflict' || interactionsLocked },
                h(IconSave, { size: 15 }), h('span', null, t('saveNow'))),
              h('button', { type: 'button', className: 'tn-icon-btn', title: t('reloadFromDisk'), 'aria-label': t('reloadFromDisk'), onClick: () => { void reloadCurrent() }, disabled: dirty || saveState === 'saving' || interactionsLocked },
                h(IconRefresh, { size: 16 })),
              h('button', { type: 'button', className: 'tn-icon-btn tn-danger-icon', title: t('deleteNote'), 'aria-label': t('deleteNote'), onClick: () => { void requestDelete() }, disabled: deleteBusy || interactionsLocked },
                h(IconTrash, { size: 16 })),
            ),
          ),
          noteBanner,
          viewMode === 'rich'
            ? h('div', {
              ref: richScrollRef, className: 'tn-rich-scroll', tabIndex: -1,
              role: 'region', 'aria-label': t('richViewAria'),
            },
            h('div', { className: 'tn-rich-doc' },
              richProperties.length
                ? h(NoteProperties, {
                  key: selectedPath, entries: rich.properties, resolve: resolveWikilink,
                  onOpen: (path) => { void openNoteRef.current?.(path) }, t,
                })
                : null,
              rich?.html?.trim()
                ? h(RichArticle, { html: rich.html, onClick: handleRichClick, onKeyDown: handleRichKeyDown })
                : h('div', { className: 'tn-rich-empty' },
                  h('div', { className: 'tn-rich-empty-title' }, t('richEmptyTitle')),
                  h('div', { className: 'tn-rich-empty-hint' }, t('richEmptyHint')),
                  h('button', {
                    type: 'button', className: 'tn-btn tn-btn-primary', disabled: interactionsLocked,
                    onClick: () => setViewMode('source'),
                  }, h(IconCode, { size: 14 }), h('span', null, t('editInSource'))))))
            : h('textarea', {
              ref: sourceRef,
              className: 'tn-textarea', value: draft, onChange: (e) => changeDraft(e.target.value),
              'aria-label': t('markdownAria'), placeholder: t('editorPlaceholder'),
              spellCheck: false, autoCapitalize: 'off', autoCorrect: 'off',
              wrap: 'soft', readOnly: interactionsLocked,
            }),
        )
      } else if (listBusy || editorLoading) {
        editor = h('div', { className: 'tn-center-loading' }, h(Spinner), h('span', null, t('reloading')))
      } else {
        const emptyNoNotes = summary.total === 0
        const emptyNoMatches = summary.total > 0 && hasFilters && notes.length === 0
        editor = h('div', { className: 'tn-empty' },
          h('div', { className: 'tn-empty-icon' }, h(IconBook, { size: 26 })),
          h('div', { className: 'tn-empty-title' }, emptyNoNotes ? t('noNotesTitle') : emptyNoMatches ? t('noMatchesTitle') : t('noNoteTitle')),
          h('div', { className: 'tn-empty-hint' }, emptyNoNotes ? t('noNotesHint') : emptyNoMatches ? t('noMatchesHint') : t('noNoteHint')),
          emptyNoNotes || emptyNoMatches ? null : h('div', { className: 'tn-empty-ask' }, t('noNoteAsk')),
        )
      }

      const modalOpen = newOpen || Boolean(deleteTarget) || Boolean(lightbox)
      return h('div', { className: 'tn-root', onKeyDown: onRootKeyDown },
        h('style', null, CSS),
        h('style', null, RICH_CSS),
        h('div', { className: 'tn-shell', inert: modalOpen ? true : undefined },
          h('header', { className: 'tn-header' },
            h('div', { className: 'tn-header-left' },
              h('button', {
                type: 'button', className: 'tn-icon-btn', title: leaving ? t('saving') : t('back'),
                'aria-label': t('back'), disabled: leaving || editorLoading,
                onClick: () => { void handleBack() },
              }, leaving ? h(Spinner) : h(IconBack, { size: 17 })),
              h('div', { className: 'tn-brand' },
                h('div', { className: 'tn-brand-mark' }, h(IconBook, { size: 20 })),
                h('div', { className: 'tn-brand-text' },
                  h('h1', { className: 'tn-title' }, t('title')),
                  subtitle ? h('div', { className: 'tn-subtitle', title: subtitle }, subtitle) : null)),
            ),
            h('div', { className: 'tn-header-right' },
              h('button', {
                type: 'button', className: 'tn-sync-status', 'data-state': syncState, title: statusTip,
                onClick: () => setShowSyncInfo((value) => !value),
                'aria-expanded': showSyncInfo ? 'true' : 'false', 'aria-controls': 'tn-sync-info',
              },
                h('span', { className: 'tn-dot' }),
                h('span', { 'aria-live': 'polite' }, syncBusy ? t('stateSyncing') : statusLabelText)),
              h('button', { type: 'button', className: 'tn-btn', onClick: () => { void handleSyncNow() }, disabled: syncDisabled, title: statusTip },
                syncBusy ? h(Spinner) : h(IconRefresh, { size: 15 }),
                h('span', null, syncBusy ? t('stateSyncing') : t('syncNow'))),
              h('button', { type: 'button', className: 'tn-icon-btn', title: t('refreshList'), 'aria-label': t('refreshList'), onClick: () => { void refreshList(queryRef.current); void loadStatus() }, disabled: leaving },
                h(IconRefresh, { size: 16 })),
            ),
          ),
          showSyncInfo ? h('div', { id: 'tn-sync-info', className: 'tn-sync-info', role: 'region' }, statusTip || statusLabelText) : null,
          (syncProblem || loadError) ? h('div', { className: 'tn-banners' },
            syncProblem ? h('div', { className: 'tn-banner ' + (syncState === 'conflict' ? 'is-warn' : 'is-error'), role: 'alert' },
              h('span', { className: 'tn-banner-icon' }, h(IconAlert, { size: 15 })),
              h('span', { className: 'tn-banner-text' }, syncProblem),
              canRetrySync ? h('button', { type: 'button', className: 'tn-btn', onClick: () => { void handleSyncNow() }, disabled: syncDisabled }, t('retrySync')) : null) : null,
            loadError ? h('div', { className: 'tn-banner is-error', role: 'alert' },
              h('span', { className: 'tn-banner-icon' }, h(IconAlert, { size: 15 })),
              h('span', { className: 'tn-banner-text' }, t('loadFailed', { message: loadError })),
              h('button', { type: 'button', className: 'tn-btn', onClick: retryEditorLoad, disabled: interactionsLocked }, t('retry'))) : null,
          ) : null,
          h('div', { className: 'tn-body' },
            h(SidebarView, {
              t, notes, query, typeFilter, typeFacets, hasFilters, selectedPath, summary, listBusy, listError,
              nowTick, localeKey: t('title'),
              onQueryChange: changeQuery, onTypeChange: changeTypeFilter, onClearFilters: clearFilters,
              onSelect: (path) => { pendingHeadingRef.current = null; void openNoteRef.current?.(path) },
              onNew: () => {
                if (loadingRef.current || leavingRef.current) return
                dialogReturnFocusRef.current = typeof document !== 'undefined' ? document.activeElement : null
                setNewTitle(''); setNewError(null); setNewOpen(true)
              },
              onRetry: () => { void refreshList(queryRef.current) },
            }),
            editor,
          ),
        ),
        newOpen ? h(NewNoteDialog, {
          t, title: newTitle, setTitle: setNewTitle, error: newError, busy: newBusy,
          onClose: () => { if (!newBusy) setNewOpen(false) }, onSubmit: submitNew, returnFocusRef: dialogReturnFocusRef,
        }) : null,
        deleteTarget ? h(DeleteNoteDialog, {
          t, title: deleteTarget.title, error: deleteError,
          busy: deleteBusy, onClose: () => { if (!deleteBusy) setDeleteTarget(null) }, onConfirm: confirmDelete, returnFocusRef: dialogReturnFocusRef,
        }) : null,
        lightbox ? h(ImageLightbox, {
          src: lightbox.src, alt: lightbox.alt, t, onClose: () => setLightbox(null), returnFocusRef: lightboxReturnFocusRef,
        }) : null,
      )
    }

    function MainPanel({ t, layout, pickDirectory }) {
      const [setup, setSetup] = useState(null)
      const [setupError, setSetupError] = useState(null)
      const [bootAttempt, setBootAttempt] = useState(0)
      const goBack = useCallback(() => layout.selectPanel(null), [layout])

      useEffect(() => {
        let alive = true
        setSetup(null)
        setSetupError(null)
        apiRequest('/setup').then((data) => {
          if (!alive) return
          if (!data?.setup || typeof data.setup.state !== 'string') {
            setSetupError(t('setupErrorGeneric'))
            return
          }
          setSetup(data.setup)
        }).catch((error) => {
          if (alive) setSetupError(error?.message || t('setupErrorGeneric'))
        })
        return () => { alive = false }
      }, [bootAttempt, t])

      // Saving through the Host config editor restarts the plugin. Wait for
      // the new instance to report the chosen vault as ready before swapping
      // in the notes workspace, so the first list request never races it.
      const handleConnected = useCallback(async () => {
        for (let attempt = 0; attempt < 80; attempt++) {
          try {
            const data = await apiRequest('/setup')
            if (data?.setup?.state === 'ready') {
              setSetup(data.setup)
              setSetupError(null)
              return
            }
          } catch {
            // The route is briefly unavailable while the plugin restarts.
          }
          await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 150 : 250))
        }
        const error = new Error(t('setupReadyTimeout'))
        error.code = 'setup_not_ready'
        throw error
      }, [t])

      // A single read-only probe used after an HTTP-level failure: if the new
      // Host is already ready, finish the connection rather than showing an
      // error for work that actually succeeded.
      const probeReady = useCallback(async () => {
        try {
          const data = await apiRequest('/setup')
          if (data?.setup?.state === 'ready') {
            setSetup(data.setup)
            setSetupError(null)
            return true
          }
        } catch {
          // Not knowing yet is not success; the caller keeps its real error.
        }
        return false
      }, [])

      if (setupError && !setup) {
        return h(SetupChrome, { t, onBack: goBack },
          h('div', { className: 'tn-setup-loading', role: 'alert' },
            h('div', { className: 'tn-empty-icon' }, h(IconAlert, { size: 26 })),
            h('div', { className: 'tn-setup-loading-title' }, t('setupLoadFailed', { message: setupError })),
            h('button', { type: 'button', className: 'tn-btn', onClick: () => setBootAttempt((value) => value + 1) }, t('retry'))))
      }
      if (!setup) {
        return h(SetupChrome, { t, onBack: goBack },
          h('div', { className: 'tn-setup-loading', role: 'status' },
            h(Spinner), h('span', null, t('setupChecking'))))
      }
      if (setup.state !== 'ready') {
        return h(SetupView, { t, setup, onBack: goBack, onConnected: handleConnected, onProbeReady: probeReady, pickDirectory })
      }
      return h(NotesWorkspace, { t, layout })
    }

    function errorMessageForSave(message, t) {
      if (!message) return t('saveFailedShort')
      return t('saveErrorRetry', { message })
    }

    // DSH's sidebar.panellist owns the global-panel button row (including
    // label, selected state and collapsed-rail behaviour). An occupant only
    // supplies the icon; the same id addresses our main-panel registration.
    function PanelEntryIcon({ size = 18 }) {
      const edge = Number.isFinite(size) && size > 0 ? Math.min(size, 48) : 18
      return h(IconBook, { size: edge })
    }

    function createLocalized(Component, ctx) {
      return function Localized(props) {
        const [, rerender] = useReducer((value) => value + 1, 0)
        useEffect(() => ctx.locale.subscribe(() => rerender()), [])
        return h(Component, { ...props, t: ctx.locale.bind(NS) })
      }
    }

    return {
      inject: ['slots', 'layout', 'locale'],
      apply(ctx) {
        const disposers = []
        let disposed = false
        let presence = null
        const dispose = () => {
          if (disposed) return
          disposed = true
          presence?.stop()
          for (const cleanup of disposers.reverse()) {
            try { cleanup() } catch { /* dispose is best-effort */ }
          }
        }
        disposers.push(ctx.locale.register(NS, { zh, en }))
        // Match DSH's own native picker surface: in Desktop, prefer the narrow
        // preload bridge (a window-owned native dialog). Ordinary Web has no
        // bridge and falls back to the uiWorkspace picker service.
        const pickDirectory = async () => {
          const desktop = globalThis.__DSH_DIRECTORY_PICKER__
          if (desktop && typeof desktop.pick === 'function') return desktop.pick()
          const workspace = typeof ctx.get === 'function' ? (ctx.get('uiWorkspace') ?? ctx.uiWorkspace) : ctx.uiWorkspace
          if (typeof workspace?.pickDirectory === 'function') return workspace.pickDirectory()
          const error = new Error(ctx.locale.bind(NS)('setupPickerUnavailable'))
          error.code = 'picker_unavailable'
          throw error
        }
        const LocalizedMain = createLocalized(function MainHost(props) {
          return h(MainPanel, { ...props, layout: ctx.layout, pickDirectory })
        }, ctx)
        // A first-class global panel row at the top of the sidebar navigation,
        // above the shipped Plugins (order 0) and Automation tasks (10) rows.
        disposers.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: MAIN_KEY, order: -10, label: () => ctx.locale.bind(NS)('entryLabel'),
        }, PanelEntryIcon)))
        disposers.push(ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: MAIN_KEY }, LocalizedMain)))
        // If DSH did not deliver the unload/rebuilt notification to this
        // page, an orphaned sidebar row would keep pointing at a removed
        // Host route. Watch the lightweight setup endpoint and withdraw our
        // own registrations after two consecutive 404s. Transient failures
        // (including the plugin's own reload) never trigger cleanup.
        if (typeof fetch === 'function') {
          presence = watchHostPresence({
            probe: async () => {
              try {
                const response = await fetch(`${API_PREFIX}/setup`, {
                  method: 'GET',
                  headers: { accept: 'application/json', [API_HEADER]: '1' },
                  credentials: 'same-origin',
                  cache: 'no-store',
                })
                return response.status
              } catch {
                return undefined
              }
            },
            onAbsent: () => {
              let notesVisible = false
              try {
                notesVisible = typeof document !== 'undefined' && Boolean(document.querySelector('.tn-root'))
              } catch { /* DOM access is best-effort */ }
              if (notesVisible) {
                try { ctx.layout?.selectPanel?.(null) } catch { /* already leaving */ }
              }
              dispose()
            },
          })
        }
        return dispose
      },
    }
}

export default createPlugin()
