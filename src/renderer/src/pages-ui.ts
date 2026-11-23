// Central page orchestration for the layout closure:
// - Discourse History: full central page (list, search, filter, rename,
//   favorite, delete via centered confirm dialog, click-to-load conversation);
// - Personality: full central management page; dimension detail opens in the
//   context rail, never inside the rail as a page;
// - Models / Providers: central management pages (cards moved from Settings,
//   all element IDs preserved);
// - Settings: internal category navigation that only swaps central content;
// - Global search dialog (Ctrl+K) jumping to central targets;
// - Notifications & account popovers near the top utility area;
// - New Discourse action.

import { applyView, type ViewName } from './shell-ui'
import { openDetail } from './context-rail'
import { dimensionDetailBody } from './context-detail-bodies'
import { closeTopOverlay, confirmDialog, openDialog, openPopover, showToast } from './overlays'
import type { IpcResult } from '../../shared/contracts'
import type { ConversationRecord, PersonalityProfile } from '../../shared/companion'
import type { ReflectionFinding } from '../../self-model/self-model-domain'

function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error(`Interface element unavailable: ${selector}`)
  return found
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag)
  item.className = className
  item.textContent = text
  return item
}

function go(view: ViewName): void {
  applyView(document, view)
}

// ---------- Discourse History (central page) ----------

interface HistoryEntry {
  conversation: ConversationRecord
  favorite: boolean
  customTitle: string | null
}

const historyEntries: HistoryEntry[] = []
let historyQuery = ''
let historyFavoritesOnly = false
let historyLoaded = false

function historyTitle(entry: HistoryEntry): string {
  return entry.customTitle ?? entry.conversation.title ?? `对话 ${entry.conversation.id.slice(0, 8)}`
}

function renderHistory(): void {
  const list = element<HTMLElement>('#history-list')
  const empty = element<HTMLElement>('#history-empty')
  const query = historyQuery.trim().toLowerCase()
  const visible = historyEntries.filter((entry) => {
    if (historyFavoritesOnly && !entry.favorite) return false
    if (!query) return true
    return historyTitle(entry).toLowerCase().includes(query)
  })
  list.replaceChildren()
  for (const entry of visible) {
    const row = node('div', 'history-row')
    row.dataset.conversationId = entry.conversation.id
    const openButton = node('button', 'history-open button button-quiet button-small', historyTitle(entry))
    openButton.type = 'button'
    openButton.dataset.action = 'open'
    const meta = node('span', 'history-meta', new Date(entry.conversation.updatedAt).toLocaleString('zh-CN'))
    const favoriteButton = node('button', 'history-favorite button button-quiet button-small', entry.favorite ? '★' : '☆')
    favoriteButton.type = 'button'
    favoriteButton.dataset.action = 'favorite'
    favoriteButton.setAttribute('aria-label', entry.favorite ? '取消收藏' : '收藏')
    const renameButton = node('button', 'button button-quiet button-small', '重命名')
    renameButton.type = 'button'
    renameButton.dataset.action = 'rename'
    const deleteButton = node('button', 'button button-danger button-small', '删除')
    deleteButton.type = 'button'
    deleteButton.dataset.action = 'delete'
    row.append(openButton, meta, favoriteButton, renameButton, deleteButton)
    list.append(row)
  }
  empty.hidden = visible.length > 0
}

async function loadHistory(force = false): Promise<void> {
  const list = element<HTMLElement>('#history-list')
  list.setAttribute('aria-busy', 'true')
  try {
    if (force || !historyLoaded) {
      const conversations = unwrap(await window.morrow.conversations.list())
      historyEntries.length = 0
      for (const conversation of conversations) historyEntries.push({ conversation, favorite: false, customTitle: null })
      historyLoaded = true
    }
    renderHistory()
  } catch (error) {
    const target = element<HTMLElement>('#history-feedback')
    target.textContent = error instanceof Error ? error.message : '历史加载失败'
    target.dataset.kind = 'error'
    target.hidden = false
  } finally {
    list.setAttribute('aria-busy', 'false')
  }
}

