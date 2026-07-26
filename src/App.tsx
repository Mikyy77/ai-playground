import { useEffect, useState } from 'react'
import { LabProvider, useLab } from './state'
import { Overview } from './modules/Overview'
import { TokensLab } from './modules/TokensLab'
import { PredictLab } from './modules/PredictLab'
import { SamplingLab } from './modules/SamplingLab'
import { SandboxLab } from './modules/SandboxLab'
import { HarnessLab } from './modules/HarnessLab'

export interface Chapter {
  id: string
  name: string
  hint: string
  render: (go: (id: string) => void) => JSX.Element
}

export const CHAPTERS: Chapter[] = [
  { id: 'start', name: 'Start here', hint: 'What you can poke at', render: (go) => <Overview go={go} /> },
  { id: 'tokens', name: 'Tokens', hint: 'Text becomes numbers', render: () => <TokensLab /> },
  { id: 'predict', name: 'Next token', hint: 'Watch the guess change', render: (go) => <PredictLab go={go} /> },
  { id: 'sampling', name: 'Sampling', hint: 'Pick from the guess', render: () => <SamplingLab /> },
  { id: 'sandbox', name: 'Sandboxing', hint: 'Copy vs your machine', render: () => <SandboxLab /> },
  { id: 'harness', name: 'Agent & tools', hint: 'How a tool gets chosen', render: () => <HarnessLab /> },
]

function readHash(): string {
  const id = window.location.hash.replace(/^#\/?/, '')
  return CHAPTERS.some((c) => c.id === id) ? id : CHAPTERS[0].id
}

function Shell() {
  const [active, setActive] = useState(readHash)
  const { theme, setTheme } = useLab()

  useEffect(() => {
    const onHash = () => setActive(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (id: string) => {
    window.location.hash = `/${id}`
    setActive(id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const chapter = CHAPTERS.find((c) => c.id === active) ?? CHAPTERS[0]

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Chapters">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ⌘
          </span>
          <span>
            <span className="brand-sub">Interactive</span>
            <span className="brand-title" style={{ display: 'block' }}>
              Inside the model
            </span>
          </span>
        </div>

        <span className="nav-label">Chapters</span>
        {CHAPTERS.map((c, i) => (
          <button
            key={c.id}
            type="button"
            className="nav-item"
            aria-current={c.id === active}
            onClick={() => go(c.id)}
          >
            <span className="nav-num">{i}</span>
            <span className="nav-text">
              <span className="nav-name" style={{ display: 'block' }}>
                {c.name}
              </span>
              <span className="nav-hint">{c.hint}</span>
            </span>
          </button>
        ))}

        <div className="sidebar-foot">
          <span className="sidebar-note">
            Everything runs in this tab.
            <br />
            No server, no API calls.
          </span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </div>
      </nav>

      <main className="main">
        <div className="main-inner">{chapter.render(go)}</div>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <LabProvider>
      <Shell />
    </LabProvider>
  )
}
