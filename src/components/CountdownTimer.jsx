import { useEffect, useRef, useState } from 'react'
import { endOfWorkSignal, tick, shouldTick } from '../lib/feedback'
import BeepToggle from './BeepToggle'

const R = 130
const CIRC = 2 * Math.PI * R

// Chrono d'un exercice en durée (étirement, cardio, marche). `rounds` = 2 pour
// un exercice par côté : le chrono repart tout seul pour le deuxième côté.
// « C'est fait » arrête quand on veut : la marche peut finir avant l'heure.
export default function CountdownTimer({ seconds, rounds = 1, label, onDone, children }) {
  const [round, setRound] = useState(0)
  const [left, setLeft] = useState(seconds)
  const doneRef = useRef(false)
  const lastTickRef = useRef(null)

  useEffect(() => {
    const target = Date.now() + seconds * 1000
    setLeft(seconds)
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.round((target - Date.now()) / 1000))
      setLeft(remaining)
      if (shouldTick(remaining) && lastTickRef.current !== remaining) {
        lastTickRef.current = remaining
        tick()
      }
      if (remaining <= 0 && !doneRef.current) {
        clearInterval(id)
        endOfWorkSignal()
        if (round + 1 < rounds) {
          lastTickRef.current = null
          setRound((r) => r + 1)
        } else {
          doneRef.current = true
          onDone()
        }
      }
    }, 200)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, round])

  const stop = () => {
    if (doneRef.current) return
    doneRef.current = true
    onDone()
  }

  const pct = seconds > 0 ? left / seconds : 0
  const mm = Math.floor(left / 60)
  const ss = String(left % 60).padStart(2, '0')

  return (
    <div className="rest">
      <p className="rest__label">{label}{rounds > 1 && ` · côté ${round + 1}/${rounds}`}</p>
      <div className="ring">
        <svg viewBox="0 0 300 300" className="ring__svg">
          <circle cx="150" cy="150" r={R} className="ring__track" />
          <circle
            cx="150"
            cy="150"
            r={R}
            className="ring__progress"
            style={{ strokeDasharray: CIRC, strokeDashoffset: CIRC * (1 - pct) }}
          />
        </svg>
        <div className="ring__center">
          <span className="ring__time">{mm > 0 ? `${mm}:${ss}` : left}</span>
          <span className="ring__unit">{mm > 0 ? 'min' : 'sec'}</span>
        </div>
      </div>
      <div className="rest__actions">
        <button className="btn btn--primary" onClick={stop}>C’est fait ✓</button>
      </div>
      {children}
      <BeepToggle />
    </div>
  )
}
