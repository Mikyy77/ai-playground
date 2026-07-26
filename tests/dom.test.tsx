import { act } from 'react-dom/test-utils'
import { createRoot } from 'react-dom/client'
import App from '../src/App'

const pass: string[] = []
const fail: string[] = []
const check = (name: string, cond: boolean, extra = '') =>
  (cond ? pass : fail).push(`${name}${extra ? ` — ${extra}` : ''}`)

const container = document.createElement('div')
container.id = 'root'
document.body.appendChild(container)
const root = createRoot(container)

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null
const qa = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[]
const byText = (sel: string, text: string) =>
  qa(sel).find((e) => (e.textContent ?? '').includes(text))
const click = (el: Element | null | undefined) =>
  act(() => { el?.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })

act(() => root.render(<App />))

// ---------- navigation ----------
const nav = qa('.nav-item')
check('6 chapters in nav', nav.length === 6, `got ${nav.length}`)

const goTo = (name: string) => click(qa('.nav-item').find((n) => n.textContent?.includes(name)))

// ---------- predict lab: typing changes the distribution ----------
goTo('Next token')
const setText = (el: HTMLTextAreaElement | HTMLInputElement, value: string) => {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value')!.set!
    setter.call(el, value)
    el.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}
const ta = q('textarea') as HTMLTextAreaElement
check('predict lab has prompt box', !!ta)
setText(ta, 'The capital of France is')
const firstLabel = () => q('.bar-row .bar-label')?.textContent?.trim()
const firstValue = () => q('.bar-row .bar-value')?.textContent?.trim()
const paris = firstLabel()
check('top token is paris', paris === '·paris', `got ${paris} ${firstValue()}`)

setText(ta, 'The weather today is')
const weather = firstLabel()
check('distribution changed with prompt', weather !== paris && !!weather, `now ${weather} ${firstValue()}`)

setText(ta, 'The capital of Fran')
check('mid-word completion offered', firstLabel() === 'ce', `got ${firstLabel()}`)

// clicking a bar appends the token
setText(ta, 'The capital of France is')
click(q('.bar-row'))
check('clicking a bar appends token', ta.value === 'The capital of France is paris', `got "${ta.value}"`)

// generate loop
click(byText('button', '+1 token'))
const out = q('.output .gen')?.textContent ?? ''
check('generate adds a token', out.trim().length > 0, `gen="${out}"`)

// hover panel present
check('why-panel renders attention', qa('.ctx-word').length > 0)
check('evidence stack renders', qa('.stackbar-seg').length > 0)

// table view
click(byText('.segmented button', 'Table'))
check('table view renders rows', qa('.data-table tbody tr').length > 0)

// ---------- tokens lab ----------
goTo('Tokens')
check('token chips render', qa('.tok').length > 0, `${qa('.tok').length} chips`)
const tta = q('textarea') as HTMLTextAreaElement
setText(tta, 'Antidisestablishmentarianism')
check('rare word splits into subwords', qa('.tok.k-subword').length >= 2, `${qa('.tok.k-subword').length} fragments`)

// ---------- sampling lab ----------
goTo('Sampling')
const sliders = qa('input[type=range]') as HTMLInputElement[]
check('three sampling sliders', sliders.length === 3, `got ${sliders.length}`)
const keptTile = () => byText('.tile', 'Candidates kept')?.querySelector('.tile-value')?.textContent
const before = keptTile()
setText(sliders[1], '2') // top-k = 2
const after = keptTile()
check('top-k cuts candidates', after === '2' && before !== after, `${before} → ${after}`)
check('cut rows are marked', qa('.bar-row.is-cut').length > 0)
click(byText('button', 'Draw 500'))
check('histogram appears after drawing', qa('.badge').some((b) => b.textContent?.includes('500 draws')))

// greedy preset collapses the distribution
click(byText('.chip', 'Greedy'))
check('greedy keeps one candidate', keptTile() === '1', `got ${keptTile()}`)

