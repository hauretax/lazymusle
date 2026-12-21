import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { levels, pickLevelIndex, gapAfterSession } from './data/pushupProgram'
import * as handstand from './data/handstandProgram'
import * as lsit from './data/lsitProgram'
import * as run from './data/runProgram'
import * as press from './data/pressProgram'
import * as jump from './data/jumpProgram'
import { PUSHUPS_GOAL, HANDSTAND_GOAL, LSIT_GOAL, RUN_GOAL, PRESS_GOAL, JUMP_GOAL, COACH_GOAL, hasProgram } from './data/goals'
import { freshState, hydrate } from './lib/migrate'
import * as activities from './lib/activities'
import * as photos from './lib/photos'
import * as photoStore from './lib/photoStore'
import * as coach from './lib/coach'
import { setSoundPrefs } from './lib/feedback'

const KEY = 'reps.pushups.v2'

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return hydrate(JSON.parse(raw))
  } catch {
    /* ignore */
  }
  return freshState()
}

export function pushupsOf(state) {
  return state.programs.pushups
}

export function handstandOf(state) {
  return state.programs.handstand
}

// Où en est le handstand. Pas de calendrier : chaque niveau se dérive de son propre
// état — la tenue max au mur, la position sur les deux axes à l'équilibre.
export function getHandstandStep(state) {
  if (!state.goals?.includes(HANDSTAND_GOAL)) return { type: 'off' }
  const h = handstandOf(state)
  if (h.finished) return { type: 'done' }

  const levelIndex = h.levelIndex ?? 0
  const level = handstand.levels[levelIndex]

  if (level?.mode === 'axes') {
    // Après une promotion, les axes restent à situer : c'est un autre exercice.
    if (!h.axes) return { type: 'assess', levelIndex }
    return { type: 'session', levelIndex, progress: { axes: h.axes } }
  }

  if (h.maxHold == null) return { type: 'test-initial', levelIndex }
  return { type: 'session', levelIndex, progress: { maxHold: h.maxHold } }
}

export function runOf(state) {
  return state.programs.running
}

// Où en est la course. Le calendrier existe (Couch-to-5K), donc c'est séquentiel
// comme les pompes : une séance à la fois, dans l'ordre.
export function getRunStep(state) {
  if (!state.goals?.includes(RUN_GOAL)) return { type: 'off' }
  const r = runOf(state)
  if (r.finished) return { type: 'done' }
  return { type: 'session', index: r.index }
}

export function lsitOf(state) {
  return state.programs.core
}

// Où en est le L-sit. Même méthode que l'équilibre : deux axes, pas de chrono déclaré.
export function getLsitStep(state) {
  if (!state.goals?.includes(LSIT_GOAL)) return { type: 'off' }
  const l = lsitOf(state)
  if (l.finished) return { type: 'done' }
  if (!l.axes) return { type: 'assess' }
  return { type: 'session', progress: { axes: l.axes, bests: l.bests } }
}

export function pressOf(state) {
  return state.programs.press
}

// Où en est le press. Comme le L-sit : deux axes, la séance en découle.
export function getPressStep(state) {
  if (!state.goals?.includes(PRESS_GOAL)) return { type: 'off' }
  const p = pressOf(state)
  if (p.finished) return { type: 'done' }
  if (!p.axes) return { type: 'assess' }
  return { type: 'session', progress: { axes: p.axes, ready: p.ready ?? {} } }
}

export function jumpOf(state) {
  return state.programs.jump
}

// Où en est le saut. Séquentiel (Air Alert), avec un test de détente au départ,
// toutes les 4 semaines et à la fin.
export function getJumpStep(state) {
  if (!state.goals?.includes(JUMP_GOAL)) return { type: 'off' }
  const j = jumpOf(state)
  if (jump.testDue(j)) return { type: 'test', atIndex: j.finished ? jump.TOTAL_WORKOUTS : j.index }
  if (j.finished) return { type: 'done' }
  return { type: 'session', index: j.index }
}

export function coachOf(state) {
  return state.programs.coach
}

// Le programme du coach : pas de calendrier ni de niveau, la même séance
// (modifiable) à chaque fois.
export function getCoachStep(state) {
  if (!state.goals?.includes(COACH_GOAL)) return { type: 'off' }
  return { type: 'session' }
}

