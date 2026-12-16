<script setup>
// Общие стили подключаются импортом, а не <style src>: один CSS-файл в нескольких компонентах
// с разными номерами блоков <style> вызывает ошибку сборки @vitejs/plugin-vue.
import '../hiring/hiring.css'
import './start.css'
import '../report-design.css'
import { ref, reactive, computed, watch } from 'vue'
import { data } from '../../lib/model-store.js'
import { computeStart } from '../../lib/start.js'
import { availableYears, defaultPlanningYear, computePlanningOverview, planningReportRows } from '../../lib/start-overview.js'
import { buildXlsx } from '../../lib/xlsx.js'
import { downloadBlob } from '../../lib/browser-download.js'
import ReportExportMenu from '../ReportExportMenu.vue'
import StartOverview from './StartOverview.vue'
import StartFilters from './StartFilters.vue'
import StartCards from './StartCards.vue'
import StartFunnel from './StartFunnel.vue'
import StartSources from './StartSources.vue'

const ok = Boolean(data.ok && data.closingByKey && data.funnelByKey)
const meta = data.meta ?? { specs: [], levels: [], cities: [], filterCities: [] }
const shownCities = computed(() => (meta.filterCities ?? [])
  .map(name => ({ name, i: meta.cities.indexOf(name) }))
  .filter(c => c.i >= 0))