export async function openConversationInChat(conversationId: string): Promise<void> {
  const conversation = unwrap(await window.morrow.conversations.read({ conversationId }))
  const selector = element<HTMLSelectElement>('#conversation-select')
  const existing = Array.from(selector.options).find((option) => option.value === conversationId)
  if (!existing) {
    const option = document.createElement('option')
    option.value = conversationId
    option.textContent = conversation.conversation.title ?? conversationId.slice(0, 8)
    selector.append(option)
  }
  selector.value = conversationId
  selector.dispatchEvent(new Event('change', { bubbles: true }))
  go('chat')
}
function setupHistory(): void {
  element<HTMLButtonElement>('#history-refresh').addEventListener('click', () => void loadHistory(true))
  element<HTMLFormElement>('#history-search-form').addEventListener('submit', (event) => {
    event.preventDefault()
    historyQuery = element<HTMLInputElement>('#history-search-query').value
    renderHistory()
  })
  element<HTMLButtonElement>('#history-clear-search').addEventListener('click', () => {
    historyQuery = ''
    element<HTMLInputElement>('#history-search-query').value = ''
    renderHistory()
  })
  element<HTMLSelectElement>('#history-filter').addEventListener('change', (event) => {
    historyFavoritesOnly = (event.target as HTMLSelectElement).value === 'favorites'
    renderHistory()
  })
  element<HTMLElement>('#history-list').addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
    if (!button) return
    const row = button.closest<HTMLElement>('.history-row')
    if (!row) return
    const entry = historyEntries.find((candidate) => candidate.conversation.id === row.dataset.conversationId)
    if (!entry) return
    const action = button.dataset.action
    if (action === 'open') {
      await openConversationInChat(entry.conversation.id)
    } else if (action === 'favorite') {
      entry.favorite = !entry.favorite
      renderHistory()
      showToast(entry.favorite ? '已收藏该对话' : '已取消收藏', 'success')
    } else if (action === 'rename') {
      const input = document.createElement('input')
      input.type = 'text'
      input.maxLength = 120
      input.value = historyTitle(entry)
      input.className = 'overlay-input'
      openDialog({
        title: '重命名对话',
        body: input,
        actions: [{ label: '保存', kind: 'primary', autofocus: true }],
        onConfirm: async () => {
          entry.customTitle = input.value.trim() || null
          renderHistory()
          showToast('对话已重命名', 'success')
        }
      })
    } else if (action === 'delete') {
      confirmDialog({
        title: '删除这条对话？',
        message: `“${historyTitle(entry)}” 将从本机永久删除，此操作会进入删除记录且不会出现在普通备份中。`,
        confirmLabel: '确认删除',
        danger: true,
        onConfirm: async () => {
          await window.morrow.conversations.delete({ conversationId: entry.conversation.id })
          const index = historyEntries.indexOf(entry)
          if (index >= 0) historyEntries.splice(index, 1)
          renderHistory()
          showToast('对话已删除', 'success')
        }
      })
    }
  })
}
// ---------- Personality (central page; dimension detail in the rail) ----------

const DIMENSION_LABELS: Record<string, string> = {
  warmth: '温和程度',
  directness: '直接程度',
  humor: '幽默程度',
  disagreementStyle: '不同意见表达'
}

const DIMENSION_DESCRIPTIONS: Record<string, string> = {
  warmth: '控制在 0–100 之间，决定回应的亲和程度。它来自你的显式设定与后续调整，不是模型自行演化。',
  directness: '控制在 0–100 之间，决定表达观点的直接程度。',
  humor: '控制在 0–100 之间，决定幽默元素的比重。',
  disagreementStyle: '决定 Morrow 表达不同意见的方式：委婉、平衡或直接。'
}

const STYLE_NAMES: Record<string, string> = { gentle: '委婉', balanced: '平衡', direct: '直接' }

let personalityCache: PersonalityProfile | null = null

