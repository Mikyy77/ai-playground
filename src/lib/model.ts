/**
 * The in-browser "model": an n-gram predictor with memorised patterns,
 * dressed in the same vocabulary a transformer uses (logits, softmax,
 * temperature, top-k, top-p) so the UI can teach those ideas on real numbers.
 *
 * It is a toy. It is, however, an *honest* toy: nothing is faked or scripted.
 * Every probability on screen is computed from the context you typed.
 */

import { CORPUS, PATTERNS } from './corpus'
import { endsMidWord, words } from './tokenizer'

// ---------------------------------------------------------------- n-gram tables

type Counts = Map<string, number>

const unigram: Counts = new Map()
const bigram = new Map<string, Counts>()
const trigram = new Map<string, Counts>()
let totalWords = 0

function bump(table: Map<string, Counts>, key: string, word: string) {
  let inner = table.get(key)
  if (!inner) table.set(key, (inner = new Map()))
  inner.set(word, (inner.get(word) ?? 0) + 1)
}

{
  const seq = words(CORPUS)
  totalWords = seq.length
  for (let i = 0; i < seq.length; i++) {
    unigram.set(seq[i], (unigram.get(seq[i]) ?? 0) + 1)
    if (i >= 1) bump(bigram, seq[i - 1], seq[i])
    if (i >= 2) bump(trigram, `${seq[i - 2]} ${seq[i - 1]}`, seq[i])
  }
  // memorised continuations join the vocabulary too
  for (const p of PATTERNS) for (const w of Object.keys(p.next)) if (!unigram.has(w)) unigram.set(w, 1)
}

export const VOCAB_SIZE = unigram.size
export const CORPUS_WORDS = totalWords

const TOP_UNIGRAMS = [...unigram.entries()]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 48)
  .map(([w]) => w)

function normalise(counts: Map<string, number>): Map<string, number> {
  let sum = 0
  for (const v of counts.values()) sum += v
  const out = new Map<string, number>()
  if (!sum) return out
  for (const [k, v] of counts) out.set(k, v / sum)
  return out
}

// ------------------------------------------------------------------ prediction

export interface Candidate {
  /** the word (or word fragment) being predicted */
  label: string
  /** exact string to append to the prompt when this candidate is chosen */
  append: string
  /** set when the candidate finishes a half-typed word */
  completes?: string
  logit: number
  /** softmax over all candidates at temperature 1 — the model's raw belief */
  prob: number
  /** where the score came from, normalised to sum to 1 */
  parts: { pattern: number; trigram: number; bigram: number; unigram: number }
  /** attention-style weight per context word, summing to 1 */
  support: number[]
}

export interface Prediction {
  /** the lowercased context words the model conditioned on */
  context: string[]
  /** the half-typed word being completed, if any */
  prefix: string
  candidates: Candidate[]
  /** Shannon entropy of the full distribution, in bits */
  entropy: number
  /** which pattern matched, for the explain panel */
  matchedPattern?: string
}

const W_PATTERN = 1.3
const W_TRI = 0.5
const W_BI = 0.22
const W_UNI = 0.06
const SHARPEN = 1.2

interface Raw {
  word: string
  mix: number
  penalty: number
  parts: Candidate['parts']
  support: number[]
  /** true when this finishes a half-typed word rather than starting a new one */
  completion?: boolean
}

export function predict(text: string): Prediction {
  const all = words(text)
  const midWord = endsMidWord(text) && all.length > 0

  if (!midWord) {
    const pool = rawPool(all, '')
    return { context: all, prefix: '', ...finish(pool.raw, all, '', pool.matchedPattern) }
  }

  // The caret sits at the end of a word, so the model faces two options at once:
  // finish this word, or treat it as complete and start the next one. The split
  // between them is P(word = prefix | word starts with prefix).
  const prefix = all[all.length - 1]
  const earlier = all.slice(0, -1)

  let startsWith = 0
  let exact = 0
  for (const [w, c] of unigram) {
    if (w.startsWith(prefix)) {
      startsWith += c
      if (w === prefix) exact += c
    }
  }
  const wContinue = startsWith ? exact / startsWith : 1
  const wComplete = 1 - wContinue

  const completions = rawPool(earlier, prefix)
  const continuations = rawPool(all, '')

  const merged: Raw[] = []
  if (wComplete > 0) {
    for (const r of completions.raw) {
      // the half-typed fragment itself is strong evidence for the completion
      const support = [...r.support.map((x) => x * 0.6), 0.4]
      merged.push({ ...r, mix: r.mix * wComplete, support, completion: true })
    }
  }
  const scale = completions.raw.length ? wContinue : 1
  for (const r of continuations.raw) merged.push({ ...r, mix: r.mix * scale })

  const pattern = completions.matchedPattern ?? continuations.matchedPattern
  return { context: all, prefix, ...finish(merged, all, prefix, pattern) }
}

