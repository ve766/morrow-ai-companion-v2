// Right-hand context rail (layout spec section C): auxiliary state only - never a
// general page container. Default content: working memory, emotional state,
// personality summary, active interests, reflection, cognitive activity.
// Single-item detail drawers (memory / emotion / personality dimension /
// message) open inside the rail, expose an explicit close (button + Esc), and
// closing restores the default sections without touching the central page.

import type { IpcResult } from '../../shared/contracts'
import type { MemoryRecord } from '../../memory/memory-domain'
import type { FeelingStateView } from '../../affective-state/feeling'
import type { InterestRecord, ReflectionFinding } from '../../self-model/self-model-domain'
import type { PersonalityProfile } from '../../shared/companion'
import { memoryDetailBody, emotionDetailBody } from './context-detail-bodies'

type DetailPayload = { title: string; body: HTMLElement }

let detailOpen = false
let lastFocus: Element | null = null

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

function mutedList(list: HTMLElement, message: string): void {
  list.replaceChildren(node('li', 'context-muted', message))
}

export function isDetailOpen(): boolean {
  return detailOpen
}

export function openDetail(payload: DetailPayload): void {
  const defaultPane = element<HTMLElement>('#context-rail-default')
  const detailPane = element<HTMLElement>('#context-rail-detail')
  const title = element<HTMLElement>('#context-detail-title')
  const body = element<HTMLElement>('#context-detail-body')
  title.textContent = payload.title
  body.replaceChildren(payload.body)
  defaultPane.hidden = true
  detailPane.hidden = false
  if (!detailOpen) {
    lastFocus = document.activeElement
    detailOpen = true
  }
  element<HTMLButtonElement>('#context-detail-close').focus()
}

export function closeDetail(): void {
  if (!detailOpen) return
  const defaultPane = element<HTMLElement>('#context-rail-default')
  const detailPane = element<HTMLElement>('#context-rail-detail')
  detailPane.hidden = true
  defaultPane.hidden = false
  detailOpen = false
  if (lastFocus instanceof HTMLElement) lastFocus.focus()
  lastFocus = null
}

export { dimensionDetailBody } from './context-detail-bodies'

function renderWorkingMemory(records: MemoryRecord[]): void {
  const list = element<HTMLUListElement>('#cr-working-memory-list')
  if (records.length === 0) {
    mutedList(list, '本机暂无有效记忆。')
    return
  }
  list.replaceChildren()
  for (const record of records.slice(0, 5)) {
    const text = record.currentText.length > 64 ? `${record.currentText.slice(0, 64)}…` : record.currentText
    const item = node('li', 'context-item context-clickable', text)
    item.dataset.memoryId = record.id
    item.dataset.memoryCurrentText = record.currentText
    item.dataset.memorySensitivity = record.sensitivity
    item.dataset.memoryUpdatedAt = record.updatedAt
    item.dataset.memoryStatus = record.status
    item.dataset.memorySourceCategory = record.sourceCategory
    item.title = '查看记忆详情'
    list.append(item)
  }
}

function renderEmotionalState(feeling: FeelingStateView): void {
  const body = element<HTMLElement>('#cr-emotional-state-body')
  if (!feeling.available) {
    body.replaceChildren(node('p', 'context-muted', '本地认知未启用：不运行感受计算，不保存结构化状态。'))
    return
  }
  const values = feeling.state.values
  body.replaceChildren()
  body.append(node('p', 'context-emotion-line', `效价 ${values.valence.toFixed(2)} · 激活 ${values.activation.toFixed(2)} · 张力 ${values.tension.toFixed(2)}`))
  for (const event of feeling.recentEvents.slice(0, 2)) {
    body.append(node('p', 'context-muted', `${event.type} · ${event.meaning}`))
  }
}
function renderPersonalitySummary(profile: PersonalityProfile): void {
  const body = element<HTMLElement>('#cr-personality-summary-body')
  body.replaceChildren(
    node('p', 'context-emotion-line', `温和 ${profile.warmth} · 直接 ${profile.directness} · 幽默 ${profile.humor}`),
    node('p', 'context-muted', profile.systemRules ? String(profile.systemRules) : '未设定自定义沟通偏好。')
  )
}

function renderInterests(interests: InterestRecord[]): void {
  const list = element<HTMLUListElement>('#cr-interests-list')
  if (interests.length === 0) {
    mutedList(list, '暂无活跃兴趣。')
    return
  }
  list.replaceChildren()
  for (const interest of interests.slice(0, 4)) {
    list.append(node('li', 'context-item', interest.label.length > 48 ? `${interest.label.slice(0, 48)}…` : interest.label))
  }
}

function renderReflection(findings: ReflectionFinding[]): void {
  const list = element<HTMLUListElement>('#cr-reflection-list')
  if (findings.length === 0) {
    mutedList(list, '最近没有反思结论。')
    return
  }
  list.replaceChildren()
  for (const finding of findings.slice(0, 3)) {
    list.append(node('li', 'context-item', finding.statement.length > 56 ? `${finding.statement.slice(0, 56)}…` : finding.statement))
  }
}

