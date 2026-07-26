import { useMemo, useState } from 'react'
import { CONTEXT_LIMIT, TASKS, TOOLS, contextAt, type Alternative, type Task } from '../lib/harness'
import { Badge, Card, Hint, Legend, PageHead, StatTile } from '../components/ui'

export function HarnessLab() {
  const [taskId, setTaskId] = useState(TASKS[0].id)
  const task = TASKS.find((t) => t.id === taskId)!
  const [step, setStep] = useState(0)
  const [probe, setProbe] = useState<{ tool: string; alt: Alternative } | null>(null)

  const finished = step >= task.steps.length
  const current = finished ? null : task.steps[step]
  const done = task.steps.slice(0, step)

  const reset = (id = taskId) => {
    setTaskId(id)
    setStep(0)
    setProbe(null)
  }

  const ranked = useMemo(() => {
    if (!current) return []
    return [...TOOLS].sort((a, b) => (current.scores[b.name] ?? 0) - (current.scores[a.name] ?? 0))
  }, [current])

  const pick = (name: string) => {
    if (!current) return
    if (name === current.chosen) {
      setProbe(null)
      setStep((s) => s + 1)
      return
    }
    const alt = current.alternatives?.[name]
    setProbe({
      tool: name,
      alt:
        alt ??
        {
          result: `${name} runs and returns something — but it does not answer "${current.need}", so the next call still has to.`,
          outcome: 'wasted',
          lesson:
            'A tool call that does not reduce the unknown is a wasted turn. The context grows, the task does not move.',
        },
    })
  }

  const slices = contextAt(task, step)
  const used = slices.reduce((a, s) => a + s.value, 0)

  return (
    <>
      <PageHead
        eyebrow="Chapter 5"
        title="How an agent picks a tool"
        lede={
          <>
            An agent is a loop: read the task, call one tool, read the result, decide again. Drive the
            loop yourself — and try the wrong tool on purpose to see why the order matters.
          </>
        }
        actions={
          <button className="btn btn-sm btn-ghost" onClick={() => reset()}>
            Restart task
          </button>
        }
      />

      <Card title="The task" subtitle="Two traces, both real shapes of work.">
        <div className="stack">
          <div className="row">
            {TASKS.map((t) => (
              <button
                key={t.id}
                type="button"
                className="chip"
                aria-pressed={t.id === taskId}
                style={
                  t.id === taskId
                    ? { borderColor: 'var(--series-1)', color: 'var(--text-1)' }
                    : undefined
                }
                onClick={() => reset(t.id)}
              >
                {t.title}
              </button>
            ))}
          </div>
          <div className="output" style={{ minHeight: 0, padding: '10px 13px' }}>
            {task.prompt}
          </div>
          <StepRail task={task} step={step} />
        </div>
      </Card>

      <div className="grid grid-main-side">
        <div className="stack">
          {current ? (
            <Card
              title={`Step ${step + 1} — the open question`}
              subtitle="Pick the tool that answers it. Any other choice shows you its consequence instead of advancing."
            >
              <div className="stack">
                <div className="msg think">
                  <div className="msg-head">
                    <span className="rail-dot" style={{ background: 'var(--series-1)' }} />
                    Unknown
                  </div>
                  <div className="msg-body" style={{ fontStyle: 'normal', color: 'var(--text-1)' }}>
                    {current.need}
                  </div>
                </div>

                <div className="stack" style={{ gap: 6 }}>
                  {ranked.map((tool) => {
                    const score = current.scores[tool.name] ?? 0
                    const isBest = tool.name === ranked[0].name
                    return (
                      <button
                        key={tool.name}
                        type="button"
                        className={[
                          'tool-card',
                          isBest ? 'is-best' : '',
                          probe?.tool === tool.name ? 'is-rejected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => pick(tool.name)}
                      >
                        <span className="op-main">
                          <span className="tool-name">{tool.name}</span>
                          <span className="tool-blurb">{tool.blurb}</span>
                        </span>
                        <span className="tool-score">
                          <span className="score-track">
                            <span className="score-fill" style={{ width: `${score * 100}%` }} />
                          </span>
                          <span className="score-num">{score.toFixed(2)}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>

                <p className="note">
                  A real harness has no scoring function — the model simply emits one call, and the
                  tool descriptions are all it has to go on. These bars make that judgement visible.
                </p>

                {probe && (
                  <div className="msg wrong">
                    <div className="msg-head">
                      <Badge tone={probe.alt.outcome === 'harmful' ? 'critical' : 'warn'}>
                        {probe.alt.outcome === 'harmful'
                          ? 'harmful'
                          : probe.alt.outcome === 'viable'
                            ? 'works, but'
                            : 'wasted turn'}
                      </Badge>
                      {probe.tool} instead
                    </div>
                    <div className="msg-body" style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>
                      {probe.alt.result}
                    </div>
                    <div className="msg-body" style={{ borderTop: '1px solid var(--border)' }}>
                      {probe.alt.lesson}
                    </div>
                  </div>
                )}
              </div>
            </Card>
          ) : (
            <Card title="Loop closed" subtitle={task.done}>
              <div className="stack">
                <div className="row">
                  <Badge tone="good">✓ task complete</Badge>
                  <Badge>{task.steps.length} tool calls</Badge>
                  <Badge>{used.toLocaleString()} tokens of context</Badge>
                </div>
                <p className="note">
                  Notice the shape: <strong>look, read, search, change, verify</strong>. Discovery came
                  before mutation, and the loop ended on evidence rather than on the edit.
                </p>
                <div className="row">
                  <button className="btn btn-primary btn-sm" onClick={() => reset()}>
                    Run it again
                  </button>
                  {TASKS.filter((t) => t.id !== taskId).map((t) => (
                    <button key={t.id} className="btn btn-sm" onClick={() => reset(t.id)}>
                      Try: {t.title}
                    </button>
                  ))}
                </div>
              </div>
            </Card>
          )}

          <Card title="Transcript" subtitle="Exactly what the model sees on its next turn — nothing more.">
            {done.length === 0 ? (
              <p className="note">Empty. The model starts with the task and the tool list, no more.</p>
            ) : (
              <div className="transcript">
                {done.map((s, i) => (
                  <div key={i} className="stack" style={{ gap: 6 }}>
                    <div className="msg think">
                      <div className="msg-head">Step {i + 1} · reasoning</div>
                      <div className="msg-body">{s.thought}</div>
                    </div>
                    <div className="msg call">
                      <div className="msg-head">
                        <Badge tone="info">{s.chosen}</Badge> tool call
                      </div>
                      <div className="msg-body">
                        {Object.entries(s.args)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join('\n')}
                      </div>
                    </div>
                    <div className="msg result">
                      <div className="msg-head">result → back into the context</div>
                      <div className="msg-body">{s.result}</div>
                    </div>
                    <p className="note" style={{ paddingLeft: 2 }}>
                      <strong>Why it mattered:</strong> {s.lesson}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="stack">
          <Card
            title="Context window"
            subtitle="Every result stays in the context for the rest of the run. This is the budget the loop spends."
          >
            <div className="stack">
              <div className="ctxmeter">
                {slices.map((s) => (
                  <div
                    key={s.label}
                    className="ctxmeter-seg"
                    style={{ flexBasis: `${(s.value / used) * 100}%`, background: s.color }}
                    title={`${s.label}: ${s.value.toLocaleString()} tokens`}
                  />
                ))}
              </div>
              <Legend items={slices.map((s) => ({ color: s.color, label: s.label }))} />
              <div className="tiles">
                <StatTile
                  label="Context used"
                  value={(used / 1000).toFixed(1)}
                  unit="k tokens"
                  hint={`${((used / CONTEXT_LIMIT) * 100).toFixed(1)}% of a 200k window`}
                />
                <StatTile label="Calls made" value={step} hint={`${task.steps.length - step} left`} />
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Slice</th>
                    <th style={{ textAlign: 'right' }}>Tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {slices.map((s) => (
                    <tr key={s.label}>
                      <td>{s.label}</td>
                      <td className="n">{s.value.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="note">
                Tool <em>definitions</em> cost tokens before any work happens — which is why harnesses
                keep the tool list short, and why a wasted call is expensive twice: once in latency,
                once in the window.
              </p>
            </div>
          </Card>

          <Hint>
            <strong>Try it:</strong> on step 1, click <code>Edit</code>. Editing before reading is the
            classic failure — the harness needs exact text to replace, and the model has not seen the
            file yet.
          </Hint>
        </div>
      </div>
    </>
  )
}

function StepRail({ task, step }: { task: Task; step: number }) {
  return (
    <div className="steps-rail">
      {task.steps.map((s, i) => (
        <span key={i} style={{ display: 'inline-flex', alignItems: 'center' }}>
          {i > 0 && <span className="rail-sep" />}
          <span
            className={`rail-step ${i < step ? 'done' : i === step ? 'current' : ''}`}
            title={s.need}
          >
            <span className="rail-dot" />
            {i < step ? s.chosen : `Step ${i + 1}`}
          </span>
        </span>
      ))}
      <span className="rail-sep" />
      <span className={`rail-step ${step >= task.steps.length ? 'done' : ''}`}>
        <span className="rail-dot" />
        Done
      </span>
    </div>
  )
}
