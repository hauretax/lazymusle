// Forme de l'état sauvegardé et montée de version. Sans React ni localStorage :
// c'est de la donnée utilisateur réelle (une progression), donc c'est testable
// et testé (`npm run check`).
import { PUSHUPS_GOAL } from '../data/goals.js'
import { defaultExercises, defaultPlan, cleanPlan } from './coach.js'

export const STATE_VERSION = 10

// v9 -> v10 (T31) : exos qui n'étaient pas dans la liste de départ (la vidéo
// suivie par Hugo). Retirés de l'échauffement et des étirements de fin ; ils
// restent dans la bibliothèque, on peut les remettre à la main.
const NOT_IN_WARMUP_V10 = ['rotation-buste', 'rotation-genoux', 'torsion-buste', 'etirement-adducteurs']

// Réglages par défaut (TICKETS.md T14). `autoWeather` commande le SEUL endroit
// d'où l'app sort sur le réseau — il faut pouvoir le fermer.
export const DEFAULT_SETTINGS = {
  autoWeather: true,
  // Bips des chronos. Coupables à la main : une page web ne sait pas si un
  // casque est branché. `beepLeadSec` = tics pendant les N dernières secondes.
  beeps: true,
  beepLeadSec: 5,
}

// État commun à tout programme. Chaque exo garde le sien sous `programs`,
// pour que l'ajout d'un module ne touche pas aux autres (voir TICKETS.md T2).
export function freshProgram() {
  return {
    levelIndex: null, // null tant que le test initial n'est pas fait
    lastSessionDate: null,
    nextDate: null, // date conseillée de la prochaine séance (ISO)
    maxHistory: [], // [{ date, reps, kind: 'initial' | 'test', level }]
    sessions: [],
    finished: false,
  }
}

export function freshPushups() {
  return {
    ...freshProgram(),
    dayIndex: 0, // jour courant dans le niveau (= workouts.length -> jour de test)
  }
}

export function freshHandstand() {
  return {
    ...freshProgram(),
    maxHold: null, // niveau « Le mur » : tenue max en secondes, elle dérive la séance
    axes: null, // niveau « L'équilibre » : { entry, balance } — pas un temps, une position
  }
}

export function freshLsit() {
  return {
    ...freshProgram(),
    axes: null, // { support, shape } — pas un temps, une position
    bests: {}, // meilleure tenue relevée EN SÉANCE, par combinaison support/forme
  }
}

export function freshRun() {
  return {
    ...freshProgram(),
    index: 0, // séance courante dans les 27 du plan Couch-to-5K
  }
}

// Press (TICKETS.md T17) : comme le L-sit, une position sur deux axes. `ready`
// garde les étapes dont le critère de passage a été atteint en séance.
export function freshPress() {
  return {
    ...freshProgram(),
    axes: null, // { press, compression }
    ready: {}, // stepId -> true quand le critère de passage a été atteint
  }
}

// Saut (TICKETS.md T18) : Air Alert II, séquentiel comme la course.
export function freshJump() {
  return {
    ...freshProgram(),
    index: 0, // séance courante dans les 36 du plan
    weightKg: null, // renseigné au test ; au-delà de 100 kg, l'app propose un volume réduit
    reduced: false,
    // maxHistory : [{ date, cm, standReach, jumpReach, atIndex }] — les tests de détente
  }
}

// Programme du coach (TICKETS.md Phase 5) : pas de curseur ni de niveau. Le
// programme lui-même est dans l'état, parce que le coach le change.
export function freshCoach() {
  return {
    ...freshProgram(),
    plan: defaultPlan(),
    // sessions : [{ date, abandoned?, sets: [{ blockId, exerciseId, name, set, target, reps|sec, kg?, perSide? }] }]
  }
}

export function freshState() {
  return {
    version: STATE_VERSION,
    createdAt: new Date().toISOString(),
    goals: [], // objectifs choisis à l'onboarding ; vide = onboarding à faire
    // Activités notées à la main (TICKETS.md T10). Hors `programs` exprès : ce
    // n'est pas un programme, il n'y a ni plan, ni curseur, ni niveau à finir.
    activities: [],
    // Les FICHES des photos seulement (id, jour, taille) — l'image est dans
    // IndexedDB. Une fiche pèse ~100 octets, l'image des centaines de ko : les
    // mettre ici ferait sauter le quota du localStorage (TICKETS.md T12).
    photos: [],
    settings: { ...DEFAULT_SETTINGS },
    // Bibliothèque d'exercices (T20), partagée : hors `programs`, un exo peut
    // servir ailleurs plus tard.
    exercises: defaultExercises(),
    programs: {
      pushups: freshPushups(),
      handstand: freshHandstand(),
      core: freshLsit(),
      running: freshRun(),
      press: freshPress(),
      jump: freshJump(),
      coach: freshCoach(),
    },
  }
}