// Où en sont les POMPES, et rien d'autre — comme `getRunStep` et les deux
// autres. `off` quand l'objectif n'est pas choisi.
export function getPushupStep(state) {
  if (!state.goals?.includes(PUSHUPS_GOAL)) return { type: 'off' }
  const p = pushupsOf(state)
  if (p.levelIndex == null) return { type: 'test-initial' }
  if (p.finished) return { type: 'done' }
  const isTest = p.dayIndex >= levels[p.levelIndex].workouts.length
  return { type: 'session', levelIndex: p.levelIndex, dayIndex: p.dayIndex, isTest }
}

// Ce que doit faire l'APP, tous modules confondus.
//
// Avant, cette fonction répondait « rien à s'entraîner » dès que les pompes
// n'étaient pas cochées. C'était vrai en T1, quand les pompes étaient le seul
// module ; il y en a quatre depuis. Résultat : lâcher les pompes pour la course
// affichait un écran « Ça arrive » AU-DESSUS d'une séance de course
// parfaitement fonctionnelle — l'app disait à quelqu'un qu'il s'était trompé
// pendant qu'elle lui servait son programme.
//
// La bonne question n'est pas « les pompes sont-elles cochées » mais « y a-t-il
// AU MOINS UN objectif choisi dont le module existe ».
export function getAppStep(state) {
  if (!state.goals?.length) return { type: 'onboarding' }
  if (!state.goals.some(hasProgram)) return { type: 'no-program' }
  return { type: 'ready' }
}

