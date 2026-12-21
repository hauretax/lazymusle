// La séance du coach en cours, gardée dans le localStorage pour la reprendre
// si l'app se ferme (T30). La forme et sa validation sont dans lib/coach.
import { makeRun, readRun } from './coach'

const KEY = 'reps.coachRun'

export function loadRun() {
  try {
    const run = readRun(JSON.parse(localStorage.getItem(KEY) || 'null'))
    if (!run) localStorage.removeItem(KEY)
    return run
  } catch {
    return null
  }
}

export function saveRun(steps, i, sets, id = null) {
  try {
    localStorage.setItem(KEY, JSON.stringify(makeRun({ id, steps, i, sets })))
  } catch {
    // Plein ou bloqué : la séance continue, elle ne se reprendra juste pas.
  }
}

export function clearRun() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // rien
  }
}
