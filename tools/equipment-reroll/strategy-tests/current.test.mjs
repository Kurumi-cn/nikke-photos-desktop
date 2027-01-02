import { test } from 'node:test'
import assert from 'node:assert/strict'
import { solveResourceSingle } from '../src/strategy/engine.js'
import { solveResourceCharacter } from '../src/strategy/character.js'
import { simulationExpectation } from '../src/simulator/expectation.js'
import { solveEquipment } from '../src/calculator/engine.js'
import { normalizeCalculationRule } from '../src/calculator/calculationRules.js'

const line=(stat='空词条',tier=0)=>({stat,tier,flagged:false,forceKeep:false})
const attack=t=>line('攻击力增加',t)
const input={scope:'single',strategy:'zbx-keys',p:0.1,calculationRule:'global-current',targetInput:[attack(12)]}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+' vs '+expected)
function distribution(preview) {
  assert.ok(preview?.rows.length)
  close(preview.rows.reduce((p,r)=>p+r.probability,0),1)
  close(preview.done,preview.rows.filter(r=>r.remaining===0).reduce((p,r)=>p+r.probability,0))
}

test('新计算默认防重复，明确存储的历史规则仍可识别',()=>{
  assert.equal(normalizeCalculationRule(), 'global-current')
  assert.equal(normalizeCalculationRule('other'), 'global-current')
  assert.equal(normalizeCalculationRule('cn-legacy'), 'cn-legacy')
})

test('攻击 6 → 12 阶保留排除权重，两个策略都能预览下一洗',async()=>{
  for(const strategy of ['zbx-keys','workshop-stone']){
    const r=await solveResourceSingle({...input,strategy,initialInput:[attack(6),line(),line()]})
    close(r.resources.stones,22.078125)
    distribution(r.preview)
    close(r.preview.done,.04/.93)
    close(r.preview.improved,.64/.93)
    assert.ok(r.preview.rows.some(x=>!x.apply))
  }
})

test('首次改造与已有非目标装备分开，首次固定 11 阶且必须应用',async()=>{
  const targetInput=[attack(11)]
  const initialInput=[line(),line(),line()]
  const run=async rows=>(await solveEquipment({...input,initialInput:rows,targetInput})).exactSolution
  const first=await run(initialInput), regular=await run([line('防御力增加',5),line(),line()])
  assert.notEqual(first.value,regular.value)
  for(const strategy of ['zbx-keys','workshop-stone']){
    const r=await solveResourceSingle({...input,targetInput,initialInput,strategy})
    distribution(r.preview)
    assert.equal(r.preview.forced,true)
    assert.ok(r.preview.rows.every(row=>row.apply))
    close(r.preview.done,.181473898908)
    close(r.resources.stones,first.value)
  }
})

test('使用秘钥的改善率、门槛率和洗后节省秘钥分开统计',async()=>{
  const u=line('优越代码伤害增加',11)
  const r=await solveResourceSingle({...input,initialInput:[u,attack(6),line()],targetInput:[u,attack(11)]})
  close(r.resources.stones,37.2)
  close(r.resources.keys,28.61538461538)
  distribution(r.preview)
  close(r.preview.gate,.65/.93)
  close(r.preview.improved,.05/.93)
  assert.ok(r.preview.rows.some(x=>x.savesKeys))
})

test('四件各攻击1防御1 → 总攻击5，模拟器和计算器同口径，洗后重算完成',()=>{
  const equipments=Array.from({length:4},()=>({initialInput:[attack(1),line('防御力增加',1),line()]}))
  const config={...input,scope:'character',equipments,characterTargets:[{stat:'攻击力增加',totalTier:5}]}
  const r=solveResourceCharacter(config)
  assert.equal(r.graph.mode,'adaptive')
  assert.equal(r.approx,false)
  const s=simulationExpectation({type:'character',current:r.current,target:r.target})
  assert.deepEqual(r.expected,s.expected)
  close(r.expected.withKeysStone,1)
  for(const g of r.gears){distribution(g.preview);close(g.preview.done,1)}
  equipments[2].initialInput[0]=attack(2)
  const done=solveResourceCharacter(config)
  assert.equal(done.expected.withKeysStone,0)
  assert.equal(done.action,'d0')
})


test('所有出发档位洗至攻击 15 的结果概率和剩余模组，与逐档排除权重相符',async()=>{
  for(let old=1;old<=15;old++){
    const config={...input,initialInput:[attack(old),line(),line()],targetInput:[attack(15)]}
    const keys=await solveResourceSingle(config)
    const stone=await solveResourceSingle({...config,strategy:'workshop-stone'})
    close(keys.resources.stones,stone.resources.stones)
    if(old===15){
      close(keys.resources.stones,0)
      assert.ok(!keys.preview && !stone.preview)
      continue
    }
    for(const p of [keys.preview,stone.preview]){
      distribution(p)
      close(p.done,.01/(1-(old<=5?.12:old<=10?.07:.01)))
    }
  }
})

test('预览只排除原栏的原档，已锁、其他效果和其他栏不受影响', async()=>{
  const {outcomeLabel}=await import('../src/zbx/solver.js')
  const board='0gj8,1fy7,0wd0'
  assert.equal(outcomeLabel('攻击6–10阶 / 防御7阶 / 优越6–10阶',board),'攻击6、7、9、10阶 / 防御7阶 / 优越6–10阶')
  assert.equal(outcomeLabel('防御6–10阶 / 攻击6–10阶 / 空',board),'防御6–10阶 / 攻击6–10阶 / 空')
  assert.equal(outcomeLabel('攻击6–10阶 / 空 / 空','0gj6,0wd0,0wd0'),'攻击7、8、9、10阶 / 空 / 空')
  assert.equal(outcomeLabel('优越或攻击6–10阶 / 空 / 空',board),'优越或攻击6–10阶（攻击除8阶） / 空 / 空')
  assert.equal(outcomeLabel('攻击9阶',board),'攻击9阶')
})

test('四件中未达标的输入拒绝错误的零消耗完成结果',()=>{
  const equipments=Array.from({length:4},()=>({initialInput:[attack(1),line(),line()]}))
  const done=simulationExpectation({type:'character',current:Array(4).fill('0gj1,0wd0,0wd0').join('/'),target:'gj4'})
  const request={...input,scope:'character',equipments,characterTargets:[{stat:'攻击力增加',totalTier:5}]}
  for(const strategy of ['workshop-stone','zbx-keys']){
    assert.throws(()=>solveResourceCharacter({...request,strategy},()=>{},{solveCharacter:()=>done}),/达成|目标/)
  }
})
