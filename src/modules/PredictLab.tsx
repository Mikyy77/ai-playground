import { useEffect, useMemo, useRef, useState } from 'react'
import { predict, sampleIndex, shape, type Candidate } from '../lib/model'
import { tokenize } from '../lib/tokenizer'
import { PRESETS, useLab } from '../state'
import { AttentionRow, BarTable, ProbBars, StackBar, type BarDatum } from '../components/charts'
import { Badge, Card, Hint, Legend, PageHead, Segmented, Slider, StatTile, pct } from '../components/ui'

const SOURCES = [
  { key: 'pattern', label: 'Memorised phrase', color: 'var(--series-2)' },
  { key: 'trigram', label: 'Last 2 words', color: 'var(--series-1)' },
  { key: 'bigram', label: 'Last word', color: 'var(--series-3)' },
  { key: 'unigram', label: 'Raw word frequency', color: 'var(--series-4)' },
] as const

/** join a continuation onto the prompt without doubling spaces */
export function join(text: string, append: string): string {
  if (/\s$/.test(text) && append.startsWith(' ')) return text + append.slice(1)
  return text + append
}

export function PredictLab({ go }: { go: (id: string) => void }) {
  const { prompt, setPrompt, temperature, setTemperature, topK, topP } = useLab()

  const pred = useMemo(() => predict(prompt), [prompt])
  // hover drives the "why" panel; keyboard focus on a bar counts as hover too
  const [hover, setHover] = useState<string | null>(null)
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [depth, setDepth] = useState<'12' | 'all'>('12')

  // one candidate per label — the head of the distribution is what we show
  const candidates = useMemo(() => {
    const seen = new Set<string>()
    return pred.candidates.filter((c) => {
      const k = keyOf(c)
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  }, [pred])

  const shown = depth === '12' ? candidates.slice(0, 12) : candidates
  const focus = candidates.find((c) => keyOf(c) === hover) ?? candidates[0] ?? null

  const data: BarDatum[] = shown.map((c, i) => ({
    key: keyOf(c),
    label: c.label,
    leadingSpace: c.append.startsWith(' '),
    value: c.prob,
    color: 'var(--series-1)',
    tooltip: [
      { label: 'rank', value: `#${i + 1}` },
      { label: 'logit', value: c.logit.toFixed(2) },
      { label: 'driven by', value: dominant(c) },
      ...(c.completes ? [{ label: 'completes', value: c.completes }] : []),
    ],
  }))

  const top = candidates[0]
  const promptTokens = tokenize(prompt).length

  return (
    <>
      <PageHead
        eyebrow="Chapter 2"
        title="One token at a time"
        lede={
          <>
            A model never writes an answer. It scores every token in its vocabulary against the text
            so far, and that score is the whole prediction. Edit the prompt and watch the scores move.
          </>
        }
        actions={
          <Segmented
            ariaLabel="Chart or table view"
            value={view}
            onChange={setView}
            options={[
              { value: 'chart', label: 'Chart' },
              { value: 'table', label: 'Table' },
            ]}
          />
        }
      />

      <Card
        title="Your prompt"
        subtitle="Type, delete, or click a preset. The distribution below recomputes on every keystroke."
        actions={<Badge tone="info">{promptTokens} tokens</Badge>}
      >
        <div className="stack">
          <textarea
            className="prompt-input"
            value={prompt}
            spellCheck={false}
            onChange={(e) => setPrompt(e.target.value)}
            aria-label="Prompt"
          />
          <div className="row">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className="chip"
                onClick={() => setPrompt(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid grid-main-side">
        <Card
          title="What comes next"
          subtitle={
            pred.prefix
              ? `You stopped mid-word, so the model weighs finishing "${pred.prefix}" against starting a new word.`
              : 'Every bar is a candidate next token. Click one to append it and predict again.'
          }
          actions={
            <Segmented
              ariaLabel="How many candidates"
              value={depth}
              onChange={setDepth}
              options={[
                { value: '12', label: 'Top 12' },
                { value: 'all', label: `All ${candidates.length}` },
              ]}
            />
          }
        >
          <div className="stack">
            {view === 'chart' ? (
              <ProbBars
                data={data}
                activeKey={focus ? keyOf(focus) : null}
                onHoverKey={setHover}
                onSelect={(d) => {
                  const c = candidates.find((x) => keyOf(x) === d.key)
                  if (!c) return
                  setPrompt(join(prompt, c.append))
                }}
              />
            ) : (
              <BarTable data={data} columns={['rank', 'logit', 'driven by']} />
            )}

            <Hint>
              <strong>Try it:</strong> put <code>The capital of Fran</code> in the box. Mid-word, the
              only sensible token is <code>ce</code> — that is why models emit word fragments, not
              words.
            </Hint>
          </div>
        </Card>

        <div className="stack">
          <Card
            title={focus ? `Why "${focus.label}"?` : 'Why?'}
            subtitle="Hover any bar to inspect it. Shading shows which earlier words the score leaned on."
          >
            {focus ? (
              <div className="stack">
                <AttentionRow
                  context={pred.context}
                  weights={focus.support}
                  nextLabel={focus.label}
                />
                <div className="stack" style={{ gap: 8 }}>
                  <StackBar
                    segments={SOURCES.map((s) => ({
                      label: s.label,
                      value: focus.parts[s.key],
                      color: s.color,
                    }))}
                  />
                  <Legend items={SOURCES.map((s) => ({ color: s.color, label: s.label }))} />
                </div>
                <table className="data-table">
                  <tbody>
                    <tr>
                      <td>Score (logit)</td>
                      <td className="n">{focus.logit.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td>Probability after softmax</td>
                      <td className="n">{pct(focus.prob, 2)}</td>
                    </tr>
                    <tr>
                      <td>Strongest evidence</td>
                      <td className="n">{dominant(focus)}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="note">
                  Attention shading here is illustrative — it credits the words this small model
                  actually used. A transformer computes it with learned weights, but the shape is the
                  same: rare, informative words get looked at, filler gets skimmed.
                </p>
              </div>
            ) : (
              <p className="note">No candidates — the prompt ends with something unpredictable.</p>
            )}
          </Card>

          <div className="tiles">
            <StatTile
              label="Top candidate"
              value={top ? pct(top.prob, 0) : '—'}
              hint={top ? `"${top.label}" wins` : undefined}
            />
            <StatTile
              label="Uncertainty"
              value={pred.entropy.toFixed(2)}
              unit="bits"
              hint={
                pred.entropy < 1
                  ? 'nearly certain'
                  : pred.entropy < 2.5
                    ? 'a real choice'
                    : 'wide open'
              }
            />
          </div>
        </div>
      </div>

      <GenerateLoop
        prompt={prompt}
        temperature={temperature}
        setTemperature={setTemperature}
        topK={topK}
        topP={topP}
        go={go}
      />
    </>
  )
}

function GenerateLoop({
  prompt,
  temperature,
  setTemperature,
  topK,
  topP,
  go,
}: {
  prompt: string
  temperature: number
  setTemperature: (v: number) => void
  topK: number
  topP: number
  go: (id: string) => void
}) {
  const [gen, setGen] = useState('')
  const [remaining, setRemaining] = useState(0)
  const [trace, setTrace] = useState<{ token: string; prob: number }[]>([])
  const settings = useRef({ temperature, topK, topP })
  settings.current = { temperature, topK, topP }

  // a new prompt invalidates the continuation
  useEffect(() => {
    setGen('')
    setTrace([])
    setRemaining(0)
  }, [prompt])

  const step = () => {
    const p = predict(prompt + gen)
    if (!p.candidates.length) return
    const s = shape(
      p.candidates.map((c) => c.logit),
      settings.current,
    )
    const i = sampleIndex(s.probs)
    const c = p.candidates[i]
    setGen((g) => join(g, c.append))
    setTrace((t) => [{ token: c.label, prob: s.probs[i] }, ...t].slice(0, 8))
  }

  useEffect(() => {
    if (remaining <= 0) return
    const id = window.setTimeout(() => {
      step()
      setRemaining((r) => r - 1)
    }, 110)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, gen])

  const running = remaining > 0

  return (
    <Card
      title="The loop"
      subtitle="Append the sampled token to the text, then predict again. That repetition is all 'generating an answer' means."
      actions={
        <>
          <button className="btn btn-sm" onClick={step} disabled={running}>
            +1 token
          </button>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => setRemaining(running ? 0 : 24)}
          >
            {running ? 'Stop' : 'Run 24'}
          </button>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setGen('')
              setTrace([])
              setRemaining(0)
            }}
            disabled={!gen}
          >
            Reset
          </button>
        </>
      }
    >
      <div className="grid grid-main-side">
        <div className="stack">
          <div className="output">
            <span className="seed">{prompt}</span>
            <span className="gen">{gen}</span>
            {running && <span className="cursor" />}
          </div>
          <p className="note">
            Nothing here was planned. Each token was drawn from a fresh distribution that only knew
            the words to its left — which is why a model can start a sentence it cannot finish.
          </p>
        </div>

        <div className="stack">
          <Slider
            label="Temperature"
            value={temperature}
            min={0.05}
            max={2}
            step={0.05}
            display={temperature.toFixed(2)}
            onChange={setTemperature}
            hint={
              temperature < 0.4
                ? 'Cold: it will take the safest token nearly every time.'
                : temperature > 1.3
                  ? 'Hot: unlikely tokens start winning. Expect nonsense.'
                  : 'Balanced: the usual production range.'
            }
          />
          <div className="row" style={{ gap: 6 }}>
            <Badge>top-k {topK}</Badge>
            <Badge>top-p {topP.toFixed(2)}</Badge>
            <button className="btn btn-sm btn-ghost" onClick={() => go('sampling')}>
              Tune these →
            </button>
          </div>
          {trace.length > 0 && (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Last tokens drawn</th>
                  <th style={{ textAlign: 'right' }}>Chance it had</th>
                </tr>
              </thead>
              <tbody>
                {trace.map((t, i) => (
                  <tr key={`${t.token}-${i}`}>
                    <td className="mono">{t.token}</td>
                    <td className="n">{pct(t.prob, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Card>
  )
}

const keyOf = (c: Candidate) => `${c.completes ? '=' : '+'}${c.label}`

function dominant(c: Candidate): string {
  const best = SOURCES.reduce((a, s) => (c.parts[s.key] > c.parts[a.key] ? s : a), SOURCES[1])
  return best.label
}
