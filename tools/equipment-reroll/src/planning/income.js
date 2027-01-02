// SPDX-License-Identifier: GPL-3.0-or-later
// Reference drops per day, independent of the reroll rules. Actual records
// count explicit zeroes, with missing days excluded separately per resource.
export function incomeRates(mode, stats, custom) {
  if (mode === 'cn') return {stones:3.3877,keys:18}
  const attempts = /^global-([345])$/.exec(mode)
  if (attempts) return {stones:1.4033*Number(attempts[1]),keys:6*Number(attempts[1])}
  if (mode === 'custom') return custom
  const period = stats?.[mode]
  return {stones:period?.stones?.average ?? null,keys:period?.keys?.average ?? null}
}

export function estimateDays(cost, stock, rates) {
  function days(key) {
    const amount = cost[key], held = stock[key], rate = rates[key]
    if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(held) || held < 0) return null
    const gap = amount - held
    if (gap <= 1e-8) return 0
    if (!Number.isFinite(rate) || rate <= 0) return null
    const count = Math.max(1, Math.ceil(gap / rate - 1e-8))
    return Number.isSafeInteger(count) ? count : null
  }
  const stones = days('stones'), keys = days('keys')
  return {stones, keys, total:stones === null || keys === null ? null : Math.max(stones,keys)}
}
