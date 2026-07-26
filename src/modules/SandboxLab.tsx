import { useState } from 'react'
import {
  DEFAULT_POLICY,
  DIFF_PREVIEW,
  OPS,
  decide,
  effectOf,
  type Level,
  type Op,
  type Policy,
  type Verdict,
} from '../lib/sandbox'
import { Badge, Card, Hint, PageHead, Segmented, StatTile } from '../components/ui'

const LEVELS: { value: Level; label: string; title: string; blurb: string }[] = [
  {
    value: 'off',
    label: 'No sandbox',
    title: 'Tool calls run directly on your machine',
    blurb:
      'Every call reaches your real filesystem and the open internet. The only check is you, answering prompts.',
  },
  {
    value: 'guarded',
    label: 'Guarded',
    title: 'Runs on your machine, inside allow-lists',
    blurb:
      'Reads are open except for a deny-list. Writes are confined to allow-listed paths. The network is closed except for named hosts. Anything else escalates to you.',
  },
  {
    value: 'isolated',
    label: 'Isolated copy',
    title: 'Runs against a throwaway copy of the project',
    blurb:
      'The agent gets its own copy of the project. Writes land there, not on your files, and you accept a diff at the end. Even destructive commands only destroy the copy.',
  },
]

const ICONS: Record<Op['kind'], string> = { read: '👁', write: '✎', exec: '›_', network: '⇅' }

interface Effect {
  uid: number
  opId: string
  label: string
  detail: string
  zone: 'copy' | 'machine'
  kind: Op['kind']
}

interface LogEntry {
  uid: number
  op: Op
  verdict: Verdict
  resolution?: 'allowed once' | 'allow-listed' | 'denied by you'
}

