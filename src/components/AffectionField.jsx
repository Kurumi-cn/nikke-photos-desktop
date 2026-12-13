import { useState } from 'react'
import NumField from './NumField.jsx'

export default function AffectionField({ character, value, onChange, onValidityChange }) {
  const [revision, setRevision] = useState(0)
  const allow40 = !character || character.corporation === 'PILGRIM' || character.overSpec
  return (
    <>
      <NumField key={revision} label="好感度" rangeKey="affection" value={value}
        onChange={onChange} onValidityChange={onValidityChange} />
      <div className="form-row">
        <span className="form-label">好感预设</span>
        <div className="affection-presets" role="group" aria-label="好感预设">
          {(allow40 ? [40, 30, 20, 10] : [30, 20, 10]).map(level => (
            <button type="button" className="btn btn-sm" key={level} aria-label={`好感${level}`}
              onClick={() => { onChange(level); setRevision(n => n + 1) }}>{level}</button>
          ))}
        </div>
      </div>
    </>
  )
}
