import { useEffect, useMemo, useState } from 'react'
import RestTimer from '../components/RestTimer'
import CountdownTimer from '../components/CountdownTimer'
import HoldToSee from '../components/HoldToSee'
import ExerciseFrames from '../components/ExerciseFrames'
import { primeAudio, vibrate } from '../lib/feedback'
import {
  buildSteps, makeSet, lastWeights, suggestKg, sessionSummary, exerciseLines,
  setGroups, extraSet, formatKg, formatSec, formatTarget, COACH_EMOJI, MAIN_BLOCK,
  groupListSteps, stepWork, finishListLabel, newRunId, lastMainStep,
} from '../lib/coach'
import { framesFor } from '../lib/exerciseImages'
import { loadRun, saveRun, clearRun } from '../lib/coachRun'

// Le poids d'une série (T22-T23). « ? » tant que rien n'est choisi : le
// premier + part d'un poids de départ raisonnable, le premier − de 0 kg (poids
// du corps), puis de kilo en kilo.
function KgPicker({ kg, onChange }) {
  const step = (d) => onChange(kg == null ? (d > 0 ? 4 : 0) : Math.max(0, Math.round((kg + d) * 2) / 2))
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
      {kg === 0 && <p className="coach__last">Poids du corps</p>}
    </div>
  )
}

const groupLine = (g) => {
  const vals = g.sets.map((s) => (s.sec != null ? formatSec(s.sec) : s.reps))
  const kgs = g.sets.map((s) => s.kg).filter((k) => k != null)
  const kg = kgs.length ? ` · ${formatKg(kgs[kgs.length - 1])}` : ''
  return `${vals.join(' · ')}${g.perSide ? ' par côté' : ''}${kg}`
}