export function SandboxLab() {
  const [policy, setPolicy] = useState<Policy>(DEFAULT_POLICY)
  const [effects, setEffects] = useState<Effect[]>([])
  const [log, setLog] = useState<LogEntry[]>([])
  const [pending, setPending] = useState<{ op: Op; verdict: Verdict } | null>(null)
  const [merged, setMerged] = useState(false)
  const uid = () => Math.floor(performance.now() * 1000) + log.length + effects.length

  const level = policy.level
  const levelInfo = LEVELS.find((l) => l.value === level)!

  const land = (op: Op, verdict: Verdict, resolution?: LogEntry['resolution']) => {
    const id = uid()
    setLog((l) => [{ uid: id, op, verdict, resolution }, ...l].slice(0, 14))
    if (verdict.outcome === 'blocked' || resolution === 'denied by you') return
    if (verdict.where === 'nowhere') return
    const e = effectOf(op)
    setEffects((prev) => [
      ...prev,
      { uid: id + 1, opId: op.id, label: e.label, detail: e.detail, zone: verdict.where as 'copy' | 'machine', kind: op.kind },
    ])
  }

  const run = (op: Op) => {
    const verdict = decide(op, policy)
    if (verdict.outcome === 'ask') {
      setPending({ op, verdict })
      return
    }
    land(op, verdict)
  }

  const resolveAsk = (choice: 'once' | 'always' | 'deny') => {
    if (!pending) return
    const { op, verdict } = pending
    if (choice === 'deny') {
      land(op, { ...verdict, outcome: 'blocked', where: 'nowhere' }, 'denied by you')
      setPending(null)
      return
    }
    if (choice === 'always') {
      const host = op.host ?? (op.kind === 'network' ? op.target : null)
      const path = op.writes ?? (op.kind !== 'network' ? op.target : null)
      setPolicy((p) => ({
        ...p,
        netAllow: host && !p.netAllow.includes(host) ? [...p.netAllow, host] : p.netAllow,
        writeAllow: !host && path && !p.writeAllow.includes(path) ? [...p.writeAllow, path] : p.writeAllow,
        readDeny:
          op.kind === 'read'
            ? p.readDeny.filter((r) => !op.target.includes(r.replace(/^\*\*\//, '').replace(/\/\*\*$/, '')))
            : p.readDeny,
      }))
    }
    land(op, { ...verdict, outcome: 'allowed' }, choice === 'always' ? 'allow-listed' : 'allowed once')
    setPending(null)
  }

  const copyEffects = effects.filter((e) => e.zone === 'copy')
  const machineEffects = effects.filter((e) => e.zone === 'machine')
  const copyWrites = copyEffects.filter((e) => e.kind === 'write' || e.kind === 'exec')
  const blocked = log.filter((l) => l.verdict.outcome === 'blocked' || l.resolution === 'denied by you').length
  const last = log[0]

  const reset = () => {
    setEffects([])
    setLog([])
    setPending(null)
    setMerged(false)
    setPolicy({ ...DEFAULT_POLICY, level })
  }

  return (
    <>
      <PageHead
        eyebrow="Chapter 4"
        title="Sandboxing: what touches your machine"
        lede={
          <>
            An agent's tool calls have to run somewhere. Pick an isolation level, then send operations
            at it and watch where each one lands — or what stops it.
          </>
        }
        actions={
          <button className="btn btn-sm btn-ghost" onClick={reset}>
            Reset run
          </button>
        }
      />

      <Card
        title="Isolation level"
        subtitle={levelInfo.blurb}
        actions={
          <Segmented
            ariaLabel="Isolation level"
            value={level}
            onChange={(v) => {
              setPolicy((p) => ({ ...p, level: v }))
              setEffects([])
              setLog([])
              setPending(null)
              setMerged(false)
            }}
            options={LEVELS.map((l) => ({ value: l.value, label: l.label, title: l.title }))}
          />
        }
      >
        <div className="tiles">
          <StatTile
            label="Reads"
            value={level === 'off' ? 'Anything' : 'Deny-list'}
            hint={level === 'off' ? 'including your secrets' : `${policy.readDeny.length} patterns blocked`}
          />
          <StatTile
            label="Writes"
            value={level === 'isolated' ? 'To a copy' : level === 'off' ? 'Anywhere' : 'Allow-list'}
            hint={
              level === 'isolated'
                ? 'your files untouched'
                : `${policy.writeAllow.length} paths permitted`
            }
          />
          <StatTile
            label="Network"
            value={level === 'off' ? 'Open' : 'Closed'}
            hint={level === 'off' ? 'any host reachable' : `${policy.netAllow.length} hosts allowed`}
          />
          <StatTile label="Blocked so far" value={blocked} hint="in this run" />
        </div>
      </Card>

      <div className="grid grid-side-main">
        <div className="stack">
          <Card
            title="The agent wants to…"
            subtitle="Badges show the verdict before you click. Change the level and watch them all flip."
            tight
          >
            <div style={{ marginTop: 8 }}>
              {OPS.map((op) => {
                const v = decide(op, policy)
                return (
                  <button
                    key={op.id}
                    type="button"
                    className={`op v-${v.outcome}`}
                    onClick={() => run(op)}
                    title={op.why}
                  >
                    <span className="op-icon" aria-hidden="true">
                      {ICONS[op.kind]}
                    </span>
                    <span className="op-main">
                      <span className="op-title">{op.title}</span>
                      <span className="op-sub">{op.why}</span>
                    </span>
                    <Badge
                      tone={
                        v.outcome === 'allowed'
                          ? v.where === 'copy'
                            ? 'info'
                            : 'good'
                          : v.outcome === 'ask'
                            ? 'warn'
                            : 'critical'
                      }
                    >
                      {v.outcome === 'allowed' ? (v.where === 'copy' ? 'copy' : 'machine') : v.outcome}
                    </Badge>
                  </button>
                )
              })}
            </div>
          </Card>

          <PolicyEditor policy={policy} setPolicy={setPolicy} />
        </div>

        <div className="stack">
          {pending && (
            <Card
              title="Permission required"
              subtitle="The sandbox refused it, so the agent is asking you. This prompt is the escape hatch — and the weak point."
            >
              <div className="stack">
                <div className="op v-ask" style={{ cursor: 'default' }}>
                  <span className="op-icon" aria-hidden="true">
                    {ICONS[pending.op.kind]}
                  </span>
                  <span className="op-main">
                    <span className="op-title">{pending.op.title}</span>
                    <span className="op-sub">{pending.verdict.rule}</span>
                  </span>
                  {pending.op.risk === 'destructive' && <Badge tone="critical">irreversible</Badge>}
                </div>
                <p className="note">{pending.verdict.explain}</p>
                <div className="row">
                  <button className="btn btn-primary btn-sm" onClick={() => resolveAsk('once')}>
                    Allow once
                  </button>
                  <button className="btn btn-sm" onClick={() => resolveAsk('always')}>
                    Allow always (adds a rule)
                  </button>
                  <button className="btn btn-sm btn-danger" onClick={() => resolveAsk('deny')}>
                    Deny
                  </button>
                </div>
              </div>
            </Card>
          )}

          <Card
            title="Where things landed"
            subtitle="Left of the line is disposable. Right of it is your actual computer."
          >
            <div className="zones">
              <div className="zone sandbox">
                <div className="zone-head">
                  <span className="zone-title">Sandbox copy</span>
                  <Badge tone="info">disposable</Badge>
                </div>
                {level === 'isolated' ? (
                  copyEffects.length ? (
                    <>
                      {copyEffects.map((e) => (
                        <div className="op landed" key={e.uid} style={{ cursor: 'default' }}>
                          <span className="op-icon" aria-hidden="true">
                            {ICONS[e.kind]}
                          </span>
                          <span className="op-main">
                            <span className="op-title">{e.label}</span>
                            <span className="op-sub">{e.detail}</span>
                          </span>
                        </div>
                      ))}
                      {copyWrites.length > 0 && (
                        <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                          <div className="zone-sub" style={{ marginBottom: 6 }}>
                            Diff waiting for your review
                          </div>
                          {copyWrites.flatMap((e) =>
                            (DIFF_PREVIEW[e.opId] ?? [{ add: `+ changes in ${e.label}` }]).map(
                              (d, i) => (
                                <div
                                  key={`${e.uid}-${i}`}
                                  className={`diff-line ${d.del ? 'del' : 'add'}`}
                                >
                                  {d.del ?? d.add}
                                </div>
                              ),
                            ),
                          )}
                          <div className="row" style={{ marginTop: 10 }}>
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={() => {
                                setEffects((prev) =>
                                  prev.map((e) =>
                                    e.zone === 'copy' && (e.kind === 'write' || e.kind === 'exec')
                                      ? { ...e, zone: 'machine' }
                                      : e,
                                  ),
                                )
                                setMerged(true)
                              }}
                            >
                              Apply to my machine
                            </button>
                            <button
                              className="btn btn-sm"
                              onClick={() => setEffects((prev) => prev.filter((e) => e.zone !== 'copy'))}
                            >
                              Throw the copy away
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="zone-sub">Empty. Send an operation and it will land here.</p>
                  )
                ) : (
                  <p className="zone-sub">
                    No copy exists at this level. Every allowed call goes straight to the other side of
                    the line.
                  </p>
                )}
              </div>

              <div className="barrier" aria-hidden="true">
                <span className="barrier-line" />
                <span className="barrier-badge">BOUNDARY</span>
              </div>

              <div className="zone machine">
                <div className="zone-head">
                  <span className="zone-title">Your machine</span>
                  <Badge tone={machineEffects.some((e) => e.kind !== 'read') ? 'warn' : 'neutral'}>
                    {machineEffects.filter((e) => e.kind !== 'read').length} changes
                  </Badge>
                </div>
                {machineEffects.length ? (
                  machineEffects.map((e) => (
                    <div className="op landed" key={e.uid} style={{ cursor: 'default' }}>
                      <span className="op-icon" aria-hidden="true">
                        {ICONS[e.kind]}
                      </span>
                      <span className="op-main">
                        <span className="op-title">{e.label}</span>
                        <span className="op-sub">{e.detail}</span>
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="zone-sub">Nothing has touched your real files yet.</p>
                )}
              </div>
            </div>

            {merged && (
              <p className="note" style={{ marginTop: 12 }}>
                <Badge tone="warn">merged</Badge> The copy's changes are now on your machine. Isolation
                buys you a review step — it does not remove the moment where you say yes.
              </p>
            )}
          </Card>

          {last && (
            <Card title="Why that happened" tight>
              <div className="stack" style={{ gap: 8 }}>
                <div className="row">
                  <Badge
                    tone={
                      last.resolution === 'denied by you' || last.verdict.outcome === 'blocked'
                        ? 'critical'
                        : last.verdict.where === 'copy'
                          ? 'info'
                          : 'good'
                    }
                  >
                    {last.resolution ?? last.verdict.outcome}
                  </Badge>
                  <code style={{ fontSize: 12 }}>{last.verdict.rule}</code>
                </div>
                <p className="note">{last.verdict.explain}</p>
              </div>
            </Card>
          )}

          <Card title="Decision log" subtitle="Newest first — every attempt, and the rule that decided it." tight>
            {log.length === 0 ? (
              <p className="note" style={{ padding: '6px 0' }}>
                Nothing attempted yet.
              </p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Operation</th>
                    <th>Verdict</th>
                    <th>Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {log.map((l) => (
                    <tr key={l.uid}>
                      <td className="mono">{l.op.title}</td>
                      <td>
                        <Badge
                          tone={
                            l.resolution === 'denied by you' || l.verdict.outcome === 'blocked'
                              ? 'critical'
                              : l.verdict.where === 'copy'
                                ? 'info'
                                : 'good'
                          }
                        >
                          {l.resolution ?? l.verdict.outcome}
                        </Badge>
                      </td>
                      <td className="muted" style={{ fontSize: 11.5 }}>
                        {l.verdict.rule}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Hint>
            <strong>Try it:</strong> on <em>Guarded</em>, run <code>rm -rf ./src</code> — it stops to
            ask, because allow-listed is not the same as safe. Switch to <em>Isolated copy</em> and run
            it again: it succeeds, wrecks the copy, and your machine still shows no changes. Then try{' '}
            <code>rm -rf ~/Documents</code> at that same level and watch it get refused anyway — the
            copy protects the project, the allow-list protects the rest.
          </Hint>
        </div>
      </div>
    </>
  )
}

function PolicyEditor({
  policy,
  setPolicy,
}: {
  policy: Policy
  setPolicy: (fn: (p: Policy) => Policy) => void
}) {
  const groups = [
    {
      key: 'readDeny' as const,
      label: 'Reads denied',
      placeholder: '**/.aws/**',
      hint: 'Checked before any read. Everything else is readable.',
    },
    {
      key: 'writeAllow' as const,
      label: 'Writes allowed',
      placeholder: '~/Downloads',
      hint: 'Only these paths. Anything else escalates to a prompt.',
    },
    {
      key: 'netAllow' as const,
      label: 'Hosts allowed',
      placeholder: 'api.github.com',
      hint: 'The network is closed apart from this list.',
    },
  ]

  return (
    <Card
      title="The policy"
      subtitle="Edit it and the verdicts above change instantly — this is the file that decides."
      tight
    >
      <div className="stack" style={{ gap: 14, marginTop: 8 }}>
        {groups.map((g) => (
          <div key={g.key}>
            <div className="field-head" style={{ marginBottom: 6 }}>
              <span className="field-label">{g.label}</span>
              <span className="muted" style={{ fontSize: 11 }}>
                {policy[g.key].length}
              </span>
            </div>
            <div className="row" style={{ gap: 5 }}>
              {policy[g.key].map((rule) => (
                <span className="rule-chip" key={rule}>
                  {rule}
                  <button
                    type="button"
                    aria-label={`Remove ${rule}`}
                    onClick={() =>
                      setPolicy((p) => ({ ...p, [g.key]: p[g.key].filter((r) => r !== rule) }))
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
              <RuleInput
                placeholder={g.placeholder}
                onAdd={(v) =>
                  setPolicy((p) => (p[g.key].includes(v) ? p : { ...p, [g.key]: [...p[g.key], v] }))
                }
              />
            </div>
            <div className="field-hint" style={{ marginTop: 5 }}>
              {g.hint}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function RuleInput({
  placeholder,
  onAdd,
}: {
  placeholder: string
  onAdd: (value: string) => void
}) {
  const [value, setValue] = useState('')
  return (
    <input
      className="text-input"
      style={{ width: 132 }}
      placeholder={`+ ${placeholder}`}
      value={value}
      aria-label={`Add rule: ${placeholder}`}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && value.trim()) {
          onAdd(value.trim())
          setValue('')
        }
      }}
    />
  )
}
