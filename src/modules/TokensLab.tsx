import { useMemo, useState } from 'react'
import { tokenize, type Token } from '../lib/tokenizer'
import { CORPUS_WORDS, VOCAB_SIZE } from '../lib/model'
import { useLab } from '../state'
import { Legend, PageHead, Card, Hint, StatTile, Segmented, Badge } from '../components/ui'

const SAMPLES = [
  'The capital of France is',
  'Tokenization is unpredictable for uncommon words.',
  'const total = items.reduce((a, b) => a + b, 0)',
  'Antidisestablishmentarianism costs 7 tokens.',
  'Prices: $1,299.99 on 2026-07-14 🙂',
]

const KINDS = [
  { key: 'word', label: 'Whole word', color: 'var(--series-1)' },
  { key: 'subword', label: 'Word fragment', color: 'var(--series-2)' },
  { key: 'punct', label: 'Punctuation', color: 'var(--series-3)' },
  { key: 'number', label: 'Digits', color: 'var(--series-4)' },
] as const

export function TokensLab() {
  const { prompt, setPrompt } = useLab()
  const [showIds, setShowIds] = useState(true)
  const tokens = useMemo(() => tokenize(prompt), [prompt])

  const chars = prompt.length
  const ratio = tokens.length ? chars / tokens.length : 0
  const fragmented = tokens.filter((t) => t.kind === 'subword').length

  return (
    <>
      <PageHead
        eyebrow="Chapter 1"
        title="Text becomes numbers"
        lede={
          <>
            The model never sees your letters. Text is cut into tokens and each token becomes an
            integer. Type something rare and watch a word shatter into pieces.
          </>
        }
        actions={
          <Segmented
            ariaLabel="Show token ids"
            value={showIds ? 'ids' : 'plain'}
            onChange={(v) => setShowIds(v === 'ids')}
            options={[
              { value: 'plain', label: 'Tokens' },
              { value: 'ids', label: 'Tokens + ids' },
            ]}
          />
        }
      />

      <Card
        title="Type here"
        subtitle="Same text as every other chapter — edit it once and it follows you around."
      >
        <div className="stack">
          <textarea
            className="prompt-input"
            style={{ minHeight: 72 }}
            value={prompt}
            spellCheck={false}
            onChange={(e) => setPrompt(e.target.value)}
            aria-label="Text to tokenize"
          />
          <div className="row">
            {SAMPLES.map((s) => (
              <button key={s} type="button" className="chip" onClick={() => setPrompt(s)}>
                {s.length > 34 ? `${s.slice(0, 34)}…` : s}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card
        title="What the model receives"
        subtitle="A leading dot means the token owns the space in front of it — ' the' and 'the' are different tokens."
        actions={<Legend items={KINDS.map((k) => ({ color: k.color, label: k.label }))} />}
      >
        <div className="stack">
          <div className="token-stream">
            {tokens.length === 0 && <span className="muted">Nothing to tokenize yet.</span>}
            {tokens.map((t, i) => (
              <span
                key={`${t.id}-${i}`}
                className={`tok k-${t.kind}`}
                title={`token #${i + 1} · id ${t.id} · ${describe(t)}`}
              >
                {t.leadingSpace && <span className="tok-lead">·</span>}
                {t.text}
                {showIds && <span className="tok-id">{t.id}</span>}
              </span>
            ))}
          </div>

          <div className="tiles">
            <StatTile label="Characters" value={chars} />
            <StatTile label="Tokens" value={tokens.length} hint="what you are billed for" />
            <StatTile
              label="Characters per token"
              value={ratio ? ratio.toFixed(2) : '—'}
              hint="English averages ~4"
            />
            <StatTile
              label="Split words"
              value={fragmented}
              hint={fragmented ? 'rare words cost more' : 'all whole words'}
            />
          </div>

          <Hint>
            <strong>Try it:</strong> type <code>unbelievable</code>, then{' '}
            <code>Antidisestablishmentarianism</code>. Common words are one token; rare ones are
            assembled from fragments — which is why a model can spell words it has never seen.
          </Hint>
        </div>
      </Card>

      <div className="grid grid-2">
        <Card
          title="The actual input"
          subtitle="Integers, in order. This array is the entire prompt as far as the network is concerned."
        >
          <div className="output" style={{ fontSize: 12.5, lineHeight: 1.75 }}>
            {tokens.length ? `[${tokens.map((t) => t.id).join(', ')}]` : '[]'}
          </div>
        </Card>

        <Card
          title="This page's model"
          subtitle="Honest scale, so you can calibrate what you are playing with."
        >
          <table className="data-table">
            <tbody>
              <tr>
                <td>Vocabulary here</td>
                <td className="n">{VOCAB_SIZE.toLocaleString()} words</td>
              </tr>
              <tr>
                <td>Training text here</td>
                <td className="n">{CORPUS_WORDS.toLocaleString()} words</td>
              </tr>
              <tr>
                <td>A production model</td>
                <td className="n">~100k tokens · trillions of words</td>
              </tr>
              <tr>
                <td>Parameters here</td>
                <td className="n">a few thousand counts</td>
              </tr>
              <tr>
                <td>Parameters there</td>
                <td className="n">hundreds of billions</td>
              </tr>
            </tbody>
          </table>
          <p className="note" style={{ marginTop: 10 }}>
            <Badge tone="warn">Toy</Badge> The mechanics on these pages are real. The scale is not —
            everything runs from counts built in your browser, which is why it fits in a tab.
          </p>
        </Card>
      </div>
    </>
  )
}

function describe(t: Token): string {
  switch (t.kind) {
    case 'word':
      return 'whole word'
    case 'subword':
      return 'word fragment'
    case 'punct':
      return 'punctuation'
    case 'number':
      return 'digit group'
    case 'newline':
      return 'line break'
  }
}
