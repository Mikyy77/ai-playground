/**
 * Real-browser checks, for the things jsdom cannot see: layout, CSS, hover,
 * media queries and the pre-paint theme bootstrap in index.html.
 *
 *   npm run test:browser
 *
 * There is no dev server: the app is bundled into one self-contained HTML file
 * and opened over file://, so nothing needs to listen on a port. Screenshots
 * land in tests/.build/screens/.
 */

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'tests/.build')
const screens = resolve(out, 'screens')

process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(root, '.pw-browsers')
const { webkit, firefox } = await import('playwright-core')

// ------------------------------------------------------------------ the build

mkdirSync(screens, { recursive: true })
execFileSync(
  resolve(root, 'node_modules/.bin/esbuild'),
  [
    '--bundle',
    'src/main.tsx',
    `--outdir=${out}/standalone`,
    '--format=iife',
    '--jsx=automatic',
    '--loader:.css=css',
    '--define:process.env.NODE_ENV="production"',
    '--log-level=error',
  ],
  { cwd: root, stdio: 'inherit' },
)

const page$ = readFileSync(resolve(root, 'index.html'), 'utf8').replace(
  '<script type="module" src="/src/main.tsx"></script>',
  `<style>${readFileSync(`${out}/standalone/main.css`, 'utf8')}</style>\n` +
    `<script>${readFileSync(`${out}/standalone/main.js`, 'utf8')}</script>`,
)
const appHtml = resolve(out, 'standalone/app.html')
writeFileSync(appHtml, page$)
const url = `file://${appHtml}`

// ----------------------------------------------------------------- assertions

const pass = []
const fail = []
const check = (name, cond, extra = '') =>
  (cond ? pass : fail).push(`${name}${extra ? ` — ${extra}` : ''}`)

const browserType = process.env.BROWSER === 'firefox' ? firefox : webkit
const browser = await browserType.launch()

/** a fresh page that records everything the console and the runtime complain about */
async function open(options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ...options })
  const page = await ctx.newPage()
  const noise = []
  page.on('console', (m) => m.type() === 'error' && noise.push(`console: ${m.text()}`))
  page.on('pageerror', (e) => noise.push(`pageerror: ${e.message}`))
  await page.goto(url)
  await page.waitForSelector('.nav-item')
  return { ctx, page, noise }
}

const go = (page, name) => page.getByRole('button', { name }).first().click()

