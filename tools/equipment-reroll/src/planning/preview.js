// SPDX-License-Identifier: GPL-3.0-or-later
import {outcomeLabel} from '../zbx/solver.js'
import './planning.css'

const percent = p => p > 0 && p < .000001 ? '<0.0001%' : Number((Math.min(1,p)*100).toFixed(4))+'%'
const value = n => Number(n.toFixed(3)).toLocaleString('zh-CN',{maximumFractionDigits:3})
const PAGE_SIZE = 12

// Forecast rows are raw outcomes, before a decision to retain the old board.
// Only the visible page is built, even when a three-target roll has thousands.
export function appendForecast(parent, forecast, title = '下一洗', {local=false,current} = {}) {
  if (!forecast?.rows?.length) return
  const panel = document.createElement('section')
  panel.className = 'wash-plan wash-forecast'
  panel.innerHTML = `<h4></h4><div class="wash-metrics"></div><p class="wash-caption"></p>
    <details><summary>查看结果与建议</summary>
    <div class="wash-page"><select aria-label="筛选洗练建议">
      <option value="all">全部结果</option><option value="apply">建议采用</option>
      <option value="keep">建议保留原词条</option><option value="done">直接达标</option>
    </select><button type="button" data-page="-1">上一页</button><span aria-live="polite"></span><button type="button" data-page="1">下一页</button></div>
    <div class="wash-scroll"><table><thead><tr><th>结果分组（按栏位）</th><th>概率</th><th>采用后<br>剩余模组</th><th>建议</th></tr></thead><tbody></tbody></table></div>
    <p class="wash-caption">相同决策的档位会合并展示。同栏同效果排除原档，锁定栏不变。“其他”指非目标词条。</p></details>`
  panel.querySelector('h4').textContent = title + (local ? ' · 仅本件分配目标' : '')
  const metrics = [['改善概率',forecast.improved],[local?'本件达标率':'本轮达标率',forecast.done]]
  if (forecast.gate != null) metrics.push(['秘钥门槛概率',forecast.gate])
  for (const [name,p] of metrics) {
    const block = document.createElement('div')
    block.innerHTML = '<span></span><strong></strong>'
    block.firstChild.textContent = name
    block.lastChild.textContent = percent(p)
    panel.querySelector('.wash-metrics').append(block)
  }
  panel.querySelector('p').textContent = (forecast.forced ? '首次改造必须采用，非空词条固定 11 阶。' : '')
    + '改善指采用后剩余模组期望低于 '+value(forecast.baseline)+'，不计本轮消耗。'
    + (forecast.gate != null ? '秘钥门槛按仅用模组的策略衡量，单独统计。' : '')
    + (local ? '这些概率只对应初始分配给本件的目标。' : '')
  const details = panel.querySelector('details')
  const select = panel.querySelector('select')
  const tbody = panel.querySelector('tbody')
  const [prev,next] = panel.querySelectorAll('button')
  let page = 0
  function render() {
    if (!details.open) return
    const rows = select.value === 'all' ? forecast.rows : forecast.rows.filter(r =>
      select.value === 'done' ? r.remaining === 0 : select.value === 'apply' ? r.apply : !r.apply)
    const pages = Math.max(1,Math.ceil(rows.length/PAGE_SIZE))
    page = Math.max(0,Math.min(page,pages-1))
    prev.disabled = page===0
    next.disabled = page===pages-1
    panel.querySelector('.wash-page span').textContent = rows.length ? `${page+1} / ${pages} · ${rows.length} 组` : '暂无结果'
    tbody.replaceChildren()
    for (const row of rows.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)) {
      const tr = tbody.insertRow()
      tr.insertCell().textContent = outcomeLabel(row.label,current)
      tr.insertCell().textContent = percent(row.probability)
      tr.insertCell().textContent = value(row.remaining)
      const decision = tr.insertCell()
      decision.textContent = forecast.forced ? '必须采用' : row.savesKeys ? '采用 · 省秘钥' : row.apply ? '采用' : '保留原词条'
      if (row.apply) decision.className = 'wash-positive'
    }
  }
  details.addEventListener('toggle',render)
  select.addEventListener('change',()=>{page=0;render()})
  prev.addEventListener('click',()=>{page--;render()})
  next.addEventListener('click',()=>{page++;render()})
  parent.append(panel)
}
