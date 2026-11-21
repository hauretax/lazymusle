import { useState } from 'react'
import { useApp, coachOf } from '../store'
import { getExercise, isExerciseUsed, exerciseError } from '../lib/coach'

function describe(ex) {
  return [
    ex.mode === 'time' ? 'en durée' : 'en répétitions',
    ex.perSide && 'par côté',
    ex.weighted && 'avec poids',
  ].filter(Boolean).join(' · ')
}

// Ajouter ou corriger un exercice (T20). Renommer ne touche pas aux séances
// déjà faites : elles ont gardé le nom d'alors.
function ExerciseForm({ exercise, used, onSave, onRemove, onCancel }) {
  const { state } = useApp()
  const [name, setName] = useState(exercise?.name ?? '')
  const [mode, setMode] = useState(exercise?.mode ?? 'reps')
  const [perSide, setPerSide] = useState(!!exercise?.perSide)
  const [weighted, setWeighted] = useState(!!exercise?.weighted)
  const [how, setHow] = useState(exercise?.how ?? '')
  const [error, setError] = useState(null)
  const draft = { name, mode, perSide, weighted, how }

  const save = () => {
    const err = exerciseError(state.exercises ?? [], draft, exercise?.id ?? null)
    if (err) return setError(err)
    onSave(draft)
  }

  return (
    <div className="screen act">
      <header className="topbar">
        <button className="iconbtn" onClick={onCancel} aria-label="Retour">←</button>
        <span className="topbar__title">{exercise ? 'Modifier l’exercice' : 'Nouvel exercice'}</span>
        <span />
      </header>

      <label className="field">
        <span className="field__label">Nom</span>
        <input
          className="field__input"
          value={name}
          onChange={(e) => { setName(e.target.value); setError(null) }}
          placeholder="Kettlebell swing, gainage, corde…"
          autoFocus={!exercise}
        />
      </label>

      <div className="field">
        <span className="field__label">Il se compte</span>
        <div className="chips">
          <button type="button" className={'chip' + (mode === 'reps' ? ' chip--on' : '')} onClick={() => setMode('reps')}>En répétitions</button>
          <button type="button" className={'chip' + (mode === 'time' ? ' chip--on' : '')} onClick={() => setMode('time')}>En durée</button>
        </div>
      </div>

      <div className="field">
        <span className="field__label">Options</span>
        <div className="chips">
          <button type="button" className={'chip' + (perSide ? ' chip--on' : '')} onClick={() => setPerSide(!perSide)} aria-pressed={perSide}>
            {perSide ? '✓ ' : ''}Par côté
          </button>
          <button type="button" className={'chip' + (weighted ? ' chip--on' : '')} onClick={() => setWeighted(!weighted)} aria-pressed={weighted}>
            {weighted ? '✓ ' : ''}Avec poids
          </button>
        </div>
        <span className="coachplan__hint">
          Par côté : le nombre compte pour chaque jambe ou chaque bras. Avec poids : tu notes les kilos à chaque série.
        </span>
      </div>

      <label className="field">
        <span className="field__label">Consigne (facultatif)</span>
        <textarea className="field__input field__area" value={how} onChange={(e) => setHow(e.target.value)} placeholder="Ce que le coach t’a dit de faire attention" />
      </label>

      {error && <p className="act__err">{error}</p>}

      <button className="btn btn--primary btn--big" onClick={save}>Enregistrer</button>

      {exercise && (
        used
          ? <p className="coachplan__hint">Il est dans le programme : retire-le de la séance pour pouvoir le supprimer.</p>
          : <button className="link link--danger" onClick={onRemove}>Supprimer l’exercice</button>
      )}
    </div>
  )
}

export default function ExerciseLibrary({ onBack }) {
  const { state, saveExercise, removeExercise } = useApp()
  const [editing, setEditing] = useState(null) // null = la liste ; 'new' ; ou l'id
  const lib = state.exercises ?? []
  const plan = coachOf(state).plan
  const sorted = [...lib].sort((a, b) => a.name.localeCompare(b.name, 'fr'))

  if (editing) {
    const ex = editing === 'new' ? null : getExercise(lib, editing)
    return (
      <ExerciseForm
        key={editing}
        exercise={ex}
        used={ex ? isExerciseUsed(plan, ex.id) : false}
        onCancel={() => setEditing(null)}
        onSave={(draft) => {
          const res = saveExercise(draft, ex?.id ?? null)
          if (!res.error) setEditing(null)
        }}
        onRemove={() => {
          removeExercise(ex.id)
          setEditing(null)
        }}
      />
    )
  }

  return (
    <div className="screen">
      <header className="topbar">
        <button className="iconbtn" onClick={onBack} aria-label="Retour">←</button>
        <span className="topbar__title">Mes exercices</span>
        <span />
      </header>

      <button className="btn btn--primary btn--big" onClick={() => setEditing('new')}>➕ Nouvel exercice</button>

      <p className="progress__sub">
        {lib.length} exercice{lib.length > 1 ? 's' : ''}. Ceux du programme se règlent (séries, reps, pauses) dans « Modifier le programme ».
      </p>

      <ul className="list">
        {sorted.map((ex) => (
          <li key={ex.id}>
            <button type="button" className="actrow" onClick={() => setEditing(ex.id)}>
              <span className="actrow__main">
                <b>{ex.name}</b>
                <span className="actrow__meas">{describe(ex)}{isExerciseUsed(plan, ex.id) ? ' · dans le programme' : ''}</span>
                {ex.how && <span className="actrow__note">{ex.how}</span>}
              </span>
              <span className="actrow__go" aria-hidden="true">›</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