function renderCognitiveActivity(feeling: FeelingStateView): void {
  const body = element<HTMLElement>('#cr-cognitive-activity-body')
  if (!feeling.available) {
    body.replaceChildren(node('p', 'context-muted', '本地认知未启用。'))
    return
  }
  body.replaceChildren(node('p', 'context-emotion-line', `近期事件 ${feeling.eventCount} 条`))
}

async function latestReflectionFindings(): Promise<ReflectionFinding[]> {
  const runs = unwrap(await window.morrow.selfModel.listReflectionRuns())
  const latest = runs[0]
  if (!latest) return []
  return unwrap(await window.morrow.selfModel.listReflectionFindings({ runId: latest.id }))
}

async function refresh(): Promise<void> {
  try {
    const memories = unwrap(await window.morrow.memories.list())
    renderWorkingMemory(memories.filter((record) => record.status === 'active'))
  } catch {
    mutedList(element<HTMLUListElement>('#cr-working-memory-list'), '记忆状态不可用。')
  }
  try {
    renderEmotionalState(unwrap(await window.morrow.cognition.getFeelingState()))
  } catch {
    element<HTMLElement>('#cr-emotional-state-body').replaceChildren(node('p', 'context-muted', '情绪状态不可用。'))
  }
  try {
    renderPersonalitySummary(unwrap(await window.morrow.personality.get()))
  } catch {
    element<HTMLElement>('#cr-personality-summary-body').replaceChildren(node('p', 'context-muted', '人格状态不可用。'))
  }
  try {
    renderInterests(unwrap(await window.morrow.selfModel.listInterests()).filter((interest) => interest.status === 'active'))
  } catch {
    mutedList(element<HTMLUListElement>('#cr-interests-list'), '兴趣状态不可用。')
  }
  try {
    renderReflection(await latestReflectionFindings())
  } catch {
    mutedList(element<HTMLUListElement>('#cr-reflection-list'), '反思状态不可用。')
  }
  try {
    renderCognitiveActivity(unwrap(await window.morrow.cognition.getFeelingState()))
  } catch {
    element<HTMLElement>('#cr-cognitive-activity-body').replaceChildren(node('p', 'context-muted', '认知活动不可用。'))
  }
}
function recordFromItem(item: HTMLElement): MemoryRecord {
  // The list only carries the fields the drawer displays; the remaining
  // MemoryRecord fields are not read by memoryDetailBody.
  return {
    id: item.dataset.memoryId ?? '',
    currentText: item.dataset.memoryCurrentText ?? '',
    originalText: item.dataset.memoryCurrentText ?? '',
    sensitivity: (item.dataset.memorySensitivity ?? 'normal') as MemoryRecord['sensitivity'],
    status: (item.dataset.memoryStatus ?? 'active') as MemoryRecord['status'],
    sourceCategory: (item.dataset.memorySourceCategory ?? 'user_explicit_input') as MemoryRecord['sourceCategory'],
    updatedAt: item.dataset.memoryUpdatedAt ?? '',
    createdAt: item.dataset.memoryUpdatedAt ?? '',
    revision: 0,
    confidence: 1,
    lastConfirmedAt: null,
    archivedAt: null
  }
}

export function initializeContextRail(): void {
  element<HTMLButtonElement>('#context-detail-close').addEventListener('click', closeDetail)
  element<HTMLButtonElement>('#cr-emotion-detail-open').addEventListener('click', async () => {
    try {
      openDetail({ title: '情绪详情', body: emotionDetailBody(unwrap(await window.morrow.cognition.getFeelingState())) })
    } catch (error) {
      openDetail({ title: '情绪详情', body: node('p', 'context-detail-text', error instanceof Error ? error.message : '状态不可用') })
    }
  })
  element<HTMLUListElement>('#cr-working-memory-list').addEventListener('click', (event) => {
    const item = (event.target as HTMLElement).closest<HTMLElement>('.context-item[data-memory-id]')
    if (!item) return
    openDetail({ title: '记忆详情', body: memoryDetailBody(recordFromItem(item)) })
  })
  element<HTMLButtonElement>('#context-rail-collapse').addEventListener('click', () => {
    const rail = element<HTMLElement>('#context-rail')
    // Desktop: collapse the rail column. Medium widths: the rail is a
    // fixed drawer (CSS transform), so the button toggles drawer visibility
    // without ever resetting the central page (spec responsive section).
    const drawerMode = window.matchMedia('(max-width: 1280px)').matches
    if (drawerMode) {
      const opened = rail.classList.toggle('context-rail-open')
      element<HTMLButtonElement>('#context-rail-collapse').setAttribute('aria-expanded', opened ? 'true' : 'false')
      if (!opened && detailOpen) closeDetail()
      return
    }
    const collapsed = rail.classList.toggle('context-rail-collapsed')
    element<HTMLButtonElement>('#context-rail-collapse').setAttribute('aria-expanded', collapsed ? 'false' : 'true')
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && detailOpen) {
      const overlayActive = Boolean(document.querySelector('#overlay-root .overlay-backdrop, #popover-root .popover-panel'))
      if (!overlayActive) {
        event.preventDefault()
        closeDetail()
      }
    }
  })
  void refresh()
}
