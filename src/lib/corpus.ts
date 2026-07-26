/**
 * The training data for the in-browser model.
 *
 * Two sources feed the predictor:
 *  - CORPUS: prose the n-gram counts are built from, so any input produces a
 *    distribution that shifts as you type.
 *  - PATTERNS: memorised continuations, standing in for the facts and idioms a
 *    real model absorbs from the internet. A longer matching suffix wins.
 */

export const CORPUS = `
Once upon a time there was a small village at the edge of a dark forest.
Once upon a time a young girl walked into the forest to find her lost cat.
The forest was quiet and the trees were tall and the path was narrow.
She opened the door and saw a long hallway lit by a single candle.
She opened the door and found a room full of old books and dust.
He opened the window and let the cold morning air into the room.
The cat sat on the mat and watched the rain fall on the glass.
The old man told the children a story about a dragon and a river.
The dragon slept under the mountain for a hundred years and then woke up.
The children ran through the field and laughed until the sun went down.
The story ends when the girl finds her cat and walks home in the dark.

The weather today is sunny and warm with a light wind from the west.
The weather today is cloudy and cold and the rain will start tonight.
The weather tomorrow will be mild with a chance of rain in the evening.
The temperature will drop to ten degrees before the morning.
The sky was grey and heavy and the streets were wet and empty.
The sun rises in the east and sets in the west every single day.
Winter is cold and dark and summer is warm and long and bright.

Large language models predict the next token from the tokens before it.
A language model does not know facts the way a database knows facts.
The model reads the input as tokens and turns each token into a vector.
Every layer of the network mixes information from the other tokens.
The last layer produces a score for every token in the vocabulary.
The scores are called logits and the softmax turns them into probabilities.
Sampling picks one token from that distribution and the loop starts again.
Temperature makes the distribution flatter or sharper before we sample.
A low temperature makes the model repeat the safest and most likely token.
A high temperature makes the model take risks and write stranger text.
Attention lets the model look back at the tokens that matter most.
The model has no memory beyond the context window it is given.
Training adjusts the weights so the next token is predicted better.
The model generates one token at a time and never plans the whole answer.

Artificial intelligence is a field of computer science about learning systems.
Machine learning is the practice of fitting a model to data.
A neural network is a stack of simple functions with learned weights.
The agent reads the task and then chooses a tool to make progress.
The agent runs a command and reads the output before it decides again.
The harness gives the model a list of tools and a description of each tool.
A tool call is a structured request that the harness runs on behalf of the model.
The sandbox limits what a command can read and write and reach.
A file outside the project needs permission before the agent can write to it.
The network is blocked inside the sandbox unless the host is on the allow list.

The best way to learn something is to build a small version of it yourself.
The best way to learn is to practice every day for a short time.
The first step is to read the problem and write down what you already know.
A good question is often more useful than a fast answer.
People learn faster when they can change something and watch the result.
Practice makes perfect and patience makes progress.

def fibonacci(n): if n < 2: return n return fibonacci(n - 1) + fibonacci(n - 2)
def main(): print("hello world") return 0
import numpy as np import pandas as pd from pathlib import Path
const result = items.map((item) => item.value).filter(Boolean)
function sum(a, b) { return a + b; }
for i in range(10): print(i)
if err != nil { return err }
The function takes a list of numbers and returns the sum of the list.
The test failed because the function returned undefined instead of an array.
The bug was a missing return statement in the helper function.

Coffee is best in the morning and tea is best in the afternoon.
The recipe needs two eggs and a cup of flour and a pinch of salt.
Add the butter to the pan and wait until it starts to melt.
Bread needs flour and water and salt and time and warmth.
An apple a day keeps the doctor away or so the saying goes.

The city was quiet at night and the river ran under the old bridge.
The train arrived late and the platform was crowded with tired people.
The museum was closed on Monday so we walked around the park instead.
The market sells fruit and bread and fish and flowers every Saturday.
Music sounds better when you listen to it with someone else.
The book was long but the ending was worth the wait.
Every answer you read was produced one token at a time.
`

interface PatternSpec {
  /** whitespace separated suffix of the lowercased context */
  match: string
  /** candidate continuation → relative weight */
  next: Record<string, number>
}

