import {test} from 'node:test'
import assert from 'node:assert/strict'
import {NIKKE_TOOLS,normalizeToolIds} from '../../../src/lib/nikkeTools.js'
import {replyRerollIncome} from '../../../src/lib/rerollIncome.js'
import {selectProfile} from '../src/calculator-profile.js'
import {recordRuleLabel} from '../src/calculator/resultRecords.js'
import {estimateDays, incomeRates} from '../src/planning/income.js'

test('旧固定和最近使用合并后保序去重',()=>{
  const tools=new Map(NIKKE_TOOLS.map(t=>[t.id,t]))
  assert.equal(tools.has('key-strategy'),false)
  assert.deepEqual(normalizeToolIds(['unknown','live-reroll','key-strategy','combat-power','equipment-reroll'],tools),['live-reroll','equipment-reroll','combat-power'])
  assert.deepEqual(normalizeToolIds(['key-strategy'],tools),['equipment-reroll'])
})

test('旧草稿不相互覆盖，策略开关与草稿命名空间独立',()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}
  const key='nikke-tools:keys:draft:v1',stone='nikke-tools:workshop:draft:v1'
  data.set(key,'{"rule":"cn-legacy"}')
  assert.equal(selectProfile(storage).keys,true)
  data.set(stone,'{"mode":"single-equipment"}')
  const before=[data.get(key),data.get(stone)]
  const result=selectProfile(storage,true)
  assert.equal(result.dual,true)
  assert.equal(result.keys,true)
  assert.deepEqual([data.get(key),data.get(stone)],before)
  data.set('nikke-tools:reroll:profile','workshop')
  assert.equal(selectProfile(storage,true).keys,false)
  assert.equal(recordRuleLabel({calculationRule:'cn-legacy'}),'旧规则')
  assert.equal(recordRuleLabel({calculationRule:'global-current'}),'新规则')
  assert.equal(recordRuleLabel({}),'规则未记录')
})

test('宿主只给正在使用的洗练页面返回分资源日均与样本天数',async()=>{
  const payloads=[],source={postMessage:(payload,origin)=>payloads.push([payload,origin])}
  const data={requestId:'abc',type:'nikke-reroll:income-request'}
  let reads=0,active=true
  const api={read:async()=>{reads++;return {records:[{date:'2026-12-24',stones:12,keys:null},{date:'2026-12-31',stones:0,keys:16}]}}}
  const send=(tool='equipment-reroll',id=data.requestId)=>replyRerollIncome(tool,{...data,requestId:id},api,()=>active,source,'nikke://reroll','2026-12-31')
  await send('core-dust');await send('equipment-simulator','');active=false;await send()
  assert.equal(reads,0)
  active=true
  const inactive=send();active=false;await inactive
  assert.equal(payloads.length,0)
  active=true;await send()
  const [msg,origin]=payloads[0]
  assert.equal(origin,'nikke://reroll')
  assert.equal(msg.requestId,'abc')
  assert.deepEqual(msg.stats.week,{stones:{days:1,average:0},keys:{days:1,average:16}})
  assert.deepEqual(msg.stats.month,{stones:{days:2,average:6},keys:{days:1,average:16}})
  assert.doesNotMatch(JSON.stringify(msg),/2026|records|total|path/)
  api.read=async()=>{throw Error('sensitive path')}
  await send('equipment-simulator')
  assert.equal(payloads[1][0].unavailable,true)
  assert.doesNotMatch(JSON.stringify(payloads[1]),/sensitive/)
})

test('攒资源按缺口同期积累，0日均和未登记不冒充已备齐',()=>{
  const cost={stones:22.078125,keys:28.61}
  const stock={stones:20,keys:0}
  const rates={stones:1.5,keys:10}
  assert.deepEqual(estimateDays(cost,stock,rates),{stones:2,keys:3,total:3})
  assert.equal(estimateDays(cost,stock,{stones:0,keys:null}).total,null)
  assert.equal(estimateDays(cost,{stones:23,keys:30},{stones:null,keys:0}).total,0)
  assert.equal(estimateDays({stones:3.000000000001,keys:0},{stones:0,keys:0},{stones:1,keys:null}).total,3)
  assert.equal(estimateDays(cost,{stones:-1,keys:1},rates).total,null)
  assert.deepEqual(incomeRates('cn'),{stones:3.3877,keys:18})
  assert.deepEqual(incomeRates('global-4'),{stones:1.4033*4,keys:24})
  assert.deepEqual(incomeRates('month',{month:{stones:{average:0},keys:{average:null}}}),{stones:0,keys:null})
})