/** turn raw mixture scores into logits, softmax them, and keep the visible head */
function finish(raw: Raw[], context: string[], prefix: string, matchedPattern?: string) {
  const scored = raw
    .filter((r) => r.mix > 0)
    .map((r) => ({ r, logit: Math.log(r.mix + 1e-7) * SHARPEN - r.penalty }))
    .sort((a, b) => b.logit - a.logit)

  const head = scored.slice(0, 40)
  const probs = softmax(head.map((h) => h.logit), 1)

  const candidates: Candidate[] = head.map(({ r, logit }, i) => {
    const isCompletion = r.completion === true
    return {
      label: isCompletion ? r.word.slice(prefix.length) : r.word,
      append: isCompletion ? r.word.slice(prefix.length) : appendFor(r.word, context),
      completes: isCompletion ? r.word : undefined,
      logit,
      prob: probs[i],
      parts: r.parts,
      support: r.support,
    }
  })

  const entropy = -probs.reduce((acc, p) => acc + (p > 0 ? p * Math.log2(p) : 0), 0)
  return { candidates, entropy, matchedPattern }
}

function rawPool(context: string[], prefix: string) {
  const n = context.length
  const last = context[n - 1]
  const prev = context[n - 2]

  const ctxStr = context.join(' ')
  const patternRaw = new Map<string, number>()
  let matchedPattern: string | undefined
  let matchedSpan: [number, number] | null = null

  for (const p of PATTERNS) {
    if (!(ctxStr === p.match || ctxStr.endsWith(' ' + p.match))) continue
    const len = p.match.split(' ').length
    const strength = 1 + 0.7 * len
    for (const [w, weight] of Object.entries(p.next)) {
      patternRaw.set(w, (patternRaw.get(w) ?? 0) + weight * strength)
    }
    if (!matchedPattern || len > matchedPattern.split(' ').length) {
      matchedPattern = p.match
      matchedSpan = [Math.max(0, n - len), n - 1]
    }
  }

  const pPat = normalise(patternRaw)
  const pTri = normalise(new Map(trigram.get(`${prev} ${last}`) ?? []))
  const pBi = normalise(new Map(bigram.get(last) ?? []))
  const pUni = normalise(new Map(unigram))

  const pool = new Set<string>([...pPat.keys(), ...pTri.keys(), ...pBi.keys(), ...TOP_UNIGRAMS])

  const recent = context.slice(-4)
  const raw: Raw[] = []

  for (const word of pool) {
    if (prefix && !(word.startsWith(prefix) && word.length > prefix.length)) continue

    const pat = pPat.get(word) ?? 0
    const tri = pTri.get(word) ?? 0
    const bi = pBi.get(word) ?? 0
    const uni = pUni.get(word) ?? 0

    const cPat = W_PATTERN * pat
    const cTri = W_TRI * tri
    const cBi = W_BI * bi
    const cUni = W_UNI * uni
    const mix = cPat + cTri + cBi + cUni
    if (mix <= 0) continue

    let penalty = 0
    if (word === last) penalty += 2.2
    else if (recent.includes(word)) penalty += 0.7
    if (n === 0 && /^[^a-z0-9]$/.test(word)) penalty += 3

    raw.push({
      word,
      mix,
      penalty,
      parts: {
        pattern: cPat / mix,
        trigram: cTri / mix,
        bigram: cBi / mix,
        unigram: cUni / mix,
      },
      support: supportFor(context, { cPat, cTri, cBi, cUni }, mix, matchedSpan),
    })
  }

  return { raw, matchedPattern }
}

/** how informative a context word is — rare words earn more attention than "of" */
function informativeness(word: string): number {
  const count = unigram.get(word) ?? 1
  const idf = Math.log(totalWords / count)
  const max = Math.log(totalWords)
  return 0.25 + 0.75 * Math.min(1, idf / max)
}

