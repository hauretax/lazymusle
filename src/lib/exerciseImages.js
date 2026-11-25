// Les photos d'un exo (T28), jouées en boucle comme un GIF. Sans React : le
// check vérifie que chaque image listée existe bien dans public/.
import data from '../data/exerciseImages.json' with { type: 'json' }

export const FRAME_MS = data.frameMs ?? 900

export const imageIds = () => Object.keys(data.images)

// Les chemins servis par l'app, [] si l'exo n'a pas d'image (exo créé dans
// l'app, ou rien de juste dans la banque).
export function framesFor(id) {
  const frames = id ? data.images[id] : null
  return Array.isArray(frames) ? frames.map((f) => `/exercises/${f}.jpg`) : []
}