// ---------- sandbox lab ----------
goTo('Sandboxing')
const ops = qa('.op')
check('operations listed', ops.length >= 12, `${ops.length} ops`)
const opByText = (t: string) => qa('button.op').find((o) => o.textContent?.includes(t))
// guarded: read of .env is blocked
const envOp = opByText('Read ./.env')
check('deny-listed read shows blocked', envOp?.className.includes('v-blocked') === true, envOp?.className)
click(envOp)
check('blocked read reaches no zone', !q('.zone.machine .op'), 'machine zone should stay empty')
check('decision log records it', qa('.data-table tbody tr').length > 0)
// allowed project edit lands on machine
click(opByText('Edit ./src/cart.ts'))
check('allowed write lands on machine', !!q('.zone.machine .op'))
// destructive escalates to a prompt
click(opByText('rm -rf ~/Documents'))
const prompted = byText('.card-title', 'Permission required')
check('destructive op asks permission', !!prompted)
click(byText('button', 'Deny'))
check('deny closes the prompt', !byText('.card-title', 'Permission required'))
// destructive inside the project escalates even on an allow-listed path
click(opByText('rm -rf ./src'))
check('destructive in-project op asks', !!byText('.card-title', 'Permission required'))
click(byText('button', 'Deny'))
// isolated level
click(byText('.segmented button', 'Isolated copy'))
click(opByText('rm -rf ./src'))
check('isolated: destructive runs in the copy', !!q('.zone.sandbox .op'))
check('isolated: machine untouched', !q('.zone.machine .op'), 'machine zone must be empty')
const homeRm = opByText('rm -rf ~/Documents')
check('isolated: outside-project rm still blocked', homeRm?.className.includes('v-blocked') === true, homeRm?.className)
click(opByText('Edit ./src/cart.ts'))
check('isolated: diff review appears', qa('.diff-line').length > 0)
click(byText('button', 'Apply to my machine'))
check('applying moves changes to machine', !!q('.zone.machine .op'))
// policy editing changes verdicts live
click(byText('.segmented button', 'Guarded'))
const zshrc = () => opByText('Write ~/.zshrc')
check('write outside allow-list asks', zshrc()?.className.includes('v-ask') === true, zshrc()?.className)
const ruleInput = qa('input.text-input').find((i) => (i as HTMLInputElement).placeholder.includes('~/Downloads')) as HTMLInputElement
setText(ruleInput, '~/.zshrc')
act(() => { ruleInput.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
check('adding a rule flips the verdict', zshrc()?.className.includes('v-allowed') === true, zshrc()?.className)

// ---------- harness lab ----------
goTo('Agent & tools')
check('tool registry renders', qa('.tool-card').length === 7, `${qa('.tool-card').length} tools`)
const toolBtn = (n: string) => qa('.tool-card').find((t) => t.querySelector('.tool-name')?.textContent === n)
check('best tool ranked first', qa('.tool-card')[0].querySelector('.tool-name')?.textContent === 'Bash')
click(toolBtn('Edit'))
check('wrong tool explains itself', !!q('.msg.wrong'), 'expected a consequence panel')
check('wrong tool does not advance', !!q('.tool-card'), 'still on step 1')
click(toolBtn('Bash'))
check('right tool advances the loop', qa('.transcript .msg.call').length === 1)
const ctxBefore = byText('.tile', 'Context used')?.querySelector('.tile-value')?.textContent
click(toolBtn('Read'))
const ctxAfter = byText('.tile', 'Context used')?.querySelector('.tile-value')?.textContent
check('context grows per call', ctxBefore !== ctxAfter, `${ctxBefore} → ${ctxAfter}`)
for (const t of ['Grep', 'Edit', 'Bash']) click(toolBtn(t))
check('task completes', !!byText('.card-title', 'Loop closed'), 'expected completion card')

console.log(`\n✅ ${pass.length} passed`)
pass.forEach((p) => console.log(`   · ${p}`))
if (fail.length) {
  console.log(`\n❌ ${fail.length} FAILED`)
  fail.forEach((f) => console.log(`   · ${f}`))
  process.exitCode = 1
}