/** attention-style credit assignment over the context positions */
function supportFor(
  context: string[],
  c: { cPat: number; cTri: number; cBi: number; cUni: number },
  mix: number,
  span: [number, number] | null,
): number[] {
  const n = context.length
  if (n === 0) return []
  const w = new Array<number>(n).fill(0)

  // a mild recency prior: every token is looked at a little
  for (let i = 0; i < n; i++) w[i] += 0.1 * Math.exp((i - (n - 1)) / 2.5)

  if (n >= 1) w[n - 1] += (c.cBi / mix) * 0.9
  if (n >= 2) {
    w[n - 1] += (c.cTri / mix) * 0.55
    w[n - 2] += (c.cTri / mix) * 0.45
  } else if (n >= 1) {
    w[n - 1] += (c.cTri / mix) * 0.9
  }
  if (span && c.cPat > 0) {
    const [from, to] = span
    const len = to - from + 1
    for (let i = from; i <= to; i++) {
      // credit lands on the informative words late in the matched pattern
      const positional = 0.6 + 0.8 * ((i - from + 1) / len)
      w[i] += (c.cPat / mix) * positional * informativeness(context[i]) * 2.2
    }
  }
  // unigram evidence is context-free: spread thinly
  for (let i = 0; i < n; i++) w[i] += (c.cUni / mix) * (0.3 / n)

  const sum = w.reduce((a, b) => a + b, 0) || 1
  return w.map((x) => x / sum)
}

function appendFor(word: string, context: string[]): string {
  const isPunct = /^[^a-z0-9]$/i.test(word)
  if (isPunct) return word
  const prev = context[context.length - 1]
  const startsSentence = context.length === 0 || prev === '.' || prev === '!' || prev === '?'
  const shown = startsSentence ? word[0].toUpperCase() + word.slice(1) : word
  return (context.length === 0 ? '' : ' ') + shown
}

// ------------------------------------------------------------------- sampling

export function softmax(logits: number[], temperature: number): number[] {
  const t = Math.max(temperature, 0.01)
  const scaled = logits.map((l) => l / t)
  const max = Math.max(...scaled, -Infinity)
  if (!isFinite(max)) return logits.map(() => 0)
  const exp = scaled.map((l) => Math.exp(l - max))
  const sum = exp.reduce((a, b) => a + b, 0)
  return exp.map((e) => e / sum)
}

export interface Shaped {
  /** probability after temperature, top-k and top-p, renormalised */
  probs: number[]
  /** probability after temperature only — what truncation acted on */
  beforeCut: number[]
  kept: boolean[]
  /** why each candidate was dropped */
  cutBy: (null | 'top-k' | 'top-p')[]
}

export function shape(
  logits: number[],
  opts: { temperature: number; topK: number; topP: number },
): Shaped {
  const beforeCut = softmax(logits, opts.temperature)
  const order = beforeCut.map((p, i) => [p, i] as const).sort((a, b) => b[0] - a[0])

  const kept = new Array<boolean>(logits.length).fill(false)
  const cutBy = new Array<null | 'top-k' | 'top-p'>(logits.length).fill(null)

  let cumulative = 0
  let pFull = false
  order.forEach(([p, i], rank) => {
    if (opts.topK > 0 && rank >= opts.topK) {
      cutBy[i] = 'top-k'
      return
    }
    if (pFull) {
      cutBy[i] = 'top-p'
      return
    }
    kept[i] = true
    cumulative += p
    // the token that crosses the threshold is kept; everything after is cut
    if (cumulative >= opts.topP) pFull = true
  })

  const total = beforeCut.reduce((acc, p, i) => acc + (kept[i] ? p : 0), 0) || 1
  return {
    probs: beforeCut.map((p, i) => (kept[i] ? p / total : 0)),
    beforeCut,
    kept,
    cutBy,
  }
}

export function sampleIndex(probs: number[], rand = Math.random): number {
  const r = rand()
  let acc = 0
  for (let i = 0; i < probs.length; i++) {
    if (probs[i] <= 0) continue // a truncated candidate must never be drawn
    acc += probs[i]
    if (r < acc) return i
  }
  // rounding left the total just under r: fall back to the last live candidate
  for (let i = probs.length - 1; i >= 0; i--) if (probs[i] > 0) return i
  return 0
}

/** seeded PRNG so a demo can be replayed exactly */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function entropyOf(probs: number[]): number {
  return -probs.reduce((acc, p) => acc + (p > 0 ? p * Math.log2(p) : 0), 0)
}