export const PATTERNS: PatternSpec[] = [
  // world knowledge
  { match: 'the capital of france is', next: { paris: 40, a: 1, the: 1 } },
  { match: 'the capital of italy is', next: { rome: 40, a: 1 } },
  { match: 'the capital of japan is', next: { tokyo: 40, a: 1 } },
  { match: 'the capital of germany is', next: { berlin: 40, a: 1 } },
  { match: 'the capital of spain is', next: { madrid: 40, a: 1 } },
  { match: 'the capital of', next: { france: 8, italy: 5, japan: 4, germany: 4, spain: 3, the: 2 } },
  { match: 'the capital', next: { of: 30, city: 4, is: 3 } },
  { match: 'the sun rises in the', next: { east: 40, morning: 6, sky: 2 } },
  { match: 'water boils at', next: { '100': 30, one: 4, sea: 2 } },
  { match: 'the largest planet is', next: { jupiter: 40, the: 1 } },
  { match: 'the powerhouse of the', next: { cell: 40 } },
  { match: 'the speed of', next: { light: 24, sound: 8, the: 2 } },
  { match: '2 + 2 =', next: { '4': 40, four: 8 } },
  { match: '2 + 2', next: { '=': 30, is: 8 } },

  // idioms and quotations
  { match: 'once upon a', next: { time: 40 } },
  { match: 'once upon', next: { a: 40 } },
  { match: 'to be or not to', next: { be: 40 } },
  { match: 'to be or not', next: { to: 40 } },
  { match: 'the quick brown', next: { fox: 40 } },
  { match: 'quick brown fox jumps over the', next: { lazy: 40 } },
  { match: 'twinkle twinkle little', next: { star: 40 } },
  { match: 'roses are red violets are', next: { blue: 40 } },
  { match: 'roses are red , violets are', next: { blue: 40 } },
  { match: 'happy birthday to', next: { you: 40 } },
  { match: 'may the force be with', next: { you: 40 } },
  { match: 'i think therefore i', next: { am: 40 } },
  { match: 'it was the best of', next: { times: 40 } },
  { match: 'better late than', next: { never: 40 } },
  { match: 'practice makes', next: { perfect: 40 } },
  { match: 'an apple a day keeps the', next: { doctor: 40 } },
  { match: 'a picture is worth a thousand', next: { words: 40 } },
  { match: 'the cat sat on the', next: { mat: 30, floor: 6, sofa: 4, roof: 2 } },
  { match: 'one small step for', next: { man: 24, a: 12 } },
  { match: 'in a hole in the ground there lived a', next: { hobbit: 40 } },

  // conversational openings
  { match: 'hello', next: { world: 14, there: 10, ',': 12, '!': 8, again: 3 } },
  { match: 'hello ,', next: { how: 16, i: 8, and: 4, world: 3 } },
  { match: 'how are', next: { you: 40, they: 3, we: 2 } },
  { match: 'thank you for', next: { your: 16, the: 12, reading: 4, all: 3 } },
  { match: 'what is your', next: { name: 16, favorite: 10, opinion: 4 } },
  { match: 'my favorite color is', next: { blue: 16, green: 10, red: 8, black: 4 } },
  { match: 'the weather today is', next: { sunny: 14, cloudy: 10, warm: 9, mild: 6, cold: 6, rainy: 5 } },
  { match: 'i would like to', next: { know: 8, see: 7, ask: 5, understand: 5, build: 4 } },

  // code
  { match: 'def fibonacci ( n ) :', next: { if: 16, return: 12, a: 4 } },
  { match: 'def', next: { main: 8, fibonacci: 6, solve: 4, get: 3 } },
  { match: 'import', next: { numpy: 8, pandas: 6, react: 6, os: 5, sys: 4 } },
  { match: 'const result =', next: { items: 8, await: 6, new: 4 } },
  { match: 'if err != nil {', next: { return: 30 } },
  { match: 'return', next: { n: 4, err: 4, result: 4, sum: 3, true: 3 } },

  // this app's own subject matter
  { match: 'the model predicts the next', next: { token: 30, word: 12 } },
  { match: 'predicts the next', next: { token: 24, word: 10 } },
  { match: 'large language models', next: { predict: 12, are: 8, generate: 6, learn: 4 } },
  { match: 'the agent', next: { reads: 8, runs: 7, chooses: 6, calls: 5, decides: 4 } },
  { match: 'the sandbox', next: { limits: 10, blocks: 8, is: 5, keeps: 4 } },
]
