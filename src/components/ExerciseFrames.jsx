import { useEffect, useState } from 'react'
import { framesFor, FRAME_MS } from '../lib/exerciseImages'

// Les photos d'un exo jouées en boucle comme un GIF, dans la page (T29).
// Rien si l'exo n'a pas d'image.
export default function ExerciseFrames({ id, name }) {
  const frames = framesFor(id)
  const [k, setK] = useState(0)

  useEffect(() => {
    if (frames.length < 2) return
    const t = setInterval(() => setK((n) => (n + 1) % frames.length), FRAME_MS)
    return () => clearInterval(t)
  }, [frames.length])

  if (frames.length === 0) return null
  return (
    <div className="holdsee__frames exframes" role="img" aria-label={name}>
      {frames.map((src, n) => (
        <img
          key={src + n}
          src={src}
          alt=""
          draggable="false"
          className={'holdsee__img' + (n === k ? ' holdsee__img--on' : '')}
        />
      ))}
    </div>
  )
}
