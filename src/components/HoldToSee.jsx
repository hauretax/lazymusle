import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { framesFor, FRAME_MS } from '../lib/exerciseImages'

// Maintenir pour voir l'exo (T28) : tant que le doigt reste sur le bouton, la
// photo s'affiche en grand et ses images s'enchaînent comme un GIF. On relâche,
// elle disparaît : rien à fermer en pleine série. Pas d'image, pas de bouton.
export default function HoldToSee({ id, name, label = 'Maintiens pour voir l’exo' }) {
  const frames = framesFor(id)
  const [open, setOpen] = useState(false)
  const [k, setK] = useState(0)
  const key = frames.join('|')

  // Chargées d'avance : au premier appui, la photo est déjà là, même sans réseau
  // une fois passée par le cache.
  useEffect(() => {
    for (const src of frames) {
      const img = new Image()
      img.src = src
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    if (!open || frames.length < 2) return
    const t = setInterval(() => setK((n) => (n + 1) % frames.length), FRAME_MS)
    return () => clearInterval(t)
  }, [open, frames.length])

  if (frames.length === 0) return null

  const show = () => {
    setK(0)
    setOpen(true)
  }
  const hide = () => setOpen(false)

  return (
    <>
      <button
        type="button"
        className={'holdsee' + (open ? ' holdsee--on' : '')}
        onPointerDown={(e) => {
          // Le doigt peut glisser un peu, ou passer sous la photo : le bouton
          // garde la main jusqu'au relâché.
          e.currentTarget.setPointerCapture?.(e.pointerId)
          show()
        }}
        onPointerUp={hide}
        onPointerCancel={hide}
        onLostPointerCapture={hide}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            if (!open) show()
          }
        }}
        onKeyUp={hide}
        onBlur={hide}
        aria-label={`${label} : ${name}`}
      >
        <span aria-hidden="true">👁</span> {label}
      </button>
      {open && createPortal(
        <div className="holdsee__view" role="img" aria-label={name}>
          <p className="holdsee__name">{name}</p>
          <div className="holdsee__frames">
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
          <p className="holdsee__hint">Relâche pour revenir</p>
        </div>,
        document.body,
      )}
    </>
  )
}
