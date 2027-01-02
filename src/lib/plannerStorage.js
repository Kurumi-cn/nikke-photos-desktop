export const STORAGE_KEY = 'nikke-tools:synchro-planner:v1'
export const plannerInventoryKey = id => STORAGE_KEY + ':profile:' + id

export const HOURS = [24, 12, 8, 4, 2, 1]
export const RESOURCES = [
  { id: 'credit', name: '信用点', field: 'credit', color: '#c78a10' },
  { id: 'battle', name: '战斗数据辑', field: 'battle_data_set', color: '#1687c4' },
  { id: 'core', name: '芯尘', field: 'core_dust', color: '#dc467d' },
]

export function emptyPlanner() {
  return { current: '200', target: '201', base: '1', academy: true, customRates: false,
    rates: ['0', '0', '0'], cash: ['0', '0', '0'], boxes: RESOURCES.map(() => HOURS.map(() => '0')),
    monthly: '0', choice: '0', reserve: true }
}

export function decodePlanner(text) {
  return validatePlanner(JSON.parse(text))
}

function validatePlanner(value) {
  const template = emptyPlanner()
  if (!value || Object.keys(template).some(key => typeof value[key] !== typeof template[key]) ||
    ![value.rates, value.cash].every(row => Array.isArray(row) && row.length === 3 && row.every(cell => typeof cell === 'string')) ||
    !Array.isArray(value.boxes) || value.boxes.length !== 3 || !value.boxes.every(row => Array.isArray(row) && row.length === 6 && row.every(cell => typeof cell === 'string'))) throw Error('升级规划草稿格式无效。')
  return value
}

export function validatePrivateInventory(inventory) {
  if (typeof inventory?.independent !== 'boolean') throw Error('独立库存设置无效。')
  validatePlanner(inventory.form)
  return inventory
}

export function privateInventory(id) {
  const text = localStorage.getItem(plannerInventoryKey(id))
  return text === null ? null : validatePrivateInventory(JSON.parse(text))
}

export function savePlannerDraft(id, independent, form) {
  if (independent) localStorage.setItem(plannerInventoryKey(id), JSON.stringify({ independent, form }))
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(form))
}
