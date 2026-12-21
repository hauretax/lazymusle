// Le programme du coach (TICKETS.md Phase 5, T20 à T23).
//
// Contrairement aux autres modules, rien n'est figé dans le code : la
// bibliothèque d'exercices et le programme vivent dans l'état et se modifient
// dans l'app, parce que le coach change le programme au fil des semaines.
// `coachProgram.json` ne sert qu'au départ.
//
// Une séance enregistrée garde une COPIE de ce qui a été fait (nom de l'exo,
// cible, poids) : modifier le programme ou renommer un exo ne réécrit pas
// l'historique.
//
// Sans React ni localStorage : testé par `npm run check`.
import data from '../data/coachProgram.json' with { type: 'json' }

export const COACH_EMOJI = '🏋️'
export const MAIN_BLOCK = 'main'
export const BLOCK_IDS = ['warmup', 'main', 'cooldown']
export const MODES = ['reps', 'time']

const clone = (x) => JSON.parse(JSON.stringify(x))
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

// ---------- Bibliothèque d'exercices (T20) ----------

export function defaultExercises() {
  return clone(data.exercises)
}

// Comparer deux noms sans se faire avoir par les majuscules ni les accents :
// « Étirement psoas » et « etirement psoas » sont le même exercice.
export function nameKey(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function slug(name) {
  return nameKey(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'exo'
}

export function cleanExercise(draft = {}) {
  return {
    name: String(draft.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
    mode: MODES.includes(draft.mode) ? draft.mode : 'reps',
    perSide: !!draft.perSide,
    weighted: !!draft.weighted,
    how: String(draft.how ?? '').trim().slice(0, 300),
  }
}

export function getExercise(list, id) {
  return (Array.isArray(list) ? list : []).find((e) => e?.id === id) ?? null
}

export function exerciseError(list, draft, id = null) {
  const e = cleanExercise(draft)
  if (!e.name) return 'Donne-lui un nom.'
  const key = nameKey(e.name)
  const twin = (Array.isArray(list) ? list : []).find((x) => x?.id !== id && nameKey(x?.name) === key)
  if (twin) return `« ${twin.name} » existe déjà.`
  return null
}

// Ajoute (id null) ou modifie un exercice. Renvoie toujours la liste : la même
// si le brouillon est refusé, avec l'erreur à afficher.
export function saveExercise(list, draft, id = null) {
  const before = Array.isArray(list) ? list : []
  const error = exerciseError(before, draft, id)
  if (error) return { list: before, id, error }
  const clean = cleanExercise(draft)
  if (id && getExercise(before, id)) {
    return { list: before.map((x) => (x.id === id ? { ...x, ...clean } : x)), id, error: null }
  }
  const taken = new Set(before.map((x) => x?.id))
  const base = slug(clean.name)
  let newId = base
  for (let n = 2; taken.has(newId); n++) newId = `${base}-${n}`
  return { list: [...before, { id: newId, ...clean }], id: newId, error: null }
}

export function isExerciseUsed(plan, id) {
  return (plan?.blocks ?? []).some((b) => (b.items ?? []).some((it) => it.exerciseId === id))
}

// Un exo encore dans le programme ne se supprime pas : la séance aurait un trou.
export function removeExercise(list, plan, id) {
  const before = Array.isArray(list) ? list : []
  if (isExerciseUsed(plan, id)) return before
  return before.filter((x) => x?.id !== id)
}

// ---------- Le programme (T21) ----------

function withKeys(plan) {
  let n = 0
  return {
    blocks: plan.blocks.map((b) => ({ ...b, items: b.items.map((it) => ({ key: `k${++n}`, ...it })) })),
  }
}

export function defaultPlan() {
  return withKeys(clone(data.plan))
}

const DEFAULT_BLOCK = Object.fromEntries(data.plan.blocks.map((b) => [b.id, b]))

function cleanItem(it) {
  return {
    key: String(it.key),
    exerciseId: String(it.exerciseId),
    sets: clamp(Math.round(Number(it.sets) || 1), 1, 20),
    target: clamp(Math.round(Number(it.target) || 1), 1, 7200),
    kg: it.kg == null || it.kg === '' || !(Number(it.kg) >= 0) ? null : Math.round(Number(it.kg) * 10) / 10,
    restSec: clamp(Math.round(Number(it.restSec) || 0), 0, 900),
  }
}

// Relit un programme sauvegardé. Un programme abîmé ou absent repart de celui
// du coach : mieux vaut une séance de départ qu'un écran vide.
export function cleanPlan(plan) {
  if (!plan || !Array.isArray(plan.blocks)) return defaultPlan()
  const blocks = BLOCK_IDS.map((id) => {
    const saved = plan.blocks.find((b) => b?.id === id)
    const base = DEFAULT_BLOCK[id]
    const items = Array.isArray(saved?.items) ? saved.items.filter((it) => it?.key && it?.exerciseId) : []
    return {
      id,
      title: base.title,
      restBetweenSec: clamp(Math.round(Number(saved?.restBetweenSec ?? base.restBetweenSec) || 0), 0, 900),
      // Pause avant le bloc suivant. Absente d'un programme d'avant : celle du
      // coach (2 min après l'échauffement).
      restAfterSec: clamp(Math.round(Number(saved?.restAfterSec ?? base.restAfterSec) || 0), 0, 900),
      items: items.map(cleanItem),
    }
  })
  return { blocks }
}

export function nextItemKey(plan) {
  let max = 0
  for (const b of plan?.blocks ?? []) {
    for (const it of b.items ?? []) {
      const n = Number(String(it.key).replace(/^k/, ''))
      if (Number.isFinite(n)) max = Math.max(max, n)
    }
  }
  return `k${max + 1}`
}

const mapBlock = (plan, blockId, fn) => ({
  ...plan,
  blocks: plan.blocks.map((b) => (b.id === blockId ? fn(b) : b)),
})

// Valeurs proposées quand on ajoute un exo : la séance travaille en séries,
// l'échauffement et les étirements en un seul passage.
export function addItem(plan, blockId, exercise) {
  if (!exercise) return plan
  const main = blockId === MAIN_BLOCK
  const target = exercise.mode === 'time' ? (main ? 30 : 10) : (main ? 12 : 10)
  const item = cleanItem({
    key: nextItemKey(plan),
    exerciseId: exercise.id,
    sets: main ? 3 : 1,
    target,
    kg: null,
    restSec: main ? 30 : 0,
  })
  return mapBlock(plan, blockId, (b) => ({ ...b, items: [...b.items, item] }))
}

export function updateItem(plan, blockId, key, patch) {
  return mapBlock(plan, blockId, (b) => ({
    ...b,
    items: b.items.map((it) => (it.key === key ? cleanItem({ ...it, ...patch, key: it.key }) : it)),
  }))
}

export function removeItem(plan, blockId, key) {
  return mapBlock(plan, blockId, (b) => ({ ...b, items: b.items.filter((it) => it.key !== key) }))
}

export function moveItem(plan, blockId, key, delta) {
  return mapBlock(plan, blockId, (b) => {
    const i = b.items.findIndex((it) => it.key === key)
    const j = i + delta
    if (i < 0 || j < 0 || j >= b.items.length) return b
    const items = [...b.items]
    ;[items[i], items[j]] = [items[j], items[i]]
    return { ...b, items }
  })
}

export function setBlockRest(plan, blockId, sec) {
  return mapBlock(plan, blockId, (b) => ({ ...b, restBetweenSec: clamp(Math.round(Number(sec) || 0), 0, 900) }))
}

export function setBlockRestAfter(plan, blockId, sec) {
  return mapBlock(plan, blockId, (b) => ({ ...b, restAfterSec: clamp(Math.round(Number(sec) || 0), 0, 900) }))
}

// ---------- La séance guidée (T22) ----------

// La séance à plat : une étape par série, et les pauses entre. Pause entre les
// séries d'un même exo (`restSec`), pause du bloc entre deux exos
// (`restBetweenSec`), et pause après le bloc (`restAfterSec`) s'il en reste un
// après. Un exo supprimé de la bibliothèque est sauté plutôt que de casser la
// séance.
export function buildSteps(plan, library) {
  const steps = []
  const blocks = (plan?.blocks ?? [])
    .map((b) => ({
      b,
      items: (b.items ?? [])
        .map((it) => ({ it, ex: getExercise(library, it.exerciseId) }))
        .filter((x) => x.ex),
    }))
    .filter((x) => x.items.length)
  blocks.forEach(({ b, items }, n) => {
    items.forEach(({ it, ex }, k) => {
      for (let set = 0; set < it.sets; set++) {
        steps.push({
          kind: 'work',
          blockId: b.id,
          blockTitle: b.title,
          key: it.key,
          exerciseId: ex.id,
          name: ex.name,
          mode: ex.mode,
          perSide: !!ex.perSide,
          weighted: !!ex.weighted,
          how: ex.how || '',
          set,
          sets: it.sets,
          target: it.target,
          kg: it.kg,
        })
        const lastSet = set === it.sets - 1
        const next = lastSet ? items[k + 1]?.ex : ex
        const sec = lastSet ? (items[k + 1] ? b.restBetweenSec : 0) : it.restSec
        if (sec > 0 && next) steps.push({ kind: 'rest', blockId: b.id, sec, nextName: next.name, nextId: next.id })
      }
    })
    const after = blocks[n + 1]
    if (b.restAfterSec > 0 && after) {
      steps.push({
        kind: 'rest', blockId: b.id, sec: b.restAfterSec,
        nextName: after.items[0].ex.name, nextId: after.items[0].ex.id,
      })
    }
  })
  return steps
}

// Ce qu'on garde d'une série faite. Sans les champs vides : 40 séries par
// séance, des centaines de séances, le localStorage n'est pas extensible.
export function makeSet(step, { reps = null, sec = null, kg = null } = {}) {
  return {
    blockId: step.blockId,
    exerciseId: step.exerciseId,
    name: step.name,
    set: step.set,
    target: step.target,
    ...(step.perSide && { perSide: true }),
    ...(step.mode === 'time' ? { sec: sec ?? step.target } : { reps: reps ?? step.target }),
    ...(step.weighted && kg != null && { kg }),
  }
}

// Les séries faites, groupées par exercice (et par bloc : les fentes de
// l'échauffement ne sont pas celles de la séance), dans l'ordre de la séance.
export function setGroups(sets) {
  const out = []
  for (const s of Array.isArray(sets) ? sets : []) {
    let g = out.find((x) => x.blockId === s.blockId && x.exerciseId === s.exerciseId)
    if (!g) out.push((g = { blockId: s.blockId, exerciseId: s.exerciseId, name: s.name, perSide: !!s.perSide, sets: [] }))
    g.sets.push(s)
  }
  return out
}

// Une série oubliée : la copie de la dernière de cet exo (reps ou durée, poids),
// numérotée à la suite. `values` corrige ce qui a changé.
export function extraSet(sets, blockId, exerciseId, values = {}) {
  const same = (Array.isArray(sets) ? sets : []).filter((s) => s.blockId === blockId && s.exerciseId === exerciseId)
  const last = same[same.length - 1]
  if (!last) return null
  const next = { ...last, set: Math.max(...same.map((s) => s.set ?? 0)) + 1, extra: true }
  if ('reps' in last && values.reps != null) next.reps = Math.max(0, Math.round(values.reps))
  if ('sec' in last && values.sec != null) next.sec = Math.max(0, Math.round(values.sec))
  if (values.kg !== undefined) {
    if (values.kg == null) delete next.kg
    else next.kg = values.kg
  }
  return next
}

const repsOf = (s) => (s?.reps ?? 0) * (s?.perSide ? 2 : 1)

// Le cœur de la séance, pas l'échauffement : c'est lui qu'on compare d'une fois sur l'autre.
export function mainSets(session) {
  return (session?.sets ?? []).filter((s) => s?.blockId === MAIN_BLOCK)
}

export function sessionSummary(session) {
  const main = mainSets(session)
  const kgs = main.map((s) => s.kg).filter((k) => k != null)
  return {
    exercises: new Set(main.map((s) => s.exerciseId)).size,
    sets: main.length,
    reps: main.reduce((a, s) => a + repsOf(s), 0),
    maxKg: kgs.length ? Math.max(...kgs) : null,
  }
}

// Par exercice, dans l'ordre de la séance : les reps de chaque série et les poids.
export function exerciseLines(session) {
  const out = []
  for (const s of mainSets(session)) {
    let line = out.find((l) => l.exerciseId === s.exerciseId)
    if (!line) out.push((line = { exerciseId: s.exerciseId, name: s.name, reps: [], kgs: [], perSide: !!s.perSide }))
    line.reps.push(s.reps ?? null)
    if (s.kg != null) line.kgs.push(s.kg)
  }
  return out
}

// ---------- Retrouver ses poids (T23) ----------

const half = (n) => Math.round(n * 2) / 2

// La dernière séance où cet exo a été fait avec un poids noté : poids de
// chaque série dans l'ordre (`kgs`), de la première, de la dernière, et la
// moyenne.
export function lastWeights(sessions, exerciseId) {
  const list = Array.isArray(sessions) ? sessions : []
  for (let i = list.length - 1; i >= 0; i--) {
    const kgs = (list[i]?.sets ?? [])
      .filter((s) => s?.exerciseId === exerciseId && s.kg != null)
      .map((s) => s.kg)
    if (kgs.length) {
      return {
        kgs,
        start: kgs[0],
        end: kgs[kgs.length - 1],
        avg: half(kgs.reduce((a, b) => a + b, 0) / kgs.length),
        date: list[i].date ?? null,
      }
    }
  }
  return null
}

// Le poids proposé pour une série : celui de la même série la dernière fois
// (`set`, 0 pour la première), sinon celui de la série d'avant dans la
// séance (plus de séries qu'avant), sinon celui de départ de la dernière
// fois, sinon celui du programme.
export function suggestKg({ set = null, previousKg = null, last = null, planKg = null } = {}) {
  const sameSet = set == null ? null : last?.kgs?.[set]
  return sameSet ?? previousKg ?? last?.start ?? planKg ?? null
}

// ---------- Affichage ----------

export function formatKg(kg) {
  if (kg == null) return '?'
  return `${String(kg).replace('.', ',')} kg`
}

export function formatSec(sec) {
  const s = Math.round(Number(sec) || 0)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return r ? `${m} min ${String(r).padStart(2, '0')}` : `${m} min`
}

export function formatTarget(target, mode, perSide) {
  const base = mode === 'time' ? formatSec(target) : `${target}${perSide ? '' : ' reps'}`
  return perSide ? `${base} par côté` : base
}

// « Thrusters 3 × 15 · 5 kg » : ce que la carte de l'accueil montre de la séance.
export function itemLabel(item, exercise) {
  if (!exercise) return null
  const t = exercise.mode === 'time' ? formatSec(item.target) : String(item.target)
  const vol = item.sets > 1 ? `${item.sets} × ${t}` : t
  const side = exercise.perSide ? ' par côté' : ''
  const kg = exercise.weighted && item.kg != null ? ` · ${formatKg(item.kg)}` : ''
  return `${exercise.name} ${vol}${side}${kg}`
}

// ---------- Échauffement et étirements en liste (T29) ----------

// Ces blocs-là ne se font pas exo par exo avec un bouton chacun : on voit la
// liste, on touche un exo pour le voir, et un bouton finit tout le bloc.
export const LIST_BLOCKS = ['warmup', 'cooldown']
const isList = (blockId) => LIST_BLOCKS.includes(blockId)

// La séance de `buildSteps`, avec chaque bloc-liste ramassé en une étape
// `list`. Ses séries (`work`) restent toutes là : finir le bloc les enregistre
// comme prévues. Une pause à l'intérieur d'un bloc-liste n'a plus de sens et
// saute ; celle d'après le bloc reste, et une pause qui mène à un bloc-liste
// annonce le bloc, pas son premier exo.
export function groupListSteps(steps) {
  const out = []
  steps.forEach((s, n) => {
    if (s.kind === 'work' && isList(s.blockId)) {
      const prev = out[out.length - 1]
      let list = prev?.kind === 'list' && prev.blockId === s.blockId ? prev : null
      if (!list) out.push((list = { kind: 'list', blockId: s.blockId, blockTitle: s.blockTitle, items: [], work: [] }))
      list.work.push(s)
      const same = list.items.find((it) => it.key === s.key)
      if (same) same.sets = Math.max(same.sets, s.set + 1)
      else list.items.push({ ...s, sets: s.set + 1 })
      return
    }
    if (s.kind === 'rest') {
      const next = steps[n + 1]
      if (isList(s.blockId) && next?.blockId === s.blockId) return
      if (next && isList(next.blockId)) {
        out.push({ ...s, nextName: next.blockTitle, nextId: null })
        return
      }
    }
    out.push(s)
  })
  return out
}

// Combien de séries une étape représente (pour la barre et le « 12/37 »).
export const stepWork = (s) => (s.kind === 'work' ? 1 : s.kind === 'list' ? s.work.length : 0)

// Le texte du bouton qui finit un bloc-liste.
export function finishListLabel(blockId) {
  if (blockId === 'warmup') return 'Finir l’échauffement ✓'
  if (blockId === 'cooldown') return 'Finir les étirements ✓'
  return 'C’est fait ✓'
}

// ---------- Reprendre une séance coupée (T30) ----------

// Ce qu'on garde d'une séance en cours pour la retrouver si l'app se ferme
// (téléphone verrouillé trop longtemps, appli tuée). Au-delà de 12 h, c'est
// une autre journée : on ne propose plus de la reprendre.
export const RUN_MAX_AGE_MS = 12 * 3600 * 1000

export function makeRun({ id = null, steps, i, sets, now = Date.now() }) {
  return { v: 1, ...(id && { id }), savedAt: now, steps, i, sets }
}

// ---------- Enregistrer au fil de la séance (T34) ----------

// L'identifiant d'une séance, pour la réécrire dans l'historique à chaque série.
export function newRunId(now = Date.now()) {
  return `coach-${now}-${Math.random().toString(36).slice(2, 8)}`
}

// La séance s'écrit dans l'historique dès sa première série, puis se réécrit
// à chaque série, repérée par `id` : fermer l'app sans « Terminer » ne la perd
// plus. Elle garde la date de sa première écriture. Sans `id` (ancienne
// séance), elle s'ajoute.
export function upsertSession(sessions, session) {
  const list = Array.isArray(sessions) ? sessions : []
  const at = session?.id ? list.findIndex((s) => s?.id === session.id) : -1
  if (at < 0) return [...list, session]
  const next = list.slice()
  next[at] = { ...session, date: list[at]?.date ?? session.date }
  return next
}

// L'index de la dernière étape du cœur de la séance (-1 s'il est vide) : une
// fois passé, la séance compte comme faite même si on saute les étirements.
export function lastMainStep(steps) {
  const list = Array.isArray(steps) ? steps : []
  for (let k = list.length - 1; k >= 0; k--) {
    if (list[k]?.blockId === MAIN_BLOCK && list[k].kind !== 'rest') return k
  }
  return -1
}

// La séance gardée, ou null si elle est absente, abîmée ou trop vieille.
export function readRun(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null
  if (!Array.isArray(raw.steps) || !raw.steps.length || !Array.isArray(raw.sets)) return null
  if (!Number.isInteger(raw.i) || raw.i < 0 || raw.i >= raw.steps.length) return null
  if (!(now - raw.savedAt < RUN_MAX_AGE_MS)) return null
  return raw
}
