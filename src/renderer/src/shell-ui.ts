// Sidebar navigation for the product views. Views stay mounted in the DOM
// (hidden with the hidden attribute) so every existing init path, IPC
// listener and the automated smoke flows keep working; switching only toggles
// visibility and the accessible current-page marker. Scroll positions are
// recorded when leaving a view and restored when returning (layout spec §六.4).
// The navigation rail itself never hosts full feature pages (spec §一.A).

export type ViewName = 'chat' | 'work' | 'history' | 'memory' | 'personality' | 'settings' | 'models' | 'providers'

const VIEW_NAMES: readonly ViewName[] = ['chat', 'work', 'history', 'memory', 'personality', 'settings', 'models', 'providers']

// Primary destinations exposed in the left navigation rail. Models and
// Providers are central management pages reached from inside Settings; the
// rail stays limited to the product-level entries defined by the layout spec.
const NAV_VIEW_NAMES: readonly ViewName[] = ['chat', 'work', 'history', 'memory', 'personality', 'settings']

const scrollMemory = new Map<ViewName, number>()

function isViewName(value: string): value is ViewName {
  return (VIEW_NAMES as readonly string[]).includes(value)
}

function activeViewOf(document_: Document): ViewName {
  const current = document_.querySelector<HTMLElement>('.view.active[data-view]')
  const name = current?.dataset.view
  return name && isViewName(name) ? name : 'chat'
}

function mainPanelOf(document_: Document): HTMLElement | null {
  return document_.querySelector<HTMLElement>('.main-panel')
}

export function applyView(document_: Document, view: ViewName): void {
  const previous = activeViewOf(document_)
  if (previous !== view) {
    const mainPanel = mainPanelOf(document_)
    if (mainPanel) scrollMemory.set(previous, mainPanel.scrollTop)
  }
  for (const name of VIEW_NAMES) {
    const section = document_.querySelector<HTMLElement>(`.view[data-view="${name}"]`)
    if (!section) throw new Error(`Interface element unavailable: view ${name}`)
    section.hidden = name !== view
    section.classList.toggle('active', name === view)
    const navButton = document_.querySelector<HTMLButtonElement>(`.nav-item[data-view="${name}"]`)
    if (!navButton) {
      if (NAV_VIEW_NAMES.includes(name)) throw new Error(`Interface element unavailable: nav ${name}`)
      continue
    }
    navButton.classList.toggle('active', name === view)
    if (name === view) navButton.setAttribute('aria-current', 'page')
    else navButton.removeAttribute('aria-current')
  }
  const mainPanel = mainPanelOf(document_)
  if (mainPanel) mainPanel.scrollTop = scrollMemory.get(view) ?? 0
}

export function initializeShell(document_: Document = document): void {
  const navButtons = Array.from(document_.querySelectorAll<HTMLButtonElement>('.nav-item[data-view]'))
  const known = navButtons.filter((button) => {
    const name = button.dataset.view ?? ''
    return isViewName(name) && NAV_VIEW_NAMES.includes(name as ViewName)
  })
  if (known.length !== NAV_VIEW_NAMES.length) throw new Error('Interface element unavailable: navigation incomplete')
  for (const button of known) {
    button.addEventListener('click', () => {
      applyView(document_, button.dataset.view as ViewName)
    })
  }
  // Brand entry returns to the conversation page without adding another
  // navigation system (spec §一.A.5).
  const brandLink = document_.querySelector<HTMLButtonElement>('[data-nav-home]')
  if (brandLink) brandLink.addEventListener('click', () => applyView(document_, 'chat'))

  // Sidebar collapse for medium widths (spec §五): the rail can fold away and
  // be restored; central content remains operable at every breakpoint.
  const sidebar = document_.querySelector<HTMLElement>('#app-sidebar')
  const appShell = document_.querySelector<HTMLElement>('.app-shell')
  const collapseButton = document_.querySelector<HTMLButtonElement>('#sidebar-collapse')
  if (sidebar && appShell && collapseButton) {
    collapseButton.addEventListener('click', () => {
      const collapsed = appShell.classList.toggle('sidebar-collapsed')
      collapseButton.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    })
  }

  applyView(document_, 'chat')
}