function addDays(iso, days) {
  const d = iso ? new Date(iso) : new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString()
}

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [state, setState] = useState(load)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      /* quota / mode privé : on ignore */
    }
  }, [state])

  // L'état courant, lisible depuis du code asynchrone sans fermeture périmée :
  // l'ajout de photo écrit dans IndexedDB entre deux rendus (voir plus bas).
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  // Les bips lisent leurs réglages hors de React (lib/feedback.js).
  const { beeps, beepLeadSec } = state.settings ?? {}
  useEffect(() => {
    setSoundPrefs({ on: beeps, leadSec: beepLeadSec })
  }, [beeps, beepLeadSec])

  // Au démarrage : les images dont plus aucune fiche ne parle. Ça arrive si une
  // suppression a été coupée entre les deux stockages, ou après un réimport (T13).
  useEffect(() => {
    photoStore.deleteOrphans((stateRef.current.photos ?? []).map((p) => p.id))
  }, [])

  // Remplace l'état d'un programme, sans toucher aux autres.
  const updateProgram = useCallback((id, fn) => {
    setState((s) => ({ ...s, programs: { ...s.programs, [id]: fn(s.programs[id]) } }))
  }, [])

  const recordInitialTest = useCallback((reps) => {
    updateProgram(PUSHUPS_GOAL, (p) => ({
      ...p,
      levelIndex: pickLevelIndex(reps),
      dayIndex: 0,
      maxHistory: [...p.maxHistory, { date: new Date().toISOString(), reps, kind: 'initial' }],
    }))
  }, [updateProgram])

  const setGoals = useCallback((ids) => setState((s) => ({ ...s, goals: ids })), [])

  const completeSession = useCallback((result) => {
    updateProgram(PUSHUPS_GOAL, (p) => {
      const now = new Date().toISOString()
      const nCompleted = p.sessions.length + 1
      const nextDate = addDays(now, gapAfterSession(nCompleted))
      const level = levels[p.levelIndex]
      let { levelIndex, dayIndex, finished, maxHistory } = p
      let passed = null

      if (result.isTest) {
        passed = result.total >= level.test
        maxHistory = [...maxHistory, { date: now, reps: result.total, kind: 'test', level: level.id }]
        if (passed) {
          if (levelIndex >= levels.length - 1) {
            finished = true // objectif 100 atteint 🎯
          } else {
            levelIndex = levelIndex + 1
            dayIndex = 0
          }
        }
        // échec au test : on reste sur le jour de test pour réessayer
      } else {
        dayIndex = dayIndex + 1
      }

      return {
        ...p,
        sessions: [...p.sessions, { ...result, passed, date: now }],
        maxHistory,
        levelIndex,
        dayIndex,
        finished,
        lastSessionDate: now,
        nextDate,
      }
    })
  }, [updateProgram])

  // Abandonner en route (TICKETS.md T8). Le curseur ne bouge PAS : la séance
  // revient telle quelle. Ce qui change : les pompes faites sont enregistrées, et
  // la séance est repoussée à demain plutôt qu'au prochain jour du motif 2-2-3 —
  // on n'a pas encaissé la charge complète, pas la peine d'attendre autant.
  const abandonSession = useCallback((result) => {
    updateProgram(PUSHUPS_GOAL, (p) => {
      const now = new Date().toISOString()
      return {
        ...p,
        sessions: [...p.sessions, { ...result, abandoned: true, passed: null, date: now }],
        lastSessionDate: now,
        nextDate: addDays(now, 1),
      }
    })
  }, [updateProgram])

  // Le test de tenue max sert à la fois de placement et de re-test : c'est lui qui
  // fait progresser le niveau, faute de calendrier (voir TICKETS.md T3).
  //
  // Le max appartient à SON niveau : au mur au niveau 1, en équilibre libre au
  // niveau 2. Les deux ne se comparent pas — 44 s au mur, c'est un débutant ; 30 s
  // en équilibre libre, c'est un an de travail. D'où la remise à zéro à la promotion :
  // l'exercice change, la mesure aussi.
  const recordHandstandTest = useCallback((sec) => {
    updateProgram(HANDSTAND_GOAL, (h) => {
      const at = h.levelIndex ?? 0
      const last = handstand.levels.length - 1
      const passed = handstand.reachedGoal(at, sec)
      const maxHistory = [...h.maxHistory, { date: new Date().toISOString(), sec, levelIndex: at }]

      if (passed && at < last) {
        return { ...h, levelIndex: at + 1, maxHold: null, maxHistory }
      }
      return { ...h, levelIndex: at, maxHold: sec, finished: passed && at === last, maxHistory }
    })
  }, [updateProgram])

  // Niveau « L'équilibre » : on ne mesure pas un temps, on situe la personne sur
  // « monter » et « rattraper ». Les deux axes avancent indépendamment.
  const recordHandstandAxes = useCallback((axes) => {
    updateProgram(HANDSTAND_GOAL, (h) => ({
      ...h,
      axes,
      finished: handstand.axesComplete(axes),
      axesHistory: [...(h.axesHistory ?? []), { date: new Date().toISOString(), ...axes }],
    }))
  }, [updateProgram])

  const completeHandstandSession = useCallback((result) => {
    updateProgram(HANDSTAND_GOAL, (h) => {
      const now = new Date().toISOString()
      return {
        ...h,
        sessions: [...h.sessions, { ...result, date: now }],
        lastSessionDate: now,
        nextDate: addDays(now, handstand.REST_DAYS),
      }
    })
  }, [updateProgram])

  const recordLsitAxes = useCallback((axes) => {
    updateProgram(LSIT_GOAL, (l) => ({
      ...l,
      axes,
      finished: lsit.axesComplete(axes),
      axesHistory: [...(l.axesHistory ?? []), { date: new Date().toISOString(), ...axes }],
    }))
  }, [updateProgram])

  // L'app apprend la tenue max depuis les séances au lieu de la demander : on garde
  // le meilleur relevé par combinaison support/forme, c'est lui qui dose la suite.
  const completeLsitSession = useCallback((result) => {
    updateProgram(LSIT_GOAL, (l) => {
      const now = new Date().toISOString()
      const key = lsit.bestKey(l.axes)
      const bests = { ...l.bests }
      if (key && result.best > 0) {
        bests[key] = Math.max(bests[key] ?? 0, result.best)
      }
      return {
        ...l,
        bests,
        sessions: [...l.sessions, { ...result, axes: l.axes, date: now }],
        lastSessionDate: now,
        nextDate: addDays(now, lsit.REST_DAYS),
      }
    })
  }, [updateProgram])

  const recordPressAxes = useCallback((axes) => {
    updateProgram(PRESS_GOAL, (p) => ({
      ...p,
      axes,
      finished: press.isGoalReached(axes, p.ready),
      axesHistory: [...(p.axesHistory ?? []), { date: new Date().toISOString(), ...axes }],
    }))
  }, [updateProgram])

  // `result.ready` : les étapes dont le critère de passage a été atteint pendant
  // la séance. On ne fait pas avancer l'axe tout seul : l'accueil le PROPOSE.
  const completePressSession = useCallback((result) => {
    updateProgram(PRESS_GOAL, (p) => {
      const now = new Date().toISOString()
      const ready = { ...p.ready }
      for (const id of result.ready ?? []) ready[id] = true
      return {
        ...p,
        ready,
        finished: press.isGoalReached(p.axes, ready),
        sessions: [...p.sessions, { ...result, axes: p.axes, date: now }],
        lastSessionDate: now,
        nextDate: addDays(now, press.REST_DAYS),
      }
    })
  }, [updateProgram])

  const advancePressAxis = useCallback((axisId) => {
    updateProgram(PRESS_GOAL, (p) => {
      const next = press.nextStep(axisId, p.axes?.[axisId])
      if (!next) return p
      const axes = { ...p.axes, [axisId]: next.id }
      return {
        ...p,
        axes,
        axesHistory: [...(p.axesHistory ?? []), { date: new Date().toISOString(), ...axes }],
      }
    })
  }, [updateProgram])

  const recordJumpTest = useCallback((test) => {
    updateProgram(JUMP_GOAL, (j) => {
      const atIndex = j.finished ? jump.TOTAL_WORKOUTS : j.index
      const weightKg = test.weightKg > 0 ? test.weightKg : j.weightKg
      return {
        ...j,
        weightKg,
        // Au premier passage au-dessus de 100 kg, le volume réduit est proposé
        // coché ; la personne peut le décocher à l'accueil.
        reduced: j.weightKg == null && jump.isHeavy(weightKg) ? true : j.reduced,
        maxHistory: [...j.maxHistory, {
          date: new Date().toISOString(),
          cm: test.cm, standReach: test.standReach, jumpReach: test.jumpReach, atIndex,
        }],
      }
    })
  }, [updateProgram])

  const completeJumpSession = useCallback((result) => {
    updateProgram(JUMP_GOAL, (j) => {
      const now = new Date().toISOString()
      const next = j.index + 1
      return {
        ...j,
        sessions: [...j.sessions, { ...result, index: j.index, date: now }],
        index: Math.min(next, jump.TOTAL_WORKOUTS - 1),
        finished: next >= jump.TOTAL_WORKOUTS,
        lastSessionDate: now,
        nextDate: addDays(now, jump.gapAfterSession(j.index)),
      }
    })
  }, [updateProgram])

  // Séance pas finie : elle se refait. Le curseur ne bouge pas, et c'est demain.
  const abandonJumpSession = useCallback((result) => {
    updateProgram(JUMP_GOAL, (j) => {
      const now = new Date().toISOString()
      return {
        ...j,
        sessions: [...j.sessions, { ...result, index: j.index, abandoned: true, date: now }],
        lastSessionDate: now,
        nextDate: addDays(now, 1),
      }
    })
  }, [updateProgram])

  // Semaine allégée quand la détente stagne : on refait la semaine d'avant.
  const lighterJumpWeek = useCallback(() => {
    updateProgram(JUMP_GOAL, (j) => {
      const at = jump.locate(j.index)
      if (!at) return j
      return { ...j, index: jump.firstIndexOfWeek(at.weekIndex - 1), finished: false }
    })
  }, [updateProgram])

  const setJumpReduced = useCallback((reduced) => {
    updateProgram(JUMP_GOAL, (j) => ({ ...j, reduced: !!reduced }))
  }, [updateProgram])

  const goToJumpWorkout = useCallback((index) => {
    updateProgram(JUMP_GOAL, (j) => ({ ...j, index, finished: false }))
  }, [updateProgram])

  const completeRunSession = useCallback((result) => {
    updateProgram(RUN_GOAL, (r) => {
      const now = new Date().toISOString()
      const nCompleted = r.sessions.length + 1
      const next = r.index + 1
      return {
        ...r,
        sessions: [...r.sessions, { ...result, date: now }],
        index: Math.min(next, run.TOTAL_WORKOUTS - 1),
        finished: next >= run.TOTAL_WORKOUTS,
        lastSessionDate: now,
        nextDate: addDays(now, run.gapAfterSession(nCompleted)),
      }
    })
  }, [updateProgram])

  // Choisir sa séance (TICKETS.md T7). Le curseur va où on décide d'aller, et la
  // suite s'enchaîne à partir de là. Il ne touche pas à l'historique : les jours
  // sautés restent non validés, celui qu'on refait reste validé.
  const goToPushupDay = useCallback((levelIndex, dayIndex) => {
    updateProgram(PUSHUPS_GOAL, (p) => ({ ...p, levelIndex, dayIndex, finished: false }))
  }, [updateProgram])

  const goToRunWorkout = useCallback((index) => {
    updateProgram(RUN_GOAL, (r) => ({ ...r, index, finished: false }))
  }, [updateProgram])

  // Refaire la semaine. Josh Clark le prescrit noir sur blanc : « Repeat weeks if
  // needed and move ahead only when you feel you're ready. » Ce n'est pas un échec,
  // et l'app ne doit pas le présenter comme tel.
  const repeatRunWeek = useCallback(() => {
    updateProgram(RUN_GOAL, (r) => {
      const at = run.locate(r.index)
      if (!at) return r
      return { ...r, index: run.firstIndexOfWeek(at.weekIndex), finished: false }
    })
  }, [updateProgram])

  // Programme du coach (TICKETS.md Phase 5). Une séance abandonnée garde ce
  // qui a été fait, comme T8 ; il n'y a pas de curseur à retenir. Depuis T34
  // la séance est réécrite à chaque série (même `id`) : `saveCoachProgress`
  // pendant la séance, puis terminée ou abandonnée.
  const writeCoachSession = useCallback((session) => {
    updateProgram(COACH_GOAL, (c) => {
      const now = new Date().toISOString()
      return { ...c, sessions: coach.upsertSession(c.sessions, { ...session, date: now }), lastSessionDate: now }
    })
  }, [updateProgram])

  const saveCoachProgress = writeCoachSession

  const completeCoachSession = useCallback((result) => {
    const done = { ...result }
    delete done.abandoned
    writeCoachSession(done)
  }, [writeCoachSession])

  const abandonCoachSession = useCallback((result) => {
    writeCoachSession({ ...result, abandoned: true })
  }, [writeCoachSession])

  const updateCoachPlan = useCallback((fn) => {
    updateProgram(COACH_GOAL, (c) => ({ ...c, plan: fn(c.plan) }))
  }, [updateProgram])

  // Bibliothèque (T20). Renvoie `{ id, error }` : le formulaire affiche l'erreur
  // ou repart sur la liste. Lu dans `stateRef` pour pouvoir ressortir l'id.
  const saveExercise = useCallback((draft, id = null) => {
    const res = coach.saveExercise(stateRef.current.exercises ?? [], draft, id)
    if (!res.error) setState((s) => ({ ...s, exercises: res.list }))
    return { id: res.id, error: res.error }
  }, [])

  const removeExercise = useCallback((id) => {
    setState((s) => ({ ...s, exercises: coach.removeExercise(s.exercises ?? [], s.programs.coach?.plan, id) }))
  }, [])

  // Activités libres (TICKETS.md T10). Elles ne passent pas par `updateProgram` :
  // ce n'est pas un programme. Toute la logique est dans `lib/activities` — ici
  // on ne fait que poser le résultat dans l'état.
  // Renvoie l'identifiant créé (ou null si le brouillon est refusé) : le
  // formulaire en a besoin pour rattacher à l'activité les photos choisies
  // AVANT qu'elle existe. On lit `stateRef` plutôt que la forme fonctionnelle
  // parce qu'il faut ressortir l'id ; il n'y a qu'un écran de saisie à la fois,
  // donc pas de course possible.
  const addActivity = useCallback((draft) => {
    const before = stateRef.current.activities ?? []
    const after = activities.addActivity(before, draft)
    if (after === before) return null
    setState((s) => ({ ...s, activities: after }))
    const connus = new Set(before.map((a) => a?.id))
    return after.find((a) => !connus.has(a?.id))?.id ?? null
  }, [])

  const updateActivity = useCallback((id, draft) => {
    setState((s) => ({ ...s, activities: activities.updateActivity(s.activities ?? [], id, draft) }))
  }, [])

  // Supprimer une activité DÉTACHE ses photos au lieu de les emporter : elles
  // redeviennent des photos du jour. Perdre un souvenir en corrigeant une faute
  // de frappe serait le pire des échanges (voir TICKETS.md T12).
  const removeActivity = useCallback((id) => {
    setState((s) => ({
      ...s,
      activities: activities.removeActivity(s.activities ?? [], id),
      photos: photos.detachActivity(s.photos ?? [], id),
    }))
  }, [])

  // Ajouter une photo touche DEUX stockages. L'image part d'abord dans
  // IndexedDB : si ça échoue, on n'a pas écrit de fiche qui pointe dans le vide.
  // L'ordre inverse laisserait une case grise dans le calendrier.
  const addPhoto = useCallback(async (file, meta = {}) => {
    const refus = photos.photoError(file)
    if (refus) return { ok: false, error: refus }
    if (!photoStore.canStorePhotos()) {
      return { ok: false, error: 'Ce navigateur ne sait pas garder de photos.' }
    }
    let shrunk
    try {
      shrunk = await photoStore.shrink(file)
    } catch {
      return { ok: false, error: 'Impossible de lire cette image.' }
    }
    const now = new Date()
    // L'identifiant se calcule hors du setState : il faut le connaître pour
    // nommer le blob avant que la fiche existe.
    const photo = photos.makePhoto(
      { ...meta, width: shrunk.width, height: shrunk.height, bytes: shrunk.bytes },
      photos.nextPhotoId(stateRef.current.photos ?? [], now),
      now,
    )
    if (!photo) return { ok: false, error: 'Date de photo invalide.' }
    try {
      await photoStore.putPhoto(photo.id, shrunk.blob)
    } catch {
      return { ok: false, error: 'Plus de place pour garder cette photo.' }
    }
    setState((s) => ({ ...s, photos: photos.insertPhoto(s.photos ?? [], photo) }))
    return { ok: true, id: photo.id }
  }, [])

  // Ici l'ordre est l'inverse : on enlève la fiche d'abord. Si l'effacement de
  // l'image échoue, il reste une image orpheline — invisible, et balayée au
  // prochain démarrage — plutôt qu'une fiche sans image, elle bien visible.
  const removePhoto = useCallback(async (id) => {
    setState((s) => ({ ...s, photos: photos.removePhoto(s.photos ?? [], id) }))
    try {
      await photoStore.deletePhoto(id)
    } catch {
      /* orpheline : `deleteOrphans` la ramassera */
    }
  }, [])

  // Réinitialiser vide aussi les images : sans ça elles resteraient à occuper
  // la place, invisibles, jusqu'au prochain balayage des orphelines.
  const resetAll = useCallback(() => {
    setState(freshState())
    photoStore.clearPhotos().catch(() => {})
  }, [])

  // Restaurer une sauvegarde (TICKETS.md T13). Remplace TOUT — c'est le geste
  // demandé, et l'écran le fait confirmer avant d'arriver ici.
  const replaceAll = useCallback((next) => {
    setState(hydrate(next))
  }, [])

  const setSetting = useCallback((key, value) => {
    setState((s) => ({ ...s, settings: { ...s.settings, [key]: value } }))
  }, [])

  const value = useMemo(
    () => ({
      state, recordInitialTest, setGoals, completeSession, abandonSession,
      recordHandstandTest, recordHandstandAxes, completeHandstandSession,
      recordLsitAxes, completeLsitSession,
      recordPressAxes, completePressSession, advancePressAxis,
      recordJumpTest, completeJumpSession, abandonJumpSession, lighterJumpWeek, setJumpReduced, goToJumpWorkout,
      completeRunSession, repeatRunWeek,
      goToPushupDay, goToRunWorkout, resetAll, replaceAll,
      addActivity, updateActivity, removeActivity,
      addPhoto, removePhoto, setSetting,
      completeCoachSession, abandonCoachSession, saveCoachProgress, updateCoachPlan, saveExercise, removeExercise,
    }),
    [state, recordInitialTest, setGoals, completeSession, abandonSession,
      recordHandstandTest, recordHandstandAxes, completeHandstandSession,
      recordLsitAxes, completeLsitSession,
      recordPressAxes, completePressSession, advancePressAxis,
      recordJumpTest, completeJumpSession, abandonJumpSession, lighterJumpWeek, setJumpReduced, goToJumpWorkout,
      completeRunSession, repeatRunWeek,
      goToPushupDay, goToRunWorkout, resetAll, replaceAll,
      addActivity, updateActivity, removeActivity,
      addPhoto, removePhoto, setSetting,
      completeCoachSession, abandonCoachSession, saveCoachProgress, updateCoachPlan, saveExercise, removeExercise],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp doit être utilisé dans <AppProvider>')
  return ctx
}
