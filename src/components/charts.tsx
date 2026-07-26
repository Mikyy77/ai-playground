import { useRef, useState, type ReactNode } from 'react'
import { pct } from './ui'

export interface BarDatum {
  key: string
  label: string
  /** render a leading-space marker before the label, like a real tokenizer */
  leadingSpace?: boolean
  value: number
  /** a second value drawn as a dashed outline, for before/after comparisons */
  ghost?: number
  /** set when truncation dropped this candidate */
  cut?: null | 'top-k' | 'top-p'
  color?: string
  tooltip?: { label: string; value: string }[]
  suffix?: ReactNode
}

/**
 * Horizontal bar chart for a probability distribution.
 * Absolute 0→max scale: a flat distribution *should* look flat.
 */
export function ProbBars({
  data,
  max = 1,
  activeKey,
  onSelect,
  onHoverKey,
  format = (v: number) => pct(v),
  ticks = ['0', '25%', '50%', '75%', '100%'],
}: {
  data: BarDatum[]
  max?: number
  activeKey?: string | null
  onSelect?: (d: BarDatum) => void
  onHoverKey?: (key: string | null) => void
  format?: (v: number) => string
  ticks?: string[]
}) {
  const [tip, setTip] = useState<{ x: number; y: number; d: BarDatum } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const move = (e: React.MouseEvent, d: BarDatum) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, d })
  }

  const flip = tip && box.current ? tip.x > box.current.clientWidth - 200 : false

  return (
    <div className="chart" ref={box}>
      <div className="bars">
        {data.map((d) => {
          const w = Math.max(0, Math.min(1, d.value / max)) * 100
          const g = d.ghost != null ? Math.max(0, Math.min(1, d.ghost / max)) * 100 : null
          const Row = onSelect ? 'button' : 'div'
          return (
            <Row
              key={d.key}
              type={onSelect ? 'button' : undefined}
              className={[
                'bar-row',
                activeKey === d.key ? 'is-active' : '',
                d.cut ? 'is-cut' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={onSelect ? () => onSelect(d) : undefined}
              onMouseMove={(e: React.MouseEvent) => move(e, d)}
              onMouseEnter={() => onHoverKey?.(d.key)}
              onMouseLeave={() => {
                setTip(null)
                onHoverKey?.(null)
              }}
              onFocus={() => onHoverKey?.(d.key)}
              onBlur={() => onHoverKey?.(null)}
            >
              <span className="bar-label" title={d.label}>
                {d.leadingSpace && <span className="lead-space">·</span>}
                {d.label}
              </span>
              <span className="bar-track">
                {g != null && g > w && (
                  <span className="bar-fill ghost" style={{ width: `${g}%` }} />
                )}
                <span
                  className="bar-fill"
                  style={{ width: `${w}%`, background: d.color ?? 'var(--series-1)' }}
                />
              </span>
              <span className="bar-value">
                {format(d.value)}
                {d.suffix}
              </span>
            </Row>
          )
        })}
      </div>

      <div className="axis-row">
        <span />
        <span className="axis-ticks">
          {ticks.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </span>
        <span />
      </div>

      {tip && (
        <div
          className="tooltip"
          style={{
            left: flip ? undefined : tip.x + 14,
            right: flip ? 8 : undefined,
            top: Math.max(0, tip.y - 8),
          }}
        >
          <div className="tooltip-title">
            {tip.d.leadingSpace ? '·' : ''}
            {tip.d.label}
          </div>
          <div className="tooltip-row">
            <span>probability</span>
            <span className="v">{format(tip.d.value)}</span>
          </div>
          {tip.d.tooltip?.map((r) => (
            <div className="tooltip-row" key={r.label}>
              <span>{r.label}</span>
              <span className="v">{r.value}</span>
            </div>
          ))}
          {tip.d.cut && (
            <div className="tooltip-row">
              <span>dropped by</span>
              <span className="v">{tip.d.cut}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** the WCAG-clean twin of any bar chart */
export function BarTable({
  data,
  columns,
  format = (v: number) => pct(v, 2),
}: {
  data: BarDatum[]
  columns?: string[]
  format?: (v: number) => string
}) {
  const extra = columns ?? data[0]?.tooltip?.map((t) => t.label) ?? []
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>Token</th>
          <th style={{ textAlign: 'right' }}>Probability</th>
          {extra.map((c) => (
            <th key={c} style={{ textAlign: 'right' }}>
              {c}
            </th>
          ))}
          <th style={{ textAlign: 'right' }}>Status</th>
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.key}>
            <td className="mono">
              {d.leadingSpace ? '·' : ''}
              {d.label}
            </td>
            <td className="n">{format(d.value)}</td>
            {extra.map((c) => (
              <td className="n" key={c}>
                {d.tooltip?.find((t) => t.label === c)?.value ?? '—'}
              </td>
            ))}
            <td className="n">{d.cut ? `cut by ${d.cut}` : 'kept'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export interface StackSeg {
  label: string
  value: number
  color: string
}

/** one-row stacked bar with 2px surface gaps between segments */
export function StackBar({ segments, height = 20 }: { segments: StackSeg[]; height?: number }) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1
  return (
    <div className="stackbar" style={{ height }}>
      {segments.map((s) => {
        const share = s.value / total
        if (share <= 0.0005) return null
        return (
          <div
            key={s.label}
            className="stackbar-seg"
            style={{ flexBasis: `${share * 100}%`, background: s.color }}
            title={`${s.label}: ${pct(share)}`}
          />
        )
      })}
    </div>
  )
}

/** vertical column chart, used for sampling frequency */
export function Columns({
  data,
  height = 132,
  format = (v: number) => String(v),
}: {
  data: { key: string; label: string; value: number; color?: string }[]
  height?: number
  format?: (v: number) => string
}) {
  const max = Math.max(...data.map((d) => d.value), 1)
  const topKey = data.reduce((best, d) => (d.value > (best?.value ?? -1) ? d : best), data[0])?.key
  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: 6,
          height,
          borderBottom: '1px solid var(--axis)',
          paddingBottom: 0,
        }}
      >
        {data.map((d) => (
          <div
            key={d.key}
            title={`${d.label}: ${format(d.value)}`}
            style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 4 }}
          >
            {d.key === topKey && d.value > 0 && (
              <div
                className="num"
                style={{ fontSize: 10.5, color: 'var(--text-2)', textAlign: 'center' }}
              >
                {format(d.value)}
              </div>
            )}
            <div
              style={{
                height: `${(d.value / max) * (height - 26)}px`,
                maxWidth: 26,
                margin: '0 auto',
                width: '100%',
                minHeight: d.value > 0 ? 2 : 0,
                background: d.color ?? 'var(--series-1)',
                borderRadius: '4px 4px 0 0',
                transition: 'height 0.2s ease',
              }}
            />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        {data.map((d) => (
          <div
            key={d.key}
            className="mono"
            style={{
              flex: 1,
              fontSize: 10.5,
              color: 'var(--text-3)',
              textAlign: 'center',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  )
}

/** attention shading over the context words */
export function AttentionRow({
  context,
  weights,
  nextLabel,
  showWeights = true,
}: {
  context: string[]
  weights: number[]
  nextLabel?: string
  showWeights?: boolean
}) {
  const max = Math.max(...weights, 0.0001)
  return (
    <div className="ctx-stream">
      {context.map((w, i) => {
        const rel = (weights[i] ?? 0) / max
        return (
          <span
            key={`${w}-${i}`}
            className="ctx-word"
            style={{
              background: `color-mix(in srgb, var(--series-1) ${Math.round(rel * 62)}%, var(--surface-2))`,
              borderColor:
                rel > 0.75 ? 'color-mix(in srgb, var(--series-1) 60%, transparent)' : 'var(--border)',
            }}
            title={`attention ${pct(weights[i] ?? 0)}`}
          >
            {w}
            {showWeights && <span className="w">{Math.round((weights[i] ?? 0) * 100)}</span>}
          </span>
        )
      })}
      {nextLabel && <span className="ctx-next">{nextLabel}</span>}
    </div>
  )
}