// ---------- boots cleanly, in the browser's own engine ----------
{
  const { ctx, page, noise } = await open()
  check('app boots with no console errors', noise.length === 0, noise.join(' | '))
  check('6 chapters in the nav', (await page.locator('.nav-item').count()) === 6)
  check('hero bars render', (await page.locator('.bar-row').count()) > 0)

  // ---------- the layout bug jsdom cannot see: title stacked over subtitle ----------
  await go(page, 'Sandboxing')
  await page.waitForSelector('.op')
  const stacked = await page.locator('.op').first().evaluate((el) => {
    const t = el.querySelector('.op-title').getBoundingClientRect()
    const s = el.querySelector('.op-sub').getBoundingClientRect()
    return { gap: s.top - t.bottom, sameLine: s.top < t.bottom - 1 }
  })
  check('op title and subtitle stack, not collide', !stacked.sameLine, `gap ${stacked.gap.toFixed(1)}px`)

  // ---------- verdict badges are computed, not static ----------
  const blockedBefore = await page.locator('.op.v-blocked').count()
  check('some ops are blocked on the default level', blockedBefore > 0, `${blockedBefore} blocked`)
  await page.getByRole('button', { name: 'No sandbox' }).click()
  check(
    'switching to No sandbox unblocks them',
    (await page.locator('.op.v-blocked').count()) === 0,
    `still ${await page.locator('.op.v-blocked').count()} blocked`,
  )
  await page.getByRole('button', { name: 'Guarded' }).click()

  // ---------- a blocked read must not reach the machine zone ----------
  await page.locator('.op', { hasText: 'Read ~/.ssh/id_rsa' }).click()
  const machine = page.locator('.zone.machine')
  check(
    'blocked read leaves the machine zone empty',
    (await machine.locator('.op.landed').count()) === 0,
  )
  check('it is recorded in the decision log', (await page.locator('.data-table tbody tr').count()) > 0)
  await page.screenshot({ path: `${screens}/sandbox.png`, fullPage: true })

  // ---------- the invisible score bar ----------
  await go(page, 'Agent & tools')
  await page.waitForSelector('.tool-card')
  const score = await page.locator('.tool-card.is-best').first().evaluate((el) => {
    const track = el.querySelector('.score-track').getBoundingClientRect()
    const fill = el.querySelector('.score-fill').getBoundingClientRect()
    return { trackH: track.height, fillW: fill.width, trackW: track.width }
  })
  check('score track has height', score.trackH >= 4, `${score.trackH}px tall`)
  check('score fill is drawn', score.fillW > score.trackW * 0.5, `${score.fillW.toFixed(0)}px of ${score.trackW.toFixed(0)}px`)
  check('tool name stacks over its blurb', await page.locator('.tool-card').first().evaluate((el) => {
    const n = el.querySelector('.tool-name').getBoundingClientRect()
    const b = el.querySelector('.tool-blurb').getBoundingClientRect()
    return b.top >= n.bottom - 1
  }))
  await page.screenshot({ path: `${screens}/harness.png`, fullPage: true })

  // ---------- real hover produces a real tooltip ----------
  await go(page, 'Next token')
  await page.waitForSelector('.bar-row')
  await page.locator('.bar-row').first().hover()
  await page.waitForSelector('.tooltip')
  const tipText = await page.locator('.tooltip').innerText()
  check('hovering a bar shows a tooltip', tipText.includes('probability'), tipText.replace(/\n/g, ' / '))

  // ---------- bar widths are proportional to the numbers ----------
  const widths = await page.locator('.bar-row .bar-fill:not(.ghost)').evaluateAll((els) =>
    els.map((e) => e.getBoundingClientRect().width),
  )
  check('bars have width', widths[0] > 0, `top bar ${widths[0].toFixed(0)}px`)
  check('bars are ordered widest first', widths.every((w, i) => i === 0 || w <= widths[i - 1] + 0.5))

  // ---------- clicking a bar appends the token ----------
  const before = await page.locator('textarea').inputValue()
  await page.locator('.bar-row').first().click()
  const after = await page.locator('textarea').inputValue()
  check('clicking a bar appends to the prompt', after.length > before.length, JSON.stringify(after))

  // ---------- the generate loop actually runs on a timer ----------
  await page.getByRole('button', { name: 'Run 24' }).click()
  await page.waitForFunction(() => document.querySelector('.output .gen')?.textContent?.length > 0, null, { timeout: 5000 })
  await page.getByRole('button', { name: 'Stop' }).click()
  const generated = await page.locator('.output .gen').innerText()
  check('the loop generates text', generated.trim().length > 0, JSON.stringify(generated.slice(0, 40)))
  await page.screenshot({ path: `${screens}/predict.png`, fullPage: true })

  // ---------- sampling: a truncated candidate is never drawn ----------
  await go(page, 'Sampling')
  await page.waitForSelector('.bar-row')
  await page.getByRole('button', { name: 'Greedy' }).click()
  await page.getByRole('button', { name: 'Draw 500' }).click()
  const distinct = await page.locator('summary').click().then(async () => {
    const rows = await page.locator('.data-table tbody tr').count()
    return rows
  })
  check('greedy draws a single token 500 times', distinct === 1, `${distinct} distinct tokens`)
  const cut = await page.locator('.bar-row.is-cut').count()
  check('greedy marks the rest as cut', cut > 0, `${cut} cut rows`)
  await page.screenshot({ path: `${screens}/sampling.png`, fullPage: true })

  check('still no console errors after driving every chapter', noise.length === 0, noise.join(' | '))
  await ctx.close()
}

// ---------- theme: OS preference is honoured, and the choice persists ----------
{
  const { ctx, page } = await open({ colorScheme: 'light' })
  const themed = await page.evaluate(() => document.documentElement.dataset.theme)
  check('a light OS preference boots light', themed === 'light', `got ${themed}`)

  await page.getByRole('button', { name: /Switch to dark mode/ }).click()
  check(
    'the toggle flips the theme',
    (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark',
  )

  const stored = await page.evaluate(() => {
    try {
      return localStorage.getItem('theme')
    } catch {
      return 'unavailable'
    }
  })
  if (stored === 'unavailable') {
    pass.push('theme persistence skipped — no storage on file://')
  } else {
    check('the choice is written to localStorage', stored === 'dark', `got ${stored}`)
    await page.reload()
    await page.waitForSelector('.nav-item')
    check(
      'and survives a reload despite the light OS preference',
      (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark',
    )
  }
  await page.screenshot({ path: `${screens}/light.png`, fullPage: true })
  await ctx.close()
}

{
  const { ctx, page } = await open({ colorScheme: 'dark' })
  check(
    'a dark OS preference boots dark',
    (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark',
  )
  await ctx.close()
}

// ---------- responsive: nothing overflows sideways ----------
for (const [width, height] of [[1440, 1000], [1100, 900], [900, 900], [420, 900]]) {
  const { ctx, page } = await open({ viewport: { width, height } })
  for (const chapter of ['Start here', 'Tokens', 'Next token', 'Sampling', 'Sandboxing', 'Agent & tools']) {
    await go(page, chapter)
    await page.waitForTimeout(60)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check(`no sideways overflow at ${width}px on "${chapter}"`, over <= 1, `${over}px over`)
  }
  if (width === 420) await page.screenshot({ path: `${screens}/mobile.png`, fullPage: true })
  await ctx.close()
}

await browser.close()

// ------------------------------------------------------------------- reporting

for (const f of fail) console.log(`❌ ${f}`)
console.log(fail.length ? `\n❌ ${fail.length} failed, ${pass.length} passed` : `✅ ${pass.length} passed`)
for (const p of pass) console.log(`   · ${p}`)
console.log(`\nscreenshots → ${screens}`)
process.exit(fail.length ? 1 : 0)