// Série oubliée : par-dessus la séance, pour ne pas couper une pause en cours.
// D'abord l'exo (ceux déjà commencés, la séance d'abord), puis la série, qui
// reprend la dernière faite et se corrige avant de valider.
function ExtraSetSheet({ sets, weightedOf, only, onAdd, onClose }) {
  const groups = setGroups(sets)
    .filter((g) => !only || (g.blockId === only.blockId && g.exerciseId === only.exerciseId))
    .sort((a, b) => (b.blockId === MAIN_BLOCK) - (a.blockId === MAIN_BLOCK))
  const [pick, setPick] = useState(only && groups[0] ? groups[0] : null)
  const last = pick?.sets[pick.sets.length - 1]
  const [reps, setReps] = useState(last?.reps ?? null)
  const [sec, setSec] = useState(last?.sec ?? null)
  const [kg, setKg] = useState(last?.kg ?? null)

  const choose = (g) => {
    const l = g.sets[g.sets.length - 1]
    setPick(g)
    setReps(l.reps ?? null)
    setSec(l.sec ?? null)
    setKg(l.kg ?? null)
  }

  return (
    <div className="extraset" role="dialog" aria-label="Ajouter une série">
      <header className="topbar">
        <button className="iconbtn" onClick={pick && !only ? () => setPick(null) : onClose} aria-label="Retour">←</button>
        <span className="topbar__title">Série oubliée</span>
        <span />
      </header>

      {!pick ? (
        <>
          <p className="progress__sub">Sur quel exercice ? La série s’ajoute à celles déjà faites.</p>
          <ul className="list">
            {groups.map((g) => (
              <li key={g.blockId + g.exerciseId}>
                <button type="button" className="actrow" onClick={() => choose(g)}>
                  <span className="actrow__main">
                    <b>{g.name}</b>
                    <span className="actrow__meas">{groupLine(g)}</span>
                  </span>
                  <span className="actrow__go" aria-hidden="true">＋</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="rest">
          <p className="rest__label">{pick.name} · série {pick.sets.length + 1}</p>
          {sec != null ? (
            <div className="stepper">
              <button className="stepper__btn" onClick={() => setSec((v) => Math.max(5, v - 5))} aria-label="5 secondes de moins">−</button>
              <div className="stepper__value">{formatSec(sec)}</div>
              <button className="stepper__btn" onClick={() => setSec((v) => v + 5)} aria-label="5 secondes de plus">+</button>
            </div>
          ) : (
            <>
              <div className="stepper">
                <button className="stepper__btn" onClick={() => setReps((r) => Math.max(0, r - 1))} aria-label="Une rep de moins">−</button>
                <div className="stepper__value">{reps}</div>
                <button className="stepper__btn" onClick={() => setReps((r) => r + 1)} aria-label="Une rep de plus">+</button>
              </div>
              <p className="jump__unit">{pick.perSide ? 'par côté' : 'reps'}</p>
            </>
          )}
          {weightedOf(pick.exerciseId) && <KgPicker kg={kg} onChange={setKg} />}
          <button
            className="btn btn--primary btn--big"
            onClick={() => onAdd(pick, { reps, sec, kg: weightedOf(pick.exerciseId) ? kg : undefined })}
          >Ajouter la série ✓</button>
          <button className="link" onClick={onClose}>Annuler</button>
        </div>
      )}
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
        >
          <HoldToSee id={step.exerciseId} name={step.name} />
        </CountdownTimer>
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
        <HoldToSee id={step.exerciseId} name={step.name} />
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
      <HoldToSee id={step.exerciseId} name={step.name} />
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

// Échauffement et étirements (T29) : la liste du bloc, on touche un exo pour
// le voir en photo (et lancer son chrono s'il se fait en durée), un seul
// bouton finit le bloc.
function ListStep({ step, onFinish }) {
  const [open, setOpen] = useState(null) // key de l'exo ouvert
  const [timing, setTiming] = useState(null) // l'exo dont le chrono tourne
  const [timed, setTimed] = useState([]) // keys des chronos menés au bout

  if (timing) {
    return (
      <CountdownTimer
        seconds={timing.target}
        rounds={timing.perSide ? 2 : 1}
        label={timing.name}
        onDone={() => {
          setTimed((t) => [...t, timing.key])
          setTiming(null)
        }}
      />
    )
  }

  return (
    <div className="coachlist">
      <p className="coachlist__hint">Touche un exercice pour le voir.</p>
      <ul className="coachlist__items">
        {step.items.map((it) => {
          const isOpen = open === it.key
          const hasPic = framesFor(it.exerciseId).length > 0
          return (
            <li key={it.key} className={'coachlist__item' + (isOpen ? ' coachlist__item--open' : '')}>
              <button
                type="button"
                className="coachlist__row"
                onClick={() => setOpen(isOpen ? null : it.key)}
                aria-expanded={isOpen}
              >
                <span className="coachlist__name">
                  {timed.includes(it.key) && <span className="coachlist__ok" aria-label="fait">✓ </span>}
                  {it.name}
                </span>
                <span className="coachlist__target">
                  {it.sets > 1 && `${it.sets} × `}{formatTarget(it.target, it.mode, it.perSide)}
                </span>
                <span className="coachlist__chev" aria-hidden="true">{hasPic ? (isOpen ? '▴' : '👁') : (isOpen ? '▴' : '▾')}</span>
              </button>
              {isOpen && (
                <div className="coachlist__detail">
                  <ExerciseFrames id={it.exerciseId} name={it.name} />
                  {!hasPic && !it.how && <p className="rest__hint">Pas de photo pour celui-là.</p>}
                  {it.how && <p className="rest__hint">{it.how}</p>}
                  {it.mode === 'time' && (
                    <button className="btn btn--ghost" onClick={() => setTiming(it)}>▶ Lancer le chrono</button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <button className="btn btn--primary btn--big coachlist__done" onClick={onFinish}>
        {finishListLabel(step.blockId)}
      </button>
    </div>
  )
}

export default function CoachSession({ plan, library, sessions, onFinish, onAbandon, onQuit, onProgress }) {
  // La séance est figée au départ : modifier le programme en route n'a pas de sens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // Une séance coupée (app fermée) reprend où elle en était (T30), avec ses
  // étapes d'alors.
  const [saved] = useState(loadRun)
  const steps = useMemo(() => saved?.steps ?? groupListSteps(buildSteps(plan, library)), [])
  const workTotal = steps.reduce((n, s) => n + stepWork(s), 0)
  const blocks = plan.blocks.filter((b) => steps.some((s) => s.blockId === b.id))
  const [i, setI] = useState(saved?.i ?? 0)
  const [phase, setPhase] = useState('step') // 'step' | 'quit' | 'done'
  const [sets, setSets] = useState(saved?.sets ?? [])
  const [extra, setExtra] = useState(null) // null | 'pick' | { blockId, exerciseId } : la série oubliée
  // T34 : la séance a un id, celui qui la réécrit dans l'historique à chaque série.
  const [runId] = useState(() => saved?.id ?? newRunId())
  const mainDone = phase === 'done' || i > lastMainStep(steps)
  // L'historique sans la séance en cours : « la dernière fois », c'est avant.
  const history = useMemo(
    () => (Array.isArray(sessions) ? sessions : []).filter((s) => s?.id !== runId),
    [sessions, runId],
  )

  useEffect(() => { primeAudio() }, [])
  useEffect(() => {
    // Arrivée au bilan : déjà dans l'historique, plus rien à reprendre.
    if (phase === 'done') clearRun()
    else if (steps.length) saveRun(steps, i, sets, runId)
  }, [steps, i, sets, phase, runId])
  // Chaque série part tout de suite dans l'historique (T34) : comptée comme
  // abandonnée tant que le cœur de la séance n'est pas fini, faite ensuite.
  useEffect(() => {
    if (sets.length && onProgress) {
      onProgress({ id: runId, planned: workTotal, sets, ...(!mainDone && { abandoned: true }) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sets, mainDone])

  const finish = (fn) => (result) => {
    clearRun()
    fn(result)
  }
  const quit = () => {
    clearRun()
    onQuit()
  }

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

  // Tout le bloc-liste d'un coup, comme prévu.
  const finishList = () => {
    setSets((prev) => [...prev, ...step.work.map((w) => makeSet(w))])
    vibrate(40)
    advance()
  }

  const result = { id: runId, planned: workTotal, sets }

  const weightedOf = (exerciseId) => steps.some((s) => s.exerciseId === exerciseId && s.weighted)
  const sheet = extra && (
    <ExtraSetSheet
      sets={sets}
      weightedOf={weightedOf}
      only={extra === 'pick' ? null : extra}
      onClose={() => setExtra(null)}
      onAdd={(g, values) => {
        setSets((prev) => {
          const added = extraSet(prev, g.blockId, g.exerciseId, values)
          return added ? [...prev, added] : prev
        })
        vibrate(40)
        setExtra(null)
      }}
    />
  )

  if (steps.length === 0) {
    return (
      <div className="screen session">
        <div className="summary">
          <p className="summary__emoji">🤷</p>
          <h2 className="summary__title">Programme vide</h2>
          <p className="summary__testline">Ajoute des exercices au programme pour lancer une séance.</p>
          <button className="btn btn--primary btn--big" onClick={quit}>Retour</button>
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
          <button className="link" onClick={() => (sets.length > 0 ? finish(onAbandon)(result) : quit())}>Arrêter</button>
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
                  <span className="coach__linemain">
                    <b>{l.name}</b>
                    <button
                      type="button"
                      className="link coach__addset"
                      onClick={() => setExtra({ blockId: MAIN_BLOCK, exerciseId: l.exerciseId })}
                    >＋ Ajouter une série</button>
                  </span>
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
          <button className="btn btn--primary btn--big" onClick={() => finish(onFinish)(result)}>Terminer</button>
        </div>
        {sheet}
      </div>
    )
  }

  const doneWork = steps.slice(0, i).reduce((n, s) => n + stepWork(s), 0)
  const previousKg = step.kind === 'work'
    ? [...sets].reverse().find((s) => s.exerciseId === step.exerciseId && s.blockId === step.blockId)?.kg ?? null
    : null
  const last = step.kind === 'work' && step.weighted ? lastWeights(history, step.exerciseId) : null

  return (
    <div className="screen session">
      <header className="session__head">
        <button className="iconbtn" onClick={() => setPhase('quit')} aria-label="Quitter">✕</button>
        <div className="session__title">
          <strong>{step.kind === 'rest' ? 'Récupération' : step.kind === 'list' ? step.blockTitle : step.name}</strong>
          <span>
            {step.kind === 'rest'
              ? `Ensuite : ${step.nextName}`
              : step.kind === 'list'
                ? `${step.items.length} exercices`
                : formatTarget(step.target, step.mode, step.perSide)}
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
          <RestTimer key={'r' + i} seconds={step.sec} onDone={advance}>
            <HoldToSee id={step.nextId} name={step.nextName} label="Maintiens pour voir le suivant" />
          </RestTimer>
        ) : step.kind === 'list' ? (
          <ListStep key={'l' + i} step={step} onFinish={finishList} />
        ) : (
          <WorkStep
            key={i}
            step={step}
            last={last}
            defaultKg={suggestKg({ set: step.set, previousKg, last, planKg: step.kg })}
            onNext={finishSet}
          />
        )}
      </div>

      {sets.length > 0 && (
        <button type="button" className="link coach__forgot" onClick={() => setExtra('pick')}>
          ＋ Ajouter une série oubliée
        </button>
      )}
      {sheet}
    </div>
  )
}
