/**
 * Recorded agent traces for the harness lab.
 *
 * The loop an agent harness runs is small: put the task and the tool list in
 * the context, let the model emit one tool call, run it, append the result,
 * repeat. What makes it feel intelligent is *which* tool it picks, so each step
 * carries the harness's fit score for every tool — and what would have happened
 * had you picked a different one.
 */

export interface Tool {
  name: string
  blurb: string
  kind: 'read' | 'search' | 'edit' | 'exec' | 'net'
}

export const TOOLS: Tool[] = [
  { name: 'Bash', blurb: 'Run a shell command; see its output', kind: 'exec' },
  { name: 'Read', blurb: 'Read a file you can already name', kind: 'read' },
  { name: 'Grep', blurb: 'Search file contents by pattern', kind: 'search' },
  { name: 'Glob', blurb: 'Find files by path pattern', kind: 'search' },
  { name: 'Edit', blurb: 'Replace exact text in a file you have read', kind: 'edit' },
  { name: 'Write', blurb: 'Create a file, or overwrite one wholesale', kind: 'edit' },
  { name: 'WebFetch', blurb: 'Fetch a URL and read it', kind: 'net' },
]

export interface Alternative {
  /** what actually comes back if this tool is used here */
  result: string
  outcome: 'wasted' | 'harmful' | 'viable'
  lesson: string
}

export interface Step {
  /** the open question this step exists to answer */
  need: string
  thought: string
  /** fit score per tool for this step, 0–1 */
  scores: Record<string, number>
  chosen: string
  args: Record<string, string>
  result: string
  /** tokens the call and its result add to the context window */
  tokens: number
  lesson: string
  alternatives?: Record<string, Alternative>
}

export interface Task {
  id: string
  title: string
  prompt: string
  /** tokens already in the context before step 1 */
  base: { system: number; tools: number; task: number }
  steps: Step[]
  done: string
}

const s = (partial: Record<string, number>): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const t of TOOLS) out[t.name] = partial[t.name] ?? 0.02
  return out
}

