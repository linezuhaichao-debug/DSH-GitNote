function assertObject(args) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) throw new Error('参数必须是对象。')
}

function stringArg(args, key, { required = true, allowEmpty = false } = {}) {
  const value = args[key]
  if (value === undefined && !required) return undefined
  if (typeof value !== 'string' || (!allowEmpty && value.trim() === '')) {
    throw new Error(`${key} 必须是${required ? '' : '可选的'}非空字符串。`)
  }
  return value
}

function text(value) {
  return [{ type: 'text', text: value }]
}

function stateText(status) {
  const states = {
    initializing: '正在连接',
    pending: '等待同步',
    syncing: '同步中',
    synced: '已同步',
    error: '同步失败',
    conflict: '同步冲突，已安全停止',
    no_remote: '未配置 Git 远程',
    no_repo: '知识库不是 Git 仓库',
  }
  return states[status?.state] || status?.state || '未知'
}

function renderStatus(status) {
  const lines = [
    `同步状态：${stateText(status)}${status?.enabled === false ? '（自动同步已关闭）' : ''}`,
    `知识库：${status?.vaultPath || ''}`,
    `分支：${status?.branch || '未知'}`,
    `远程：${status?.remote?.display || status?.remote?.url || '未配置'}`,
    `待同步文件：${status?.pendingFiles ?? 0}`,
    `本地领先 / 远程领先：${status?.ahead ?? 0} / ${status?.behind ?? 0}`,
    `上次同步：${status?.lastSyncAt || '从未'}`,
  ]
  if (status?.lastCommit) lines.push(`最近提交：${status.lastCommit.id} ${status.lastCommit.subject}`)
  if (status?.lastError) lines.push(`最近错误（${status.lastError.stage}）：${status.lastError.message}`)
  if (status?.conflict?.files?.length) lines.push(`冲突文件：${status.conflict.files.join('、')}`)
  if (status?.nextScheduledAt) lines.push(`下次计划：${status.nextScheduledAt}`)
  return lines.join('\n')
}

const noteSummarySchema = {
  type: 'object',
  properties: {
    path: { type: 'string' },
    title: { type: 'string' },
    excerpt: { type: 'string' },
    type: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    status: { oneOf: [{ type: 'string' }, { type: 'null' }] },
    revision: { type: 'string' },
    size: { type: 'number' },
    createdAt: { type: 'string' },
    modifiedAt: { type: 'string' },
  },
  required: ['path', 'title', 'revision'],
  additionalProperties: true,
}

const noteSchema = {
  ...noteSummarySchema,
  properties: { ...noteSummarySchema.properties, content: { type: 'string' } },
  required: [...noteSummarySchema.required, 'content'],
}

