import { lazy, Suspense, useMemo, useState } from 'react'
import { audio } from '../../audio/audio'
import { useBreach } from '../../state/store'
import { checkField, normalizeAnswer } from './answers'
import { STATIONS } from './registry'
import './station.css'

interface Props {
  index: number
  /** Écran en focus : interactif */
  active: boolean
  onExit: () => void
}

/**
 * Écran d'un poste : la question de la mission (toujours visible), l'outil, la barre de réponse.
 * Pas de fenêtre surgissante : indices et retours s'affichent dans la barre du bas.
 */
export function StationScreen({ index, active, onExit }: Props) {
  const def = STATIONS[index]
  const Tool = useMemo(() => lazy(def.load), [def])
  const solved = useBreach((s) => s.control.solved[index])
  const hintsUsed = useBreach((s) => s.control.hintsUsed[index])
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(def.fields.map((f) => [f.id, ''])))
  const [checked, setChecked] = useState<Record<string, boolean> | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const submit = () => {
    if (solved) return
    const result = Object.fromEntries(def.fields.map((f) => [f.id, checkField(f, values[f.id] ?? '')]))
    setChecked(result)
    const good = Object.values(result).filter(Boolean).length
    if (good === def.fields.length) {
      setFeedback(null)
      audio.success()
      const rf = def.fields.find((f) => f.id === def.rewardField)!
      useBreach.getState().solveStation(index, normalizeAnswer(rf.kind, values[def.rewardField]))
    } else {
      audio.panelDenied()
      setFeedback(def.fields.length > 1 ? `${good} réponse${good > 1 ? 's' : ''} correcte${good > 1 ? 's' : ''} sur ${def.fields.length}.` : 'Réponse incorrecte.')
      useBreach.getState().say(def.mnemos.wrong)
    }
  }

  const hint = () => {
    if (hintsUsed >= 3) return
    useBreach.getState().takeHint(index)
    audio.uiClick()
  }

  return (
    <section className="station theme-dark" aria-label={`${def.code} — ${def.title}`} data-station={index}>
      <header className="station-mission">
        <div className="station-id">
          <span className="station-code">
            {def.code} · {def.discipline}
          </span>
          <h2>{def.title}</h2>
        </div>
        <p className="station-question">{def.question}</p>
        <button className="station-exit" onClick={onExit} title="Quitter l’écran (Échap)">
          Quitter <kbd>Échap</kbd>
        </button>
      </header>

      <main className="station-tool">
        <Suspense fallback={<p className="station-wait">Ouverture de l’outil…</p>}>
          <Tool active={active} />
        </Suspense>
      </main>

      <footer className="station-answer">
        <form
          className="station-fields"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          {def.fields.map((f) => (
            <label key={f.id} className={`station-field ${checked ? (checked[f.id] ? 'is-ok' : 'is-bad') : ''}`}>
              <span>{f.label}</span>
              <input
                value={values[f.id]}
                placeholder={f.placeholder}
                spellCheck={false}
                autoComplete="off"
                disabled={solved}
                onChange={(e) => {
                  setValues({ ...values, [f.id]: e.target.value })
                  setChecked(null)
                  setFeedback(null)
                }}
              />
            </label>
          ))}
          <button className="station-submit" type="submit" disabled={solved}>
            Valider
          </button>
          <button className="station-hint" type="button" onClick={hint} disabled={hintsUsed >= 3 || solved}>
            Indice {hintsUsed}/3
          </button>
        </form>
        <div className="station-line" aria-live="polite">
          {solved ? (
            <span className="is-done">Mission accomplie — clé transmise à l’inventaire.</span>
          ) : feedback ? (
            <span className="is-bad">{feedback}</span>
          ) : hintsUsed > 0 ? (
            <span className="is-hint">
              Indice {hintsUsed} : {def.hints[hintsUsed - 1]}
            </span>
          ) : (
            <span className="is-muted">Saisissez vos conclusions puis validez. Les indices sont progressifs.</span>
          )}
        </div>
      </footer>
    </section>
  )
}
