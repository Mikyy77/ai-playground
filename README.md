# Inside the Model

An interactive, frontend-only tour of how AI models produce answers. Five playgrounds, almost no
prose — you learn by changing an input and watching the numbers move.

```bash
npm install
npm run dev      # http://localhost:5173
```

`npm run build` produces a static `dist/` you can host anywhere. There is no backend and no API key:
every probability on screen is computed in the tab.

```bash
npm test         # 39 interaction checks, driven through a real DOM
npm run typecheck
```

## The chapters

| # | Chapter | What you do |
|---|---------|-------------|
| 1 | **Tokens** | Type text and watch it get cut into the pieces the model actually reads. Rare words shatter into fragments; each token shows its id. |
| 2 | **Next token** | Edit a prompt and see the probability of every candidate move on each keystroke. Click a bar to append that token, hover one to see which earlier words the score leaned on, then run the loop and watch text get generated one token at a time. |
| 3 | **Sampling** | Reshape the distribution with temperature, top-k and top-p. Dashed outlines show the raw belief, solid bars what your settings left. Roll the dice 500 times and watch the histogram converge. |
| 4 | **Sandboxing** | Send thirteen operations — reads, writes, shell commands, network calls — at three isolation levels and see which reach your disk, which escalate to a permission prompt, and which are refused. Edit the policy and the verdicts change live. |
| 5 | **Agent & tools** | Drive an agent loop by hand. Each step shows the open question and how well every tool fits it. Pick the wrong tool on purpose to see the turn get wasted, and watch the context window fill up. |

## What is real and what is not

The **mechanics** are real: tokenization, logits, softmax, temperature, top-k/top-p truncation and
the autoregressive loop are all computed properly, and nothing is scripted or faked.

The **scale** is not. Chapters 1–3 run on a small n-gram model with memorised phrases, built in your
browser from `src/lib/corpus.ts` — a few thousand words of training text against a real model's
trillions. Attention shading credits the words this model actually used and is labelled illustrative
where it appears. Chapter 4's policy engine mirrors the shape real agent sandboxes use (read
deny-list, write allow-list, network host allow-list). Chapter 5 uses recorded traces, since a live
agent needs the tools it is explaining.

## Layout

```
src/
  lib/          tokenizer, n-gram model + sampling, sandbox policy engine, agent traces
  components/   ui primitives and chart components (no chart library)
  modules/      one file per chapter
  styles/       design tokens and all styling
```

Charts are hand-built HTML/CSS against a colourblind-safe palette that passes lightness-band, chroma,
CVD-separation and contrast checks in both light and dark mode. Every chart has a table view, a
legend where two or more series appear, and hover detail.
