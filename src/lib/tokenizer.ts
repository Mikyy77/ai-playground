/**
 * A toy BPE-flavoured tokenizer.
 *
 * It is not GPT's vocabulary, but it reproduces the behaviours people need to
 * see: whitespace belongs to the following token, frequent words stay whole,
 * rare/long words shatter into subwords, punctuation and digits are their own
 * tokens, and every token maps to a stable integer id.
 */

export type TokenKind = 'word' | 'subword' | 'punct' | 'number' | 'newline'

export interface Token {
  /** the token text, without its leading space */
  text: string
  /** true when the token owns a leading space (" the" rather than "the") */
  leadingSpace: boolean
  /** stable pseudo-vocabulary id */
  id: number
  kind: TokenKind
  /** index of the word this token belongs to, so subwords can be grouped */
  wordIndex: number
}

const COMMON_WORDS = new Set(
  `a about above after again all also am an and another any are around as at away back be
  because been before being below best better between big both but by call came can cannot
  come could day did do does doing done down during each early end even every few find first
  for found from get give go going good got great had has have he her here him his how i if
  in into is it its just keep know last left less let like little long look made make many
  may me might model more most much must my never new next no not now number of off often on
  once one only or other our out over own part people place put quick rather really right
  said same saw say see set she should show side since small so some still such take tell
  than that the their them then there these they thing think this those three through time
  to token too took two under until up upon us use used very want was way we well went were
  what when where which while who why will with word words work world would year yes yet you
  your`
    .split(/\s+/)
    .filter(Boolean),
)

const PREFIXES = [
  'inter',
  'trans',
  'super',
  'under',
  'multi',
  'micro',
  'anti',
  'auto',
  'over',
  'semi',
  'non',
  'pre',
  'pro',
  'con',
  'com',
  'dis',
  'sub',
  'un',
  're',
  'in',
  'de',
  'ex',
]

const SUFFIXES = [
  'ations',
  'ization',
  'ability',
  'ically',
  'tional',
  'ation',
  'ising',
  'izing',
  'ments',
  'ness',
  'tion',
  'sion',
  'ible',
  'able',
  'ical',
  'ance',
  'ence',
  'ship',
  'less',
  'ful',
  'ing',
  'ity',
  'ive',
  'ous',
  'ize',
  'ise',
  'ers',
  'est',
  'ed',
  'er',
  'ly',
  'al',
  'es',
  's',
]

/** deterministic string hash → pseudo token id in a 50k vocabulary */
export function tokenId(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % 50257
}

/** split a single alphabetic word into subword pieces */
function splitWord(word: string): string[] {
  const lower = word.toLowerCase()
  if (word.length <= 5 || COMMON_WORDS.has(lower)) return [word]

  const pieces: string[] = []
  let rest = word

  const prefix = PREFIXES.find(
    (p) => rest.toLowerCase().startsWith(p) && rest.length - p.length >= 3,
  )
  if (prefix) {
    pieces.push(rest.slice(0, prefix.length))
    rest = rest.slice(prefix.length)
  }

  const tail: string[] = []
  // peel at most two suffixes, keeping a viable stem behind
  for (let pass = 0; pass < 2; pass++) {
    const suffix = SUFFIXES.find(
      (s) => rest.toLowerCase().endsWith(s) && rest.length - s.length >= 4,
    )
    if (!suffix) break
    tail.unshift(rest.slice(rest.length - suffix.length))
    rest = rest.slice(0, rest.length - suffix.length)
  }

  // a long leftover stem breaks once more, at a vowel boundary near the middle
  if (rest.length > 8) {
    const mid = Math.floor(rest.length / 2)
    let cut = mid
    for (let d = 0; d < 3; d++) {
      if ('aeiou'.includes(rest[mid + d]?.toLowerCase() ?? '')) {
        cut = mid + d + 1
        break
      }
      if ('aeiou'.includes(rest[mid - d]?.toLowerCase() ?? '')) {
        cut = mid - d + 1
        break
      }
    }
    pieces.push(rest.slice(0, cut), rest.slice(cut))
  } else if (rest.length) {
    pieces.push(rest)
  }

  return [...pieces, ...tail].filter(Boolean)
}

export function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  const chunks = text.match(/\n|[ \t]+|[A-Za-z']+|[0-9]+|[^\sA-Za-z0-9]/g) ?? []

  let pendingSpace = false
  let wordIndex = 0

  for (const chunk of chunks) {
    if (chunk === '\n') {
      tokens.push({
        text: '\\n',
        leadingSpace: false,
        id: tokenId('\n'),
        kind: 'newline',
        wordIndex: wordIndex++,
      })
      pendingSpace = false
      continue
    }
    if (/^[ \t]+$/.test(chunk)) {
      pendingSpace = true
      continue
    }

    if (/^[0-9]+$/.test(chunk)) {
      // digits tokenize one to three at a time, like most real vocabularies
      const groups = chunk.match(/[0-9]{1,3}/g) ?? []
      groups.forEach((g, i) => {
        tokens.push({
          text: g,
          leadingSpace: pendingSpace && i === 0,
          id: tokenId((pendingSpace && i === 0 ? ' ' : '') + g),
          kind: 'number',
          wordIndex,
        })
      })
      wordIndex++
      pendingSpace = false
      continue
    }

    if (/^[A-Za-z']+$/.test(chunk)) {
      const pieces = splitWord(chunk)
      pieces.forEach((piece, i) => {
        const lead = pendingSpace && i === 0
        tokens.push({
          text: piece,
          leadingSpace: lead,
          id: tokenId((lead ? ' ' : '') + piece),
          kind: pieces.length > 1 ? 'subword' : 'word',
          wordIndex,
        })
      })
      wordIndex++
      pendingSpace = false
      continue
    }

    tokens.push({
      text: chunk,
      leadingSpace: pendingSpace,
      id: tokenId((pendingSpace ? ' ' : '') + chunk),
      kind: 'punct',
      wordIndex: wordIndex++,
    })
    pendingSpace = false
  }

  return tokens
}

/** the lowercase word sequence the n-gram model works on */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z']+|[0-9]+|[^\sa-z0-9']/g) ?? []).filter(Boolean)
}

/** true when the caret sits mid-word, so the model should complete rather than continue */
export function endsMidWord(text: string): boolean {
  return /[A-Za-z']$/.test(text)
}
