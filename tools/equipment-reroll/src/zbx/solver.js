// SPDX-License-Identifier: GPL-3.0-or-later
import { solve, EFFECT } from './affix_solver.mjs'
import { solveCharacter } from '../simulator/affix_4gear_solver.mjs'

export function solveOptions(p, preview = true) {
  return { epsilon:1e-9, maxIterations:10000, digits:6, p, ruleVersion:'global', preview }
}

// The pinned solver labels a whole probability band even if one tier in it
// was excluded. Refine just the displayed range, never the probabilities.
export function outcomeLabel(label, current) {
  if (!current || !label.includes('–')) return label
  const slots = current.split(',')
  return label.split(' / ').map((part,i)=>{
    const range = part.match(/^(\D+)(\d+)–(\d+)阶$/)
    if (!range || !slots[i]) return part
    const name = EFFECT[slots[i].slice(1,3)]
    const tier = Number(slots[i].slice(3))
    const low = Number(range[2]), high = Number(range[3])
    if (tier<low || tier>high || !range[1].split('或').includes(name)) return part
    if (range[1]!==name) return part+'（'+name+'除'+tier+'阶）'
    const tiers = []
    for (let t=low;t<=high;t++) if (t!==tier) tiers.push(t)
    return name+tiers.join('、')+'阶'
  }).join(' / ')
}

function checkCosts(raw) {
  for (const key of ['stoneOnly','withKeysStone','withKeysKeys']) {
    const n = raw?.expected?.[key]
    if (!Number.isFinite(n) || n < 0) throw new Error('没有有效的有限资源期望，本次结果不可使用')
  }
}

export function assertZbxResult(raw, allowGrouping = false) {
  checkCosts(raw)
  if (raw.approx !== false && !(allowGrouping === true && raw.approx === true)) {
    throw new Error('求解器未返回精确分档结果，不能作为单件精确值使用')
  }
}

// The allocator may decline a trial before building its graph (acceptSize) and
// retry with fewer branches. Count completed graphs, not declined candidates.
export function solveFour(current, target, settings, onProgress, dependencies = {}) {
  let graphs = 0
  function checkedSolve(board, goal, options) {
    const result = (dependencies.solve || solve)(board, goal, options)
    if (result === null && options?.acceptSize) return null
    assertZbxResult(result, true)
    // 48 local solves, four mandatory ones and up to three four-gear sequences.
    if (++graphs > 64) throw new Error('四装备候选求解超过 64 次预算，请减少目标后重试')
    return result
  }
  const raw = (dependencies.solveCharacter || solveCharacter)(current, target, {
    ...settings, exact:false, usePrecise:true, solve:checkedSolve, onProgress,
  })
  checkCosts(raw)
  const done = raw.action === 'd0' || raw.stoneOnlyAction === 'd0'
  const valid = done
    ? raw.action === raw.stoneOnlyAction && ['stoneOnly','withKeysStone','withKeysKeys'].every(k=>raw.expected[k]===0)
    : raw.expected.stoneOnly>0 && raw.expected.withKeysStone>0 &&
      ((raw.graph?.mode === 'adaptive' && raw.approx === false) || (raw.graph?.mode === 'allocation' && raw.approx === true))
  if (!valid || raw.gearActions?.length !== 4 || !raw.gearActions.every((g,i)=>g.gear===i+1 && g.keyTokens?.length && g.stoneTokens?.length)) {
    throw new Error('角色求解路径与预期不符，本次结果不可使用')
  }
  return raw
}