async function loadPersonalityPage(): Promise<void> {
  const profile = unwrap(await window.morrow.personality.get())
  personalityCache = profile
  const form = element<HTMLFormElement>('#personality-page-form')
  const warmth = form.querySelector<HTMLInputElement>('#pp-warmth')
  const directness = form.querySelector<HTMLInputElement>('#pp-directness')
  const humor = form.querySelector<HTMLInputElement>('#pp-humor')
  const disagreement = form.querySelector<HTMLSelectElement>('#pp-disagreement')
  const rules = form.querySelector<HTMLTextAreaElement>('#pp-rules')
  if (warmth) warmth.value = String(profile.warmth)
  if (directness) directness.value = String(profile.directness)
  if (humor) humor.value = String(profile.humor)
  if (disagreement) disagreement.value = profile.disagreementStyle
  if (rules) rules.value = profile.systemRules
  element<HTMLElement>('#pd-warmth-value').textContent = String(profile.warmth)
  element<HTMLElement>('#pd-directness-value').textContent = String(profile.directness)
  element<HTMLElement>('#pd-humor-value').textContent = String(profile.humor)
  element<HTMLElement>('#pd-disagreement-value').textContent = STYLE_NAMES[profile.disagreementStyle] ?? profile.disagreementStyle
  element<HTMLElement>('#personality-page-version').textContent = `版本 ${profile.version}`
  const revisions = unwrap(await window.morrow.personality.history())
  const historyList = element<HTMLElement>('#personality-page-history')
  historyList.replaceChildren()
  for (const revision of revisions.slice(0, 10)) {
    const label = `v${revision.version} · ${revision.changeType === 'user_edit' ? '用户编辑' : '恢复'} · ${new Date(revision.createdAt).toLocaleString('zh-CN')}`
    historyList.append(node('li', 'personality-history-item', label))
  }
}
function setupPersonalityPage(): void {
  const form = element<HTMLFormElement>('#personality-page-form')
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const state = element<HTMLElement>('#personality-page-save-state')
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')
    if (submit) submit.disabled = true
    try {
      personalityCache = unwrap(await window.morrow.personality.save({
        warmth: Number(form.querySelector<HTMLInputElement>('#pp-warmth')?.value ?? 50),
        directness: Number(form.querySelector<HTMLInputElement>('#pp-directness')?.value ?? 50),
        humor: Number(form.querySelector<HTMLInputElement>('#pp-humor')?.value ?? 20),
        disagreementStyle: (form.querySelector<HTMLSelectElement>('#pp-disagreement')?.value ?? 'balanced') as PersonalityProfile['disagreementStyle'],
        systemRules: form.querySelector<HTMLTextAreaElement>('#pp-rules')?.value ?? ''
      }))
      state.textContent = '已保存新版本。'
      await loadPersonalityPage()
      showToast('人格设置已保存', 'success')
    } catch (error) {
      state.textContent = error instanceof Error ? error.message : '保存失败'
    } finally {
      if (submit) submit.disabled = false
    }
  })
  for (const range of ['pp-warmth', 'pp-directness', 'pp-humor'] as const) {
    form.querySelector<HTMLInputElement>(`#${range}`)?.addEventListener('input', (event) => {
      const output = form.querySelector<HTMLOutputElement>(`#${range}-value`)
      if (output) output.textContent = (event.target as HTMLInputElement).value
    })
  }
  element<HTMLElement>('#personality-dimension-grid').addEventListener('click', async (event) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>('.personality-dimension-card[data-dimension]')
    if (!card) return
    const dimension = card.dataset.dimension ?? ''
    if (!personalityCache) {
      try {
        personalityCache = unwrap(await window.morrow.personality.get())
      } catch (error) {
        openDetail({ title: '维度详情', body: node('p', 'context-detail-text', error instanceof Error ? error.message : '人格状态不可用') })
        return
      }
    }
    const value = dimension === 'disagreementStyle'
      ? STYLE_NAMES[personalityCache.disagreementStyle] ?? personalityCache.disagreementStyle
      : String((personalityCache as unknown as Record<string, number>)[dimension])
    let history: string[] = []
    try {
      const revisions = unwrap(await window.morrow.personality.history())
      history = revisions.slice(0, 5).map((revision) => `v${revision.version} · ${revision.changeType === 'user_edit' ? '用户编辑' : '恢复'} · ${new Date(revision.createdAt).toLocaleString('zh-CN')}`)
    } catch {
      history = []
    }
    openDetail({
      title: `${DIMENSION_LABELS[dimension] ?? dimension} 详情`,
      body: dimensionDetailBody(DIMENSION_LABELS[dimension] ?? dimension, value, DIMENSION_DESCRIPTIONS[dimension] ?? '', history)
    })
  })
  element<HTMLButtonElement>('#personality-growth-rollback').addEventListener('click', async () => {
    // The rollback contract requires a dimension; try each numeric dimension
    // once and report the first real rollback (no fabricated success).
    const dimensions: Array<'warmth' | 'directness' | 'humor'> = ['warmth', 'directness', 'humor']
    let rolledBack = false
    let lastError: string | null = null
    for (const dimension of dimensions) {
      try {
        const result = unwrap(await window.morrow.personality.growthRollback({ dimension }))
        if (result === true) {
          rolledBack = true
          break
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : null
      }
    }
    if (rolledBack) {
      showToast('已回滚最近一次成长调整', 'success')
      await loadPersonalityPage()
    } else {
      showToast(lastError ? `回滚失败：${lastError}` : '没有可回滚的成长调整', 'info')
    }
  })
}
// ---------- Settings internal category navigation (central only) ----------

