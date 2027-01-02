import { useEffect, useMemo, useRef, useState } from 'react'
import { assetUrl, BUILTIN_CHARACTERS } from '../lib/roster.js'
import { stopRecruitSounds } from '../lib/recruitmentAudio.js'
import '../styles/recruitment-opening.css'

const rareById = new Map(BUILTIN_CHARACTERS.map(character => [character.resourceId, character.original_rare]))
const sprite = name => assetUrl('recruitment/gate/' + name + '.webp')
const lightCue = { R: 'gacha_light_green', SR: 'gacha_light_blue', SSR: 'gacha_light_red' }
const closeMs = 200
const frameMs = 1000 / 60

// Audio track starts from page_gacha_intro_After and page_gacha_intro_AfterSSR, in milliseconds.
const doorCueTimes = { normal: [0, 1667, 2667, 4133], ssr: [0, 1550, 2733, 4963] }

export default function RecruitmentOpening({ batch, onComplete, onSkip, onCue, onRevealMusic }) {
  const [phase, setPhase] = useState('intro')
  const [revealed, setRevealed] = useState(0)
  const [pull, setPull] = useState(0)
  const track = useRef(null)
  const drag = useRef(null)
  const grades = useMemo(() => batch.results.map(id => rareById.get(id)), [batch])
  const highest = grades.includes('SSR') ? 'SSR' : grades.includes('SR') ? 'SR' : 'R'
  const branch = highest === 'SSR' ? 'ssr' : 'normal'

  useEffect(() => {
    if (phase === 'ready') {
      const stop = onCue('gacha_ambient')
      window.addEventListener('blur', cancelDrag)
      return () => {
        window.removeEventListener('blur', cancelDrag)
        stop?.()
      }
    }
    const timers = []
    const at = (ms, fn) => timers.push(setTimeout(fn, ms))
    if (phase === 'intro') {
      at(0, () => onCue('gacha_intro'))
      at(421 * frameMs, () => setPhase('ready'))
    }
    if (phase === 'closing') at(closeMs, () => setPhase('release'))
    if (phase === 'release') {
      onCue(lightCue[highest])
      onCue(highest === 'SSR' ? 'gacha_light_red_contact' : 'gacha_light_blue_contact')
      // Both door timelines mark PlayOpenBgm at 278 and the next scene at 350.
      at(278 * frameMs, onRevealMusic)
      doorCueTimes[branch].forEach((ms, i) => at(ms, () => onCue('gacha_open_' + (i + 1) + '_' + branch)))
      at(5199, () => onCue('gacha_open_finish'))
      at(350 * frameMs, () => setPhase('lineup'))
    }
    if (phase === 'lineup') {
      onRevealMusic()
      grades.forEach((grade, index) => at(233 + index * 100, () => {
        setRevealed(index + 1)
        if (grade !== 'R') onCue('gacha_icon_' + grade.toLowerCase())
      }))
      at(717 + grades.length * 100, onComplete)
    }
    return () => timers.forEach(clearTimeout)
  }, [phase, branch, grades, highest, onComplete, onCue, onRevealMusic])

  function unlock(tapped = false) {
    drag.current = null
    setPull(1)
    setPhase(tapped ? 'closing' : 'release')
  }

  function startDrag(event, direction) {
    if (drag.current || !event.isPrimary || event.button !== 0) return
    event.preventDefault()
    // 两端各走初始间距的一半。轨道本身不随锁扣移动。
    const distance = track.current.getBoundingClientRect().height / 2
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, distance, direction }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function updateDrag(event) {
    const current = drag.current
    if (current?.id !== event.pointerId) return
    const dy = event.clientY - current.y
    if (Math.hypot(event.clientX - current.x, dy) >= 5) current.moved = true
    const progress = Math.max(0, dy * current.direction / current.distance)
    if (progress >= 1) unlock()
    else if (event.type === 'pointerup') {
      if (current.moved) cancelDrag()
      else unlock(true)
    } else setPull(progress)
  }

  function cancelDrag(event) {
    if (!drag.current || (event?.pointerId != null && event.pointerId !== drag.current.id)) return
    drag.current = null
    setPull(0)
  }

  function advance() {
    stopRecruitSounds()
    if (phase === 'intro') setPhase('ready')
    else if (phase === 'release') setPhase('lineup')
    else onComplete()
  }

  const lightClass = phase === 'release' || phase === 'lineup' ? ' rq-light-' + highest : ''
  return <div className={'recruit-opening rq-gate rq-' + phase + lightClass}
    data-resting={phase === 'ready' && pull === 0}
    style={{ '--pull': pull, '--close-time': closeMs + 'ms', '--frame': frameMs + 'ms' }}
    onDragStart={event => event.preventDefault()} aria-label="招募闸门">
    {phase !== 'lineup' && <div className="rq-stage" aria-hidden="true" style={{ backgroundImage: 'url(' + sprite('wall') + ')' }}>
      <div className="rq-core">
        <div className="rq-shaft" />
        <img className="rq-inner rq-inner-left" src={sprite('inner-left')} alt="" />
        <img className="rq-inner rq-inner-right" src={sprite('inner-right')} alt="" />
      </div>
      {phase === 'release' && <div className="rq-shutters">
        {['bottom', 'top'].map(side => <div key={side} className={'rq-shutter rq-shutter-' + side}>
          <img src={assetUrl('recruitment/shutter-' + side + '.webp')} alt="" />
          <img className="rq-valve" src={assetUrl('recruitment/shutter-valve.webp')} alt="" />
        </div>)}
        <div className="rq-vent" />
      </div>}
      <div className="rq-rotor">
        <div className="rq-leaves">
          <img className="rq-leaf rq-left" src={sprite('left')} alt="" />
          <img className="rq-leaf rq-right" src={sprite('right')} alt="" />
        </div>
        <div ref={track} className="rq-laser" />
        <div className="rq-socket rq-lower"><img src={sprite('socket')} alt="" /></div>
        <div className="rq-wheel rq-upper"><img src={sprite('wheel')} alt="" /><i /></div>
        {phase === 'release' && <div className="rq-contact-flare"><i /></div>}
      </div>
      <div className="rq-flash" />
    </div>}
    {phase === 'intro' && <div className="rq-lift" aria-hidden="true">
      <div className="rq-lift-display"><img className="rq-arrow" src={sprite('arrow')} alt="" />
        <img className="rq-ascending" src={sprite('ascending')} alt="" />
        <img className="rq-recruitment" src={sprite('recruitment')} alt="" />
        <div className="rq-loading">{grades.map((_, i) => <i key={i} style={{ '--slot': i }} />)}</div>
      </div>
    </div>}
    {phase === 'lineup' && <div className="rq-units" aria-hidden="true">
      {grades.map((grade, index) => <i key={index} data-grade={index < revealed ? grade : undefined} />)}
    </div>}
    {phase !== 'ready' && phase !== 'closing' && <button key={phase} type="button" className="rq-advance" data-ui-sound="silent"
      aria-label={phase === 'intro' ? '快进到拉锁' : phase === 'release' ? '快进到品质指示灯' : '快进到角色揭晓'} onClick={advance} />}
    {phase === 'ready' && <>
      {[1, -1].map(direction => <button key={direction} type="button" data-ui-sound="silent"
        className={'recruit-gate-trigger ' + (direction === 1 ? 'rq-upper' : 'rq-lower')}
        aria-label={direction === 1 ? '下拉上锁扣或点击开启' : '上推下锁扣或点击开启'}
        onPointerDown={event => startDrag(event, direction)} onPointerMove={updateDrag} onPointerUp={updateDrag}
        onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
        onClick={event => { if (event.detail === 0 && !drag.current) unlock(true) }} />)}
      <p className="rq-hint">向中间拖动任一锁扣，或点击开启</p>
    </>}
    <button type="button" className="rq-skip" onClick={onSkip}>跳过演出 ›</button>
  </div>
}

