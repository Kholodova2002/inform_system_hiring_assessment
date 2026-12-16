---
title: Оценка количества наймов
description: Стартовая страница информационной системы оценки количества наймов по данным HR-отдела компании.
layout: doc
aside: false
outline: false
editLink: false
lastUpdated: false
---

<script setup>
import { withBase } from 'vitepress'
import { computed } from 'vue'
import { data } from './.vitepress/lib/model-store.js'
const actualPeriod = computed(() => {
  const date = data.meta?.dataDate
  return Number.isFinite(date) ? new Date(date).toLocaleDateString('ru-RU', {timeZone:'UTC'}) : 'не определена'
})
const scenarioYears = computed(() => (data.meta?.hiringPlanYears ?? []).filter(y => y > Math.floor((data.meta?.lastYm ?? 0)/100)))
</script>

<!-- Стартовый экран реализован на Markdown-странице VitePress без отдельного JS-виджета. -->
<div class="hr-home">
  <svg class="hr-home-sprite" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
    <symbol id="hr-home-bars" viewBox="0 0 24 24">
      <rect x="3" y="13" width="4" height="8" rx="1" fill="currentColor"/>
      <rect x="10" y="8" width="4" height="13" rx="1" fill="currentColor"/>
      <rect x="17" y="3" width="4" height="18" rx="1" fill="currentColor"/>
    </symbol>
    <symbol id="hr-home-calendar" viewBox="0 0 24 24">
      <rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>
      <path d="M7 3v4m10-4v4M3 10h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </symbol>
    <symbol id="hr-home-trend" viewBox="0 0 24 24">
      <path d="M3 17l6-6 4 4 8-9M15 6h6v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </symbol>
    <symbol id="hr-home-funnel" viewBox="0 0 24 24">
      <path d="M3 5h18l-7 8v5l-4 2v-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
    </symbol>
    <symbol id="hr-home-database" viewBox="0 0 24 24">
      <ellipse cx="12" cy="5" rx="9" ry="3" fill="none" stroke="currentColor" stroke-width="2"/>
      <path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5M3 12c0 1.7 4 3 9 3s9-1.3 9-3" fill="none" stroke="currentColor" stroke-width="2"/>
    </symbol>
    <symbol id="hr-home-arrow" viewBox="0 0 24 24">
      <path d="M4 12h15m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </symbol>
    <symbol id="hr-home-info" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/>
      <path d="M12 11v6m0-10h.01" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </symbol>
  </svg>

  <div class="hr-home-topline">
    <span class="hr-home-eyebrow">ИНФОРМАЦИОННАЯ СИСТЕМА · HR-АНАЛИТИКА</span>
    <span class="hr-home-status">Учебный прототип</span>
  </div>

  <header class="hr-home-hero">
    <h1>Оценка количества наймов</h1>
    <p>Планирование потребности в персонале, прогноз сроков подбора и анализ эффективности найма на основе HR-данных компании.</p>
  </header>

  <section class="hr-home-sections" aria-labelledby="hr-home-sections-title">
    <div class="hr-home-sections-head">
      <h2 id="hr-home-sections-title">Разделы системы</h2>
      <span>5 разделов</span>
    </div>
    <div class="hr-home-grid">
      <a class="hr-home-card" :href="withBase('/plan-naima')">
        <span class="hr-home-card-icon"><svg aria-hidden="true"><use href="#hr-home-bars"/></svg></span>
        <span class="hr-home-card-body"><strong>Выполнение плана найма</strong><span>Потребность, план, факт и прогноз наймов</span></span>
        <svg class="hr-home-card-arrow" aria-hidden="true"><use href="#hr-home-arrow"/></svg>
      </a>
      <a class="hr-home-card" :href="withBase('/recruitment-start')">
        <span class="hr-home-card-icon"><svg aria-hidden="true"><use href="#hr-home-calendar"/></svg></span>
        <span class="hr-home-card-body"><strong>Когда начинать подбор</strong><span>Рекомендуемые даты открытия вакансий</span></span>
        <svg class="hr-home-card-arrow" aria-hidden="true"><use href="#hr-home-arrow"/></svg>
      </a>
      <a class="hr-home-card" :href="withBase('/hiring-metrics')">
        <span class="hr-home-card-icon"><svg aria-hidden="true"><use href="#hr-home-trend"/></svg></span>
        <span class="hr-home-card-body"><strong>Показатели найма</strong><span>Кадровые коэффициенты и эффективность подбора</span></span>
        <svg class="hr-home-card-arrow" aria-hidden="true"><use href="#hr-home-arrow"/></svg>
      </a>
      <a class="hr-home-card" :href="withBase('/recruitment-funnel')">
        <span class="hr-home-card-icon"><svg aria-hidden="true"><use href="#hr-home-funnel"/></svg></span>
        <span class="hr-home-card-body"><strong>Воронка и данные</strong><span>Конверсии этапов и источники найма</span></span>
        <svg class="hr-home-card-arrow" aria-hidden="true"><use href="#hr-home-arrow"/></svg>
      </a>
      <a class="hr-home-card hr-home-card-wide" :href="withBase('/reference-books')">
        <span class="hr-home-card-icon"><svg aria-hidden="true"><use href="#hr-home-database"/></svg></span>
        <span class="hr-home-card-body"><strong>Справочники</strong><span>Классификаторы HR-данных для просмотра и поиска</span></span>
        <svg class="hr-home-card-arrow" aria-hidden="true"><use href="#hr-home-arrow"/></svg>
      </a>
    </div>
  </section>

  <footer class="hr-home-note">
    <svg aria-hidden="true"><use href="#hr-home-info"/></svg>
    <p>Используются синтетические демонстрационные данные. Фактический период — по {{actualPeriod}}. <span v-if="scenarioYears.length">Будущие годы ({{scenarioYears.join(', ')}}) представлены сценарными планами, а не подтверждённым фактом.</span></p>
    <span>ВКР · Прикладная информатика · 2027</span>
  </footer>
