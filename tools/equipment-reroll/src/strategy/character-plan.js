// SPDX-License-Identifier: GPL-3.0-or-later
import {describeGearGoals} from './character-goal-view.js'
import {appendForecast} from '../planning/preview.js'
import {appendBudget} from '../planning/budget.js'
import {prepareCharacter} from './character.js'
import {STRATEGIES} from './engine.js'

const number = n => Number(n.toFixed(4))
function text(parent,tag,value,css='') {
  const node=document.createElement(tag)
  node.textContent=value
  node.className=css
  parent.append(node)
  return node
}

function addEditor(section, api, input, index, apply) {
  const editor = document.createElement('details')
  editor.className = 'wash-edit'
  editor.innerHTML = `<summary>录入这件的洗后结果</summary>
    <p class="strategy-note">按实际结果更新三个槽位，包括永久锁。只修改本工具，其他部位和总阶数目标会保留。</p>
    <div class="rows"></div><p class="wash-edit-error" role="alert"></p>
    <button type="button" class="button button-primary">应用并重新分配</button>`
  section.append(editor)
  const rows=editor.querySelector('.rows')
  const error=editor.querySelector('[role="alert"]')
  editor.addEventListener('toggle',()=>{
    if(!editor.open || rows.children.length) return
    api.createRows(rows,3,'initial')
    api.fillRows(rows,input.equipments[index].initialInput.map(r=>({...r,locked:r.flagged})))
  })
  editor.querySelector('button').addEventListener('click',()=>{
    const initialInput=api.readRows(rows)
    try {
      if(initialInput[0]?.stat==='空词条') throw new Error('洗后的第一条词条不能为空。')
      const changed=structuredClone(input)
      changed.equipments[index].initialInput=initialInput
      prepareCharacter(changed)
      apply(index,initialInput)
    } catch (e) {
      error.textContent=e.message
    }
  })
}

export function renderCharacterPlan(result,value,input,api,apply) {
  const {equipments}=input
  const keys=input.strategy===STRATEGIES.KEYS
  const action=keys?value.action:value.stoneOnlyAction
  const best=value.gears.find(g=>(keys?g.keyTokens:g.stoneTokens).join(',')===action)
  const done=action==='d0'
  const {stoneOnly,withKeysStone,withKeysKeys}=value.expected
  const cost=keys?{stones:withKeysStone,keys:withKeysKeys}:{stones:stoneOnly,keys:0}
  result.replaceChildren()
  text(result,'h3',done?'四件目标已达成':value.approx?'四件动态分配 · 近似估算':'四件动态规划 · 单目标')
  text(result,'p',value.note,'strategy-note')
  const progress=value.progress.map(t=>{
    const tier=t.currentTier
    return t.stat.replace(/增加$/,'')+' '+tier+' / '+t.totalTier+' 阶'+(tier>=t.totalTier?' ✓':'')
  })
  text(result,'p',progress.join('　·　'),'goal-progress')
  text(result,'p',`剩余期望　${number(cost.stones)} 模组`+(keys?`　+　${number(cost.keys)} 秘钥`:''),'plan-cost')
  if(keys) text(result,'p',`仅用模组时预计需要 ${number(stoneOnly)} 个。秘钥阈值 p = ${input.p}。`,'strategy-note')
  if(!done && best) {
    const label=equipments[best.gear-1].label
    const preview=keys?best.preview:best.stonePreview
    const recommended=preview?.forced?'首次改造，必须应用':(keys?best.nextAction:best.stoneAction).replaceAll('装备 '+best.gear+'：','')
    text(result,'p','优先操作 · '+label+'　'+recommended,'recommended-gear')
  }
  appendBudget(result,cost,keys?{stones:stoneOnly,keys:0}:null)
  if(done) {result.hidden=false;return}
  for(const g of value.gears) {
    const index=g.gear-1
    const equipment=equipments[index]
    const detail=value.detail?.[index]
    const preview=keys?g.preview:g.stonePreview
    const local=keys?g.localKey:g.localStone
    const section=document.createElement('section')
    section.className='character-gear-plan'
    section.dataset.gear=String(g.gear)
    if(g===best) section.classList.add('is-recommended')
    result.append(section)
    text(section,'h4',equipment.label+(g===best?' · 优先操作':g.extraStone===0?' · 同等期望':''))
    const next=preview?.forced?'首次改造，非空词条固定 11 阶':(keys?g.nextAction:g.stoneAction).replaceAll('装备 '+g.gear+'：','')
    text(section,'p',next,'gear-next-action')
    if(g.extraStone>1e-7) text(section,'p','先洗这件预计多消耗 '+number(g.extraStone)+' 个模组。','strategy-note')
    if(detail) {
      const goals=describeGearGoals(keys?detail.keyTargets:detail.subTargets,equipment.initialInput)
      if(goals.state==='unknown') text(section,'p','暂时无法显示本件分配，请核对目标。','strategy-note')
      for(const t of goals.targets) {
        const have=t.currentTier>0?`第 ${t.slot} 栏 · ${t.currentTier} 阶（${t.currentValue}）`:'尚未洗出'
        text(section,'p',`${t.stat} ≥ ${t.tier} 阶（${t.value}） · ${have}${t.met?' · 已达标':''}`,'strategy-note')
      }
    }
    appendForecast(section,preview,equipment.label+' · 下一洗',{local,current:value.current.split('/')[index]})
    addEditor(section,api,input,index,apply)
  }
  result.hidden=false
}
