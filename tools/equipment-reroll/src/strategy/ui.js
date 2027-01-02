// SPDX-License-Identifier: GPL-3.0-or-later
import { startStrategyTask } from './client.js'
import { STRATEGIES } from './engine.js'
import { STAT_NAMES } from '../calculator/engine.js'
import { CHARACTER_NOTE } from './character.js'
import { renderCharacterPlan } from './character-plan.js'
import { appendForecast } from '../planning/preview.js'
import { appendBudget } from '../planning/budget.js'
import './ui.css'

import { defaultKeys, installDraftPicker, storageKey } from '../calculator-profile.js'
const STORAGE_KEY = storageKey('nikke-tools:workshop:strategy-compare:v1')
const clone = value => structuredClone(value)
const escape = value => String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const number = value => Number(value).toFixed(6).replace(/\.?0+$/,'') || '0'
const boardText = rows => rows.map((r,i)=>`${i+1}. ${r.stat} ${r.tier ? r.tier+'档' : ''}${r.flagged ? ' · 已锁' : ''}${r.forceKeep ? ' · 强制保留' : ''}`).join('\n')
const safeBoard = value => Array.isArray(value) && value.length === 3 && value.every(r=>r && STAT_NAMES.includes(r.stat) && Number.isInteger(r.tier) && (r.stat==='空词条' ? r.tier===0 : r.tier>=1 && r.tier<=15)) ? clone(value) : null

