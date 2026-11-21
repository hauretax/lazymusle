import { useEffect, useMemo, useState } from 'react'
import RestTimer from '../components/RestTimer'
import CountdownTimer from '../components/CountdownTimer'
import { primeAudio, vibrate } from '../lib/feedback'
import {
  buildSteps, makeSet, lastWeights, suggestKg, sessionSummary, exerciseLines,
  formatKg, formatSec, formatTarget, COACH_EMOJI,
} from '../lib/coach'

// Le poids d'une série (T22-T23). « ? » tant que rien n'est choisi : le
// premier + part d'un poids de départ raisonnable, puis de kilo en kilo.
function KgPicker({ kg, onChange }) {
  const step = (d) => onChange(kg == null ? (d > 0 ? 4 : null) : Math.max(0, Math.round((kg + d) * 2) / 2) || null)
  return (
    <div className="coach__kg">
      <p className="quit__label">Poids</p>
      <div className="stepper stepper--sm">
        <button className="stepper__btn" onClick={() => step(-1)} aria-label="Un kilo de moins">−</button>
        <label className="stepper__value coach__kgval">
          <input
            className="coach__kginput"
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            placeholder="?"
            value={kg ?? ''}
            onChange={(e) => {
              const v = e.target.value === '' ? null : Number(e.target.value.replace(',', '.'))
              onChange(v == null || !(v >= 0) ? null : v)
            }}
            aria-label="Poids en kilos"
          />
          <span className="bag__unit">kg</span>
        </label>
        <button className="stepper__btn" onClick={() => step(1)} aria-label="Un kilo de plus">+</button>
      </div>
    </div>
  )
}

function LastTime({ last }) {
  if (!last) return <p className="coach__last">Première fois : choisis ton poids.</p>
  return (
    <p className="coach__last">
      Dernière fois : {last.start === last.end
        ? <b>{formatKg(last.start)}</b>
        : <><b>{formatKg(last.start)}</b> → <b>{formatKg(last.end)}</b></>}
      {last.start !== last.end && <> · moyenne {formatKg(last.avg)}</>}
    </p>
  )
}

// Une série : on fait, on corrige si besoin, « Suivant ». Les reps faites
// valent les reps prévues par défaut.
function WorkStep({ step, defaultKg, last, onNext }) {
  const [reps, setReps] = useState(step.target)
  const [kg, setKg] = useState(defaultKg)
  const [timing, setTiming] = useState(false)
  const title = step.sets > 1 ? `${step.name} · série ${step.set + 1}/${step.sets}` : step.name

  if (step.mode === 'time') {
    if (timing) {
      return (
        <CountdownTimer
          seconds={step.target}
          rounds={step.perSide ? 2 : 1}
          label={step.name}
          onDone={() => onNext({ sec: step.target })}
        />
      )
    }
    return (
      <div className="rest">
        <p className="rest__label">{title}</p>
        <div className="jump__target">
          <span className="stepper__value">{formatSec(step.target)}</span>
          {step.perSide && <span className="jump__unit">par côté</span>}
        </div>
        {step.how && <p className="rest__hint">{step.how}</p>}
        <div className="rest__actions">
          <button className="btn btn--ghost" onClick={() => setTiming(true)}>▶ Lancer le chrono</button>
          <button className="btn btn--primary" onClick={() => onNext({ sec: step.target })}>C’est fait ✓</button>
        </div>
      </div>
    )
  }

  return (
    <div className="rest">
      <p className="rest__label">{title}</p>
      <div className="stepper">
        <button className="stepper__btn" onClick={() => setReps((r) => Math.max(0, r - 1))} aria-label="Une rep de moins">−</button>
        <div className="stepper__value">{reps}</div>
        <button className="stepper__btn" onClick={() => setReps((r) => r + 1)} aria-label="Une rep de plus">+</button>
      </div>
      <p className="jump__unit">
        {step.perSide ? 'par côté' : 'reps'}
        {reps !== step.target && <> · prévu {step.target}</>}
      </p>
      {step.how && <p className="rest__hint">{step.how}</p>}
      {step.weighted && (
        <>
          <KgPicker kg={kg} onChange={setKg} />
          {step.set === 0 && <LastTime last={last} />}
        </>
      )}
      <button className="btn btn--primary btn--big" onClick={() => onNext({ reps, kg })}>Suivant ›</button>
    </div>
  )
}

