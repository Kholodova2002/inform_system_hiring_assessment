<script setup>
defineProps({ res: Object, fmtDate: Function, pct: Function, days: Function })
</script>
<template>
  <section class="hp-kpis st-kpis" aria-label="Результат обратного расчёта даты начала подбора">
    <article class="hp-card hp-kpi">
      <div class="hp-kpi-top"><h3 class="hp-kpi-label">Открыть вакансию: ориентир P50</h3></div>
      <div class="hp-kpi-value st-date" :class="{ 'hp-warn': res.late }">{{ fmtDate(res.open) }}</div>
      <div class="hp-kpi-sub">{{ days(res.p50) }} до даты выхода — 50-й процентиль срока закрытия.</div>
      <p v-if="res.late" class="st-card-warning">Расчётная дата уже прошла. Успеть к выбранному сроку может быть сложнее.</p>
    </article>

    <article class="hp-card hp-kpi">
      <div class="hp-kpi-top"><h3 class="hp-kpi-label">Раннее открытие: ориентир P80</h3></div>
      <div class="hp-kpi-value st-date" :class="{ 'st-safe': res.safe !== null, 'st-muted': res.safe === null, 'hp-warn': res.safeLate }">{{ fmtDate(res.safe) }}</div>
      <div class="hp-kpi-sub">
        <template v-if="res.safe !== null">{{ days(res.p80) }} до выхода — 80-й процентиль. По модели около 80 % вакансий закрывались не позднее этого срока.</template>
        <template v-else>{{ res.safeReason }}</template>
      </div>
      <p v-if="res.safe !== null && res.safeLate" class="st-card-warning">Осторожная дата открытия уже прошла.</p>
      <p v-else-if="res.safeReason" class="st-card-warning">{{ res.safeReason }}</p>
    </article>

    <article class="hp-card hp-kpi">
      <div class="hp-kpi-top"><h3 class="hp-kpi-label">Требуется откликов</h3></div>
      <div class="hp-kpi-value">{{ res.responses.toLocaleString('ru-RU') }}</div>
      <div class="hp-kpi-sub">На одного нанятого — около {{ res.perHire }} откликов; сквозная конверсия {{ pct(res.overall, 2) }}.</div>
      <p class="st-card-subnote">Объём оценён для {{ res.steps.at(-1).n }} сотрудников, без ограничения потока кандидатов.</p>
    </article>
  </section>
</template>