function applySettingsSection(section: string): void {
  for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('.settings-nav-item[data-settings-section]'))) {
    const active = button.dataset.settingsSection === section
    button.classList.toggle('active', active)
    if (active) button.setAttribute('aria-current', 'true')
    else button.removeAttribute('aria-current')
  }
  for (const pane of Array.from(document.querySelectorAll<HTMLElement>('.settings-section[data-settings-section]'))) {
    pane.classList.toggle('active', pane.dataset.settingsSection === section)
    pane.hidden = pane.dataset.settingsSection !== section
  }
}

async function refreshPrivacyState(): Promise<void> {
  const target = element<HTMLElement>('#privacy-provider-state')
  try {
    const provider = unwrap(await window.morrow.providers.get())
    target.textContent = provider && provider.enabled
      ? '当前状态：云请求已启用；密钥保存在本机安全存储，每次发送都会弹出系统确认。'
      : '当前状态：云请求未启用；Morrow 保持完全本机运行。'
  } catch {
    target.textContent = '当前状态：Provider 状态不可用（可能尚未确认安全存储）。'
  }
}

async function refreshNotificationsState(): Promise<void> {
  const target = element<HTMLElement>('#settings-notifications-state')
  try {
    const snapshot = unwrap(await window.morrow.reminders.getSnapshot())
    target.textContent = snapshot.settings.enabled
      ? '提醒：启用中（可随时暂停或静音一小时）。'
      : '提醒：已停用。'
  } catch {
    target.textContent = '提醒状态不可用。'
  }
}

