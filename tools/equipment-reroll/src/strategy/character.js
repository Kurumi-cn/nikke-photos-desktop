// SPDX-License-Identifier: GPL-3.0-or-later
// Boundary for the pinned MIT character solver; no probability/solver changes.
import { solveFour, solveOptions } from '../zbx/solver.js'
import { prepareSettings, STRATEGIES, encodeZbx, describeZbxAction } from './engine.js'

export const CHARACTER_NOTE = '多目标采用动态分配近似，比较不同分配和洗练顺序，不保证全局最优。初始分配会随洗后结果改变，各件独立期望不能相加。'

export function prepareCharacter(input) {
  if (input.scope !== 'character' || !Object.values(STRATEGIES).includes(input.strategy)) throw new Error('四装备动态规划需要有效的资源策略')
  const stoneOnly = input.strategy === STRATEGIES.STONE
  if (!Array.isArray(input.equipments) || input.equipments.length !== 4) throw new Error('必须提供四件装备')
  if (!Array.isArray(input.characterTargets) || input.characterTargets.length < 1 || input.characterTargets.length > 6) throw new Error('zbx 四装备支持 1～6 个全部达成目标；不支持候选选 3、合并目标或 Workshop 全局条件')
  const targets = structuredClone(input.characterTargets)
  if (new Set(targets.map(t => t.stat)).size !== targets.length) throw new Error('角色目标词条不能重复')
  for (const t of targets) if (!Number.isInteger(t.totalTier) || t.totalTier < 1 || t.totalTier > 60) throw new Error('角色目标总档位必须为 1～60 的整数')
  // Validate each independent target; a character can distribute six goals over
  // four gears, but no single gear may carry more than three. Do not feed the
  // character's complete goal list to the single-gear feasibility validator.
  const targetSettings = targets.map(t => prepareSettings({...input, scope:'single',strategy:STRATEGIES.KEYS,p:stoneOnly ? 1 : input.p, targetInput:[{stat:t.stat,tier:1,flagged:true}]}))
  const settings = targetSettings[0]
  const current = input.equipments.map(e => {
    if (e.skipped) throw new Error('zbx 角色求解不支持“不跑”约束，请取消勾选或使用 Workshop')
    return encodeZbx(e.initialInput, settings).current
  }).join('/')
  const target = targets.map((t,i) => encodeZbx(input.equipments[0].initialInput, {...targetSettings[i],targets:[{stat:t.stat,tier:t.totalTier}]}).target).join(',')
  return {settings:{...settings,strategy:input.strategy,scope:'character',characterTargets:targets},current,target}
}

export function solveResourceCharacter(input, onProgress = () => {}, dependencies = {}) {
  const {settings,current,target} = prepareCharacter(input)
  onProgress({text:'正在计算四件装备的最佳下一步…'})
  const raw = solveFour(current,target,solveOptions(settings.p),progress =>
    onProgress({...progress,text:progress.gear ? '动态分配 · 装备 '+progress.gear+'/4' : '正在比较候选分配…'}), dependencies)
  const completed = raw.action === 'd0'
  const progress = settings.characterTargets.map(t=>({
    ...t, currentTier:input.equipments.reduce((sum,e)=>sum+(e.initialInput.find(r=>r.stat===t.stat)?.tier ?? 0),0),
  }))
  if (completed !== progress.every(t=>t.currentTier>=t.totalTier)) {
    throw new Error('四件目标达成状态与实际阶数不符，本次结果不可使用')
  }
  const note = completed ? '当前四件装备已达成全部总档位目标，无需洗练；剩余资源为 0。'
    : raw.approx ? CHARACTER_NOTE + (raw.groupedTiers ? '本次大型组合使用合并分档估算。' : '')
    : '单目标按四件装备的实际阶数动态规划。可比较不同部位先洗一次的期望差异。'
  return {settings,progress,approx:!!raw.approx,note,expected:raw.expected,graph:raw.graph,current,target,
    action:raw.action,stoneOnlyAction:raw.stoneOnlyAction,detail:raw.detail,coverage:raw.coverage,
    gears:raw.gearActions.map(g => ({...g,nextAction:describeCharacterTokens(g.keyTokens),stoneAction:describeCharacterTokens(g.stoneTokens)}))}
}

export function describeCharacterTokens(tokens) {
  return (tokens || []).map(t => {
    if (t === 'd0') return '当前无需操作这件装备'
    const unlock = t.match(/^([1-4])u([1-3])$/)
    if (unlock) return `装备 ${unlock[1]}：免费解除 ${unlock[2]} 号位永久石头锁`
    const action = t.match(/^([1-4])(s[1-3]|S[1-3]|xg|sz)$/)
    if (!action) throw new Error('未知四装备动作：'+t)
    return `装备 ${action[1]}：${describeZbxAction(action[2])}`
  }).join(' → ')
}
