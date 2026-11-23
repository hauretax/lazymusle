import { useState } from 'react'
import { useApp, coachOf } from '../store'
import {
  getExercise, addItem, updateItem, removeItem, moveItem, setBlockRest, setBlockRestAfter,
  formatSec, formatKg, MAIN_BLOCK,
} from '../lib/coach'

// Un réglage chiffré : − valeur +. `format` dit comment l'afficher.
function NumStepper({ label, value, onChange, step = 1, min = 0, max = 999, format = String }) {
  return (
    <div className="coachplan__num">
      <span className="field__label">{label}</span>
      <div className="stepper stepper--sm">
        <button className="stepper__btn" onClick={() => onChange(Math.max(min, value - step))} aria-label={`${label} : moins`}>−</button>
        <div className="coachplan__val">{format(value)}</div>
        <button className="stepper__btn" onClick={() => onChange(Math.min(max, value + step))} aria-label={`${label} : plus`}>+</button>
      </div>
    </div>
  )
}

// Les durées longues (cardio, marche) avancent par 30 s, les courtes par 5 s.
const timeStep = (sec, dir) => (dir > 0 ? (sec >= 60 ? 30 : 5) : (sec > 60 ? 30 : 5))

function summary(it, ex) {
  if (!ex) return 'exercice introuvable'
  const t = ex.mode === 'time' ? formatSec(it.target) : `${it.target} reps`
  const bits = [it.sets > 1 ? `${it.sets} × ${t}` : t]
  if (ex.perSide) bits[0] += ' par côté'
  if (ex.weighted) bits.push(it.kg != null ? formatKg(it.kg) : 'poids au moment')
  if (it.sets > 1 && it.restSec > 0) bits.push(`pause ${formatSec(it.restSec)}`)
  return bits.join(' · ')
}

function ItemEditor({ item, ex, isFirst, isLast, onChange, onMove, onRemove }) {
  const time = ex?.mode === 'time'
  return (
    <div className="coachplan__edit">
      <NumStepper label="Séries" value={item.sets} min={1} max={20} onChange={(sets) => onChange({ sets })} />
      {time ? (
        <div className="coachplan__num">
          <span className="field__label">Durée{ex?.perSide ? ' par côté' : ''}</span>
          <div className="stepper stepper--sm">
            <button className="stepper__btn" onClick={() => onChange({ target: Math.max(5, item.target - timeStep(item.target, -1)) })} aria-label="Durée : moins">−</button>
            <div className="coachplan__val">{formatSec(item.target)}</div>
            <button className="stepper__btn" onClick={() => onChange({ target: item.target + timeStep(item.target, 1) })} aria-label="Durée : plus">+</button>
          </div>
        </div>
      ) : (
        <NumStepper
          label={ex?.perSide ? 'Reps par côté' : 'Reps'}
          value={item.target}
          min={1}
          max={500}
          onChange={(target) => onChange({ target })}
        />
      )}
      {ex?.weighted && (
        <div className="coachplan__num">
          <span className="field__label">Poids prévu</span>
          <div className="stepper stepper--sm">
            <button className="stepper__btn" onClick={() => onChange({ kg: item.kg == null || item.kg <= 0 ? null : Math.max(0, item.kg - 1) })} aria-label="Poids : moins">−</button>
            <div className="coachplan__val">{item.kg == null ? '?' : formatKg(item.kg)}</div>
            <button className="stepper__btn" onClick={() => onChange({ kg: item.kg == null ? 4 : item.kg + 1 })} aria-label="Poids : plus">+</button>
          </div>
          <span className="coachplan__hint">
            {item.kg == null
              ? 'Choisi sur le moment, pendant la séance.'
              : `${item.kg === 0 ? 'Poids du corps. ' : ''}Proposé tant que tu n’as rien fait avec.`}
          </span>
        </div>
      )}
      {item.sets > 1 && (
        <NumStepper
          label="Pause entre les séries"
          value={item.restSec}
          step={15}
          min={0}
          max={600}
          format={(v) => (v > 0 ? formatSec(v) : 'aucune')}
          onChange={(restSec) => onChange({ restSec })}
        />
      )}
      <div className="coachplan__actions">
        <button className="btn btn--ghost" disabled={isFirst} onClick={() => onMove(-1)}>↑ Monter</button>
        <button className="btn btn--ghost" disabled={isLast} onClick={() => onMove(1)}>↓ Descendre</button>
      </div>
      <button className="link link--danger" onClick={onRemove}>Retirer de la séance</button>
    </div>
  )
}

