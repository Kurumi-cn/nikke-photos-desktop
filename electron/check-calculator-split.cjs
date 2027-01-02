const assert=require('node:assert/strict')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn,label){
  for(let i=0;i<150;i++){const v=await fn();if(v)return v;await delay(80)}
  throw Error('Calculator migration timeout: '+label)
}
module.exports=async({window:win})=>{
  const web=win.webContents,host=s=>web.executeJavaScript(s)
  const ready=async()=>until(async()=>{
    const frame=web.mainFrame.frames.find(f=>f.url.includes('/equipment-reroll/index.html'))
    return frame && await frame.executeJavaScript("document.documentElement.dataset.calculatorReady==='true'") && frame
  },'ready')
  await host("document.querySelector('#tab-equipment-reroll').click()")
  assert.equal(await host("!!document.querySelector('#tab-key-strategy')"),false)
  let stone=await ready()
  const js=s=>stone.executeJavaScript(s)
  const keys=()=>js("document.querySelector('#resource-strategy').checked")
  const toggle=()=>js("document.querySelector('#resource-strategy').click()")
  if(await keys())await toggle()
  // Same board and targets when switching strategies, including the worker's completed state.
  await stone.executeJavaScript(`(()=>{const scope=document.querySelector('#collection-select');scope.value='single-equipment';scope.dispatchEvent(new Event('change',{bubbles:true}));for(const id of ['initial-rows','target-rows'])[...document.querySelectorAll('#'+id+' .form-row')].forEach((row,i)=>{const stat=row.querySelector('.stat-select');stat.value=i?'空词条':'攻击力增加';stat.dispatchEvent(new Event('change',{bubbles:true}));const tier=row.querySelector('.tier-select');tier.value=i?'0':'1';tier.dispatchEvent(new Event('change',{bubbles:true}));const flag=row.querySelector('.flag-input');flag.checked=id==='target-rows'&&!i;flag.dispatchEvent(new Event('change',{bubbles:true}));const force=row.querySelector('.force-retain-toggle');if(force?.getAttribute('aria-pressed')==='true')force.click()})})()`);
  const read=()=>js("Array.from(document.querySelectorAll('#initial-rows select,#target-rows select'),e=>e.value)")
  const base=await read()
  const calculate=async()=>{
    await js("document.querySelector('#calculate').click()")
    await until(()=>js("document.querySelector('#app').getAttribute('aria-busy')==='false'"),'worker')
    assert.equal(await js("document.querySelector('#message').textContent"),'')
  }
  await calculate()
  assert.match(await js("document.querySelector('#result').innerText"),/满足全部目标/)
  await toggle()
  assert.deepEqual(await read(),base)
  await calculate()
  assert.match(await js("document.querySelector('#resource-result').innerText"),/目标已经完成/)
  await toggle()
  assert.deepEqual(await read(),base)
  assert.equal(await js("document.querySelectorAll('.character-target-row').length"),6)

  // Seed the former separate namespace in disposable storage. Old inputs are
  // restored without replaying any old calculation or replacing the other draft.
  await js(`(()=>{
    const before={mode:'single-equipment',rule:'cn-legacy',single:{
      initial:[{stat:'攻击力增加',tier:6}],targets:[{stat:'攻击力增加',tier:12}]}}
    localStorage.setItem('nikke-tools:keys:draft:v1',JSON.stringify(before))
    localStorage.setItem('nikke-tools:keys:strategy-compare:v1',JSON.stringify({strategy:'zbx-keys',p:0.1}))
    const id='manual-four-equipment::temporary'
    localStorage.setItem('nikke-tools:workshop:results:v1',JSON.stringify({entries:{
      [id]:{characterKey:id,characterName:'旧记录',calculationRule:'cn-legacy',savedAt:1,resultText:'原始期望'}
    }}))
  })()`)
  async function reload(){
    await new Promise(resolve=>{web.once('did-finish-load',resolve);web.reload()})
    await until(()=>host("!!document.querySelector('.topbar')"),'home')
    await host("[...document.querySelectorAll('button')].find(b=>b.textContent==='知道了')?.click();location.hash='/tools'")
    await until(()=>host("!!document.querySelector('#tab-equipment-reroll')"),'directory')
    await host("document.querySelector('#tab-equipment-reroll').click()")
    stone=await ready()
  }
  async function choose(name){
    const loaded=new Promise(resolve=>web.once('did-frame-finish-load',resolve))
    await js(`(()=>{const el=document.querySelector('#reroll-draft');el.value='${name}';el.dispatchEvent(new Event('change',{bubbles:true}))})()`)
    await loaded
    stone=await ready()
    assert.equal(await js("document.querySelector('#reroll-draft').value"),name)
  }
  await reload()
  assert.deepEqual(await read(),base)
  assert.equal(await keys(),false)
  assert.match(await js("document.querySelector('#all-results-panel').textContent"),/旧规则/)
  await choose('keys')
  assert.equal(await keys(),true)
  assert.match(await js("document.querySelector('.draft-rule-note').textContent"),/旧草稿/)
  const special=await read()
  assert.notDeepEqual(special,base)
  await calculate()
  assert.match(await js("document.querySelector('#resource-result').innerText"),/22\.078125/)
  await reload()
  assert.equal(await keys(),true)
  assert.deepEqual(await read(),special)
  await choose('workshop')
  assert.equal(await keys(),false)
  assert.deepEqual(await read(),base)
  assert.equal(await js("document.querySelectorAll('.character-target-row').length"),6)
  assert.equal(await js("JSON.parse(localStorage.getItem('nikke-tools:keys:draft:v1')).rule"),'global-current')
  return {sharedBoard:true,legacyLabels:true,independentDrafts:true,unifiedRule:true,reloadPreservesBoth:true,sixTargetRowsPersist:true}
}

