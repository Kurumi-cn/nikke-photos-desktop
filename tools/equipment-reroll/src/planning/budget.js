// SPDX-License-Identifier: GPL-3.0-or-later
import {estimateDays,incomeRates} from './income.js'
import './planning.css'

// Stock is a what-if input for this tool session, never the sum of past income.
const form = {mode:'month', stones:'0', keys:'0', dailyStones:'', dailyKeys:''}
const recorded = mode => mode==='week' || mode==='month'
const numeric = s => s.trim()==='' ? null : Number(s)
const format = n => n==null ? '未记录' : Number(n.toFixed(4)).toLocaleString('zh-CN',{maximumFractionDigits:4})
const periodLabel = days => days==null ? '暂无法估算' : days===0 ? '已备齐' : days+' 天'

function readIncome() {
  return new Promise(resolve=>{
    if (parent===window) return resolve(null)
    const origin = location.protocol==='nikke:' ? 'nikke://app' : location.origin
    const requestId = crypto.randomUUID()
    const finish = stats=>{
      window.removeEventListener('message',receive)
      clearTimeout(timer)
      resolve(stats)
    }
    function receive(event) {
      if (event.source!==parent || event.origin!==origin || event.data?.type!=='nikke-reroll:income-result'
        || event.data.requestId!==requestId) return
      const stats = event.data.stats
      for(const mode of ['week','month']) for (const name of ['stones','keys']) {
        const row = stats?.[mode]?.[name]
        if (!Number.isInteger(row?.days) || row.days<0 || row.days>(mode==='week'?7:30)
          || (row.days===0 ? row.average!==null : !Number.isFinite(row.average) || row.average<0)) return finish(null)
      }
      finish(stats)
    }
    const timer = setTimeout(()=>finish(null),5000)
    window.addEventListener('message',receive)
    parent.postMessage({type:'nikke-reroll:income-request',requestId},origin)
  })
}

export function appendBudget(parentNode, cost, alternative = null) {
  const panel=document.createElement('section')
  panel.className='wash-plan wash-budget'
  panel.innerHTML=`<div class="wash-title"><h4>预计攒资源时间</h4><strong aria-live="polite"></strong></div>
    <div class="wash-source"><label>日均来源<select name="mode">
      <option value="month">订制模组记录 · 近 30 天</option>
      <option value="week">订制模组记录 · 近 7 天</option>
      <option value="cn">国服参考日产</option>
      <option value="global-3">国际服 · 每日拦截 3 次</option>
      <option value="global-4">国际服 · 每日拦截 4 次</option>
      <option value="global-5">国际服 · 每日拦截 5 次</option>
      <option value="custom">手动填写日均</option>
    </select></label><button type="button">刷新记录</button></div>
    <p class="wash-caption wash-source-note"></p>
    <div class="wash-inputs"><label>已有订制模组<input type="number" min="0" step="1" name="stones"></label>
      <label>已有自订秘钥<input type="number" min="0" step="1" name="keys"></label>
      <label>模组日均<input type="number" min="0" step="any" name="dailyStones"></label>
      <label>秘钥日均<input type="number" min="0" step="any" name="dailyKeys"></label>
    </div><p class="wash-spans"></p><p class="wash-caption wash-alt"></p>
    <p class="wash-caption">按期望消耗扣除已有库存。两种资源同时积攒，取较慢的一项，实际时间会随掉落和洗练结果变化。</p>`
  const select=panel.querySelector('select')
  const refresh=panel.querySelector('button')
  const note=panel.querySelector('.wash-source-note')
  const output=panel.querySelector('.wash-title strong')
  let stats, loading=false
  const fields=[...panel.querySelectorAll('input,select')]
  for(const field of fields) field.value=form[field.name]
  function render() {
    const mode=select.value
    refresh.hidden=!recorded(mode)
    refresh.disabled=loading
    for (const field of fields.filter(el=>el.name.startsWith('daily'))) field.parentElement.hidden=mode!=='custom'
    const stock={stones:numeric(form.stones),keys:numeric(form.keys)}
    const rates=incomeRates(mode,stats,{stones:numeric(form.dailyStones),keys:numeric(form.dailyKeys)})
    const result=estimateDays(cost,stock,rates)
    output.textContent=periodLabel(result.total)
    const period=stats?.[mode]
    const info = (name,unit) => unit+' '+format(rates[name])+(period?'（'+period[name].days+' 天）':'')
    note.textContent = recorded(mode) && !stats ? (loading ? '正在读取日均…' : '未能读取收入记录，可刷新或选择参考日产、手动填写。')
      : '每日平均 · '+info('stones','模组')+' / '+info('keys','秘钥')+(period?'。仅统计填过该项的日期。':'')
    if (period && result.total===null && ['stones','keys'].some(k=>result[k]===null && !(rates[k]>0))) {
      note.textContent+=' 缺少有效日均，可选择参考日产或手动填写。'
    }
    function gap(name) {
      if (!Number.isSafeInteger(stock[name]) || stock[name]<0) return '库存需为非负整数'
      if (result[name]===0) return '已备齐'
      return '缺 '+format(Math.max(0,cost[name]-stock[name]))+' · '+(result[name]===null?'需正数日均':periodLabel(result[name]))
    }
    panel.querySelector('.wash-spans').textContent='模组 '+gap('stones')+'　/　秘钥 '+gap('keys')
    const alt=panel.querySelector('.wash-alt')
    alt.hidden=!alternative
    if (alternative) alt.textContent='同一模型仅用模组时 · '+periodLabel(estimateDays(alternative,stock,rates).total)
  }
  async function reload() {
    if (loading) return
    loading=true
    stats=null
    render()
    stats=await readIncome()
    loading=false
    if (panel.isConnected) render()
  }
  for(const field of fields) field.addEventListener(field===select?'change':'input',()=>{
    form[field.name]=field.value
    if (field===select && recorded(field.value) && !stats && !loading) void reload()
    else render()
  })
  refresh.addEventListener('click',()=>void reload())
  parentNode.append(panel)
  if (recorded(select.value)) void reload()
  else render()
}
