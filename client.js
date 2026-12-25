window.__ModuleLoader__.load({
  id: '@local/dsh-tolaria-notes',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback, useReducer } = React

    const NS = 'tolariaNotes'
    const API_PREFIX = '/api/game-notes'
    const API_HEADER = 'X-DSH-Tolaria-Notes'
    const MAIN_KEY = 'tolaria-notes'
    const LAST_NOTE_KEY = 'dsh.tolaria-notes.last'
    const DRAFT_KEY = 'dsh.tolaria-notes.draft'
    const AUTOSAVE_MS = 800

    const TEXT = {
      footerLabel: ['游戏笔记', 'Game notes'],
      title: ['游戏笔记', 'Game notes'],
      back: ['返回对话', 'Back to conversation'],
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
      newNote: ['新建笔记', 'New note'],
      listLabel: ['笔记列表', 'Note list'],
      notesCount: ['共 {count} 篇', '{count} notes'],
      matchedCount: ['匹配 {matched} / {total} 篇', '{matched} of {total} notes'],
      listLoading: ['读取笔记中…', 'Loading notes…'],
      noNotesTitle: ['还没有笔记', 'No notes yet'],
      noNotesHint: ['点击「新建笔记」开始，或在对话里让 DSH 整理文章并保存。', 'Create a note, or ask DSH in chat to organize an article and save it.'],
      noMatchesTitle: ['没有匹配的笔记', 'No matching notes'],
      noMatchesHint: ['换个关键词，或清除搜索。', 'Try another phrase or clear the search.'],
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
      noNoteAsk: ['也可以对 DSH 说：「把这篇文章整理成笔记并保存到游戏笔记。」', 'Or tell DSH: “Turn this article into a note and save it to Game notes.”'],
      revisionConflict: ['这篇笔记已在别处被修改，自动保存已暂停。先复制需要的内容；或者重新载入最新版，丢弃本地草稿。', 'This note changed elsewhere, so auto-save is paused. Copy anything you need, or reload the latest version and discard your local draft.'],
      reloadFromDisk: ['从磁盘重新读取', 'Reload from disk'],
      discardDraftAndReload: ['重新载入（丢弃本地草稿）', 'Reload and discard draft'],
      saveErrorRetry: ['保存失败：{message}', 'Save failed: {message}'],
      reloading: ['读取中…', 'Loading…'],
      close: ['关闭', 'Close'],
      editorMode: ['Markdown 原文', 'Markdown source'],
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
@keyframes tn-spin{to{transform:rotate(360deg)}}
@keyframes tn-pulse{50%{opacity:.32}}
@media (max-width:820px){.tn-sidebar{flex-basis:252px;width:252px}.tn-subtitle{max-width:200px}.tn-editor-head{padding:16px 18px 8px}.tn-textarea{padding:8px 18px 28px}.tn-note-banner{margin-left:18px;margin-right:18px}}
@media (max-width:650px){.tn-sidebar{flex-basis:210px;width:210px}.tn-header{padding:10px 12px}.tn-header-right{gap:4px}.tn-sync-status{padding:0 8px}.tn-note-excerpt{display:none}.tn-editor-title{font-size:19px}}
@media (max-width:620px){.tn-body{flex-direction:column}.tn-sidebar{flex:0 0 auto;width:100%;max-width:none;height:34%;min-height:138px;max-height:250px;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1)}.tn-note-excerpt{display:-webkit-box}.tn-header{flex-wrap:wrap;align-items:flex-start}.tn-header-left{flex:1 1 180px}.tn-header-right{flex-wrap:wrap;justify-content:flex-start}.tn-editor-head{flex-wrap:wrap}.tn-editor-actions{justify-content:flex-start;flex-wrap:wrap}}
@media (prefers-reduced-motion:reduce){.tn-spinner,.tn-sync-status[data-state="syncing"] .tn-dot{animation:none}}
`

    const FOOTER_CSS = `
.tn-footer-action{appearance:none;display:flex;align-items:center;gap:8px;width:100%;height:42px;margin:8px 0 0;padding:0 10px 0 8px;border:0;border-radius:12px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;cursor:pointer;overflow:hidden;text-align:left}
.tn-footer-action:hover{background:var(--dsw-alias-interactive-bg-hover)}
.tn-footer-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.tn-footer-action[data-wide="false"]{justify-content:center;width:36px;height:36px;margin:0;padding:0;border-radius:50%}
.tn-footer-action[data-wide="false"] .tn-footer-label{display:none}
.tn-footer-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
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
    function IconPlus({ size = 15 }) { return h(Icon, { size }, h('path', { d: 'M12 5v14M5 12h14' })) }
    function IconRefresh({ size = 16 }) { return h(Icon, { size }, h('path', { d: 'M20 11a8 8 0 0 0-14.8-3M4 4v4h4M4 13a8 8 0 0 0 14.8 3M20 20v-4h-4' })) }
    function IconTrash({ size = 16 }) { return h(Icon, { size }, h('path', { d: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5' })) }
    function IconX({ size = 15 }) { return h(Icon, { size }, h('path', { d: 'm6 6 12 12M18 6 6 18' })) }
    function IconBack({ size = 17 }) { return h(Icon, { size }, h('path', { d: 'M19 12H5M12 19l-7-7 7-7' })) }
    function IconCheck({ size = 15 }) { return h(Icon, { size }, h('path', { d: 'm5 12.5 4.5 4.5L19 7.5' })) }
    function IconAlert({ size = 16 }) { return h(Icon, { size }, h('path', { d: 'M12 3 2.8 19.2a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5L12 3Z' }), h('path', { d: 'M12 9v4.8M12 17h.01' })) }
    function IconDoc({ size = 15 }) { return h(Icon, { size }, h('path', { d: 'M6 3.5h7.5L18 8v12.5H6zM13.5 3.5V8H18M9 12h6M9 15.5h6' })) }
    function IconSave({ size = 16 }) { return h(Icon, { size }, h('path', { d: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6' })) }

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
      const { t, notes, query, selectedPath, summary, listBusy, listError, onQueryChange, onSelect, onNew, onRetry, nowTick, localeKey } = props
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
            h('button', { type: 'button', className: 'tn-btn tn-btn-primary tn-new-btn', onClick: onNew },
              h(IconPlus, { size: 15 }), h('span', null, t('newNote'))),
          ),
          h('div', { className: 'tn-list-head' },
            h('span', { title: t('listLabel') },
              (query ? t('matchedCount', { matched: summary.matched, total: summary.total }) : t('notesCount', { count: summary.total }))),
            listBusy ? h(Spinner) : null,
          ),
          listError
            ? h('div', { className: 'tn-list-empty' },
              h('div', { className: 'tn-list-empty-title' }, t('loadFailed', { message: listError })),
              h('button', { type: 'button', className: 'tn-btn', onClick: onRetry }, t('retry')))
            : notes.length === 0
              ? (listBusy
                ? h('div', { className: 'tn-list-empty' }, h(Spinner), h('span', null, t('listLoading')))
                : summary.total > 0 && query
                  ? h('div', { className: 'tn-list-empty' },
                    h('div', { className: 'tn-list-empty-title' }, t('noMatchesTitle')),
                    h('div', { className: 'tn-list-empty-hint' }, t('noMatchesHint')))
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

    function MainPanel({ t, layout }) {
      const [notes, setNotes] = useState([])
      const [summary, setSummary] = useState({ total: 0, matched: 0, skipped: 0 })
      const [vaultInfo, setVaultInfo] = useState({ name: '', path: '' })
      const [query, setQuery] = useState('')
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

      const selectedPathRef = useRef('')
      const draftRef = useRef('')
      const revRef = useRef('')
      const dirtyRef = useRef(false)
      const savingRef = useRef(null)
      const saveNowRef = useRef(null)
      const queryRef = useRef('')
      const listSeqRef = useRef(0)
      const openSeqRef = useRef(0)
      const syncBusyRef = useRef(false)
      const conflictRef = useRef(false)
      const loadingRef = useRef(false)
      const leavingRef = useRef(false)
      const pendingTargetRef = useRef('')
      const dialogReturnFocusRef = useRef(null)

      const refreshList = useCallback(async (q, { silent = false } = {}) => {
        const seq = ++listSeqRef.current
        if (!silent) setListBusy(true)
        try {
          const data = await apiRequest(`/notes?query=${encodeURIComponent(q || '')}&limit=500`)
          if (seq !== listSeqRef.current) return
          setNotes(data.notes || [])
          setSummary({ total: data.total || 0, matched: data.matched || 0, skipped: data.skipped || 0 })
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
      }, [query, refreshList])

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
          await refreshList('', { silent: true })
          await openNoteRef.current?.(data.note.path)
        } catch (error) {
          setNewError(error?.message || String(error))
          if (error?.statusData) setStatus(error.statusData)
        } finally {
          setNewBusy(false)
        }
      }, [newBusy, newTitle, refreshList, changeQuery, t])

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
                h('span', { className: 'tn-mode-pill' }, t('editorMode')),
              ),
            ),
            h('div', { className: 'tn-editor-actions' },
              h('span', { className: 'tn-editor-status', 'data-state': saveState, title: saveError || '' },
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
          h('textarea', {
            className: 'tn-textarea', value: draft, onChange: (e) => changeDraft(e.target.value),
            'aria-label': t('markdownAria'), placeholder: t('editorPlaceholder'),
            spellCheck: false, autoCapitalize: 'off', autoCorrect: 'off',
            wrap: 'soft', readOnly: interactionsLocked,
          }),
        )
      } else if (listBusy || editorLoading) {
        editor = h('div', { className: 'tn-center-loading' }, h(Spinner), h('span', null, t('reloading')))
      } else {
        const emptyNoNotes = summary.total === 0 && !query
        const emptyNoMatches = summary.total > 0 && query && notes.length === 0
        editor = h('div', { className: 'tn-empty' },
          h('div', { className: 'tn-empty-icon' }, h(IconBook, { size: 26 })),
          h('div', { className: 'tn-empty-title' }, emptyNoNotes ? t('noNotesTitle') : emptyNoMatches ? t('noMatchesTitle') : t('noNoteTitle')),
          h('div', { className: 'tn-empty-hint' }, emptyNoNotes ? t('noNotesHint') : emptyNoMatches ? t('noMatchesHint') : t('noNoteHint')),
          emptyNoNotes || emptyNoMatches ? null : h('div', { className: 'tn-empty-ask' }, t('noNoteAsk')),
        )
      }

      const modalOpen = newOpen || Boolean(deleteTarget)
      return h('div', { className: 'tn-root', onKeyDown: onRootKeyDown },
        h('style', null, CSS),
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
              t, notes, query, selectedPath, summary, listBusy, listError,
              nowTick, localeKey: t('title'),
              onQueryChange: changeQuery, onSelect: (path) => { void openNoteRef.current?.(path) },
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
      )
    }

    function errorMessageForSave(message, t) {
      if (!message) return t('saveFailedShort')
      return t('saveErrorRetry', { message })
    }

    function FooterAction({ t, wide, openNotes }) {
      return h(React.Fragment, null,
        h('style', null, FOOTER_CSS),
        h('button', {
          type: 'button', className: 'tn-footer-action', 'data-wide': String(wide !== false),
          title: t('footerLabel'), 'aria-label': t('footerLabel'), onClick: openNotes,
        }, h(IconBook, { size: 19 }), h('span', { className: 'tn-footer-label' }, t('footerLabel'))),
      )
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
        disposers.push(ctx.locale.register(NS, { zh, en }))
        const LocalizedMain = createLocalized(function MainHost(props) {
          return h(MainPanel, { ...props, layout: ctx.layout })
        }, ctx)
        const openNotes = () => ctx.layout.selectPanel(MAIN_KEY)
        const LocalizedFooter = createLocalized(function FooterHost(props) {
          return h(FooterAction, { ...props, openNotes })
        }, ctx)
        disposers.push(ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'tolaria-notes-open', order: 15, label: () => ctx.locale.bind(NS)('footerLabel'),
        }, LocalizedFooter)))
        disposers.push(ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: MAIN_KEY }, LocalizedMain)))
        return () => {
          for (const dispose of disposers.reverse()) {
            try { dispose() } catch { /* dispose is best-effort */ }
          }
        }
      },
    }
  },
})