function setupSettingsSections(): void {
  element<HTMLElement>('.settings-nav').addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.settings-nav-item[data-settings-section]')
    if (!button) return
    applySettingsSection(button.dataset.settingsSection ?? 'general')
  })
  for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-open-view]'))) {
    button.addEventListener('click', () => go((button.dataset.openView ?? 'chat') as ViewName))
  }
  // Appearance: real theme switching persisted to localStorage.
  const themeInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="appearance-theme"]'))
  const savedTheme = window.localStorage.getItem('morrow-appearance-theme') ?? 'system'
  for (const input of themeInputs) input.checked = input.value === savedTheme
  const applyTheme = (): void => {
    const value = themeInputs.find((input) => input.checked)?.value ?? 'system'
    document.body.dataset.theme = value
    window.localStorage.setItem('morrow-appearance-theme', value)
  }
  applyTheme()
  for (const input of themeInputs) input.addEventListener('change', () => {
    applyTheme()
    showToast('外观已更新', 'success')
  })
  // Notifications quick actions (real reminder IPC, same channels as Work page).
  element<HTMLButtonElement>('#settings-mute-reminders').addEventListener('click', async () => {
    try {
      unwrap(await window.morrow.reminders.muteForOneHour())
      showToast('提醒已静音一小时', 'success')
      await refreshNotificationsState()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败', 'error')
    }
  })
  element<HTMLButtonElement>('#settings-unmute-reminders').addEventListener('click', async () => {
    try {
      unwrap(await window.morrow.reminders.unmute())
      showToast('提醒已恢复', 'success')
      await refreshNotificationsState()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败', 'error')
    }
  })
  // About: real app info.
  void (async () => {
    try {
      const info = unwrap(await window.morrow.getAppInfo())
      element<HTMLElement>('#about-version').textContent = `版本 ${info.version} · Electron ${info.electronVersion} · ${info.platform}`
    } catch {
      element<HTMLElement>('#about-version').textContent = '版本信息不可用。'
    }
  })()
}
// ---------- Global search dialog (Ctrl+K) ----------

async function latestReflectionFindings(): Promise<ReflectionFinding[]> {
  const runs = unwrap(await window.morrow.selfModel.listReflectionRuns())
  const latest = runs[0]
  if (!latest) return []
  return unwrap(await window.morrow.selfModel.listReflectionFindings({ runId: latest.id }))
}

interface SearchTarget { kind: 'conversation' | 'memory' | 'reflection'; label: string; detail: string; run: () => Promise<void> }

async function collectSearchTargets(query: string): Promise<SearchTarget[]> {
  const targets: SearchTarget[] = []
  try {
    const conversations = unwrap(await window.morrow.conversations.list())
    for (const conversation of conversations.slice(0, 10)) {
      const title = conversation.title ?? conversation.id.slice(0, 8)
      if (!title.toLowerCase().includes(query)) continue
      targets.push({
        kind: 'conversation',
        label: `会话：${title}`,
        detail: '打开该对话（中央 Chat 页）',
        run: async () => {
          await loadHistory(false)
          await openConversationInChat(conversation.id)
        }
      })
    }
  } catch { /* conversations unavailable - omit */ }
  try {
    const memories = unwrap(await window.morrow.memories.search({ query }))
    for (const memory of memories.slice(0, 10)) {
      targets.push({
        kind: 'memory',
        label: `记忆：${memory.currentText.slice(0, 56)}`,
        detail: `打开记忆海洋（${memory.sensitivity}）`,
        run: async () => {
          go('memory')
          element<HTMLElement>('#memory-list').scrollIntoView?.({ block: 'start' })
        }
      })
    }
  } catch { /* memories unavailable - omit */ }
  try {
    const reflections = await latestReflectionFindings()
    for (const finding of reflections) {
      if (!finding.statement.toLowerCase().includes(query)) continue
      targets.push({
        kind: 'reflection',
        label: `反思：${finding.statement.slice(0, 48)}`,
        detail: '打开人格页并查看反思',
        run: async () => {
          go('personality')
          await loadPersonalityPage()
        }
      })
    }
  } catch { /* reflections unavailable - omit */ }
  return targets
}

