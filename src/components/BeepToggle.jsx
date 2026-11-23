import { useApp } from '../store'
import { primeAudio } from '../lib/feedback'

// Couper ou remettre les bips d'un geste, sans quitter le chrono : casque
// enlevé, salle silencieuse… Le choix est retenu (le même que dans Réglages).
export default function BeepToggle() {
  const { state, setSetting } = useApp()
  const on = state.settings?.beeps !== false
  return (
    <button
      type="button"
      className="beeptoggle"
      aria-pressed={on}
      onClick={() => {
        primeAudio()
        setSetting('beeps', !on)
      }}
    >
      {on ? '🔔 Bips activés' : '🔕 Bips coupés'}
    </button>
  )
}
