<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<script setup>
import {computed, ref, shallowRef, watch, watchEffect} from 'vue'
import AffixWorker from './expectation.worker.js?worker'
import {appendForecast} from '../planning/preview.js'
import {appendBudget} from '../planning/budget.js'
import {describeZbxAction} from '../strategy/engine.js'
import {describeCharacterTokens} from '../strategy/character.js'

const props = defineProps({type:String,current:String,target:String,initial:String,opening:Object,pending:Boolean})
const plan=shallowRef(null)
const error=ref('')
const showKeys=ref(true)
const content=ref(null)
const cost=computed(()=>plan.value?.expected)
const fmt=n=>Number(n.toFixed(3))
const step=computed(()=>{
  const result=plan.value
  if(!result)return null
  const keys=showKeys.value
  const action=keys?result.action:result.stoneOnlyAction
  const gear=result.gearActions?.find(g=>(keys?g.keyTokens:g.stoneTokens).join(',')===action)
  const source=gear || result
  const preview=keys?source.preview:source.stonePreview
  const text=gear ? describeCharacterTokens(keys?gear.keyTokens:gear.stoneTokens)
    : describeZbxAction(action,keys?result.preUnlock:result.stoneOnlyPreUnlock)
  const current=gear ? props.current.split('/')[gear.gear-1] : props.current
  return {text,preview,current,local:gear && (keys?gear.localKey:gear.localStone)}
})

// The opening benchmark is immutable. Only run a new worker when the player
// is looking at this panel and the settled board has actually changed.
watch(()=>[props.current,props.initial,props.opening,props.pending],([current,initial,opening,pending],_,cleanup)=>{
  error.value=''
  plan.value=null
  if(pending)return
  if(current===initial){plan.value=opening;return}
  let worker,timeout
  const stop=()=>{clearTimeout(timeout);worker?.terminate()}
  cleanup(stop)
  function fail(message){stop();error.value=message}
  try {
    worker=new AffixWorker()
    worker.onmessage=({data})=>{
      if(data.progress)return
      if(!data.ok)return fail(data.error)
      stop()
      plan.value=data.result
    }
    worker.onerror=e=>fail(e.message||'计算进程异常')
    worker.onmessageerror=()=>fail('未能读取结果')
    timeout=setTimeout(()=>fail('重算超过 60 秒，仍可继续手动模拟'),60000)
    worker.postMessage({id:1,type:props.type,current,target:props.target})
  } catch(e){fail(e.message)}
},{immediate:true})

watchEffect(()=>{
  const root=content.value
  if(!root)return
  root.replaceChildren()
  if(!cost.value || !step.value)return
  const {stoneOnly,withKeysStone,withKeysKeys}=cost.value
  const base={stones:stoneOnly,keys:0}
  appendForecast(root,step.value.preview,'下一洗',step.value)
  appendBudget(root,showKeys.value?{stones:withKeysStone,keys:withKeysKeys}:base,showKeys.value?base:null)
},{flush:'post'})
</script>
<template>
  <section class="current-plan">
    <div class="current-title">
      <h3>当前盘面 · 下一步建议</h3>
      <label><input v-model="showKeys" type="checkbox" role="switch"> 允许使用自订秘钥</label>
    </div>
    <p v-if="pending">选择本轮结果后更新建议。</p>
    <p v-else-if="error" class="expect-error">当前建议暂不可用，{{ error }}</p>
    <template v-else-if="step && cost">
      <p class="current-action">{{ step.text }}</p>
      <p>剩余期望 · {{ fmt(showKeys?cost.withKeysStone:cost.stoneOnly) }} 模组<span v-if="showKeys"> + {{ fmt(cost.withKeysKeys) }} 秘钥</span></p>
      <p v-if="plan.approx" class="dialog-note">{{ type==='character'?'多目标动态分配为近似估算。':'合并目标按分档近似估算。' }}</p>
      <p class="dialog-note">只按已生效的永久锁计算。实际洗练并选择结果后自动更新，本局初始期望保持不变。</p>
    </template>
    <p v-else>正在按当前盘面重新计算…</p>
    <div ref="content"></div>
  </section>
</template>
<style scoped>
.current-plan { margin-bottom:18px; padding-bottom:12px; border-bottom:1px solid var(--line); --bg:var(--subtle); --primary:var(--accent); }
.current-title { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:10px; }
.current-title h3 { margin:0; font-size:15px; }
.current-title label { cursor:pointer; }
.current-title input { accent-color:var(--accent); }
.current-action { font-weight:600; margin-bottom:6px; }
</style>
