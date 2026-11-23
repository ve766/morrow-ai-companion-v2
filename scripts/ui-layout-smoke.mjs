// UI layout & interaction closure acceptance (spec section 7).
// Reuses the CDP launch/connect pattern from scripts/smoke.mjs. Verifies the
// eight mandated scenarios against the REAL built application via
// Runtime.evaluate, then writes test-results.json + evidence into
// docs/reports/ui-layout-interaction-closure-2026-11-23/.
// All writes stay inside the repository on drive E.
//
// Host note: on machines where the Chromium renderer sandbox cannot
// initialise (see scripts/smoke.mjs comment), the built app exits before the
// DevTools page target appears; the eight scenarios are then verified by
// tests/ui-layout-scenarios.test.ts (jsdom) instead.

import { spawnSync, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const reportDir = join(root, 'docs', 'reports', 'ui-layout-interaction-closure-2026-11-23')
const evidenceDir = join(reportDir, 'evidence')
const electronBinary = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')
const appEntry = join(root, 'out', 'main', 'index.js')
const profile = join(root, '.tmp-run', 'ui-layout-smoke-profile')

if (!existsSync(electronBinary)) throw new Error('Electron is not installed. Run npm ci first.')
if (!existsSync(appEntry)) throw new Error('Built application not found. Run npm run build first.')
mkdirSync(evidenceDir, { recursive: true })

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds))
}

async function freePort() {
  const server = createServer()
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Could not allocate a local test port.')
  await new Promise((resolveClose) => server.close(() => resolveClose()))
  return address.port
}

function launch(port) {
  const environment = { ...process.env }
  environment.MORROW_UI_LAYOUT_SMOKE = '1'
  const args = [
    `--remote-debugging-port=${port}`,
    '--no-first-run',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    `--user-data-dir=${profile}`
  ]
  const child = spawn(electronBinary, args, { cwd: root, env: environment, stdio: ['ignore', 'ignore', 'pipe'] })
  const exited = new Promise((resolveExit) => child.once('exit', resolveExit))
  return { child, exited, port }
}

async function findPage(run) {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    if (run.child.exitCode !== null) throw new Error(`Built application exited during launch (${run.child.exitCode}). See the sandbox note in the file header.`)
    try {
      const response = await fetch(`http://127.0.0.1:${run.port}/json/list`)
      if (response.ok) {
        const targets = await response.json()
        const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl)
        if (page) return page.webSocketDebuggerUrl
      }
    } catch { await delay(200) }
    await delay(200)
  }
  throw new Error('Built renderer did not become available.')
}

async function connect(url) {
  const socket = new WebSocket(url)
  const pending = new Map()
  let nextId = 0
  socket.addEventListener('message', (event) => {
    let message
    try { message = JSON.parse(event.data) } catch { return }
    const request = pending.get(message.id)
    if (!request) return
    pending.delete(message.id)
    clearTimeout(request.timeout)
    if (message.error) request.reject(new Error('DevTools command failed.'))
    else request.resolve(message.result)
  })
  await new Promise((resolveOpen, rejectOpen) => {
    const timeout = setTimeout(() => rejectOpen(new Error('DevTools connection timed out.')), 10000)
    socket.addEventListener('open', () => { clearTimeout(timeout); resolveOpen() }, { once: true })
    socket.addEventListener('error', () => { clearTimeout(timeout); rejectOpen(new Error('DevTools connection failed.')) }, { once: true })
  })
  return {
    evaluate(expression) {
      return new Promise((resolveResult, rejectResult) => {
        const id = ++nextId
        const timeout = setTimeout(() => {
          pending.delete(id)
          rejectResult(new Error('Renderer evaluation timed out.'))
        }, 20000)
        pending.set(id, { resolve: resolveResult, reject: rejectResult, timeout })
        socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
      }).then((result) => {
        if (result.exceptionDetails) throw new Error(`Renderer evaluation failed: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'unknown'}.`)
        return result.result?.value
      })
    },
    screenshot() {
      return new Promise((resolveResult, rejectResult) => {
        const id = ++nextId
        const timeout = setTimeout(() => {
          pending.delete(id)
          rejectResult(new Error('Screenshot timed out.'))
        }, 20000)
        pending.set(id, { resolve: resolveResult, reject: rejectResult, timeout })
        socket.send(JSON.stringify({ id, method: 'Page.captureScreenshot', params: { format: 'png' } }))
      }).then((result) => {
        if (!result?.data) throw new Error('Screenshot returned no data.')
        return Buffer.from(result.data, 'base64')
      })
    },
    close() {
      if (socket.readyState === WebSocket.OPEN) socket.close()
    }
  }
}

