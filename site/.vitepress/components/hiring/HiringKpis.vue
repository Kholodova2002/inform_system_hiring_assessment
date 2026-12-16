<script setup>
defineProps({ kpis: Array })
</script>
<template>
    <section class="hp-kpis" aria-label="Ключевые показатели">
      <article v-for="(k, i) in kpis" :key="i" class="hp-card hp-kpi">
        <div class="hp-kpi-top">
          <h2 class="hp-kpi-label">{{ k.lbl }}</h2>
          <span class="hp-info-wrap">
            <button type="button" class="hp-info" :aria-label="'Как считается: ' + k.lbl">i</button>
            <span role="tooltip" class="hp-tip" :class="{ 'hp-tip-left': i < 3 }">{{ k.tip }}</span>
          </span>
        </div>
        <div class="hp-kpi-value">{{ k.val }}</div>
        <div class="hp-kpi-sub">{{ k.note }}</div>
      </article>
    </section>
</template>
