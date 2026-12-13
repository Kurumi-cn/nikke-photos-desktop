import { useState } from 'react'
import { SCHEME_FIELD_ROWS } from '../lib/schemes.js'
import NumField from './NumField.jsx'

const skillRows = SCHEME_FIELD_ROWS.filter(row => row.path[0] === 'skills')

export default function SkillFields({ skills, onChange, onValidityChange }) {
  const [revision, setRevision] = useState(0)

  function setAll(level) {
    onChange({ skill1: level, skill2: level, burst: level })
    // 即使预设与上次合法值相同，也要替换输入框中尚未提交的越界文本。
    setRevision(n => n + 1)
  }

  return (
    <>
      <div className="form-row">
        <span className="form-label">全部技能</span>
        <div className="skill-presets" role="group" aria-label="全部技能等级">
          {[10, 7, 4, 1].map(level => (
            <button type="button" className="btn btn-sm" key={level}
              aria-label={`全部技能设为 ${level} 级`} onClick={() => setAll(level)}>
              {level}
            </button>
          ))}
        </div>
      </div>
      {skillRows.map(({ path: [, key], label }) => (
        <NumField key={key + revision} label={label} rangeKey="skill" value={skills?.[key]}
          onChange={value => onChange({ [key]: value })}
          onValidityChange={valid => onValidityChange(key, valid)} />
      ))}
    </>
  )
}