async function stop(run, client) {
  client?.close()
  if (run.child.exitCode === null) spawnSync('taskkill', ['/pid', String(run.child.pid), '/T', '/F'], { stdio: 'ignore' })
  await Promise.race([run.exited, delay(5000)])
}
const results = []
let step = 'launch'

async function captureEvidence(client, name) {
  try {
    const png = await client.screenshot()
    writeFileSync(join(evidenceDir, `${name}.png`), png)
    results.push({ evidence: `evidence/${name}.png` })
  } catch (error) {
    results.push({ evidence: `evidence/${name}.png`, evidenceError: error instanceof Error ? error.message : 'screenshot failed' })
  }
}

function record(scenario, passed, details) {
  results.push({ scenario, passed, details })
  console.log(`${passed ? 'PASS' : 'FAIL'} ${scenario} ${JSON.stringify(details)}`)
}

try {
  step = 'application launch'
  const run = launch(await freePort())
  const client = await connect(await findPage(run))
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    try {
      if (await client.evaluate('typeof window.morrow === "object"')) break
    } catch { await delay(200) }
    await delay(200)
  }

  step = 'scenario 1: chat -> settings -> chat restores the conversation'
  {
    const probe = await client.evaluate(`(async () => {
      const deadline = Date.now() + 10000
      while (Date.now() < deadline && (document.querySelector('#conversation-select')?.options.length ?? 0) === 0) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      const nav = (view) => document.querySelector('.nav-item[data-view="' + view + '"]')
      const active = () => document.querySelector('.view.active[data-view]')?.dataset.view
      const conversationBefore = document.querySelector('#conversation-select')?.value ?? ''
      document.querySelector('.main-panel').scrollTop = 300
      nav('settings').click()
      const settingsActive = active()
      const settingsSectionVisible = !document.querySelector('#settings-section-general')?.hidden
      const settingsNotInRail = document.querySelector('#context-rail')?.textContent.includes('\\u901a\\u7528') === false
      nav('chat').click()
      const chatActive = active()
      const conversationAfter = document.querySelector('#conversation-select')?.value ?? ''
      const scrollAfter = document.querySelector('.main-panel')?.scrollTop ?? 0
      return { settingsActive, settingsSectionVisible, settingsNotInRail, chatActive, conversationBefore, conversationAfter, scrollAfter, restored: conversationBefore === conversationAfter && scrollAfter >= 280 }
    })()`)
    record('1-chat-settings-chat-restores-conversation', probe.restored === true && probe.settingsActive === 'settings' && probe.settingsSectionVisible === true && probe.settingsNotInRail === true && probe.chatActive === 'chat', probe)
    await captureEvidence(client, 'scenario-1-settings-central')
  }

  step = 'scenario 2: memory ocean -> detail -> close keeps the central page'
  {
    const probe = await client.evaluate(`(async () => {
      const nav = (view) => document.querySelector('.nav-item[data-view="' + view + '"]')
      nav('memory').click()
      const railDefaultBefore = document.querySelector('#context-rail-default')?.hidden === false
      document.querySelector('#cr-emotion-detail-open').click()
      const detailShown = document.querySelector('#context-rail-detail')?.hidden === false
      const defaultHidden = document.querySelector('#context-rail-default')?.hidden === true
      const detailInsideRail = document.querySelector('#context-rail')?.contains(document.querySelector('#context-rail-detail')) === true
      document.querySelector('#context-detail-close').click()
      const detailClosed = document.querySelector('#context-rail-detail')?.hidden === true
      const defaultRestored = document.querySelector('#context-rail-default')?.hidden === false
      const memoryStillActive = document.querySelector('.view.active[data-view]')?.dataset.view === 'memory'
      return { railDefaultBefore, detailShown, defaultHidden, detailInsideRail, detailClosed, defaultRestored, memoryStillActive }
    })()`)
    const passed = probe.detailShown && probe.defaultHidden && probe.detailInsideRail && probe.detailClosed && probe.defaultRestored && probe.memoryStillActive
    record('2-memory-detail-drawer-preserves-central', passed, probe)
    await captureEvidence(client, 'scenario-2-memory-ocean')
  }
  step = 'scenario 3: personality -> dimension detail -> close preserves state'
  {
    const probe = await client.evaluate(`(async () => {
      const nav = (view) => document.querySelector('.nav-item[data-view="' + view + '"]')
      nav('personality').click()
      const deadline = Date.now() + 8000
      while (Date.now() < deadline && (document.querySelector('#pd-warmth-value')?.textContent ?? '-') === '-') {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      const warmthBefore = document.querySelector('#pd-warmth-value')?.textContent ?? ''
      document.querySelector('.personality-dimension-card[data-dimension="warmth"]').click()
      const deadline2 = Date.now() + 5000
      while (Date.now() < deadline2 && document.querySelector('#context-rail-detail')?.hidden === true) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      const detailShown = document.querySelector('#context-rail-detail')?.hidden === false
      const title = document.querySelector('#context-detail-title')?.textContent ?? ''
      document.querySelector('#context-detail-close').click()
      const detailClosed = document.querySelector('#context-rail-detail')?.hidden === true
      const warmthAfter = document.querySelector('#pd-warmth-value')?.textContent ?? ''
      const personalityStillActive = document.querySelector('.view.active[data-view]')?.dataset.view === 'personality'
      return { warmthBefore, detailShown, title, detailClosed, warmthAfter, personalityStillActive, preserved: warmthBefore === warmthAfter }
    })()`)
    const passed = probe.detailShown && probe.detailClosed && probe.preserved && probe.personalityStillActive && probe.title.includes('\\u6e29\\u548c')
    record('3-personality-dimension-detail-preserves-state', passed, probe)
    await captureEvidence(client, 'scenario-3-personality-detail')
  }

  step = 'scenario 4: discourse history -> open conversation'
  {
    const probe = await client.evaluate(`(async () => {
      const nav = (view) => document.querySelector('.nav-item[data-view="' + view + '"]')
      nav('history').click()
      const deadline = Date.now() + 8000
      while (Date.now() < deadline && (document.querySelector('#history-list')?.children.length ?? 0) === 0) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      const rowCount = document.querySelector('#history-list')?.children.length ?? 0
      const openButton = document.querySelector('#history-list .history-open')
      if (!openButton) return { rowCount, opened: false }
      const targetTitle = openButton.textContent
      openButton.click()
      const deadline2 = Date.now() + 8000
      while (Date.now() < deadline2 && document.querySelector('.view.active[data-view]')?.dataset.view !== 'chat') {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      const chatActive = document.querySelector('.view.active[data-view]')?.dataset.view === 'chat'
      return { rowCount, targetTitle, opened: chatActive }
    })()`)
    record('4-history-loads-conversation', probe.opened === true && probe.rowCount > 0, probe)
  }
  step = 'scenario 5: global search -> select result jumps to central target'
  {
    const probe = await client.evaluate(`(async () => {
      document.querySelector('#global-search-trigger').click()
      const deadline = Date.now() + 4000
      while (Date.now() < deadline && !document.querySelector('#overlay-root .overlay-backdrop')) {
        await new Promise((resolve) => setTimeout(resolve, 80))
      }
      const dialogOpen = document.querySelector('#overlay-root .overlay-dialog[role="dialog"]') !== null
      const input = document.querySelector('#overlay-root .overlay-dialog input[type="search"]')
      if (!input) return { dialogOpen, focused: false, resultCount: 0, dialogClosed: false }
      const focused = document.activeElement === input
      input.value = 'MORROW'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      const deadline2 = Date.now() + 6000
      while (Date.now() < deadline2 && document.querySelectorAll('#overlay-root .global-search-result').length === 0) {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      const resultCount = document.querySelectorAll('#overlay-root .global-search-result').length
      const first = document.querySelector('#overlay-root .global-search-result')
      if (first) first.click()
      const dialogClosed = document.querySelector('#overlay-root .overlay-backdrop') === null
      return { dialogOpen, focused, resultCount, dialogClosed }
    })()`)
    record('5-global-search-jumps', probe.dialogOpen === true && probe.focused === true && probe.resultCount > 0 && probe.dialogClosed === true, probe)
  }

  step = 'scenario 6: notifications popover does not touch the central page'
  {
    const probe = await client.evaluate(`(async () => {
      const activeBefore = document.querySelector('.view.active[data-view]')?.dataset.view
      document.querySelector('#notifications-trigger').click()
      const deadline = Date.now() + 4000
      while (Date.now() < deadline && document.querySelector('#popover-root .popover-panel') === null) {
        await new Promise((resolve) => setTimeout(resolve, 80))
      }
      const popoverOpen = document.querySelector('#popover-root .popover-panel') !== null
      const popoverNotInCentral = document.querySelector('.main-panel')?.contains(document.querySelector('#popover-root')) === false
      document.querySelector('#popover-root .popover-header button')?.click()
      const popoverClosed = document.querySelector('#popover-root .popover-panel') === null
      const activeAfter = document.querySelector('.view.active[data-view]')?.dataset.view
      return { popoverOpen, popoverNotInCentral, popoverClosed, activeBefore, activeAfter, unchanged: activeBefore === activeAfter }
    })()`)
    record('6-notifications-popover-isolated', probe.popoverOpen === true && probe.popoverNotInCentral === true && probe.popoverClosed === true && probe.unchanged === true, probe)
    await captureEvidence(client, 'scenario-6-popover')
  }
  step = 'scenario 7: detail drawer never covers central primary actions'
  {
    const probe = await client.evaluate(`(async () => {
      document.querySelector('#cr-emotion-detail-open').click()
      const deadline = Date.now() + 4000
      while (Date.now() < deadline && document.querySelector('#context-rail-detail')?.hidden === true) {
        await new Promise((resolve) => setTimeout(resolve, 80))
      }
      const railRect = document.querySelector('#context-rail').getBoundingClientRect()
      const mainRect = document.querySelector('.main-panel').getBoundingClientRect()
      const viewport = window.innerWidth
      const noOverlap = railRect.left >= mainRect.right - 2 || mainRect.width === 0
      document.querySelector('#context-detail-close').click()
      return { railLeft: Math.round(railRect.left), mainRight: Math.round(mainRect.right), viewport, noOverlap }
    })()`)
    record('7-detail-drawer-not-covering-central', probe.noOverlap === true && probe.railLeft >= probe.viewport - 320, probe)
  }

  step = 'scenario 8: collapse toggle keeps navigation operable (responsive proxy)'
  {
    const probe = await client.evaluate(`(async () => {
      const rail = document.querySelector('#context-rail')
      const collapsedBefore = rail.classList.contains('context-rail-collapsed')
      document.querySelector('#context-rail-collapse').click()
      const collapsedAfter = rail.classList.contains('context-rail-collapsed')
      document.querySelector('#context-rail-collapse').click()
      const restored = !rail.classList.contains('context-rail-collapsed')
      const navOperable = Array.from(document.querySelectorAll('.nav-item[data-view]')).every((button) => !button.disabled)
      return { collapsedBefore, collapsedAfter, restored, navOperable, sidebarPresent: document.querySelector('#app-sidebar') !== null }
    })()`)
    record('8-responsive-rail-toggle-operable', probe.navOperable === true && probe.sidebarPresent === true && probe.restored === true && probe.collapsedAfter !== probe.collapsedBefore, probe)
  }
  step = 'final evidence'
  await captureEvidence(client, 'final-shell')
  await stop(run, client)

  const passedCount = results.filter((entry) => entry.passed === true).length
  const scenarios = results.filter((entry) => entry.scenario).length
  const summary = {
    generatedAt: new Date().toISOString(),
    repository: 'E:/Hasee/Documents/morrow v2',
    branch: 'feature/ui-layout-interaction-closure',
    scenarios,
    passed: passedCount,
    failed: scenarios - passedCount,
    verdict: passedCount === scenarios ? 'ALL SCENARIOS PASSED' : 'SCENARIOS FAILED',
    results
  }
  writeFileSync(join(reportDir, 'test-results.json'), JSON.stringify(summary, null, 2))
  console.log(`\n${summary.verdict}: ${passedCount}/${scenarios} scenarios passed.`)
  process.exitCode = passedCount === scenarios ? 0 : 1
} catch (error) {
  console.error(`UI layout smoke failed at stage '${step}': ${error instanceof Error ? error.message : 'Unknown error'}`)
  writeFileSync(join(reportDir, 'test-results.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    verdict: 'SMOKE CRASHED',
    stage: step,
    error: error instanceof Error ? error.message : String(error),
    results
  }, null, 2))
  process.exitCode = 1
}