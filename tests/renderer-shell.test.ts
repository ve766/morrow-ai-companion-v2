// Unit tests for the extended shell navigation (layout spec §一.A, §四, §六.4):
// active-state correctness across the eight central views, scroll position
// retention across page switches, and the rule that Models/Providers are
// central-only destinations (they have views but no rail button).

import { describe, expect, it } from 'vitest'
import { applyView, initializeShell, type ViewName } from '../src/renderer/src/shell-ui'

const ALL_VIEWS: readonly ViewName[] = ['chat', 'work', 'history', 'memory', 'personality', 'settings', 'models', 'providers']
const NAV_VIEWS: readonly ViewName[] = ['chat', 'work', 'history', 'memory', 'personality', 'settings']

interface FakeElement {
  hidden: boolean
  classes: Set<string>
  attributes: Map<string, string>
  listeners: Map<string, Array<() => void>>
  scrollTop: number
  dataset: Record<string, string | undefined>
  classList: {
    toggle: (name: string, force?: boolean) => boolean
    add: (name: string) => void
    remove: (name: string) => void
    contains: (name: string) => boolean
  }
  addEventListener: (type: string, handler: () => void) => void
  setAttribute: (name: string, value: string) => void
  removeAttribute: (name: string) => void
}

function fakeElement(dataset: Record<string, string> = {}): FakeElement {
  const classes = new Set<string>()
  const attributes = new Map<string, string>()
  const listeners = new Map<string, Array<() => void>>()
  const element: FakeElement = {
    hidden: false,
    classes,
    attributes,
    listeners,
    scrollTop: 0,
    dataset,
    classList: {
      toggle: (name, force) => {
        const next = force ?? !classes.has(name)
        if (next) classes.add(name)
        else classes.delete(name)
        return next
      },
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name)
    },
    addEventListener: (type, handler) => {
      const list = listeners.get(type) ?? []
      list.push(handler)
      listeners.set(type, list)
    },
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name)
  }
  return element
}

interface FakeDocument {
  sections: Map<string, FakeElement>
  navButtons: Map<string, FakeElement>
  mainPanel: FakeElement
  brandLink: FakeElement
  collapseButton: FakeElement
  appShell: FakeElement
  querySelector: (selector: string) => FakeElement | null
  querySelectorAll: (selector: string) => FakeElement[]
}

function buildDocument(): FakeDocument {
  const sections = new Map<string, FakeElement>()
  for (const view of ALL_VIEWS) {
    const section = fakeElement({ view })
    if (view === 'chat') section.classes.add('active')
    sections.set(`.view[data-view="${view}"]`, section)
  }
  const navButtons = new Map<string, FakeElement>()
  for (const view of NAV_VIEWS) {
    const button = fakeElement({ view })
    if (view === 'chat') button.classes.add('active')
    navButtons.set(`.nav-item[data-view="${view}"]`, button)
  }
  const mainPanel = fakeElement()
  mainPanel.classes.add('main-panel')
  const brandLink = fakeElement()
  const collapseButton = fakeElement()
  const appShell = fakeElement()
  appShell.classes.add('app-shell')

  return {
    sections,
    navButtons,
    mainPanel,
    brandLink,
    collapseButton,
    appShell,
    querySelector: (selector) => {
      if (sections.has(selector)) return sections.get(selector)!
      if (navButtons.has(selector)) return navButtons.get(selector)!
      if (selector === '.main-panel') return mainPanel
      if (selector === '.view.active[data-view]') {
        for (const view of ALL_VIEWS) {
          const section = sections.get(`.view[data-view="${view}"]`)!
          if (section.classes.has('active')) return section
        }
        return null
      }
      if (selector === '[data-nav-home]') return brandLink
      if (selector === '#app-sidebar') return fakeElement()
      if (selector === '.app-shell') return appShell
      if (selector === '#sidebar-collapse') return collapseButton
      return null
    },
    querySelectorAll: (selector) => {
      if (selector === '.nav-item[data-view]') {
        return NAV_VIEWS.map((view) => navButtons.get(`.nav-item[data-view="${view}"]`)).filter((button): button is FakeElement => Boolean(button))
      }
      return []
    }
  }
}

describe('shell-ui extended navigation', () => {
  it('marks exactly one view and one nav button active after switching', () => {
    const document_ = buildDocument()
    initializeShell(document_ as unknown as Document)
    applyView(document_ as unknown as Document, 'memory')

    const activeSections = ALL_VIEWS.filter((view) => document_.sections.get(`.view[data-view="${view}"]`)!.classes.has('active'))
    const activeNav = NAV_VIEWS.filter((view) => document_.navButtons.get(`.nav-item[data-view="${view}"]`)!.classes.has('active'))
    expect(activeSections).toEqual(['memory'])
    expect(activeNav).toEqual(['memory'])
    expect(document_.navButtons.get('.nav-item[data-view="memory"]')!.attributes.get('aria-current')).toBe('page')
    expect(document_.navButtons.get('.nav-item[data-view="chat"]')!.attributes.get('aria-current')).toBeUndefined()
  })

  it('hides every other view with the hidden attribute', () => {
    const document_ = buildDocument()
    initializeShell(document_ as unknown as Document)
    applyView(document_ as unknown as Document, 'settings')
    for (const view of ALL_VIEWS) {
      const section = document_.sections.get(`.view[data-view="${view}"]`)!
      expect(section.hidden).toBe(view !== 'settings')
    }
  })

  it('restores the scroll position when returning to a view (scenario 1: chat -> settings -> chat)', () => {
    const document_ = buildDocument()
    initializeShell(document_ as unknown as Document)
    document_.mainPanel.scrollTop = 412
    applyView(document_ as unknown as Document, 'settings')
    expect(document_.mainPanel.scrollTop).toBe(0)
    applyView(document_ as unknown as Document, 'chat')
    expect(document_.mainPanel.scrollTop).toBe(412)
  })

  it('keeps scroll memory across multiple view switches', () => {
    const document_ = buildDocument()
    initializeShell(document_ as unknown as Document)
    document_.mainPanel.scrollTop = 250
    applyView(document_ as unknown as Document, 'memory')
    document_.mainPanel.scrollTop = 900
    applyView(document_ as unknown as Document, 'chat')
    expect(document_.mainPanel.scrollTop).toBe(250)
    applyView(document_ as unknown as Document, 'memory')
    expect(document_.mainPanel.scrollTop).toBe(900)
  })

  it('fails initialization when a rail view button is missing', () => {
    const document_ = buildDocument()
    document_.navButtons.delete('.nav-item[data-view="personality"]')
    expect(() => initializeShell(document_ as unknown as Document)).toThrowError(/navigation incomplete/)
  })

  it('initializes with chat active', () => {
    const document_ = buildDocument()
    initializeShell(document_ as unknown as Document)
    expect(document_.sections.get('.view[data-view="chat"]')!.classes.has('active')).toBe(true)
  })
})