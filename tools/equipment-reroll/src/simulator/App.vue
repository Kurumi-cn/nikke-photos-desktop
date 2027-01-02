<script setup>
import AffixSimulator from './AffixSimulator.vue'
</script>
<template>
<main>
  <header class="simulator-header">
    <div><h1>装备洗练模拟器</h1><p>自由尝试洗练与锁定策略，不修改角色档案。</p></div>
    <span class="rule-settings">国服与国际服 · 新规则</span>
  </header>
  <details class="rule-details"><summary>规则说明</summary><p>首次改造时，非空词条固定 11 阶且必须应用。此后同一栏位不会抽到完全相同的效果与数值，空栏仍可重复。可保留原词条。模拟结果仅供参考。</p></details>
  <AffixSimulator rule-version="global"/>
</main>
</template>
