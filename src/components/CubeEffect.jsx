import { findCube } from '../lib/cubes.js'
import { assetUrl } from '../lib/roster.js'

// 对应固定伤害核心 base_stat_tables/cube.json 的首条技能，按 resource_id 索引。
const effectsAt15 = {
  10001: '命中率提升 5.09%',
  10002: '蓄力伤害提升 5.09%',
  10003: '换弹速度提升 29.69%',
  10004: '每射击 10 发，补充 3 发弹药',
  10005: '蓄力速度提升 2.12%',
  10006: '最大装弹数提升 29.69%',
  10007: '部件伤害提升 31.9%',
  10008: '穿透伤害提升 14.14%',
  10009: '体力降至 20% 以下（含）时，最大体力提升 12.14%，持续 20 秒',
  10010: '无视防御力伤害提升 14.14%',
  10012: '掩体最大体力增加，增加量为自身最大体力的 14.54%',
  10013: '分配伤害提升 17.69%',
  10015: '全爆裂时间开始时，仅最大体力提升 8.02%，最多叠加 3 层',
  11001: '爆裂槽充能速度提升 4.66%',
  12001: '防御力提升 48.45%',
  12002: '受到的伤害降低 9.69%',
  13001: '最大体力提升 9.69%',
  13002: '给予的体力恢复量提升 16.16%',
}

export default function CubeEffect({ resourceId, compact }) {
  const cube = findCube(resourceId)
  if (!cube) return null
  const effect = <span>{effectsAt15[cube.resourceId]}<small>（Lv15）</small></span>
  if (compact) return <div className="cube-effect-inline">{effect}</div>
  return (
    <div className="cube-effect">
      <img src={assetUrl(cube.icon)} alt="" />
      <div><strong>{cube.nameCn}</strong>{effect}</div>
    </div>
  )
}
