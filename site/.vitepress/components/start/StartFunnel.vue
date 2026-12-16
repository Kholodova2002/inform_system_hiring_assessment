<script setup>
defineProps({ steps: Array, pct: Function })
</script>
<template>
  <section class="hp-card st-col">
    <h3 class="hp-h2">Сколько кандидатов требуется на этапах</h3>
    <p class="st-sub">Проценты — историческая конверсия относительно предыдущего этапа; количества округляются вверх от общей сквозной конверсии.</p>
    <ol class="st-steps">
      <li v-for="(s, i) in steps" :key="s.key" class="st-step">
        <span class="st-n">{{ s.n.toLocaleString('ru-RU') }}</span>
        <span class="st-t">{{ s.label }}</span>
        <span class="st-c">{{ i === 0 ? '100 %' : pct(s.conv, 1) }}</span>
      </li>
    </ol>
  </section>
</template>