// Champs que les versions <= 3 rangeaient à plat sur le state.
const V3_PUSHUP_FIELDS = [
  'levelIndex', 'dayIndex', 'lastSessionDate', 'nextDate', 'maxHistory', 'sessions', 'finished',
]

export function migrate(saved) {
  const s = { ...saved }

  // v2 -> v3 : arrivée des objectifs. Quelqu'un déjà lancé sur les pompes les garde
  // et ne repasse pas par l'onboarding.
  if (!s.goals?.length) s.goals = s.levelIndex != null ? [PUSHUPS_GOAL] : []

  // v3 -> v4 : l'état des pompes descend sous `programs`, pour faire de la place aux
  // autres exos. `goal` et `restSec` disparaissent : plus personne ne les lisait.
  if (!s.programs) {
    const pushups = freshPushups()
    for (const k of V3_PUSHUP_FIELDS) {
      if (s[k] !== undefined) pushups[k] = s[k]
    }
    s.programs = { pushups }
  }
  for (const k of [...V3_PUSHUP_FIELDS, 'goal', 'restSec']) delete s[k]

  // v8 -> v9 : les fentes marchées se font aussi avec des poids. Seul l'exo du
  // coach change ; un exo créé à la main garde ce qu'on lui a dit.
  if ((s.version ?? 0) < 9 && Array.isArray(s.exercises)) {
    s.exercises = s.exercises.map((e) => (e?.id === 'fentes-marchees' ? { ...e, weighted: true } : e))
  }

  // v9 -> v10 : l'échauffement et les étirements de fin perdent les exos en trop.
  // Seulement ces deux blocs : la séance n'est pas touchée.
  const blocks = s.programs?.coach?.plan?.blocks
  if ((s.version ?? 0) < 10 && Array.isArray(blocks)) {
    const plan = s.programs.coach.plan
    s.programs = {
      ...s.programs,
      coach: {
        ...s.programs.coach,
        plan: {
          ...plan,
          blocks: blocks.map((b) =>
            (b?.id === 'warmup' || b?.id === 'cooldown') && Array.isArray(b.items)
              ? { ...b, items: b.items.filter((it) => !NOT_IN_WARMUP_V10.includes(it?.exerciseId)) }
              : b,
          ),
        },
      },
    }
  }

  return s
}

// Complète un état migré avec les champs qu'il ne connaît pas encore.
export function withDefaults(s) {
  const base = freshState()
  return {
    ...base,
    ...s,
    version: STATE_VERSION,
    // v4 -> v5 : les activités libres. Purement additif — un état d'avant n'a
    // simplement rien noté. Le garde-fou est là pour un fichier abîmé, pas pour
    // une vraie migration (voir aussi l'import de sauvegarde, T13).
    activities: Array.isArray(s?.activities) ? s.activities : [],
    // v5 -> v6 : les photos. Additif aussi — un état d'avant n'en a simplement pas.
    photos: Array.isArray(s?.photos) ? s.photos : [],
    // v6 -> v7 : les réglages. Additif : un état d'avant n'en a pas, il hérite
    // donc des valeurs par défaut. Un réglage ajouté plus tard arrivera pareil,
    // sans écraser ceux que l'utilisateur a déjà changés.
    settings: {
      ...DEFAULT_SETTINGS,
      ...(s?.settings && typeof s.settings === 'object' && !Array.isArray(s.settings) ? s.settings : {}),
    },
    // v7 -> v8 : la bibliothèque d'exercices. Additif : un état d'avant part
    // de celle du coach. Une liste vidée exprès reste vide.
    exercises: Array.isArray(s?.exercises) ? s.exercises : defaultExercises(),
    programs: {
      ...base.programs,
      ...s.programs,
      pushups: { ...freshPushups(), ...s.programs?.pushups },
      handstand: { ...freshHandstand(), ...s.programs?.handstand },
      core: { ...freshLsit(), ...s.programs?.core },
      running: { ...freshRun(), ...s.programs?.running },
      // Press et saut : additifs, un état d'avant n'en a simplement pas.
      press: { ...freshPress(), ...s.programs?.press },
      jump: { ...freshJump(), ...s.programs?.jump },
      // Coach : additif aussi. Le programme est relu (bornes, blocs connus).
      coach: {
        ...freshCoach(),
        ...s.programs?.coach,
        plan: cleanPlan(s.programs?.coach?.plan),
        sessions: Array.isArray(s.programs?.coach?.sessions) ? s.programs.coach.sessions : [],
      },
    },
  }
}

export function hydrate(saved) {
  return withDefaults(migrate(saved))
}
