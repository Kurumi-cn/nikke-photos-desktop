import { Link } from 'react-router-dom'
import { CHARACTERS, displayName } from '../lib/roster.js'
import { SLOT_LABELS } from '../lib/cardModel.js'
import { hasTrainingRecord, isFullyRecorded, validRoll } from '../lib/statsModel.js'

export default function IncompleteEquipmentNotice({ records }) {
  const incomplete = CHARACTERS.filter(character => hasTrainingRecord(records[character.nameCode]) && !isFullyRecorded(records[character.nameCode]))
  return <div className="stats-paused">
    <p>每件装备至少需要一条已选档位且数值有效的词条。强化等级可留空。</p>
    {incomplete.length ? <details>
      <summary>{incomplete.length} 名已录入角色待补齐装备</summary>
      <ul>{incomplete.map(character => {
        const equipment = records[character.nameCode].equipments || []
        const missing = SLOT_LABELS.filter((_, index) => !Array.isArray(equipment[index]) || !equipment[index].some(validRoll))
        return <li key={character.nameCode}>
          <span>{displayName(character)} · 缺少{missing.join('、')}</span>
          <Link state={{ from: 'stats' }} to={`/data?code=${character.nameCode}`}>补齐装备</Link>
        </li>
      })}</ul>
    </details> : <Link to="/data">前往数据录入</Link>}
  </div>
}
