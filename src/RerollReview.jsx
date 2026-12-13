import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AFFIX_TIER_VALUES, FUNCTION_LABELS, affixTierText } from './data/affixTiers.js'
import { comparePower, reviewComparison } from './lib/liveReroll.js'
import './styles/rerollReview.css'

const bridge = window.rerollReview
const centers = [66,102,138,263,299,335]

function Editor({state,send}) {
  const [rows,setRows] = useState(state.rows)
  const {groups,errors} = reviewComparison(rows)
  const comparison = groups && comparePower(groups,state.level,state.stats)
  const [selected,setSelected] = useState(Math.max(0,errors.findIndex(Boolean)))
  const [field,setField] = useState(rows[selected].functionType && !rows[selected].tier ? 'tier' : 'type')
  const current = rows[selected]
  const values = AFFIX_TIER_VALUES[current.functionType]
  function pick(index,kind) {
    setSelected(index)
    setField(kind)
  }
  function change(row) {
    setRows(rows.map((old,i)=>i===selected ? row : old))
  }
  function startDrag(event,mode) {
    if (event.button!==0 || event.target.closest('button')) return
    const {currentTarget:handle,pointerId,screenX,screenY}=event
    handle.setPointerCapture(pointerId)
    send(mode)
    handle.onpointermove=e=>send('drag',{dx:e.screenX-screenX,dy:e.screenY-screenY})
    handle.onlostpointercapture=()=>{handle.onpointermove=null}
  }
  return <main>
    <header onPointerDown={e=>startDrag(e,'move')}><div><h1>洗练词条核对</h1><small>{state.source} · 仅本轮有效</small></div>
      <small>⠿ 拖动窗口</small>
      <button onClick={()=>send('toggle')}>关闭</button></header>
    {['目前效果','变更效果'].map((title,side)=><section key={title}>
      <h2>{title}<span>游戏截图</span><span>词条类型</span><span>数值</span></h2>
      {rows.slice(side*3,side*3+3).map((row,n)=>{
        const i=side*3+n
        return <div className="line" data-invalid={!!errors[i]} data-active={selected===i} key={i}>
          <span>{n+1}</span>
          <div className="crop"><img alt={title+'第'+(n+1)+'条原图'} src={'data:image/png;base64,'+state.png}
            style={{transform:'translateY(-'+centers[i]/480*100+'%)'}} /></div>
          <button className={selected===i&&field==='type'?'chosen':''} onClick={()=>pick(i,'type')}>
            {row.empty?'未获得效果':FUNCTION_LABELS[row.functionType]||'选择词条'}</button>
          <button disabled={!row.functionType} className={selected===i&&field==='tier'?'chosen':''}
            onClick={()=>pick(i,'tier')}>{row.empty?'—':affixTierText(row.functionType,row.tier??0)||'选择数值'}</button>
        </div>
      })}
    </section>)}
    <div className="crop enlarged"><img alt="当前选中的词条原图" src={'data:image/png;base64,'+state.png}
      style={{transform:'translateY(-'+centers[selected]/480*100+'%)'}} /></div>
    <article>
      <div className="hint"><b>{selected<3?'目前':'变更'} · 第 {selected%3+1} 条</b>
        <span>{errors[selected]||'选择类型或数值进行修改'}</span>
        {current.issue && values?.[current.tier-1]!=null &&
          <button onClick={()=>change({functionType:current.functionType,tier:current.tier})}>采用候选</button>}
      </div>
      {field==='tier' && values ? <div className="tiers">
        {values.map((value,n)=><button key={n} className={current.tier===n+1?'chosen':''}
          onClick={()=>change({functionType:current.functionType,tier:n+1})}>{value.toFixed(2)}%</button>)}
      </div> : <div className="types">
        {Object.entries(FUNCTION_LABELS).map(([type,name])=><button key={type} className={current.functionType===type?'chosen':''}
          onClick={()=>{
            if (current.functionType!==type) change({functionType:type})
            setField('tier')
          }}>{name}</button>)}
        {selected%3!==0 && <button onClick={()=>change({empty:true})}>未获得效果</button>}
      </div>}
    </article>
    {comparison ? <div className="summary"><span>{comparison.before}</span>
      <strong data-sign={comparison.direction}>{comparison.change}</strong><span>{comparison.after}</span></div>
      : <div className="warning">还有 {errors.filter(Boolean).length} 条待核对，补齐后显示战力对比</div>}
    <footer><button onClick={()=>send('reread')}>重新识别</button>
      <button disabled={!groups} onClick={()=>send('apply',rows)}>确认并计算</button></footer>
    <div className="resize" title="拖动调整大小" onPointerDown={e=>startDrag(e,'resize')}/>
  </main>
}

function Review() {
  const [state,setState] = useState(null)
  useEffect(()=>bridge.subscribe(setState),[])
  if (!state) return null
  const send=(command,rows)=>bridge.send(command,state.revision,rows)
  return state.editing ? <Editor key={state.revision} state={state} send={send}/> :
    <button className="trigger" data-invalid={state.incomplete} onClick={()=>send('toggle')}>
      {state.incomplete?'核对并补充词条':'查看词条'}　›</button>
}

createRoot(document.getElementById('root')).render(<Review/>)
