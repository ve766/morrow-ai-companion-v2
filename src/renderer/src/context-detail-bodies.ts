// Single-item detail bodies shared by the context rail and the central pages
// (layout spec section C): a detail drawer only ever hosts ONE memory / emotion /
// personality dimension / message, never a full management page.

import type { MemoryRecord } from '../../memory/memory-domain'
import type { FeelingStateView } from '../../affective-state/feeling'

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag)
  item.className = className
  item.textContent = text
  return item
}

function sensitivityName(value: MemoryRecord['sensitivity']): string {
  if (value === 'sensitive') return '敏感（默认不发送给云模型）'
  if (value === 'personal') return '个人信息'
  return '普通'
}

export function memoryDetailBody(record: MemoryRecord): HTMLElement {
  const wrapper = document.createElement('div')
  wrapper.append(
    node('p', 'context-detail-fact', `状态：${record.status === 'active' ? '有效' : '已撤销'}`),
    node('p', 'context-detail-fact', `敏感级别：${sensitivityName(record.sensitivity)}`),
    node('p', 'context-detail-fact', `更新时间：${record.updatedAt}`),
    node('p', 'context-detail-fact', `来源类别：${record.sourceCategory}`),
    node('p', 'context-detail-text', record.currentText)
  )
  return wrapper
}

export function emotionDetailBody(feeling: FeelingStateView): HTMLElement {
  const wrapper = document.createElement('div')
  if (!feeling.available) {
    wrapper.append(node('p', 'context-detail-text', '本地认知未启用：Morrow 不运行感受计算，也不保存结构化状态。这不会影响对话功能。'))
    return wrapper
  }
  const values = feeling.state.values
  wrapper.append(
    node('p', 'context-detail-fact', `效价 valence：${values.valence.toFixed(2)}（-1 至 1）`),
    node('p', 'context-detail-fact', `激活 activation：${values.activation.toFixed(2)}`),
    node('p', 'context-detail-fact', `张力 tension：${values.tension.toFixed(2)}`),
    node('p', 'context-detail-fact', `近期事件：${feeling.eventCount} 条`)
  )
  for (const event of feeling.recentEvents.slice(0, 4)) {
    wrapper.append(node('p', 'context-detail-text', `${event.occurredAt} · ${event.type} · ${event.meaning}`))
  }
  return wrapper
}

export function dimensionDetailBody(name: string, value: string, description: string, history: string[]): HTMLElement {
  const wrapper = document.createElement('div')
  wrapper.append(
    node('p', 'context-detail-fact', `当前：${value}`),
    node('p', 'context-detail-text', description)
  )
  wrapper.append(node('h4', 'context-detail-heading', '历史与来源'))
  if (history.length === 0) {
    wrapper.append(node('p', 'context-muted', '尚无版本记录。'))
    return wrapper
  }
  const list = document.createElement('ol')
  list.className = 'context-detail-history'
  for (const item of history) list.append(node('li', 'context-detail-history-item', item))
  wrapper.append(list)
  return wrapper
}