export function installStrategyUI(api) {
  const controls = document.createElement('div')
  controls.className = 'resource-controls'
  controls.innerHTML = `<label class="key-switch"><input type="checkbox" id="resource-strategy" role="switch"><span>允许使用自订秘钥</span></label>
    <div class="threshold-field"><label for="key-threshold">秘钥使用阈值 p</label><button type="button" class="help-icon" aria-label="秘钥使用阈值说明" aria-describedby="key-threshold-help">?</button><input id="key-threshold" type="number" min="0" max="1" step="0.01" value="0.1" required aria-label="秘钥使用阈值 p"><p id="key-threshold-help" role="tooltip" class="strategy-note threshold-help">p 是算法决定是否使用自订秘钥的门槛。p 越低，越容易使用自订秘钥；p 越高，算法越倾向于节省自订秘钥。</p></div>
    <p id="resource-support" class="strategy-note"></p>`
  document.querySelector('.result-panel > .panel-header').after(controls)
  api.collectionSelect.after(controls.querySelector('.key-switch'))
  controls.append(controls.querySelector('#key-threshold-help'))
  installDraftPicker(document.querySelector('.topbar-primary'), message=>api.showMessage(message,true))
  const helpButton=controls.querySelector('.help-icon')
  // Focus events also work when focus enters this isolated document from its host.
  helpButton.addEventListener('focus',()=>controls.classList.add('help-focused'))
  helpButton.addEventListener('blur',()=>controls.classList.remove('help-focused'))
  helpButton.addEventListener('keydown',event=>{if(event.key==='Escape')helpButton.blur()})
  // Provenance and license documents are centralized in the host About page.
  const ruleHelp=document.createElement('p')
  ruleHelp.id='calculation-rule-help';ruleHelp.className='strategy-note rule-help';ruleHelp.setAttribute('aria-live','polite')
  ruleHelp.textContent='三栏全空按首次改造计算，所有非空词条固定 11 阶并强制应用。后续洗练可保留原词条，空栏仍可能重复。'
  document.querySelector('.result-panel > .panel-header').after(ruleHelp)
  const characterTargets=document.createElement('section')
  characterTargets.id='key-character-targets';characterTargets.className='form-section';characterTargets.hidden=true
  characterTargets.innerHTML=`<h3>四件装备 · 总阶数目标</h3><p class="strategy-note">${CHARACTER_NOTE} 设置 1～6 个全部达成的独立词条目标；每件装备最多分配 3 种目标词条。</p><div class="character-target-rows"></div><div class="character-target-actions"><button type="button" class="button button-secondary" id="add-character-target">添加目标</button></div><p class="strategy-note character-rule-note">每项填写四件合计阶数（1～60）。已勾选“不跑”或强制保留时，请先取消或使用全局、独立模式。</p>`
  function addCharacterTarget(value={}) {
    const rows=characterTargets.querySelector('.character-target-rows')
    if(rows.children.length>=6)return
    const row=document.createElement('div');row.className='character-target-row'
    row.innerHTML=`<label><span class="character-target-label"></span><select class="character-target-stat">${STAT_NAMES.map(stat=>`<option${stat==='空词条'?' selected':''}>${stat}</option>`).join('')}</select></label><label>总档位 ≥ <input type="number" class="character-target-total" min="1" max="60" step="1" value="1"></label><button type="button" class="remove-character-target" title="删除此目标">×</button>`
    if(STAT_NAMES.includes(value.stat))row.querySelector('select').value=value.stat
    if(Number.isInteger(value.totalTier)&&value.totalTier>=1&&value.totalTier<=60)row.querySelector('input').value=value.totalTier
    row.querySelector('button').addEventListener('click',()=>{if(rows.children.length<=1)return;row.remove();refreshCharacterTargets();clearCurrent();invalidate();persist()})
    rows.append(row);refreshCharacterTargets()
  }
  function refreshCharacterTargets() {
    const rows=[...characterTargets.querySelectorAll('.character-target-row')]
    rows.forEach((row,i)=>{
      row.querySelector('.character-target-label').textContent=`目标 ${i+1}`
      row.querySelector('select').setAttribute('aria-label',`角色目标 ${i+1}`)
      row.querySelector('input').setAttribute('aria-label',`角色目标 ${i+1} 总档位`)
      row.querySelector('button').setAttribute('aria-label',`删除角色目标 ${i+1}`)
      row.querySelector('button').disabled=rows.length<=1
    })
    characterTargets.querySelector('#add-character-target').disabled=rows.length>=6
  }
  for(let i=0;i<3;i++)addCharacterTarget()
  characterTargets.querySelector('#add-character-target').addEventListener('click',()=>{addCharacterTarget();clearCurrent();invalidate();persist()})
  document.querySelector('#global-target-mode').after(characterTargets)
  const result = document.createElement('section')
  result.id = 'resource-result'
  result.className = 'resource-result'
  result.hidden = true
  result.setAttribute('aria-live','polite')
  document.querySelector('#result-panel').append(result)
  const compare = document.createElement('section')
  compare.id = 'compare-panel'
  compare.className = 'form-section compare-panel'
  compare.innerHTML = `<div class="section-heading"><div><h3>洗练前后 · 剩余期望对比</h3><p>保留原盘面，编辑实际洗练后的结果；两边使用同一组当前目标、规则、资源策略与 p 重新计算。</p></div><button type="button" class="button button-secondary" id="compare-capture">保留当前为原盘面</button></div>
    <p class="strategy-note">只比较从当前盘面继续洗练的剩余成本，不重复计入已经消耗的资源。应用与恢复只修改本工具盘面，不写角色存档。</p>
    <div class="compare-boards"><div><h4>洗练前（已保留）</h4><pre id="compare-before">尚未保留原盘面。</pre></div><div><h4>洗练后（可编辑）</h4><div class="rows" id="compare-after-rows"></div></div></div>
    <div class="compare-actions"><button type="button" class="button button-primary" id="compare-run">重新计算两边</button><button type="button" class="button button-secondary" id="compare-apply" disabled>应用新盘面</button><button type="button" class="button button-secondary" id="compare-restore" disabled>恢复原盘面</button><button type="button" class="button button-secondary" id="strategy-cancel" hidden>取消计算</button></div>
    <p id="compare-status" role="status" class="strategy-note">请先保留当前盘面。</p><div id="compare-output" aria-live="polite"></div>`
  document.querySelector('#classic-equipment-mode').after(compare)
  api.createRows(compare.querySelector('#compare-after-rows'),3,'initial')
  const find = id => document.querySelector('#'+id)
  const mode = find('resource-strategy')
  const p = find('key-threshold')
  const afterRows = find('compare-after-rows')
  const output = find('compare-output')
  const status = find('compare-status')
  const cancel = find('strategy-cancel')
  controls.append(cancel)
  let before = null, busy = false, task = null, comparison = null, comparisonSignature = '', currentSignature = ''
  let stored = {}
  try { stored=JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {} } catch {}
  mode.checked = stored.strategy ? stored.strategy === STRATEGIES.KEYS : defaultKeys
  const strategy = () => mode.checked ? STRATEGIES.KEYS : STRATEGIES.STONE
  const dynamic = () => !isSingle() && (mode.checked || api.calculationModeSelect.value==='dynamic')
  if (typeof stored.p === 'number' && Number.isFinite(stored.p) && stored.p>=0 && stored.p<=1) p.value=String(stored.p)
  before=safeBoard(stored.before)
  if(Array.isArray(stored.characterTargets)) for(const [i,t] of stored.characterTargets.slice(0,6).entries()) {
    if(i>=characterTargets.querySelectorAll('.character-target-row').length)addCharacterTarget()
    const row=characterTargets.querySelectorAll('.character-target-row')[i]
    if(!t)continue
    if(STAT_NAMES.includes(t.stat))row.querySelector('select').value=t.stat
    if(Number.isInteger(t.totalTier)&&t.totalTier>=1&&t.totalTier<=60)row.querySelector('input').value=t.totalTier
  }
  const fill = (container,rows) => api.fillRows(container,clone(rows).map(row=>({...row,locked:!!row.flagged})))
  if (safeBoard(stored.after)) fill(afterRows,stored.after)
  const isSingle = () => api.collectionSelect.value === 'single-equipment'
  const readCharacterTargets=()=>[...characterTargets.querySelectorAll('.character-target-row')].map(row=>({stat:row.querySelector('select').value,totalTier:Number(row.querySelector('input').value)})).filter(t=>t.stat!=='空词条')
  const settings = () => ({scope:isSingle()?'single':'character',strategy:strategy(),calculationRule:'global-current',
    p:p.value.trim()==='' ? NaN : Number(p.value),targetInput:clone(api.readRows(api.targetRows)),characterTargets:readCharacterTargets()})
  const liveBoard=()=>isSingle()?api.readRows(api.initialRows):api.readCharacterEquipmentInputs()
  const currentFingerprint=()=>JSON.stringify({settings:settings(),live:liveBoard(),dynamic:dynamic()})
  const fingerprint = () => JSON.stringify({settings:settings(),before,after:api.readRows(afterRows),live:api.readRows(api.initialRows)})
  function persist() {
    const value=p.value.trim()===''?NaN:Number(p.value)
    try {localStorage.setItem(STORAGE_KEY,JSON.stringify({strategy:strategy(),p:Number.isFinite(value)&&value>=0&&value<=1?value:null,before,after:api.readRows(afterRows),characterTargets:[...characterTargets.querySelectorAll('.character-target-row')].map(row=>({stat:row.querySelector('select').value,totalTier:Number(row.querySelector('input').value)}))}))} catch { api.showMessage('未能保存策略草稿，请检查本地存储。',true) }
  }
  function clearCurrent() { result.hidden=true; result.replaceChildren(); currentSignature='' }
  function invalidate() {
    if (comparison && comparisonSignature!==fingerprint()) {
      comparison=null;comparisonSignature='';output.textContent='输入或设置已变更，上次对比已失效，请重新计算两边。'
    }
    if (currentSignature && currentSignature!==currentFingerprint()) clearCurrent()
    find('compare-apply').disabled=busy || !comparison
    find('compare-run').disabled=busy || !before || !isSingle()
    find('compare-restore').disabled=busy || !before || !isSingle()
  }
  function sync() {
    const single=isSingle()
    const keys=mode.checked
    const useDynamic=dynamic()
    mode.disabled=busy || api.app.getAttribute('aria-busy')==='true'
    p.disabled=busy || !keys
    controls.querySelector('.threshold-field').hidden=!keys
    compare.hidden=!single
    characterTargets.hidden=!useDynamic
    if(!single) {
      if(keys && api.calculationModeSelect.value!=='dynamic')api.setCalculationMode('dynamic')
      const global=api.calculationModeSelect.value==='global'
      find('setup-description').textContent=useDynamic?'填写四件当前词条及总阶数。每次洗后可在结果里更新一件并重新分配。':global?'设置跨四件装备的最低条数、合计数值和总目标词条数。':'词条不可重复，选择词条后默认第 10 档。'
      find('global-target-mode').hidden=useDynamic || !global
      api.calculationModeSelect.disabled=busy || keys
      find('global-target-preset').hidden=useDynamic || !global
      find('target-preset').hidden=useDynamic || global
      api.characterEquipmentMode.querySelectorAll('.equipment-result-block').forEach(block=>{block.hidden=useDynamic})
      api.characterEquipmentMode.querySelectorAll('.global-assignment-block').forEach(block=>{block.hidden=useDynamic || !global})
      api.characterEquipmentMode.querySelectorAll('.fixed-target-block').forEach(block=>{block.hidden=useDynamic || global})
    }
    find('target-pool-note').textContent=keys?'设置 1～3 个目标，所有非空目标都必须达成。':'可设置 1～5 个候选，最多标记 3 个必选。'
    find('classic-optimal-result-section').hidden=!single || keys
    find('result').hidden=keys || useDynamic
    find('details-tab').hidden=keys || useDynamic
    if((keys || useDynamic) && find('details-tab').getAttribute('aria-selected')==='true')find('result-tab').click()
    find('resource-support').textContent=useDynamic
      ? '总阶数动态分配支持 1～6 项。'+(keys?'关掉秘钥后可选择全局或独立计算。':'本次只用订制模组。')
      : !single ? '仅用订制模组。可选全局、独立或总阶数动态分配。'
      : keys ? '仅当门槛概率大于 p 时考虑秘钥。优先节省模组，在模组相同时节省秘钥。'
      : '仅用订制模组。支持强制保留和从候选中选 3 项。'
    if(!busy) api.calculateButton.textContent=useDynamic?'计算动态分配':keys?'计算秘钥策略':'开始计算'
    find('compare-before').textContent=before ? boardText(before) : '尚未保留原盘面。'
    invalidate()
  }
  function settingsText(value) {
    const strategyText=value.strategy===STRATEGIES.KEYS?'允许使用自订秘钥 · p = '+value.p:'仅用订制模组'
    const goals=value.targets.map(t=>t.stat+' ≥ '+t.tier+' 阶'+(t.flagged?'（必选）':'')).join('、')
    return strategyText+'。'+value.ruleNote+'目标为'+goals+'。'
  }
  function renderCurrent(value) {
    const rows=[['Workshop · 仅用模组',value.workshop.stones,0,value.workshop.action]]
    if(value.zbx)rows.push(['阿卡 · 仅用模组',value.zbx.stoneOnly,0,value.zbx.stoneOnlyAction],['阿卡 · 允许秘钥',value.resources.stones,value.resources.keys,value.nextAction])
    result.innerHTML=`<h3>当前盘面 · 剩余资源期望</h3><p class="strategy-note">${escape(settingsText(value.settings))}</p><div class="resource-table-wrap"><table class="resource-table"><thead><tr><th>模型 / 策略</th><th>预期模组</th><th>预期秘钥</th><th>下一步操作</th></tr></thead><tbody>${rows.map(r=>`<tr><th>${escape(r[0])}</th><td>${number(r[1])}</td><td>${number(r[2])}</td><td>${escape(r[3])}</td></tr>`).join('')}</tbody></table></div><p class="strategy-note">比较秘钥收益时，请对照阿卡的两行结果。洗练后可在下方录入新盘面重新计算。</p>`
    appendForecast(result,value.preview,'当前策略 · 下一洗',{current:value.zbx.current})
    appendBudget(result,value.resources,{stones:value.zbx.stoneOnly,keys:0})
    result.hidden=false
  }
  const deltaText = value => `${value < -1e-8 ? '减少' : value > 1e-8 ? '增加' : '不变'}${Math.abs(value)>1e-8 ? ' '+number(Math.abs(value)) : ''}（后 − 前 ${value>1e-8?'+':''}${Math.abs(value)<1e-8?'0':number(value)}）`
  function renderCompare(value) {
    output.innerHTML=`<p class="strategy-note">${escape(settingsText(value.settings))}</p><div class="resource-table-wrap"><table class="resource-table"><thead><tr><th>剩余期望</th><th>洗练前</th><th>洗练后</th><th>变化</th></tr></thead><tbody><tr><th>订制模组</th><td>${number(value.before.resources.stones)}</td><td>${number(value.after.resources.stones)}</td><td>${deltaText(value.delta.stones)}</td></tr><tr><th>秘钥</th><td>${number(value.before.resources.keys)}</td><td>${number(value.after.resources.keys)}</td><td>${deltaText(value.delta.keys)}</td></tr></tbody></table></div><p><b>原盘面推荐：</b>${escape(value.before.nextAction)}</p><p><b>新盘面推荐：</b>${escape(value.after.nextAction)}</p><p class="strategy-note">${escape(value.note)} 两种资源分别展示，不作合成评分。</p>`
    appendForecast(output,value.before.preview,'原盘面 · 下一洗',{current:value.before.zbx?.current})
    appendForecast(output,value.after.preview,'新盘面 · 下一洗',{current:value.after.zbx?.current})
  }
  async function run(type,input,onSuccess) {
    if(busy)return
    find('result-tab').click()
    busy=true;comparison=null;comparisonSignature='';output.replaceChildren();clearCurrent()
    api.showMessage('');api.setCalculating(true)
    cancel.hidden=false;cancel.disabled=false;status.textContent='正在计算…'
    try {
      task=startStrategyTask(type,input,progress=>{status.textContent=progress.text;api.setBatchProgress(40,progress.text)})
      const value=await task.promise
      onSuccess(value)
      status.textContent=type==='compareSingle' ? '已按同一配置重新计算两边；应用仅影响本工具。' : '计算完成。'
    } catch(error) {
      comparison=null;comparisonSignature='';clearCurrent();output.textContent='本次未完成，没有可应用的有效对比结果。'
      status.textContent=error.message;api.showMessage(error.message,true)
    } finally {
      task=null;busy=false;api.setCalculating(false);cancel.hidden=true;sync();persist()
    }
  }
  api.calculateButton.addEventListener('click',event=>{
    if(!mode.checked && !dynamic())return
    event.stopImmediatePropagation();event.preventDefault()
    const single=isSingle()
    const input={...settings(),...(single?{initialInput:clone(api.readRows(api.initialRows))}:{equipments:clone(api.readCharacterEquipmentInputs())})}
    const signature=currentFingerprint()
    run(single?'resourceSingle':'resourceCharacter',input,value=>{
      if(signature!==currentFingerprint())throw new Error('计算期间盘面或策略已变更，本次结果失效，请重算。')
      if(single)renderCurrent(value)
      else renderCharacterPlan(result,value,input,api,(index,rows)=>{
        if (busy || currentFingerprint()!==signature) return
        const section=api.characterEquipmentMode.querySelectorAll('.equipment-current-rows')[index]
        fill(section,rows)
        api.renderEquipmentEffectOverview()
        document.dispatchEvent(new Event('nikke-reroll:save-draft'))
        api.calculateButton.click()
      })
      currentSignature=signature
    })
  },true)
  find('compare-capture').addEventListener('click',()=>{
    before=clone(api.readRows(api.initialRows));fill(afterRows,before);comparison=null;comparisonSignature='';output.replaceChildren()
    status.textContent='原盘面已保留，可编辑洗练后盘面；两边共用当前规则、目标、策略和 p。';sync();persist()
  })
  find('compare-run').addEventListener('click',()=>{
    if(!before || !isSingle())return
    const signature=fingerprint()
    run('compareSingle',{...settings(),beforeInput:clone(before),afterInput:clone(api.readRows(afterRows))},value=>{
      if(signature!==fingerprint())throw new Error('计算期间输入已变更，本次对比失效，请重算。')
      comparison=value;comparisonSignature=signature;renderCompare(value)
    })
  })
  function apply(rows,message) {
    fill(api.initialRows,rows);api.clearSingleOutput();clearCurrent();comparison=null;comparisonSignature=''
    status.textContent=message;output.textContent='盘面已变更，继续洗练前请重新计算。';sync();persist()
  }
  find('compare-apply').addEventListener('click',()=>{
    if(comparison && comparisonSignature===fingerprint())apply(comparison.afterInput,'新盘面已应用到本工具，没有修改正式角色存档。')
  })
  find('compare-restore').addEventListener('click',()=>{if(before)apply(before,'已恢复保留的原盘面，没有修改正式角色存档。')})
  cancel.addEventListener('click',()=>task?.cancel())
  mode.addEventListener('change',()=>{
    clearCurrent(); api.clearSingleOutput(); api.clearGlobalPlanOutputs()
    api.showMessage(''); sync(); persist()
  })
  api.calculationModeSelect.addEventListener('change',()=>{clearCurrent();sync();persist()})
  api.collectionSelect.addEventListener('change',()=>{clearCurrent();queueMicrotask(()=>{sync();persist()})})
  for(const type of ['input','change'])document.addEventListener(type,event=>{
    if(busy)return
    if(event.target.closest('#compare-panel, #classic-equipment-mode, #character-equipment-mode, #key-character-targets') || event.target===api.calculationModeSelect || event.target===mode || event.target===p)queueMicrotask(()=>{invalidate();sync();persist()})
  })
  document.addEventListener('click',event=>{
    if(event.target.closest('.force-retain-toggle') && !event.target.closest('.wash-edit'))queueMicrotask(()=>{invalidate();sync();persist()})
  })
  document.addEventListener('nikke-reroll:board-changed',()=>{clearCurrent();invalidate();sync()})
  find('reset').addEventListener('click',()=>{before=null;comparison=null;comparisonSignature='';clearCurrent();output.replaceChildren();status.textContent='已重置，请重新保留原盘面。';sync();persist()})
  sync()
  window.addEventListener('pagehide',persist)
}
