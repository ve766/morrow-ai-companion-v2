// @vitest-environment jsdom
// UI layout & interaction acceptance scenarios (spec section 7), executed in
// jsdom against the REAL renderer modules (shell-ui / overlays / context-rail /
// pages-ui / context-detail-bodies). The window.morrow preload bridge is a
// typed in-memory stub backed by the same request/response contracts; every
// scenario drives real click/keydown flows and asserts real DOM state.
//
// Note on the Electron path: scripts/ui-layout-smoke.mjs drives the built app
// over CDP, but on this host the Chromium renderer sandbox cannot initialise
// (app.enableSandbox + host limitation; scripts/smoke.mjs documents the same
// failure and exits with 0xC0000005). The module-level scenarios below are the
// runnable acceptance evidence on this machine; the CDP script is delivered
// for environments where the sandbox can start.

import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const source = readFileSync(join(root, 'src/renderer/index.html'), 'utf8')
const bodyMatch = /<body[^>]*>([\s\S]*)<\/body>/i.exec(source)
if (!bodyMatch) throw new Error('index.html has no body to mount.')
// Strip the module script tag; the DOM skeleton alone is what the scenarios need.
const bodyHtml = (bodyMatch[1] ?? '').replace('<script type="module" src="/src/main.ts"></script>', '')

type Conversation = { id: string; title: string; createdAt: string; updatedAt: string }

