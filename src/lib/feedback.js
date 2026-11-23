// Son (bips) + vibration pour suivre un chrono sans regarder l'écran.
// L'AudioContext doit être créé/repris suite à un geste utilisateur (iOS).
//
// Deux fins qui ne sonnent pas pareil :
// - fin de pause : deux notes qui montent, « c'est reparti » ;
// - fin d'un exercice chronométré : trois notes qui descendent, « relâche ».
// Avant la fin, un tic par seconde pendant les `leadSec` dernières secondes.
//
// Une page web ne peut pas savoir si un casque est branché (aucune API ne le
// dit, ni sur iPhone ni sur Android). Les bips se coupent donc à la main, dans
// les réglages ou d'un geste sur le chrono ; la vibration, elle, reste.

let ctx = null

// Recopiés depuis les réglages par le store : ce module n'a pas accès à React.
let prefs = { on: true, leadSec: 5 }

export const LEAD_CHOICES = [0, 3, 5, 10]

export function setSoundPrefs({ on, leadSec } = {}) {
  prefs = {
    on: on !== false,
    leadSec: LEAD_CHOICES.includes(leadSec) ? leadSec : 5,
  }
}

export function primeAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (AC) ctx = new AC()
    }
    if (ctx && ctx.state === 'suspended') ctx.resume()
  } catch {
    /* audio indisponible : on ignore */
  }
}

export function beep({ freq = 880, duration = 0.15, when = 0 } = {}) {
  if (!ctx || !prefs.on) return
  try {
    const t = ctx.currentTime + when
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  } catch {
    /* ignore */
  }
}

export function vibrate(pattern = [120, 60, 120]) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern)
  } catch {
    /* ignore */
  }
}

// Fin de pause : deux notes qui montent + vibration.
export function endOfRestSignal() {
  beep({ freq: 660, duration: 0.14, when: 0 })
  beep({ freq: 990, duration: 0.18, when: 0.18 })
  vibrate([150, 80, 150])
}

// Fin d'un exercice chronométré (étirement, tenue, cardio, marche) : trois
// notes qui descendent, et une vibration longue au lieu de deux courtes.
export function endOfWorkSignal() {
  beep({ freq: 990, duration: 0.12, when: 0 })
  beep({ freq: 740, duration: 0.12, when: 0.16 })
  beep({ freq: 520, duration: 0.24, when: 0.32 })
  vibrate([400])
}

// Petit tic du décompte.
export function tick() {
  beep({ freq: 520, duration: 0.07 })
}

// Faut-il un tic à cette seconde ? Pendant les `leadSec` dernières, jamais à 0
// (c'est le son de fin qui joue).
export function shouldTick(remaining) {
  return remaining > 0 && remaining <= prefs.leadSec
}

// Pour reconnaître les sons depuis les réglages. Joue même bips coupés : c'est
// un geste exprès.
export function previewSound(kind) {
  primeAudio()
  const was = prefs.on
  prefs.on = true
  if (kind === 'tick') tick()
  else if (kind === 'work') endOfWorkSignal()
  else endOfRestSignal()
  prefs.on = was
}
