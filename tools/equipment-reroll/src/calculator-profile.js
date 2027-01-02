// SPDX-License-Identifier: GPL-3.0-or-later
// A draft namespace and its current resource strategy are independent. This
// keeps the two existing sets of boards, comparisons and imported portraits.
const PROFILE_KEY = 'nikke-tools:reroll:profile'
export function selectProfile(store, preferKeys = false) {
  const selected = store.getItem(PROFILE_KEY)
  const exists = name => ['draft','strategy-compare','results','imported'].some(
    part=>store.getItem('nikke-tools:'+name+':'+part+':v1') !== null)
  const ordinary = exists('workshop'), special = exists('keys')
  const keys = selected ? selected === 'keys' : special && (!ordinary || preferKeys)
  return {keys, dual:ordinary && special}
}

let profile = {keys:false,dual:false}
let preferKeys = false
if (typeof document !== 'undefined') {
  preferKeys = document.documentElement.dataset.calculator === 'keys'
    || new URLSearchParams(location.search).get('preferKeys') === '1'
  try {
    profile = selectProfile(localStorage,preferKeys)
  } catch {
    // Calculations still work without browser storage.
    document.documentElement.dataset.draftUnavailable = 'true'
  }
}
export const defaultKeys = profile.keys || (preferKeys && !profile.dual)
export const storageKey = legacy => profile.keys ? legacy.replace('nikke-tools:workshop:', 'nikke-tools:keys:') : legacy

export function installDraftPicker(container, onError) {
  if (document.documentElement.dataset.draftUnavailable) onError('无法访问本地草稿，本次输入不能自动保存。')
  if (!profile.dual) return
  const picker = document.createElement('select')
  picker.id = 'reroll-draft'
  picker.setAttribute('aria-label','打开合并前的草稿')
  picker.add(new Option('草稿 A · 原普通计算器','workshop'))
  picker.add(new Option('草稿 B · 原秘钥计算器','keys'))
  const active = profile.keys ? 'keys' : 'workshop'
  picker.value = active
  picker.addEventListener('change',()=>{
    try {
      localStorage.setItem(PROFILE_KEY,picker.value)
      location.reload()
    } catch {
      picker.value = active
      onError('未能切换草稿，当前输入已保留。')
    }
  })
  container.append(picker)
}