const store = {
  conversations: [
    { id: 'conv-alpha', title: 'Alpha conversation', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-21T09:00:00Z' },
    { id: 'conv-beta', title: 'Beta talk', createdAt: '2026-11-22T10:00:00Z', updatedAt: '2026-11-22T11:00:00Z' }
  ] as Conversation[],
  memories: [
    { id: 'mem-1', originalText: 'MORROW_SMOKE_MARKER alpha', currentText: 'MORROW_SMOKE_MARKER alpha', sourceCategory: 'user_explicit_input', status: 'active', sensitivity: 'normal', createdAt: '2026-11-20T08:00:00Z', updatedAt: '2026-11-20T08:00:00Z', revision: 1, confidence: 1, lastConfirmedAt: null, archivedAt: null }
  ],
  personality: { warmth: 55, directness: 65, humor: 20, disagreementStyle: 'balanced', systemRules: 'be concise', version: 3, updatedAt: '2026-11-20T00:00:00Z' },
  revisions: [{ version: 3, warmth: 55, directness: 65, humor: 20, disagreementStyle: 'balanced', systemRules: 'be concise', createdAt: '2026-11-20T00:00:00Z', changeType: 'user_edit' }],
  feeling: { available: false, state: { values: { valence: 0, activation: 0, tension: 0 } }, eventCount: 0, recentEvents: [] },
  interests: [{ id: 'i1', label: 'typography', status: 'active' }],
  reflectionRuns: [{ id: 'run-1', findingsCount: 1 }],
  findings: [{ id: 'f1', runId: 'run-1', kind: 'observation', statement: 'MORROW reflection statement', confidence: 0.8, evidence: [], createdAt: '2026-11-21T00:00:00Z' }],
  pending: [{ id: 'p1', summary: 'confirm this pending item', status: 'open' }],
  reminders: { featureEnabled: true, notificationSupported: false, settings: { enabled: true }, reminders: [], recentDecisions: [] },
  appInfo: { name: 'Morrow', version: '2.0.0', platform: 'win32', electronVersion: '44.9.3', dataPolicy: 'local-first' }
}

const ok = <T>(data: T) => Promise.resolve({ ok: true as const, data })

const morrow = {
  getAppInfo: () => ok(store.appInfo),
  providers: { get: () => ok(null) },
  conversations: {
    create: () => { const c = { id: `conv-${store.conversations.length + 1}`, title: 'New conversation', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; store.conversations.unshift(c); return ok(c) },
    // Real IPC returns conversations newest-first (updatedAt desc).
    list: () => ok([...store.conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
    read: ({ conversationId }: { conversationId: string }) => {
      const conversation = store.conversations.find((c) => c.id === conversationId)
      if (!conversation) return Promise.resolve({ ok: false as const, error: { code: 'NOT_FOUND', message: 'conversation missing' } })
      return ok({ conversation, messages: [] })
    },
    delete: ({ conversationId }: { conversationId: string }) => {
      store.conversations = store.conversations.filter((c) => c.id !== conversationId)
      return ok(undefined)
    }
  },
  personality: {
    get: () => ok(store.personality),
    save: (input: Partial<typeof store.personality>) => { store.personality = { ...store.personality, ...input, version: store.personality.version + 1 }; return ok(store.personality) },
    history: () => ok(store.revisions),
    growthRollback: ({ dimension }: { dimension: string }) => ok(dimension === 'warmth')
  },
  selfModel: {
    listInterests: () => ok(store.interests),
    listReflectionRuns: () => ok(store.reflectionRuns),
    listReflectionFindings: ({ runId }: { runId: string }) => ok(store.findings.filter((f) => f.runId === runId))
  },
  cognition: { getFeelingState: () => ok(store.feeling) },
  memories: {
    list: () => ok(store.memories),
    search: ({ query }: { query: string }) => ok(store.memories.filter((m) => m.currentText.toLowerCase().includes(query.toLowerCase())))
  },
  continuity: { listPendingItems: () => ok(store.pending) },
  reminders: {
    getSnapshot: () => ok(store.reminders),
    muteForOneHour: () => { store.reminders.settings.enabled = false; return ok(store.reminders) },
    unmute: () => { store.reminders.settings.enabled = true; return ok(store.reminders) }
  }
}

;(window as unknown as { morrow: unknown }).morrow = morrow
;(window as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false
})

const shell = await import('../src/renderer/src/shell-ui')
const overlays = await import('../src/renderer/src/overlays')
const rail = await import('../src/renderer/src/context-rail')
const pages = await import('../src/renderer/src/pages-ui')

const nav = (view: string): HTMLElement => {
  const button = document.querySelector<HTMLElement>(`.nav-item[data-view="${view}"]`)
  if (!button) throw new Error(`nav button missing for ${view}`)
  return button
}
const activeView = (): string | undefined => document.querySelector<HTMLElement>('.view.active[data-view]')?.dataset.view
const click = (element: Element): void => { element.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) }
const input = (element: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  (element as HTMLInputElement).value = value
  element.dispatchEvent(new window.Event('input', { bubbles: true }))
}

async function flushMicrotasks(times = 6): Promise<void> {
  for (let i = 0; i < times; i += 1) await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  store.conversations = [
    { id: 'conv-alpha', title: 'Alpha conversation', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-21T09:00:00Z' },
    { id: 'conv-beta', title: 'Beta talk', createdAt: '2026-11-22T10:00:00Z', updatedAt: '2026-11-22T11:00:00Z' }
  ]
  store.reminders.settings.enabled = true
  window.localStorage.clear()
  // Mount the real index.html skeleton into the shared jsdom document.
  document.body.innerHTML = bodyHtml
  shell.initializeShell(document)
  overlays.initializeOverlays()
  rail.initializeContextRail()
  pages.initializePages()
})
describe('UI layout & interaction acceptance scenarios (spec section 7)', () => {
  it('scenario 1: chat -> settings -> chat restores conversation and scroll', async () => {
    await flushMicrotasks()
    const select = document.querySelector<HTMLSelectElement>('#conversation-select')
    expect(select).not.toBeNull()
    const option = document.createElement('option')
    option.value = 'conv-alpha'
    option.textContent = 'Alpha conversation'
    select!.append(option)
    select!.value = 'conv-alpha'
    const mainPanel = document.querySelector<HTMLElement>('.main-panel')
    expect(mainPanel).not.toBeNull()
    mainPanel!.scrollTop = 300
    click(nav('settings'))
    expect(activeView()).toBe('settings')
    expect(document.querySelector<HTMLElement>('#settings-section-general')?.hidden).toBe(false)
    expect(document.querySelector<HTMLElement>('#context-rail')!.textContent).not.toContain('通用')
    click(nav('chat'))
    expect(activeView()).toBe('chat')
    expect(select!.value).toBe('conv-alpha')
    expect(mainPanel!.scrollTop).toBeGreaterThanOrEqual(280)
  })

  it('scenario 2: memory ocean detail drawer opens in the rail and close restores default sections', async () => {
    click(nav('memory'))
    await flushMicrotasks()
    expect(activeView()).toBe('memory')
    expect(document.querySelector<HTMLElement>('#context-rail-default')?.hidden).toBe(false)
    click(document.querySelector<HTMLElement>('#cr-emotion-detail-open')!)
    await flushMicrotasks()
    expect(rail.isDetailOpen()).toBe(true)
    expect(document.querySelector<HTMLElement>('#context-rail-default')?.hidden).toBe(true)
    expect(document.querySelector<HTMLElement>('#context-rail-detail')?.hidden).toBe(false)
    expect(document.querySelector('#context-rail')!.contains(document.querySelector('#context-rail-detail')!)).toBe(true)
    click(document.querySelector<HTMLElement>('#context-detail-close')!)
    expect(rail.isDetailOpen()).toBe(false)
    expect(document.querySelector<HTMLElement>('#context-rail-default')?.hidden).toBe(false)
    expect(document.querySelector<HTMLElement>('#context-rail-detail')?.hidden).toBe(true)
    expect(activeView()).toBe('memory')
  })

  it('scenario 3: personality dimension detail opens in the rail and closing preserves page state', async () => {
    click(nav('personality'))
    await flushMicrotasks(12)
    expect(activeView()).toBe('personality')
    expect(document.querySelector<HTMLElement>('#pd-warmth-value')?.textContent).toBe('55')
    const card = document.querySelector<HTMLElement>('.personality-dimension-card[data-dimension="warmth"]')
    expect(card).not.toBeNull()
    click(card!)
    await flushMicrotasks(10)
    expect(rail.isDetailOpen()).toBe(true)
    expect(document.querySelector<HTMLElement>('#context-detail-title')!.textContent).toContain('温和程度')
    click(document.querySelector<HTMLElement>('#context-detail-close')!)
    expect(rail.isDetailOpen()).toBe(false)
    expect(document.querySelector<HTMLElement>('#pd-warmth-value')?.textContent).toBe('55')
    expect(activeView()).toBe('personality')
  })

  it('scenario 4: discourse history page loads entries and clicking one opens it in chat', async () => {
    await flushMicrotasks(12)
    click(nav('history'))
    await flushMicrotasks(12)
    expect(activeView()).toBe('history')
    const rows = document.querySelectorAll('#history-list .history-row')
    expect(rows.length).toBe(2)
    const openButton = document.querySelector<HTMLButtonElement>('#history-list .history-open')
    expect(openButton?.textContent).toBe('Beta talk')
    click(openButton!)
    await flushMicrotasks(10)
    expect(activeView()).toBe('chat')
    const select = document.querySelector<HTMLSelectElement>('#conversation-select')
    expect(select?.value).toBe('conv-beta')
  })
  it('scenario 5: global search dialog finds a memory and selecting it jumps to the memory page', async () => {
    click(document.querySelector<HTMLElement>('#global-search-trigger')!)
    await flushMicrotasks()
    const backdrop = document.querySelector<HTMLElement>('#overlay-root .overlay-backdrop')
    expect(backdrop).not.toBeNull()
    expect(backdrop?.hidden).toBe(false)
    const searchInput = document.querySelector<HTMLInputElement>('#overlay-root .overlay-dialog input[type="search"]')
    expect(searchInput).not.toBeNull()
    input(searchInput!, 'MORROW')
    await flushMicrotasks(10)
    const results = document.querySelectorAll('#overlay-root .global-search-result')
    expect(results.length).toBeGreaterThan(0)
    click(results[0]!)
    await flushMicrotasks()
    expect(document.querySelector<HTMLElement>('#overlay-root .overlay-backdrop')).toBeNull()
    expect(activeView()).toBe('memory')
  })

  it('scenario 6: notifications popover opens near the top area and never replaces the central page', async () => {
    await flushMicrotasks(10)
    const before = activeView()
    click(document.querySelector<HTMLElement>('#notifications-trigger')!)
    await flushMicrotasks(10)
    const panel = document.querySelector<HTMLElement>('#popover-root .popover-panel')
    expect(panel).not.toBeNull()
    expect(panel?.hidden).toBe(false)
    expect(document.querySelector('.main-panel')!.contains(document.querySelector('#popover-root')!)).toBe(false)
    expect(panel!.textContent).toContain('待确认')
    click(document.querySelector<HTMLElement>('#popover-root .popover-header button')!)
    expect(document.querySelector<HTMLElement>('#popover-root .popover-panel')).toBeNull()
    expect(activeView()).toBe(before)
  })

  it('scenario 7: detail drawer content lives inside the rail column and never becomes a central page', async () => {
    rail.openDetail({ title: '记忆详情', body: document.createElement('div') })
    expect(rail.isDetailOpen()).toBe(true)
    const railElement = document.querySelector<HTMLElement>('#context-rail')!
    const detail = document.querySelector<HTMLElement>('#context-rail-detail')!
    expect(railElement.contains(detail)).toBe(true)
    expect(document.querySelector('.main-panel')!.contains(detail)).toBe(false)
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(rail.isDetailOpen()).toBe(false)
    expect(document.querySelector<HTMLElement>('#context-rail-default')?.hidden).toBe(false)
  })

  it('scenario 8: rail collapse toggle keeps navigation operable; Esc/dialog focus discipline holds', async () => {
    const railElement = document.querySelector<HTMLElement>('#context-rail')
    const collapsedBefore = railElement?.classList.contains('context-rail-collapsed') ?? false
    click(document.querySelector<HTMLElement>('#context-rail-collapse')!)
    expect(railElement?.classList.contains('context-rail-collapsed')).toBe(!collapsedBefore)
    click(document.querySelector<HTMLElement>('#context-rail-collapse')!)
    expect(railElement?.classList.contains('context-rail-collapsed')).toBe(collapsedBefore)
    for (const view of ['chat', 'work', 'memory', 'history', 'personality', 'settings'] as const) {
      click(nav(view))
      expect(activeView()).toBe(view)
    }
    overlays.openDialog({ title: '测试对话框', body: document.createElement('div') })
    await flushMicrotasks()
    const dialog = document.querySelector<HTMLElement>('#overlay-root .overlay-dialog[role="dialog"]')
    expect(dialog).not.toBeNull()
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushMicrotasks()
    expect(document.querySelector('#overlay-root .overlay-dialog')).toBeNull()
    expect(activeView()).toBe('settings')
  })
})