export default function CoachPlan({ onBack, onOpenExercises }) {
  const { state, updateCoachPlan } = useApp()
  const plan = coachOf(state).plan
  const lib = state.exercises ?? []
  const [open, setOpen] = useState(null) // clé de l'exo déplié
  const [adding, setAdding] = useState(null) // bloc où l'on choisit un exo à ajouter
  const [pick, setPick] = useState('')
  const sorted = [...lib].sort((a, b) => a.name.localeCompare(b.name, 'fr'))

  return (
    <div className="screen">
      <header className="topbar">
        <button className="iconbtn" onClick={onBack} aria-label="Retour">←</button>
        <span className="topbar__title">Le programme</span>
        <span />
      </header>

      <p className="progress__sub">
        Change la séance quand ton coach la change. Les séances déjà faites restent comme elles ont été faites.
      </p>

      {plan.blocks.map((b, n) => (
        <section key={b.id} className="coachplan__block">
          <h3 className="progress__h">{b.title}</h3>

          {(b.id === MAIN_BLOCK || b.restBetweenSec > 0) && (
            <NumStepper
              label="Pause entre les exercices"
              value={b.restBetweenSec}
              step={15}
              min={0}
              max={900}
              format={(v) => (v > 0 ? formatSec(v) : 'aucune')}
              onChange={(sec) => updateCoachPlan((p) => setBlockRest(p, b.id, sec))}
            />
          )}

          {b.items.length === 0 && <p className="coachplan__hint">Rien dans ce bloc pour l’instant.</p>}
          <ul className="list">
            {b.items.map((it, k) => {
              const ex = getExercise(lib, it.exerciseId)
              const isOpen = open === it.key
              return (
                <li key={it.key} className={'coachplan__item' + (isOpen ? ' coachplan__item--open' : '')}>
                  <button type="button" className="actrow" onClick={() => setOpen(isOpen ? null : it.key)}>
                    <span className="actrow__main">
                      <b>{ex?.name ?? 'Exercice supprimé'}</b>
                      <span className="actrow__meas">{summary(it, ex)}</span>
                    </span>
                    <span className="actrow__go" aria-hidden="true">{isOpen ? '⌃' : '›'}</span>
                  </button>
                  {isOpen && (
                    <ItemEditor
                      item={it}
                      ex={ex}
                      isFirst={k === 0}
                      isLast={k === b.items.length - 1}
                      onChange={(patch) => updateCoachPlan((p) => updateItem(p, b.id, it.key, patch))}
                      onMove={(d) => updateCoachPlan((p) => moveItem(p, b.id, it.key, d))}
                      onRemove={() => {
                        setOpen(null)
                        updateCoachPlan((p) => removeItem(p, b.id, it.key))
                      }}
                    />
                  )}
                </li>
              )
            })}
          </ul>

          {adding === b.id ? (
            <div className="coachplan__add">
              <select className="field__input" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Exercice à ajouter">
                <option value="">Choisir un exercice…</option>
                {sorted.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
              <div className="coachplan__actions">
                <button className="btn btn--ghost" onClick={() => { setAdding(null); setPick('') }}>Annuler</button>
                <button
                  className="btn btn--primary"
                  disabled={!pick}
                  onClick={() => {
                    updateCoachPlan((p) => addItem(p, b.id, getExercise(lib, pick)))
                    setAdding(null)
                    setPick('')
                  }}
                >Ajouter</button>
              </div>
            </div>
          ) : (
            <button className="link" onClick={() => { setAdding(b.id); setPick(''); setOpen(null) }}>➕ Ajouter un exercice</button>
          )}

          {n < plan.blocks.length - 1 && (
            <NumStepper
              label={`Pause avant « ${plan.blocks[n + 1].title} »`}
              value={b.restAfterSec ?? 0}
              step={15}
              min={0}
              max={900}
              format={(v) => (v > 0 ? formatSec(v) : 'aucune')}
              onChange={(sec) => updateCoachPlan((p) => setBlockRestAfter(p, b.id, sec))}
            />
          )}
        </section>
      ))}

      <p className="coachplan__hint">Un exercice qui n’est pas dans la liste ? Crée-le d’abord dans tes exercices.</p>
      <button className="btn btn--ghost" onClick={onOpenExercises}>📚 Mes exercices</button>
    </div>
  )
}
