// Overlay layer for the layout interaction spec (§二, §三, §四):
// - centered dialogs for focused, short operations (search, delete
//   confirmation, API key editing, shortcuts help);
// - popovers anchored near the top utility bar (notifications, account);
// - toasts for short-lived feedback.
// Every dialog supports Esc, an explicit close button, confirm/cancel and
// focus management. Popovers never host full management pages.

export type DialogAction = { label: string; kind: 'primary' | 'secondary' | 'danger'; value?: string; autofocus?: boolean }

export interface DialogOptions {
  title: string
  body: HTMLElement | string
  actions?: DialogAction[]
  danger?: boolean
  onClose?: () => void
  onConfirm?: () => void | Promise<void>
}

export interface PopoverOptions {
  title: string
  content: HTMLElement
  onClose?: () => void
}

interface ActiveOverlay {
  root: HTMLElement
  close: () => void
  kind: 'dialog' | 'popover'
}

let activeOverlay: ActiveOverlay | null = null

function overlayRoot(): HTMLElement {
  const root = document.querySelector<HTMLElement>('#overlay-root')
  if (!root) throw new Error('Overlay root unavailable.')
  return root
}

function popoverRoot(): HTMLElement {
  const root = document.querySelector<HTMLElement>('#popover-root')
  if (!root) throw new Error('Popover root unavailable.')
  return root
}

export function showToast(message: string, kind: 'success' | 'error' | 'info' = 'info'): void {
  const root = document.querySelector<HTMLElement>('#toast-root')
  if (!root) return
  const item = document.createElement('div')
  item.className = `toast toast-${kind}`
  item.setAttribute('role', 'status')
  item.textContent = message
  root.append(item)
  window.setTimeout(() => {
    item.classList.add('toast-leaving')
    window.setTimeout(() => item.remove(), 220)
  }, 2600)
}

function focusFirstControl(root: HTMLElement): void {
  const focusable = root.querySelector<HTMLElement>('input, textarea, select, button:not([disabled])')
  focusable?.focus()
}

function restoreFocus(previous: Element | null): void {
  if (previous instanceof HTMLElement) previous.focus()
}

export function isDialogOpen(): boolean {
  return activeOverlay?.kind === 'dialog'
}

export function isPopoverOpen(): boolean {
  return activeOverlay?.kind === 'popover'
}

export function closeTopOverlay(): void {
  activeOverlay?.close()
}

export function openDialog(options: DialogOptions): void {
  if (activeOverlay) activeOverlay.close()
  const previousFocus = document.activeElement
  const root = overlayRoot()
  const backdrop = document.createElement('div')
  backdrop.className = 'overlay-backdrop'
  backdrop.setAttribute('role', 'presentation')

  const dialog = document.createElement('div')
  dialog.className = options.danger ? 'overlay-dialog overlay-dialog-danger' : 'overlay-dialog'
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')

  const header = document.createElement('header')
  header.className = 'overlay-header'
  const title = document.createElement('h2')
  title.textContent = options.title
  const closeButton = document.createElement('button')
  closeButton.type = 'button'
  closeButton.className = 'button button-quiet button-small'
  closeButton.setAttribute('aria-label', '关闭')
  closeButton.textContent = '✕'
  header.append(title, closeButton)

  const body = document.createElement('div')
  body.className = 'overlay-body'
  if (typeof options.body === 'string') body.textContent = options.body
  else body.append(options.body)

  const footer = document.createElement('footer')
  footer.className = 'overlay-footer'
  const cancelButton = document.createElement('button')
  cancelButton.type = 'button'
  cancelButton.className = 'button button-secondary button-small'
  cancelButton.textContent = '取消'
  footer.append(cancelButton)

  dialog.append(header, body, footer)
  backdrop.append(dialog)

  const close = (): void => {
    backdrop.remove()
    if (activeOverlay?.root === backdrop) activeOverlay = null
    restoreFocus(previousFocus)
    options.onClose?.()
  }
  activeOverlay = { root: backdrop, close, kind: 'dialog' }

  closeButton.addEventListener('click', close)
  cancelButton.addEventListener('click', close)
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) close()
  })

  for (const action of options.actions ?? []) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `button button-${action.kind} button-small`
    button.textContent = action.label
    button.addEventListener('click', async () => {
      if (action.kind === 'primary' || action.kind === 'danger') {
        try {
          await options.onConfirm?.()
        } catch (error) {
          showToast(error instanceof Error ? error.message : '操作失败', 'error')
          return
        }
      }
      close()
    })
    if (action.autofocus) button.dataset.autofocus = 'true'
    footer.append(button)
  }

  root.append(backdrop)
  focusFirstControl(dialog)
}

export function confirmDialog(options: { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void | Promise<void> }): void {
  openDialog({
    title: options.title,
    body: options.message,
    danger: options.danger === true,
    actions: [{ label: options.confirmLabel, kind: options.danger === true ? 'danger' : 'primary', autofocus: true }],
    onConfirm: options.onConfirm
  })
}

export function openPopover(options: PopoverOptions): void {
  if (activeOverlay) activeOverlay.close()
  const previousFocus = document.activeElement
  const root = popoverRoot()
  const panel = document.createElement('div')
  panel.className = 'popover-panel'
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', options.title)

  const header = document.createElement('header')
  header.className = 'popover-header'
  const title = document.createElement('h3')
  title.textContent = options.title
  const closeButton = document.createElement('button')
  closeButton.type = 'button'
  closeButton.className = 'button button-quiet button-small'
  closeButton.setAttribute('aria-label', '关闭')
  closeButton.textContent = '✕'
  header.append(title, closeButton)
  panel.append(header, options.content)

  const close = (): void => {
    panel.remove()
    if (activeOverlay?.root === panel) activeOverlay = null
    restoreFocus(previousFocus)
    options.onClose?.()
  }
  activeOverlay = { root: panel, close, kind: 'popover' }
  closeButton.addEventListener('click', close)
  root.append(panel)
  focusFirstControl(panel)
}

export function initializeOverlays(): void {
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && activeOverlay) {
      event.preventDefault()
      activeOverlay.close()
      return
    }
    if (event.key === 'Escape') {
      // Fall through to allow other modules to react (context detail close).
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      document.querySelector<HTMLElement>('#global-search-trigger')?.click()
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
      event.preventDefault()
      document.querySelector<HTMLElement>('#new-discourse')?.click()
    }
  })
}