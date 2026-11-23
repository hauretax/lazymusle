import { useApp } from '../store'
import { LEAD_CHOICES, previewSound } from '../lib/feedback'

// Les réglages (TICKETS.md T14).
//
// La météo d'abord, et il est important : c'est lui qui décide si l'app a
// le droit de sortir sur le réseau. Reps a fonctionné entièrement hors-ligne
// jusqu'à ce que la météo arrive ; l'utilisateur doit pouvoir revenir à ça.
// Puis les bips des chronos.

export default function Settings({ onBack }) {
  const { state, setSetting } = useApp()
  const autoWeather = state.settings?.autoWeather !== false
  const beeps = state.settings?.beeps !== false
  const lead = state.settings?.beepLeadSec ?? 5

  return (
    <div className="screen">
      <header className="topbar">
        <button className="iconbtn" onClick={onBack} aria-label="Retour">←</button>
        <span className="topbar__title">Réglages</span>
        <span />
      </header>

      <div className="setting">
        <button
          type="button"
          className="setting__row"
          role="switch"
          aria-checked={autoWeather}
          onClick={() => setSetting('autoWeather', !autoWeather)}
        >
          <span className="setting__text">
            <b>Météo automatique</b>
            <span>
              Quand tu notes une activité avec un lieu et une heure, l’app va chercher la
              température et l’hygrométrie qu’il faisait.
            </span>
          </span>
          <span className={`toggle${autoWeather ? ' toggle--on' : ''}`} aria-hidden="true">
            <i />
          </span>
        </button>
      </div>

      <p className="progress__sub">
        {autoWeather ? (
          <>
            C’est le <b>seul</b> moment où Reps sort sur internet : tes coordonnées partent chez
            <a href="https://open-meteo.com" target="_blank" rel="noreferrer"> Open-Meteo</a> pour la
            météo, et chez
            <a href="https://www.bigdatacloud.com" target="_blank" rel="noreferrer"> BigDataCloud</a>
            {' '}pour traduire ta position en nom de lieu. Aucun compte, aucune clé, rien d’autre ne
            sort jamais de ton téléphone.
          </>
        ) : (
          <>
            Reps est <b>entièrement hors-ligne</b>. Tu peux toujours saisir la température et
            l’hygrométrie à la main sur chaque activité.
          </>
        )}
      </p>

      <p className="progress__sub">
        La position, elle, ne part <b>jamais</b> toute seule : il faut taper « 📍 Ma position ».
      </p>

      <h3 className="progress__h">Bips des chronos</h3>
      <div className="setting">
        <button
          type="button"
          className="setting__row"
          role="switch"
          aria-checked={beeps}
          onClick={() => setSetting('beeps', !beeps)}
        >
          <span className="setting__text">
            <b>Bips</b>
            <span>
              Un son différent à la fin d’une pause et à la fin d’un exercice chronométré. Le
              téléphone ne dit pas à l’app si un casque est branché : coupe les bips quand tu
              n’en as pas (aussi faisable d’un geste sous chaque chrono). La vibration reste.
            </span>
          </span>
          <span className={`toggle${beeps ? ' toggle--on' : ''}`} aria-hidden="true">
            <i />
          </span>
        </button>
      </div>

      <div className="field">
        <span className="field__label">Prévenir avant la fin</span>
        <div className="chips">
          {LEAD_CHOICES.map((n) => (
            <button
              key={n}
              type="button"
              className={'chip' + (lead === n ? ' chip--on' : '')}
              onClick={() => setSetting('beepLeadSec', n)}
            >
              {n === 0 ? 'Non' : `${n} s`}
            </button>
          ))}
        </div>
        <span className="coachplan__hint">
          {lead === 0
            ? 'Seulement le son de fin.'
            : `Un tic par seconde pendant les ${lead} dernières secondes, puis le son de fin.`}
        </span>
      </div>

      <div className="field">
        <span className="field__label">Écouter</span>
        <div className="chips">
          <button type="button" className="chip" onClick={() => previewSound('rest')}>▶ Fin de pause</button>
          <button type="button" className="chip" onClick={() => previewSound('work')}>▶ Fin d’exercice</button>
          <button type="button" className="chip" onClick={() => previewSound('tick')}>▶ Tic</button>
        </div>
      </div>
    </div>
  )
}