</div>

<style>
/* Главная VitePress: расширение только для документа с .hr-home.
   Остальные пять рабочих страниц и печатные стили их отчётов не затрагиваются. */
.VPDoc:has(.hr-home) .container,
.VPDoc:has(.hr-home) .content,
.VPDoc:has(.hr-home) .content-container,
.VPDoc:has(.hr-home) .main {
  max-width: none !important;
  min-width: 0 !important;
}
.VPDoc:has(.hr-home) .content { padding: 0 !important; }
.VPDoc:has(.hr-home) .content-container { margin: 0 !important; }
.VPDoc:has(.hr-home) .container { margin: 0 auto !important; }

.hr-home {
  --hr-home-line: var(--vp-c-divider);
  --hr-home-card-bg: #f6f8ff;
  --hr-home-card-hover: #ecf1ff;
  --hr-home-card-border: #e0e7f5;
  --hr-home-muted: var(--vp-c-text-2);
  --hr-home-accent: #2f65df;
  max-width: 1180px;
  margin: 0 auto;
  padding: 22px 0 42px;
  color: var(--vp-c-text-1);
  font-size: 15px;
  line-height: 1.5;
}
.dark .hr-home {
  --hr-home-card-bg: #1b2232;
  --hr-home-card-hover: #232e45;
  --hr-home-card-border: #2a344a;
  --hr-home-accent: #3c70ec;
}
.hr-home *, .hr-home *::before, .hr-home *::after { box-sizing: border-box; }
.hr-home-sprite { position: absolute; width: 0; height: 0; overflow: hidden; pointer-events: none; }
.hr-home-topline { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; }
.hr-home-eyebrow {
  display: inline-flex; align-items: center; padding: 6px 13px;
  border: 1px solid var(--hr-home-card-border); border-radius: 50px;
  color: var(--vp-c-brand-1); background: var(--vp-c-brand-soft);
  font-size: 12px; font-weight: 650; letter-spacing: .02em;
}
.hr-home-status { color: var(--hr-home-muted); background: var(--vp-c-default-soft); border-radius: 50px; padding: 6px 13px; font-size: 12px; font-weight: 600; }
.hr-home-hero { padding: 18px 0 26px; border-bottom: 1px solid var(--hr-home-line); }
.vp-doc .hr-home h1 {
  margin: 0; padding: 0; border: 0; max-width: 950px;
  color: var(--vp-c-text-1); font-size: clamp(34px, 3.5vw, 46px);
  line-height: 1.18; letter-spacing: -.035em; font-weight: 730;
}
.hr-home-hero > p { margin: 14px 0 0; max-width: 820px; color: var(--hr-home-muted); font-size: 16px; line-height: 1.6; }
.hr-home-sections { padding-top: 21px; }
.hr-home-sections-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 17px; }
.vp-doc .hr-home h2 { margin: 0; padding: 0; border: 0; font-size: 21px; line-height: 1.4; font-weight: 680; }
.hr-home-sections-head > span { color: var(--hr-home-muted); font-size: 13px; white-space: nowrap; }
.hr-home-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.vp-doc .hr-home .hr-home-card {
  display: flex; align-items: flex-start; gap: 17px; position: relative;
  min-width: 0; min-height: 118px; padding: 21px;
  border: 1px solid var(--hr-home-card-border); border-radius: 12px;
  background: var(--hr-home-card-bg); text-decoration: none;
  color: var(--vp-c-text-1); transition: background .16s, border-color .16s, transform .16s;
}
.vp-doc .hr-home .hr-home-card:hover { background: var(--hr-home-card-hover); border-color: var(--vp-c-brand-1); transform: translateY(-2px); }
.vp-doc .hr-home a:focus-visible { outline: 3px solid var(--vp-c-brand-1); outline-offset: 3px; }
.hr-home-card-icon {
  display: inline-flex; align-items: center; justify-content: center; flex: 0 0 53px;
  width: 53px; height: 53px; background: var(--hr-home-accent); color: #fff;
  border-radius: 12px;
}
.hr-home-card-icon svg { width: 29px; height: 29px; }
.hr-home-card-body { display: flex; flex-direction: column; min-width: 0; padding-top: 2px; padding-right: 17px; }
.hr-home-card-body strong { font-size: 15px; line-height: 1.35; font-weight: 680; color: var(--vp-c-text-1); }
.hr-home-card-body > span { margin-top: 8px; font-size: 13px; line-height: 1.5; color: var(--hr-home-muted); }
.hr-home-card-arrow { width: 18px; height: 18px; margin: 4px 0 0 auto; flex: 0 0 auto; color: var(--vp-c-text-2); }
.hr-home-card-wide { grid-column: 1 / -1; min-height: 96px !important; align-items: center !important; }
.hr-home-note {
  display: flex; align-items: center; gap: 12px; margin-top: 22px;
  border: 1px solid var(--hr-home-card-border); border-radius: 12px;
  background: var(--hr-home-card-bg); padding: 15px 18px;
}
.hr-home-note > svg { width: 20px; height: 20px; flex: none; color: var(--vp-c-brand-1); }
.hr-home-note p { flex: 1; min-width: 0; margin: 0; font-size: 12px; line-height: 1.6; color: var(--hr-home-muted); }
.hr-home-note > span { color: var(--hr-home-muted); font-size: 12px; white-space: nowrap; }
@media (max-width: 1050px) {
  .hr-home-note { flex-wrap: wrap; }
  .hr-home-note > span { margin-left: 32px; }
}
@media (max-width: 760px) {
  .hr-home { padding: 6px 0 28px; }
  .hr-home-grid { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .hr-home-card-wide { grid-column: auto; }
  .vp-doc .hr-home h1 { font-size: clamp(31px, 6.5vw, 39px); }
  .hr-home-hero > p { font-size: 14px; }
  .hr-home-hero { padding: 20px 0 28px; }
  .hr-home-sections { padding-top: 20px; }
  .hr-home-card-icon { width: 47px; height: 47px; flex-basis: 47px; }
  .hr-home-note > span { margin-left: 0; white-space: normal; }
}
@media (max-width: 470px) {
  .hr-home-topline { align-items: flex-start; }
  .hr-home-eyebrow { max-width: 100%; white-space: normal; }
  .vp-doc .hr-home .hr-home-card { padding: 15px; gap: 12px; }
  .hr-home-card-body strong { font-size: 14px; }
  .hr-home-note { align-items: flex-start; }
}
@media (prefers-reduced-motion: reduce) {
  .hr-home a { transition: none !important; }
  .vp-doc .hr-home .hr-home-card:hover { transform: none; }
}
@media print {
  .hr-home { max-width: 100%; }
  .hr-home-card, .hr-home-note { break-inside: avoid; }
  .VPDoc:has(.hr-home) .container { max-width: none !important; }
}
</style>