export default function CoachSession({ plan, library, sessions, onFinish, onAbandon, onQuit }) {
  // La séance est figée au départ : modifier le programme en route n'a pas de sens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const steps = useMemo(() => buildSteps(plan, library), [])
  const workTotal = steps.filter((s) => s.kind === 'work').length
  const blocks = plan.blocks.filter((b) => steps.some((s) => s.blockId === b.id))
  const [i, setI] = useState(0)
  const [phase, setPhase] = useState('step') // 'step' | 'quit' | 'done'
  const [sets, setSets] = useState([])

  useEffect(() => { primeAudio() }, [])

  const step = steps[i]
  const advance = () => {
    if (i + 1 >= steps.length) setPhase('done')
    else setI(i + 1)
  }

  const finishSet = (values) => {
    setSets((prev) => [...prev, makeSet(step, values)])
    vibrate(40)
    advance()
  }

  const result = { planned: workTotal, sets }

  if (steps.length === 0) {
    return (
      <div className="screen session">
        <div className="summary">
          <p className="summary__emoji">🤷</p>
          <h2 className="summary__title">Programme vide</h2>
          <p className="summary__testline">Ajoute des exercices au programme pour lancer une séance.</p>
          <button className="btn btn--primary btn--big" onClick={onQuit}>Retour</button>
        </div>
      </div>
    )
  }

  if (phase === 'quit') {
    return (
      <div className="screen session">
        <div className="summary">
          <p className="summary__emoji">🤔</p>
          <h2 className="summary__title">On s’arrête là ?</h2>
          <p className="summary__testline">
            {sets.length > 0
              ? <>Tu as fait <b>{sets.length}</b> étapes sur {workTotal} : elles comptent.</>
              : <>Rien de fait pour l’instant : quitter n’enregistrera rien.</>}
          </p>
          <button className="btn btn--primary btn--big" onClick={() => setPhase('step')}>Je continue 💪</button>
          <button className="link" onClick={() => (sets.length > 0 ? onAbandon(result) : onQuit())}>Arrêter</button>
        </div>
      </div>
    )
  }

  if (phase === 'done') {
    const sum = sessionSummary(result)
    const lines = exerciseLines(result)
    return (
      <div className="screen session">
        <div className="summary">
          <p className="summary__emoji">{COACH_EMOJI}</p>
          <h2 className="summary__title">Séance bouclée !</h2>
          <div className="summary__stats">
            <div className="stat"><span className="stat__num">{sum.reps}</span><span className="stat__lbl">reps</span></div>
            <div className="stat"><span className="stat__num">{sum.exercises}</span><span className="stat__lbl">exercices</span></div>
            <div className="stat"><span className="stat__num">{sum.sets}</span><span className="stat__lbl">séries</span></div>
          </div>
          {lines.length > 0 && (
            <ul className="coach__lines">
              {lines.map((l) => (
                <li key={l.exerciseId}>
                  <b>{l.name}</b>
                  <span>
                    {l.reps.join(' · ')}{l.perSide ? ' par côté' : ''}
                    {l.kgs.length > 0 && ` · ${l.kgs[0] === l.kgs[l.kgs.length - 1]
                      ? formatKg(l.kgs[0])
                      : `${formatKg(l.kgs[0])} → ${formatKg(l.kgs[l.kgs.length - 1])}`}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <button className="btn btn--primary btn--big" onClick={() => onFinish(result)}>Terminer</button>
        </div>
      </div>
    )
  }

  const doneWork = steps.slice(0, i).filter((s) => s.kind === 'work').length
  const previousKg = step.kind === 'work'
    ? [...sets].reverse().find((s) => s.exerciseId === step.exerciseId && s.blockId === step.blockId)?.kg ?? null
    : null
  const last = step.kind === 'work' && step.weighted ? lastWeights(sessions, step.exerciseId) : null

  return (
    <div className="screen session">
      <header className="session__head">
        <button className="iconbtn" onClick={() => setPhase('quit')} aria-label="Quitter">✕</button>
        <div className="session__title">
          <strong>{step.kind === 'rest' ? 'Récupération' : step.name}</strong>
          <span>
            {step.kind === 'rest' ? `Ensuite : ${step.nextName}` : formatTarget(step.target, step.mode, step.perSide)}
          </span>
        </div>
        <div className="session__count">{Math.min(doneWork + 1, workTotal)}/{workTotal}</div>
      </header>

      <div className="coach__blocks">
        {blocks.map((b) => (
          <span key={b.id} className={'chip ' + (b.id === step.blockId ? 'chip--active' : '')}>{b.title}</span>
        ))}
      </div>
      <div className="coach__bar"><div style={{ width: `${(doneWork / workTotal) * 100}%` }} /></div>

      <div className="session__body">
        {step.kind === 'rest' ? (
          <RestTimer key={'r' + i} seconds={step.sec} onDone={advance} />
        ) : (
          <WorkStep
            key={i}
            step={step}
            last={last}
            defaultKg={suggestKg({ previousKg, last, planKg: step.kg })}
            onNext={finishSet}
          />
        )}
      </div>
    </div>
  )
}
