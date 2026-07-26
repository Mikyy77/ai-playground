import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

/**
 * One prompt and one set of sampling settings, shared by every lab — so the
 * text you type on the tokens page is the text being predicted on the next one.
 */
interface Lab {
  prompt: string
  setPrompt: (v: string) => void
  temperature: number
  setTemperature: (v: number) => void
  topK: number
  setTopK: (v: number) => void
  topP: number
  setTopP: (v: number) => void
  theme: 'light' | 'dark'
  setTheme: (t: 'light' | 'dark') => void
}

const LabContext = createContext<Lab | null>(null)

export const DEFAULT_PROMPT = 'The capital of France is'

export function LabProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT)
  const [temperature, setTemperature] = useState(0.8)
  const [topK, setTopK] = useState(8)
  const [topP, setTopP] = useState(0.95)
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () =>
      (document.documentElement.dataset.theme as 'light' | 'dark' | undefined) ??
      (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'),
  )

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // private mode / storage disabled — the theme just won't outlive the tab
    }
  }, [theme])

  const value = useMemo(
    () => ({
      prompt,
      setPrompt,
      temperature,
      setTemperature,
      topK,
      setTopK,
      topP,
      setTopP,
      theme,
      setTheme,
    }),
    [prompt, temperature, topK, topP, theme],
  )

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>
}

export function useLab(): Lab {
  const ctx = useContext(LabContext)
  if (!ctx) throw new Error('useLab must be used inside <LabProvider>')
  return ctx
}

export const PRESETS = [
  'The capital of France is',
  'Once upon a time',
  'The weather today is',
  'To be or not to',
  'The cat sat on the',
  'Roses are red, violets are',
  'The best way to learn is to',
  'Large language models',
]