function setupGlobalSearch(): void {
  element<HTMLButtonElement>('#global-search-trigger').addEventListener('click', () => {
    const wrapper = document.createElement('div')
    wrapper.className = 'global-search-panel'
    const input = document.createElement('input')
    input.type = 'search'
    input.maxLength = 256
    input.placeholder = '搜索会话、记忆与反思…'
    input.className = 'overlay-input'
    const results = document.createElement('div')
    results.className = 'global-search-results'
    wrapper.append(input, results)
    openDialog({ title: '全局搜索', body: wrapper })
    input.focus()
    let token = 0
    input.addEventListener('input', async () => {
      const current = ++token
      const query = input.value.trim().toLowerCase()
      results.replaceChildren()
      if (!query) return
      const targets = await collectSearchTargets(query)
      if (current !== token) return
      if (targets.length === 0) {
        results.append(node('p', 'context-muted', '没有匹配结果。'))
        return
      }
      for (const target of targets) {
        const button = node('button', 'global-search-result', '')
        button.type = 'button'
        button.append(node('span', 'global-search-label', target.label), node('span', 'global-search-detail', target.detail))
        button.addEventListener('click', () => {
          closeTopOverlay()
          void target.run()
        })
        results.append(button)
      }
    })
  })
}
// ---------- Notifications & account popovers (top area, never central) ----------

function setupPopovers(): void {
  const trigger = element<HTMLButtonElement>('#notifications-trigger')
  trigger.addEventListener('click', async () => {
    const content = document.createElement('div')
    content.className = 'popover-content'
    const items = node('ul', 'popover-list')
    let count = 0
    try {
      const pending = unwrap(await window.morrow.continuity.listPendingItems())
      for (const item of pending.slice(0, 5)) {
        items.append(node('li', 'popover-item', `待确认：${item.summary.slice(0, 60)}`))
        count += 1
      }
    } catch { /* pending unavailable */ }
    try {
      const snapshot = unwrap(await window.morrow.reminders.getSnapshot())
      items.append(node('li', 'popover-item', snapshot.settings.enabled ? '提醒：启用中' : '提醒：已停用'))
    } catch { /* reminders unavailable */ }
    if (count === 0) items.append(node('li', 'popover-item popover-muted', '没有需要确认的事项。'))
    const markRead = node('button', 'button button-secondary button-small', '全部标记已读')
    markRead.type = 'button'
    markRead.addEventListener('click', () => {
      element<HTMLElement>('#notifications-count').hidden = true
      items.replaceChildren(node('li', 'popover-item popover-muted', '已全部标记为已读（本会话）。'))
    })
    content.append(items, markRead)
    openPopover({ title: '通知', content })
    element<HTMLElement>('#notifications-count').hidden = true
  })
  const accountTrigger = element<HTMLButtonElement>('#account-trigger')
  accountTrigger.addEventListener('click', async () => {
    const content = document.createElement('div')
    content.className = 'popover-content'
    content.append(node('p', 'popover-item', '本机模式：无云端账号。'))
    try {
      const info = unwrap(await window.morrow.getAppInfo())
      content.append(node('p', 'popover-item', `版本 ${info.version} · ${info.platform}`))
    } catch { /* app info unavailable */ }
    content.append(node('p', 'popover-item popover-muted', '数据只保存在这台电脑的应用数据目录。'))
    const openSettings = node('button', 'button button-secondary button-small', '打开设置（中央页面）')
    openSettings.type = 'button'
    openSettings.addEventListener('click', () => {
      closeTopOverlay()
      go('settings')
    })
    content.append(openSettings)
    openPopover({ title: '账户', content })
  })
}

// ---------- New Discourse ----------

function setupNewDiscourse(): void {
  element<HTMLButtonElement>('#new-discourse').addEventListener('click', async () => {
    try {
      const conversation = unwrap(await window.morrow.conversations.create())
      await openConversationInChat(conversation.id)
      showToast('已创建新对话', 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '创建对话失败', 'error')
    }
  })
}

// ---------- Public entry ----------

export function initializePages(): void {
  setupHistory()
  setupPersonalityPage()
  setupSettingsSections()
  setupGlobalSearch()
  setupPopovers()
  setupNewDiscourse()
  void loadHistory(false)
  // The personality page shows real profile data on first arrival; load it
  // eagerly so dimension cards and the version line are ready.
  void loadPersonalityPage().catch(() => {
    // The page surfaces the real error when the user opens the dimension
    // detail; an eager-load failure must not break shell initialization.
  })
}
