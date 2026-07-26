import { useMemo, useState } from 'react'
import { entropyOf, mulberry32, predict, sampleIndex, shape } from '../lib/model'
import { PRESETS, useLab } from '../state'
import { BarTable, Columns, ProbBars, type BarDatum } from '../components/charts'
import { Badge, Card, Hint, Legend, PageHead, Segmented, Slider, StatTile, pct } from '../components/ui'

const MODES = [
  { label: 'Greedy', temperature: 0.05, topK: 1, topP: 1, note: 'Always the top token. Same answer every time.' },
  { label: 'Precise', temperature: 0.3, topK: 20, topP: 0.9, note: 'What you want for code and facts.' },
  { label: 'Balanced', temperature: 0.8, topK: 40, topP: 0.95, note: 'The usual default.' },
  { label: 'Wild', temperature: 1.6, topK: 0, topP: 1, note: 'Nothing is filtered. Expect drift.' },
]

export function SamplingLab() {
  const { prompt, setPrompt, temperature, setTemperature, topK, setTopK, topP, setTopP } = useLab()
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [draws, setDraws] = useState<{ counts: Record<string, number>; total: number }>({
    counts: {},
    total: 0,
  })
  const [seed, setSeed] = useState(12345)

  const candidates = useMemo(() => {
    const p = predict(prompt)
    const seen = new Set<string>()
    return p.candidates.filter((c) => {
      const k = c.label + (c.completes ?? '')
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  }, [prompt])

  const logits = candidates.map((c) => c.logit)
  const shaped = useMemo(
    () => shape(logits, { temperature, topK, topP }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prompt, temperature, topK, topP],
  )

  const kept = shaped.kept.filter(Boolean).length
  const rawEntropy = entropyOf(candidates.map((c) => c.prob))
  const shapedEntropy = entropyOf(shaped.probs)

  const visible = candidates.slice(0, 14)
  const data: BarDatum[] = visible.map((c, i) => ({
    key: c.label + (c.completes ?? ''),
    label: c.label,
    leadingSpace: c.append.startsWith(' '),
    value: shaped.probs[i],
    ghost: candidates[i].prob,
    cut: shaped.kept[i] ? null : shaped.cutBy[i],
    tooltip: [
      { label: 'raw belief', value: pct(candidates[i].prob) },
      { label: 'logit', value: c.logit.toFixed(2) },
    ],
  }))

  const draw = (n: number) => {
    const rand = mulberry32(seed)
    const counts = { ...draws.counts }
    for (let i = 0; i < n; i++) {
      const idx = sampleIndex(shaped.probs, rand)
      const label = candidates[idx]?.label ?? '—'
      counts[label] = (counts[label] ?? 0) + 1
    }
    setSeed((s) => s + 1)
    setDraws({ counts, total: draws.total + n })
  }

  const histogram = useMemo(() => {
    const entries = Object.entries(draws.counts).sort((a, b) => b[1] - a[1])
    const head = entries.slice(0, 9)
    const tail = entries.slice(9).reduce((a, [, v]) => a + v, 0)
    return [
      ...head.map(([label, value]) => ({ key: label, label, value })),
      ...(tail ? [{ key: '__other', label: 'other', value: tail, color: 'var(--text-3)' }] : []),
    ]
  }, [draws])

  return (
    <>
      <PageHead
        eyebrow="Chapter 3"
        title="Choosing from the guess"
        lede={
          <>
            The distribution is fixed; picking from it is a separate, tunable step. These three knobs
            are the difference between a model that repeats itself and one that rambles.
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

      <div className="grid grid-side-main">
        <div className="stack">
          <Card title="The knobs" tight>
            <div className="stack" style={{ gap: 18 }}>
              <Slider
                label="Temperature"
                value={temperature}
                min={0.05}
                max={2}
                step={0.05}
                display={temperature.toFixed(2)}
                onChange={setTemperature}
                hint="Divides every score before the softmax. Low = sharp, high = flat."
              />
              <Slider
                label="Top-k"
                value={topK}
                min={0}
                max={40}
                step={1}
                display={topK === 0 ? 'off' : String(topK)}
                onChange={setTopK}
                hint="Keep only the k highest-scoring tokens. A hard cut-off."
              />
              <Slider
                label="Top-p (nucleus)"
                value={topP}
                min={0.1}
                max={1}
                step={0.01}
                display={topP.toFixed(2)}
                onChange={setTopP}
                hint="Keep the smallest set whose probability adds up to p. Adapts to how sure the model is."
              />
              <div className="row" style={{ gap: 6 }}>
                {MODES.map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    className="chip"
                    title={m.note}
                    onClick={() => {
                      setTemperature(m.temperature)
                      setTopK(m.topK)
                      setTopP(m.topP)
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <Card title="Prompt" tight>
            <div className="stack" style={{ gap: 8 }}>
              <input
                className="text-input"
                value={prompt}
                spellCheck={false}
                aria-label="Prompt"
                onChange={(e) => setPrompt(e.target.value)}
              />
              <div className="row" style={{ gap: 5 }}>
                {PRESETS.slice(0, 4).map((p) => (
                  <button key={p} className="chip" onClick={() => setPrompt(p)}>
                    {p.split(' ').slice(0, 3).join(' ')}…
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <div className="tiles">
            <StatTile
              label="Candidates kept"
              value={kept}
              hint={`of ${candidates.length} · ${candidates.length - kept} cut`}
            />
            <StatTile
              label="Uncertainty"
              value={shapedEntropy.toFixed(2)}
              unit="bits"
              hint={`raw was ${rawEntropy.toFixed(2)}`}
            />
          </div>
        </div>

        <div className="stack">
          <Card
            title="Before and after"
            subtitle="Dashed outline is the model's raw belief. Solid bar is what your settings left to sample from."
            actions={
              <Legend
                items={[
                  { color: 'var(--series-1)', label: 'after settings' },
                  { color: 'var(--axis)', label: 'raw belief' },
                ]}
              />
            }
          >
            {view === 'chart' ? (
              <ProbBars data={data} />
            ) : (
              <BarTable data={data} columns={['raw belief', 'logit']} />
            )}
            <div className="row" style={{ marginTop: 12, gap: 6 }}>
              <Badge tone={temperature < 0.4 ? 'info' : 'neutral'}>
                {temperature < 0.4
                  ? 'Sharp: the top token takes almost everything'
                  : temperature > 1.3
                    ? 'Flat: the tail is now competitive'
                    : 'Moderate reshaping'}
              </Badge>
              {shaped.cutBy.some((c) => c === 'top-k') && <Badge tone="warn">top-k is cutting</Badge>}
              {shaped.cutBy.some((c) => c === 'top-p') && <Badge tone="warn">top-p is cutting</Badge>}
            </div>
          </Card>

          <Card
            title="Same settings, many rolls"
            subtitle="Sampling is a dice roll weighted by those bars. Draw enough and the histogram converges on them."
            actions={
              <>
                <button className="btn btn-sm" onClick={() => draw(50)}>
                  Draw 50
                </button>
                <button className="btn btn-sm btn-primary" onClick={() => draw(500)}>
                  Draw 500
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => setDraws({ counts: {}, total: 0 })}
                  disabled={!draws.total}
                >
                  Clear
                </button>
              </>
            }
          >
            {draws.total === 0 ? (
              <p className="note">
                No draws yet. Set temperature to <code>0.05</code> and draw 500 — you will get one
                bar. Then set it to <code>1.6</code> and draw again.
              </p>
            ) : (
              <div className="stack">
                <Columns data={histogram} />
                <div className="row">
                  <Badge>{draws.total} draws</Badge>
                  <Badge>{Object.keys(draws.counts).length} distinct tokens</Badge>
                  <span className="spacer" />
                  <span className="muted" style={{ fontSize: 12 }}>
                    Counts, not probabilities
                  </span>
                </div>
                <details>
                  <summary
                    className="muted"
                    style={{ fontSize: 12, cursor: 'pointer', padding: '2px 0' }}
                  >
                    Show the counts as a table
                  </summary>
                  <table className="data-table" style={{ marginTop: 8 }}>
                    <thead>
                      <tr>
                        <th>Token</th>
                        <th style={{ textAlign: 'right' }}>Times drawn</th>
                        <th style={{ textAlign: 'right' }}>Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {histogram.map((h) => (
                        <tr key={h.key}>
                          <td className="mono">{h.label}</td>
                          <td className="n">{h.value}</td>
                          <td className="n">{pct(h.value / draws.total, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </div>
            )}
          </Card>

          <Hint>
            <strong>The trade-off:</strong> temperature <code>0</code> gives a reproducible answer and
            the same dull phrasing forever. Top-p is the safer knob — it widens the pool only when the
            model is genuinely unsure.
          </Hint>
        </div>
      </div>
    </>
  )
}
