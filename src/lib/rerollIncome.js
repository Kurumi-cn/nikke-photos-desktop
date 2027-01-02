import {resourceStatistics} from '../../electron/resource-income-model.mjs'

// ToolFrame verifies origin and WindowProxy before this request reaches us.
// The isolated tool can read aggregates only, never records, dates or paths.
export async function replyRerollIncome(toolId, data, api, active, source, origin, today) {
  if (!['equipment-reroll','equipment-simulator'].includes(toolId) || !active()
    || data?.type !== 'nikke-reroll:income-request' || typeof data.requestId !== 'string'
    || !/^[a-zA-Z0-9_-]{1,80}$/.test(data.requestId)) return
  const reply = {type:'nikke-reroll:income-result',requestId:data.requestId}
  try {
    const {records} = await api.read()
    const stats = resourceStatistics(records, today)
    const aggregate = ({days,average}) => ({days,average})
    const period = ({stones,keys}) => ({stones:aggregate(stones),keys:aggregate(keys)})
    reply.stats = {week:period(stats.week),month:period(stats.month)}
  } catch {
    reply.unavailable = true
  }
  if (active()) source.postMessage(reply, origin)
}