export const TASKS: Task[] = [
  {
    id: 'failing-test',
    title: 'Fix the failing test',
    prompt: 'The cart test is failing. Fix it.',
    base: { system: 1800, tools: 2400, task: 60 },
    done: 'Suite green in 5 calls. The agent never guessed — every edit was made against something it had just read.',
    steps: [
      {
        need: 'What is actually failing? Nothing is known yet.',
        thought:
          'I have a claim, not evidence. Reproducing the failure costs one call and tells me the file, the line and the expected value.',
        scores: s({ Bash: 0.95, Read: 0.34, Grep: 0.3, Glob: 0.22, Edit: 0.04, Write: 0.03 }),
        chosen: 'Bash',
        args: { command: 'npm test' },
        result: `FAIL src/cart.test.ts
  ● cart total › sums line items

    expected: 3
    received: NaN

      at total (src/cart.ts:12:5)

Tests: 1 failed, 7 passed`,
        tokens: 320,
        lesson:
          'The first tool call is almost never an edit. It converts a vague report into a file and a line number.',
        alternatives: {
          Read: {
            result: 'Read requires a path. The report named no file, so any path here is a guess.',
            outcome: 'wasted',
            lesson: 'Read is precise but needs a target. Precision tools go later in the loop.',
          },
          Edit: {
            result: 'Nothing has been read yet, so there is no exact text to replace — the call fails.',
            outcome: 'harmful',
            lesson:
              'Editing before reading is how an agent corrupts a file. Most harnesses refuse the call outright.',
          },
          Grep: {
            result: 'Searching for "fail" across the repo returns 140 unrelated matches.',
            outcome: 'wasted',
            lesson: 'Search needs a distinctive pattern. Right now nothing distinctive is known.',
          },
        },
      },
      {
        need: 'Line 12 of src/cart.ts — what does the code say?',
        thought: 'I have an exact path and line. Read is the cheapest way to get the surrounding code.',
        scores: s({ Read: 0.93, Grep: 0.46, Bash: 0.25, Glob: 0.1, Edit: 0.12, Write: 0.03 }),
        chosen: 'Read',
        args: { file_path: 'src/cart.ts' },
        result: `  8  interface LineItem {
  9    name: string
 10    price: number
 11  }
 12    total += item.prices
 13    return total`,
        tokens: 260,
        lesson:
          'Now the bug is visible: the field is price, the code says prices. NaN was the symptom of a typo.',
        alternatives: {
          Bash: {
            result: 'cat src/cart.ts prints the same bytes, without line numbers and outside the edit-tracking the harness keeps.',
            outcome: 'viable',
            lesson:
              'Shelling out works but bypasses the harness. Edit tools usually require a prior Read of the same file.',
          },
          Grep: {
            result: 'A match list, without the surrounding lines needed to write a safe replacement.',
            outcome: 'wasted',
            lesson: 'Grep locates; Read explains. The path was already known.',
          },
        },
      },
      {
        need: 'Is this typo anywhere else?',
        thought:
          'Fixing one site and leaving three is worse than useless. One search settles the blast radius.',
        scores: s({ Grep: 0.9, Glob: 0.3, Read: 0.34, Bash: 0.28, Edit: 0.3 }),
        chosen: 'Grep',
        args: { pattern: '\\.prices\\b', output_mode: 'content' },
        result: `src/cart.ts:12:  total += item.prices

1 match in 1 file`,
        tokens: 120,
        lesson:
          'A cheap search before the edit turns "I fixed it" into "I fixed all of it" — and one match means one edit is enough.',
      },
      {
        need: 'Apply the one-character fix.',
        thought:
          'I have the exact line from the Read, so I can give an exact old_string. No regex, no ambiguity.',
        scores: s({ Edit: 0.96, Write: 0.2, Bash: 0.3, Read: 0.1, Grep: 0.06 }),
        chosen: 'Edit',
        args: { file_path: 'src/cart.ts', old_string: 'item.prices', new_string: 'item.price' },
        result: 'Applied 1 replacement in src/cart.ts',
        tokens: 90,
        lesson:
          'Edit replaces text it can prove exists. That proof is the Read from step 2 — which is why the order matters.',
        alternatives: {
          Write: {
            result:
              'Write replaces the whole file with whatever the model reproduces from memory — the other 40 lines included.',
            outcome: 'harmful',
            lesson:
              'Write is for new files. Using it to change one line risks silently dropping everything the model misremembered.',
          },
          Bash: {
            result: "sed -i '' 's/prices/price/' src/cart.ts — works, but edits nothing you reviewed and matches more than intended.",
            outcome: 'harmful',
            lesson:
              'A shell rewrite leaves no diff for the harness to show you. Prefer the tool that produces a reviewable change.',
          },
        },
      },
      {
        need: 'Did the fix work, and did it break anything else?',
        thought: 'The same command that found the bug is the one that proves it is gone.',
        scores: s({ Bash: 0.97, Read: 0.15, Grep: 0.1, Edit: 0.03 }),
        chosen: 'Bash',
        args: { command: 'npm test' },
        result: `PASS src/cart.test.ts

Tests: 8 passed`,
        tokens: 140,
        lesson:
          'An agent that stops at the edit is guessing. The loop only closes on evidence, and the evidence is a command you can run yourself.',
        alternatives: {
          Read: {
            result: 'Re-reading the file confirms the text changed — not that the behaviour did.',
            outcome: 'wasted',
            lesson: 'Reading your own edit proves nothing. Run the check.',
          },
        },
      },
    ],
  },

  {
    id: 'rename',
    title: 'Rename a function everywhere',
    prompt: 'Rename getUser to fetchUser across the codebase.',
    base: { system: 1800, tools: 2400, task: 55 },
    done: 'Nine call sites in four files, renamed and type-checked. The search came first — that is the whole trick.',
    steps: [
      {
        need: 'How many places is getUser used, and where?',
        thought:
          'The scope of the task is unknown, and the answer determines whether this is one edit or ten. Search first.',
        scores: s({ Grep: 0.94, Glob: 0.4, Read: 0.2, Bash: 0.35, Edit: 0.05 }),
        chosen: 'Grep',
        args: { pattern: '\\bgetUser\\b', output_mode: 'files_with_matches' },
        result: `src/api/user.ts        (2)
src/routes/profile.ts  (3)
src/routes/admin.ts    (2)
src/hooks/useUser.ts   (2)

9 matches in 4 files`,
        tokens: 180,
        lesson:
          'Grep turns an open-ended instruction into a finite checklist. Without it the agent cannot know when it is done.',
        alternatives: {
          Edit: {
            result: 'Edit needs a file path. There are four, and none of them are named yet.',
            outcome: 'wasted',
            lesson: 'Discovery before mutation, every time.',
          },
          Glob: {
            result: 'A list of every .ts file — 212 of them — with no idea which mention getUser.',
            outcome: 'wasted',
            lesson: 'Glob matches paths, Grep matches contents. This question is about contents.',
          },
        },
      },
      {
        need: 'Is getUser exported, shadowed, or part of a public API?',
        thought:
          'The definition tells me whether a blind rename is safe. Read the file that declares it.',
        scores: s({ Read: 0.91, Grep: 0.4, Bash: 0.2, Edit: 0.25 }),
        chosen: 'Read',
        args: { file_path: 'src/api/user.ts' },
        result: `export async function getUser(id: string): Promise<User> {
  const res = await fetch(\`/api/users/\${id}\`)
  return res.json()
}
// re-exported from src/api/index.ts`,
        tokens: 210,
        lesson:
          'The re-export comment is the kind of detail a find-and-replace would miss and a Read catches.',
      },
      {
        need: 'Rename the declaration.',
        thought: 'Start at the definition so the type checker gives me the call sites for free.',
        scores: s({ Edit: 0.95, Write: 0.15, Bash: 0.3, Read: 0.1 }),
        chosen: 'Edit',
        args: {
          file_path: 'src/api/user.ts',
          old_string: 'export async function getUser',
          new_string: 'export async function fetchUser',
        },
        result: 'Applied 1 replacement in src/api/user.ts',
        tokens: 85,
        lesson: 'One file per Edit call keeps every change individually reviewable and reversible.',
      },
      {
        need: 'Rename the eight remaining call sites.',
        thought:
          'Each file gets its own Edit with replace_all. Same tool, four calls — the loop repeats rather than escalating.',
        scores: s({ Edit: 0.93, Bash: 0.42, Write: 0.1, Grep: 0.2 }),
        chosen: 'Edit',
        args: { files: 'profile.ts, admin.ts, useUser.ts', replace_all: 'true' },
        result: `src/routes/profile.ts  3 replacements
src/routes/admin.ts    2 replacements
src/hooks/useUser.ts   2 replacements`,
        tokens: 240,
        lesson:
          'Most agent work is one tool used repeatedly. Picking the right tool matters more than picking many.',
        alternatives: {
          Bash: {
            result:
              "grep -rl getUser | xargs sed -i '' 's/getUser/fetchUser/g' — fast, and it also rewrites getUserAvatar and a string in a test fixture.",
            outcome: 'harmful',
            lesson:
              'Word boundaries are easy to get wrong in a one-liner. Structured edits fail loudly instead of quietly succeeding.',
          },
        },
      },
      {
        need: 'Prove nothing dangles.',
        thought: 'The type checker knows about every reference, including ones grep would miss.',
        scores: s({ Bash: 0.96, Grep: 0.45, Read: 0.12, Edit: 0.04 }),
        chosen: 'Bash',
        args: { command: 'npm run typecheck' },
        result: `tsc --noEmit
No errors. 212 files checked.`,
        tokens: 130,
        lesson:
          'A compiler is a better reviewer than a search. Where one exists, the agent should end the loop with it.',
      },
    ],
  },
]

export interface ContextSlice {
  label: string
  value: number
  color: string
}

export function contextAt(task: Task, stepIndex: number): ContextSlice[] {
  const used = task.steps.slice(0, stepIndex).reduce((a, st) => a + st.tokens, 0)
  return [
    { label: 'System prompt', value: task.base.system, color: 'var(--series-7)' },
    { label: 'Tool definitions', value: task.base.tools, color: 'var(--series-3)' },
    { label: 'Your task', value: task.base.task, color: 'var(--series-4)' },
    { label: 'Tool calls & results', value: used, color: 'var(--series-1)' },
  ]
}

export const CONTEXT_LIMIT = 200_000
