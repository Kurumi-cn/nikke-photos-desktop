// SPDX-License-Identifier: GPL-3.0-or-later
import { solve } from '../zbx/affix_solver.mjs'
import { solveOptions, assertZbxResult, solveFour } from '../zbx/solver.js'

export function simulationExpectation({type,current,target,options = {}}, onProgress = () => {}) {
  if (!['single','character'].includes(type)) throw new Error('未知模拟器模式')
  const settings = solveOptions(0.1, options.preview !== false)
  if (type === 'character') return solveFour(current,target,settings,onProgress)
  const result = solve(current,target,settings)
  assertZbxResult(result, true)
  return result
}