// Дата по умолчанию — три месяца после текущего дня либо последнего среза.
const defaultDate = () => {
  const base = Math.max(Date.now(), Number(meta.dataDate) || 0)
  return new Date(base + 90 * 86400000).toISOString().slice(0, 10)
}
const form = reactive({ spec: 'all', level: 'all', city: 'all', title: 'all', startDate: defaultDate(), headcount: 1 })
const jobOptions = computed(() => {
  const titles = [...new Set((meta.jobs ?? [])
    // Город влияет на расчёт, но не исключает должности, ещё не встречавшиеся в городе.
    .filter(j => (form.spec === 'all' || j.spec === Number(form.spec)) &&
      (form.level === 'all' || j.level === Number(form.level)))
    .map(j => j.title)
    .filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'))
  if (titles.length) return titles
  return [...new Set((meta.jobs ?? []).map(j => j.title).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'))
})
watch(jobOptions, items => { if (form.title !== 'all' && !items.includes(form.title)) form.title = 'all' })
function resetFilters() {
  Object.assign(form, { spec:'all', level:'all', city:'all', title:'all', startDate:defaultDate(), headcount:1 })
  res.value = null
}
const res = ref(null)
// При изменении параметров прежний результат больше не относится к видимому профилю.
watch(() => [form.spec, form.level, form.city, form.title, form.startDate, form.headcount], () => { res.value = null })
const years = computed(() => availableYears(data))
const dataYear = computed(() => new Date(meta.dataDate).getUTCFullYear())
const chooseOverviewYear = () => defaultPlanningYear(years.value, dataYear.value)
const overviewYear = ref(chooseOverviewYear())
// При обновлении модели с новым фактическим годом выбираем его автоматически.
// Добавление только будущих планов не сбрасывает выбранный пользователем год.
watch(dataYear, (next, prev) => {
  if (next !== prev) overviewYear.value = chooseOverviewYear()
})
watch(years, items => {
  if (!items.includes(overviewYear.value)) overviewYear.value = chooseOverviewYear()
})
const overviewSpec = ref('all')
function resetOverviewFilters() {
  overviewYear.value = chooseOverviewYear()
  overviewSpec.value = 'all'
}
const overview = computed(() => computePlanningOverview(data, overviewYear.value, overviewSpec.value))

const idx = v => v === 'all' ? null : Number(v)
function calc() {
  res.value = computeStart(data, {
    spec: idx(form.spec), level: idx(form.level), city: idx(form.city), title: form.title,
    startDate: form.startDate, headcount: form.headcount
  })
}
const num = (v, d) => Number.isFinite(v) ? v.toFixed(d).replace('.', ',').replace('-', '−') : '—'
const pct = (v, d = 1) => Number.isFinite(v) ? num(v * 100, d) + ' %' : '—'
const days = n => {
  if (!Number.isFinite(n)) return '—'
  const a = n % 10, b = n % 100
  const w = b > 10 && b < 20 ? 'дней' : a === 1 ? 'день' : a >= 2 && a <= 4 ? 'дня' : 'дней'
  return n + ' ' + w
}
const fmtDate = t => Number.isFinite(t)
  ? new Date(t).toLocaleDateString('ru-RU', { timeZone: 'UTC' }) : '—'

const reportFormats = computed(() => [{ id: 'xlsx', label: 'Excel (.xlsx)', disabled: !overview.value?.ok }, { id: 'pdf', label: 'PDF' }])
function exportReport(kind) {
  if (kind === 'pdf') window.print()
  else if (kind === 'xlsx') downloadPlanningXlsx()
}
function downloadPlanningXlsx() {
  if (!overview.value?.ok) return
  const rows = planningReportRows(overview.value)
  const blob = buildXlsx(rows, { sheetName: 'Прогноз заявок', chart: true, boldRows: [0,5,18,21],
    widths: [20,28,16,28,27,24,43,25,23,14,42,30] })
  downloadBlob(blob, `прогноз_заявок_${overviewYear.value}.xlsx`)
}

const sources = computed(() => {
  const r = res.value
  if (!r?.ok) return []
  return [
    {
      title: 'Срок закрытия вакансии',
      value: `P50 — ${days(r.p50)}; P80 — ${days(r.p80)}`,
      level: r.closingLevel,
      warn: !r.closingExact,
      note: `${r.closedCount} закрытых, ${r.censoredCount} незакрытых в оценке за ${r.windowMonths} мес.${r.closingThresholdMet ? '' : ' (ниже порога наблюдений)'}`
    },
    {
      title: 'Конверсии воронки',
      value: 'сквозная — ' + pct(r.overall, 2),
      level: r.funnelLevel,
      warn: !r.funnelExact,
      note: `${r.funnelCount} откликов за ${r.windowMonths} мес.${r.funnelThresholdMet ? '' : ' (ниже порога наблюдений)'}`
    }
  ]
})
</script>

<template>
<div class="hp" lang="ru">
  <header class="hp-head">
    <div>
      <h1 class="hp-title">Когда начинать подбор</h1>
      <p class="hp-sub">Обзор потребности и обратный расчёт даты открытия вакансии по историческим срокам подбора</p>
    </div>
    <div class="hp-head-actions"><ReportExportMenu :formats="reportFormats" @select="exportReport" /></div>
  </header>

  <section v-if="!ok" class="hp-card hp-empty">
    <p>Недостаточно данных воронки подбора. Проверьте полноту серверного набора CSV UTF-8 и manifest.json, затем обновите страницу. При повторении ошибки обратитесь к администратору.</p>
  </section>

  <template v-else>
    <StartOverview
      :overview="overview" :year="overviewYear" :years="years" :spec="overviewSpec" :meta="meta"
      @update:year="overviewYear = $event" @update:spec="overviewSpec = $event"
      @reset="resetOverviewFilters"
    />
    <section class="st-calculator" aria-labelledby="st-calc-heading">
      <div class="st-calculator-head">
        <h2 id="st-calc-heading" class="st-section-title">Расчёт даты начала подбора</h2>
        <p class="st-sub">Задайте профиль, желаемую дату выхода и количество сотрудников. Расчёт не создаёт заявку в системе.</p>
      </div>
      <StartFilters
        v-model:spec="form.spec" v-model:level="form.level" v-model:city="form.city"
        v-model:title="form.title" :job-options="jobOptions"
        v-model:start-date="form.startDate" v-model:headcount="form.headcount"
        :meta="meta" :shown-cities="shownCities" @submit="calc" @reset="resetFilters"
      />
      <section v-if="!res" class="hp-card hp-empty st-instruction">
        <p>Заполните параметры и нажмите «Рассчитать».</p>
      </section>
      <section v-else-if="!res.ok" class="hp-card hp-empty st-error" role="alert">
        <p>{{ res.reason }}</p>
      </section>
      <template v-else>
        <StartCards :res="res" :fmt-date="fmtDate" :pct="pct" :days="days" />
        <div class="st-row">
          <StartFunnel :steps="res.steps" :pct="pct" />
          <StartSources :sources="sources" />
        </div>
        <p class="st-sub st-disclaimer">Данные актуальны на {{ fmtDate(res.dataDate) }}. Расчёт по историческим конверсиям и процентилям — статистическая оценка, а не гарантия подбора к указанной дате. Для нескольких сотрудников сроки закрытия всех ставок могут различаться.</p>
      </template>
    </section>
  </template>
</div>
</template>