export function registerTools(ctx, engine) {
  const disposers = []

  disposers.push(ctx.tools.register({
    name: 'tolaria_list',
    description: '列出或搜索用户的游戏笔记库（只含 Markdown 笔记），可按 frontmatter 的 type 筛选。返回 path、标题、摘要、修改时间和 revision。整理文章前先用它查重、找相关笔记。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '可选。空格分隔的多个词需同时出现在标题、正文或路径中；不区分大小写。' },
        type: { type: 'string', description: '可选。按 frontmatter 的 type 精确筛选；传空字符串筛选没有 type 的笔记。' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: '最多返回多少条，默认 40。' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => {
        const lines = [`游戏笔记库：${value.vault?.path || ''}`]
        lines.push(`共 ${value.total} 篇，匹配 ${value.matched} 篇，本页 ${value.notes?.length ?? 0} 篇。`)
        for (const note of value.notes || []) {
          const tags = [note.type, note.status].filter(Boolean).join(' / ')
          lines.push(`- ${note.path} | ${note.title}${tags ? ` | ${tags}` : ''} | ${note.modifiedAt} | revision ${note.revision}`)
          if (note.excerpt) lines.push(`  摘要：${note.excerpt.slice(0, 140)}`)
        }
        if (!value.notes?.length) lines.push('没有匹配的笔记。')
        return text(lines.join('\n'))
      },
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      assertObject(args)
      const query = args.query ?? ''
      if (typeof query !== 'string') throw new Error('query 必须是字符串。')
      if (args.type !== undefined && typeof args.type !== 'string') throw new Error('type 必须是字符串。')
      const limit = args.limit ?? 40
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('limit 必须是 1–200 的整数。')
      return engine.listNotes({ query, type: args.type, limit })
    },
  }))

  disposers.push(ctx.tools.register({
    name: 'tolaria_read',
    description: '读取一篇游戏笔记的完整 Markdown 原文、标题、元数据和用于并发保护的 revision。修改或删除前先读取。',
    guidance: {
      order: 'TOOLS_SDK',
      text: '用户的笔记库是游戏笔记（Tolaria 兼容的本地 Markdown 知识库）。整理文章或保存到笔记库时，使用 tolaria_* 工具，而不是直接写 .md 文件。先用 tolaria_list 搜索查重与相关笔记，再用 tolaria_read 读取原文和 revision。tolaria_update 会整体替换原文，必须带最新的 expectedRevision；保留与本次整理无关的 YAML frontmatter、H1 和 [[wikilink]]。新文章用 tolaria_create，content 是完整 Markdown（可含 frontmatter 和 H1）。只有用户明确要求删除时才用 tolaria_delete。保存后会自动排队提交并推送到 GitHub，不需要每次调用 tolaria_sync；仅在用户要立即同步或检查同步状态时使用它。',
    },
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '知识库内相对路径，例如 “游戏设计原理.md” 或 “notes/xxx.md”。' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    output: {
      schema: noteSchema,
      render: (_args, note) => text([
        `路径：${note.path}`,
        `标题：${note.title}`,
        `修改时间：${note.modifiedAt}`,
        `revision：${note.revision}`,
        '--- 原文开始 ---',
        note.content,
        '--- 原文结束 ---',
      ].join('\n')),
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      assertObject(args)
      return engine.getNote(stringArg(args, 'path'))
    },
  }))

  disposers.push(ctx.tools.register({
    name: 'tolaria_create',
    description: '在游戏笔记库中新建一篇 Markdown 笔记，并排队自动同步到 GitHub。content 是完整原文（可含 YAML frontmatter 和作为标题的第一个 H1）；不给 path 时用 H1 标题生成文件名。',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string', description: '完整 Markdown 原文。建议以一级标题 “# 标题” 开头，正文保持清晰结构。' },
        path: { type: 'string', description: '可选，知识库根目录内的相对 .md 路径；省略时自动用标题生成不冲突的文件名。' },
      },
      required: ['content'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: { note: noteSchema, syncScheduled: { type: 'boolean' } },
        required: ['note', 'syncScheduled'],
        additionalProperties: false,
      },
      render: (_args, value) => text([
        `已创建：${value.note.path}`,
        `标题：${value.note.title}`,
        `revision：${value.note.revision}`,
        value.syncScheduled ? '已排队自动同步到 GitHub。' : '自动同步已关闭，仅保存在本地。',
      ].join('\n')),
    },
    async execute(args) {
      assertObject(args)
      const note = await engine.createNote({
        content: stringArg(args, 'content', { allowEmpty: true }),
        path: args.path === undefined ? undefined : stringArg(args, 'path'),
      })
      return { note, syncScheduled: Boolean(engine.status().enabled) }
    },
  }))

  disposers.push(ctx.tools.register({
    name: 'tolaria_update',
    description: '整体替换一篇游戏笔记的 Markdown 原文，并排队自动同步到 GitHub。必须先读取笔记；expectedRevision 传上次读取得到的 revision。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '要更新的笔记路径。' },
        content: { type: 'string', description: '完整的新 Markdown 原文。请保留无关的 frontmatter、H1 和 wikilink。' },
        expectedRevision: { type: 'string', description: 'tolaria_read 或 tolaria_list 返回的最新 revision，用于防止覆盖别处的修改。' },
      },
      required: ['path', 'content', 'expectedRevision'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: { note: noteSchema, changed: { type: 'boolean' }, syncScheduled: { type: 'boolean' } },
        required: ['note', 'changed', 'syncScheduled'],
        additionalProperties: false,
      },
      render: (_args, value) => text([
        `${value.changed ? '已更新' : '内容未变化'}：${value.note.path}`,
        `标题：${value.note.title}`,
        `新的 revision：${value.note.revision}`,
        value.changed && value.syncScheduled ? '已排队自动同步到 GitHub。' : '',
      ].filter(Boolean).join('\n')),
    },
    async execute(args) {
      assertObject(args)
      const note = await engine.updateNote({
        path: stringArg(args, 'path'),
        content: stringArg(args, 'content', { allowEmpty: true }),
        expectedRevision: stringArg(args, 'expectedRevision'),
      })
      return { note, changed: note.changed, syncScheduled: Boolean(engine.status().enabled) }
    },
  }))

  disposers.push(ctx.tools.register({
    name: 'tolaria_delete',
    description: '永久删除游戏笔记库中的一篇 Markdown 笔记，并排队自动同步到 GitHub。仅在用户明确要求删除时使用。先用 tolaria_read 获取最新 revision。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '要删除的笔记路径。' },
        expectedRevision: { type: 'string', description: 'tolaria_read 返回的最新 revision。' },
      },
      required: ['path', 'expectedRevision'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          title: { type: 'string' },
          deletedAt: { type: 'string' },
          syncScheduled: { type: 'boolean' },
        },
        required: ['path', 'title', 'deletedAt', 'syncScheduled'],
        additionalProperties: false,
      },
      render: (_args, value) => text([
        `已删除：${value.path}`,
        `标题：${value.title}`,
        value.syncScheduled ? '已排队自动同步；Git 历史中仍可找回此前的版本。' : '自动同步已关闭。',
      ].join('\n')),
    },
    async execute(args) {
      assertObject(args)
      const deletion = await engine.deleteNote({
        path: stringArg(args, 'path'),
        expectedRevision: stringArg(args, 'expectedRevision'),
      })
      return { ...deletion, syncScheduled: Boolean(engine.status().enabled) }
    },
  }))

  disposers.push(ctx.tools.register({
    name: 'tolaria_sync',
    description: '立即执行一次游戏笔记库的 Git 同步（提交本地更改、拉取/合并 GitHub 更新、推送），返回最新状态。保存后本已自动排队同步，通常无需调用。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, status) => text(renderStatus(status)),
    },
    timeoutMs: 180000,
    async execute(args) {
      assertObject(args)
      return engine.syncNow()
    },
  }))

  return disposers
}

export { renderStatus, stateText }
