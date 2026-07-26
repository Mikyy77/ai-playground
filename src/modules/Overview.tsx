import { useMemo } from 'react'
import { predict } from '../lib/model'
import { useLab } from '../state'
import { ProbBars, type BarDatum } from '../components/charts'
import { Badge, Card, pct } from '../components/ui'

const CHAPTERS = [
  {
    id: 'tokens',
    n: 1,
    title: 'Tokens',
    text: 'Watch your sentence get chopped into the pieces a model actually reads.',
    cta: 'Split some text',
  },
  {
    id: 'predict',
    n: 2,
    title: 'Next token',
    text: 'Edit a prompt and see the probability of every next word move as you type.',
    cta: 'Open the playground',
  },
  {
    id: 'sampling',
    n: 3,
    title: 'Sampling',
    text: 'Temperature, top-k, top-p — reshape the guess and roll the dice 500 times.',
    cta: 'Turn the knobs',
  },
  {
    id: 'sandbox',
    n: 4,
    title: 'Sandboxing',
    text: 'Send risky operations at three isolation levels and see which reach your disk.',
    cta: 'Break something safely',
  },
  {
    id: 'harness',
    n: 5,
    title: 'Agent & tools',
    text: 'Drive the agent loop by hand. Pick the wrong tool and watch the turn get wasted.',
    cta: 'Run the loop',
  },
]

export function Overview({ go }: { go: (id: string) => void }) {
  const { prompt, setPrompt } = useLab()
  const pred = useMemo(() => predict(prompt), [prompt])
  const top = pred.candidates[0]

  const data: BarDatum[] = pred.candidates.slice(0, 5).map((c, i) => ({
    key: `${c.label}-${i}`,
    label: c.label,
    leadingSpace: c.append.startsWith(' '),
    value: c.prob,
  }))

  return (
    <>
      <section className="hero">
        <div className="grid grid-main-side" style={{ alignItems: 'center' }}>
          <div>
            <Badge tone="info">Runs entirely in this tab</Badge>
            <h1 className="hero-title" style={{ marginTop: 12 }}>
              A model does not write answers. It guesses one token at a time.
            </h1>
            <p className="hero-lede">
              Five playgrounds, no articles. Type in the box on the right and the bars move — that is
              the whole idea, and everything else on this site is a variation of it.
            </p>
            <div className="row" style={{ marginTop: 18 }}>
              <button className="btn btn-primary" onClick={() => go('predict')}>
                Start with the predictor →
              </button>
              <button className="btn" onClick={() => go('sandbox')}>
                Or jump to sandboxing
              </button>
            </div>
          </div>

          <div className="stack" style={{ gap: 10 }}>
            <input
              className="text-input"
              style={{ width: '100%', padding: '10px 12px', fontSize: 14 }}
              value={prompt}
              spellCheck={false}
              aria-label="Try a prompt"
              onChange={(e) => setPrompt(e.target.value)}
            />
            {top ? (
              <>
                <div>
                  <div className="tile-label">Most likely next token</div>
                  <div className="hero-figure">
                    {pct(top.prob, 0)}
                    <span className="tile-unit mono" style={{ fontSize: 18, marginLeft: 8 }}>
                      {top.append.startsWith(' ') ? `·${top.label}` : top.label}
                    </span>
                  </div>
                </div>
                <ProbBars data={data} ticks={['0', '50%', '100%']} />
              </>
            ) : (
              <p className="note">Type something the model can continue.</p>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-3">
        {CHAPTERS.map((c) => (
          <button key={c.id} type="button" className="launch" onClick={() => go(c.id)}>
            <span className="launch-num">{c.n}</span>
            <span className="launch-title">{c.title}</span>
            <span className="launch-text">{c.text}</span>
            <span className="launch-cta">{c.cta} →</span>
          </button>
        ))}
        <Card title="What is real here" tight>
          <p className="note" style={{ marginTop: 6 }}>
            The probabilities are computed live from a small n-gram model built in your browser — no
            API, no server. The mechanics match a real model; the scale does not. Where something is
            illustrative rather than literal, the page says so.
          </p>
        </Card>
      </div>
    </>
  )
}
