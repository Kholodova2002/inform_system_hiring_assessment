<script setup>
// Общие стили подключаются импортом, а не <style src>: один CSS-файл в нескольких компонентах
// с разными номерами блоков <style> вызывает ошибку сборки @vitejs/plugin-vue.
import './hiring.css'
import '../report-design.css'
import { ref, computed, watch } from 'vue'
import { data, serverDataState } from '../../lib/model-store.js'
import { compute } from '../../lib/metrics.js'
import { buildXlsx } from '../../lib/xlsx.js'
import { buildHiringExecutivePptx } from '../../lib/hiring-executive-pptx.js'
import { hiringPresentationDate } from '../../lib/hiring-presentation-period.js'
import { downloadBlob } from '../../lib/browser-download.js'
import { hiringColumns, hiringPlanCompletion, hiringReportRows, hiringCsvText } from '../../lib/hiring-report.js'

const MON = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const MONR = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь']
const NB = ' '

const ok = computed(() => data.ok)
const meta = data.meta ?? { specs: [], levels: [], cities: [], years: [], filterCities: [] }
// Цели задаются в справочнике calculation_parameters.csv.
const TARGET = meta.targets ?? { staffing: 95, turnoverYear: 12 }
const lastYear = computed(() => ok.value ? Math.floor(meta.lastYm / 100) : null)
const yearOptions = computed(() => [...meta.years].reverse())

// Города: отдельно — отмеченные в cities.csv, остальные — «Прочие города».
const shownCities = computed(() => meta.filterCities.map((name) => ({ name, i: meta.cities.indexOf(name) })).filter((c) => c.i >= 0))
const otherCities = computed(() => meta.cities.map((_, i) => i).filter((i) => !shownCities.value.some((c) => c.i === i)))

const fmtDate = (t) => {
  const d = new Date(t)
  return String(d.getUTCDate()).padStart(2, '0') + '.' + String(d.getUTCMonth() + 1).padStart(2, '0') + '.' + d.getUTCFullYear()
}

// ─── Фильтры ───
const year = ref(lastYear.value)
// После загрузки обновлённого пакета выбираем новый фактический год,
// только если пользователь ещё оставался на прежнем последнем годе.
watch(lastYear, (next, prev) => { if (year.value === prev) year.value = next })
const month = ref('all')
const spec = ref('all')
const level = ref('all')
const city = ref('all')

// Возвращаем все пять фильтров к первоначальному виду. Год — последний
// доступный фактический год, в том числе после браузерной загрузки CSV.
function resetFilters() {
  year.value = lastYear.value
  month.value = 'all'
  spec.value = 'all'
  level.value = 'all'
  city.value = 'all'
}

const cityFilter = computed(() => (city.value === 'all' ? 'all' : city.value === 'other' ? otherCities.value : [Number(city.value)]))
const res = computed(() =>
  ok.value ? compute(data, { year: year.value, month: month.value, level: level.value, city: cityFilter.value }) : null
)
const isAll = computed(() => spec.value === 'all')
const isMonth = computed(() => month.value !== 'all')
// Месяц текущего года, по которому ещё нет данных: есть только план и прогноз.
const futureMonth = computed(() => isMonth.value && !res.value.avail.includes(month.value))
const mode = computed(() => (isMonth.value ? 'month' : res.value.isCurrentYear ? 'current' : 'year'))
const scope = computed(() => (isAll.value ? res.value.total : res.value.rows.find((r) => r.name === spec.value)))
const per = computed(() => (isMonth.value ? MONR[month.value - 1] + ' ' + year.value : String(year.value)))

// План, факт и итог периода: за месяц, с начала текущего года или за прошедший год.
function cols(r) {
  return hiringColumns(r, month.value, res.value.isCurrentYear)
}

// ─── Форматирование ───
const fin = (v) => Number.isFinite(v)
const num = (v, d) => (fin(v) ? v.toFixed(d).replace('.', ',').replace('-', '−') : '–')
const pct = (v, d = 1) => (fin(v) ? num(v, d) + NB + '%' : '–')
const dash = (v) => (v ? String(v) : '–')
function plural(n, forms) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return forms[2]
  if (b > 1 && b < 5) return forms[1]
  if (b === 1) return forms[0]
  return forms[2]
}
const hiresWord = (n) => plural(n, ['найм', 'найма', 'наймов'])
const daysWord = (n) => plural(n, ['день', 'дня', 'дней'])

// ─── Карточки ───
const kpis = computed(() => {
  const s = scope.value
  const c = cols(s)
  const n = res.value.period.length
  const prevLbl =
    mode.value === 'month'
      ? MONR[month.value - 1] + ' ' + (year.value - 1) + ' — '
      : mode.value === 'current'
        ? MON[res.value.period[0] - 1] + '–' + MON[res.value.period[n - 1] - 1] + ' ' + (year.value - 1) + ' — '
        : 'за ' + (year.value - 1) + ' г. — '
  const prev = (v, f) => (s.prev ? prevLbl + f(v) : '')
  const excluded = meta.turnoverExcluded ?? []
  const fcCard = mode.value === 'current' || futureMonth.value
  const forecastPending = fcCard && !meta.hiringForecastReady
  return [
    {
      lbl: mode.value === 'month' ? 'Нанято за месяц, чел.' : mode.value === 'current' ? 'Нанято с начала года, чел.' : 'Нанято за год, чел.',
      val: futureMonth.value ? '–' : String(c.fact),
      note: mode.value === 'month' ? 'план за месяц — ' + c.plan : mode.value === 'current' ? 'план за ' + n + ' мес. — ' + s.planPeriod : 'план за год — ' + c.plan,
      tip: mode.value === 'month' ? 'Число принятых по внешнему найму за выбранный месяц.' : 'Число принятых по внешнему найму с начала выбранного года по отчётную дату.'
    },
    {
      lbl: 'Укомплектованность штата',
      val: pct(s.staffing),
      note: (fin(s.staffingDate) ? 'на ' + fmtDate(s.staffingDate) + ', ' : '') + 'цель — не менее ' + TARGET.staffing + NB + '%',
      tip: 'Фактическая численность ÷ плановая численность × 100 % на одну и ту же отчётную дату. Для годового обзора — конец последнего месяца с фактом; для отдельного месяца — конец выбранного месяца. Если выбран будущий месяц, показывается последний доступный фактический срез.'
    },
    {
      lbl: 'Коэффициент оборота по приёму',
      val: pct(s.hireRate),
      note: prev(s.prev?.hireRate, pct),
      tip: 'Принятые за период ÷ среднесписочную численность × 100 %. Показывает, насколько интенсивно компания нанимает относительно своего размера.'
    },
    {
      lbl: 'Коэффициент замещения',
      val: num(s.replacement, 2),
      note: prev(s.prev?.replacement, (v) => num(v, 2)),
      tip: '(Принятые − уволенные) ÷ уволенные, уволенные берутся все. Значение ниже нуля означает, что найм не покрывает увольнения и штат сокращается.'
    },
    {
      lbl: 'Коэффициент текучести',
      val: pct(s.turnover),
      note: futureMonth.value
        ? 'месяц ещё не закрыт'
        : mode.value === 'month'
          ? 'уволено за месяц — ' + s.leavPeriod + ' чел.'
          : mode.value === 'current'
            ? 'цель за ' + n + ' мес. — ' + num((TARGET.turnoverYear * n) / 12, 0) + NB + '%, за год — ' + TARGET.turnoverYear + NB + '%'
            : 'цель — не более ' + TARGET.turnoverYear + NB + '% за год',
      tip: 'Уволенные за период ÷ среднесписочную численность × 100 %.' + (excluded.length ? ' Не учитывает ' + excluded.join(' и ') + '.' : '')
    },
    {
      lbl: 'Коэффициент оборота по выбытию',
      val: pct(s.attrition),
      note: prev(s.prev?.attrition, pct),
      tip: 'Все выбытия за период ÷ среднесписочную численность × 100 %.' + (excluded.length ? ' В отличие от текучести учитывает ' + excluded.join(' и ') + ', поэтому не бывает ниже неё.' : '')
    },
    {
      lbl: fcCard ? 'Прогноз выполнения плана найма' : 'Выполнение плана найма',
      val: forecastPending ? '–' : pct(c.plan ? (c.fc / c.plan) * 100 : NaN),
      note: forecastPending ? 'Прогноз уточняется по данным воронки' : c.fc + ' ' + hiresWord(c.fc) + ' из ' + c.plan,
      tip: forecastPending ? 'Прогноз будущих наймов пока не показывается: ранее существовавшая эвристика не соответствует новой утверждённой методике. Расчёт по воронке и срокам подбора подключим после тестирования.' : fcCard
        ? (futureMonth.value ? 'Прогноз наймов за месяц ÷ план найма на месяц × 100 %.' : 'Прогноз наймов к 31.12 ÷ годовой план найма × 100 %.') +
          ' Прогноз учитывает действующих кандидатов, исторические конверсии этапов, время до выхода и сезонность новых откликов; ограничен потребностью в найме. Для отдельного месяца прогноз может превышать план месяца за счёт закрытия переходящих вакансий.'
        : 'Нанято за период ÷ план найма на период × 100 %.'
    }
  ].map((k) => ({ ...k, tip: k.tip.replace(/ %/g, NB + '%') }))
})

// ─── График: двенадцать месяцев, при наведении — окно с планом, фактом или прогнозом ───

const BAR_AREA = 140

const chart = computed(() => {
  const s = scope.value
  if (!s || !res.value) return []

  const last = res.value.avail.at(-1) ?? 0

  const items = MON.map((label, i) => {
    const closed = i + 1 <= last
    const bud = Number(s.budM?.[i] ?? 0)
    const dis = Number(s.disM?.[i] ?? 0)
    const disForecast = Number(s.disForecastM?.[i] ?? 0)
    const departureForecast = Number(s.forecastDeparturesM?.[i] ?? 0)
    const value = closed
      ? (s.hiresM?.[i] ?? 0)
      : (res.value.forecastReady ? (s.fcM?.[i] ?? 0) : 0)

    return {
      label,
      i,
      bud,
      dis,
      disForecast,
      departureForecast: Math.round(departureForecast),
      plan: bud + dis,
      value,
      kind: closed ? 'fact' : 'forecast',
      closed
    }
  })

  const max = Math.max(
    1,
    ...items.flatMap(m => [m.plan, m.value])
  )

  const h = v => ({
    height: Math.max(
      v ? 2 : 0,
      Math.round((v / max) * BAR_AREA)
    ) + 'px'
  })

  const seg = (v, total) => ({
    height: total ? (v / total) * 100 + '%' : '0%'
  })

  return items.map(m => {
    const kindLabel = m.closed ? 'Факт' : 'Прогноз'
    const pctTxt = m.plan
      ? num(Math.round(m.value / m.plan * 100), 0) + NB + '%'
      : '–'

    return {
      ...m,
      full: MONR[m.i][0].toUpperCase() + MONR[m.i].slice(1),
      kindLabel,
      pct: pctTxt,
      planStyle: h(m.plan),
      budStyle: seg(m.bud, m.plan),
      disStyle: seg(m.dis, m.plan),
      valueStyle: h(m.value),
      planForecast: !m.closed,
      dim: isMonth.value && month.value !== m.i + 1,
      aria:
        MONR[m.i] +
        ': Бюджет численности ' + m.bud +
        ', Увольнения и переходящие вакансии (с предыдущего года) ' + m.dis + ', ' +
        kindLabel.toLowerCase() + ' ' + m.value
    }
  })
})

const chartTitle = computed(() =>
  isMonth.value
    ? 'План найма и принято — выделен ' +
      MONR[month.value - 1]
    : 'План найма и принято по месяцам'
)

// ─── Таблица: все специализации или только выбранная ───
const fcHead = computed(() => (mode.value === 'current' ? 'Прогноз к 31.12, чел.' : mode.value === 'year' ? 'Итог года, чел.' : futureMonth.value ? 'Прогноз за месяц, чел.' : 'Итог месяца, чел.'))
// Процент считается по факту выбранного периода. Для месяцев без факта
// показываем прочерк, даже если на этот период уже есть план и прогноз.
const hasActualPeriodData = computed(() => year.value <= lastYear.value && (!isMonth.value || !futureMonth.value))
const tableRows = computed(() =>
  res.value.rows.filter((r) => (isAll.value ? !r.empty : r.name === spec.value)).map((r) => ({ r, c: cols(r) }))
)
const totalCols = computed(() => cols(res.value.total))
const hint = computed(() => {
  const term = (r) => (fin(r.closeDays) ? ' при сроке закрытия P50 ' + r.closeDays + ' ' + daysWord(r.closeDays) : '')
  const dateNote = futureMonth.value ? ' Укомплектованность рассчитана на ' + fmtDate(res.value.total.staffingDate) + '.' : ''
  if (isAll.value) {
    const list = res.value.rows.filter((r) => !r.nil && fin(r.staffing))
    if (!list.length) return ''
    const w = list.reduce((a, b) => (b.staffing < a.staffing ? b : a))
    return w.name + ' — самая недоукомплектованная специализация: ' + num(w.staffing, 1) + NB + '%' + term(w) + ' (' + per.value + ').' + dateNote
  }
  const s = scope.value
  if (s.nil) return s.name + ' (' + per.value + '): в выбранном срезе нет позиций.'
  return s.name + ' (' + per.value + '): укомплектованность ' + num(s.staffing, 1) + NB + '%' + term(s) + '.' + dateNote
})

// ─── Выгрузка отчёта ───
const toast = ref({ on: false, text: '' })
let toastTimer
function showToast(text) {
  toast.value = { on: true, text }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = { on: false, text }), 4200)
}

function reportTable() {
  return hiringReportRows({
    res: res.value, month: month.value, spec: spec.value,
    levelLabel: level.value === 'all' ? 'все уровни' : meta.levels[level.value],
    cityLabel: city.value === 'all' ? 'все города' : city.value === 'other' ? 'прочие города' : meta.cities[Number(city.value)],
    periodLabel: per.value,
    hasActualYearData: year.value <= lastYear.value
  })
}

function exportAs(kind) {
  const base = 'hiring_plan_' + year.value + (isMonth.value ? '_' + String(month.value).padStart(2, '0') : '')
  const title = 'Отчёт «Выполнение плана найма, ' + per.value + '»'
  if (kind === 'xlsx') {
    const rows = reportTable()
    downloadBlob(buildXlsx(rows, { sheetName: 'План найма', boldRows: [0, 3, rows.length - 1], widths: [44, 16, 12, 23, 22, 22, 18, 13, 20] }), base + '.xlsx')
    showToast(title + ' сохранён в Excel: ' + base + '.xlsx')
  } else if (kind === 'pptx-exec') {
    if (serverDataState.status === 'loading') {
      showToast('Дождитесь загрузки и проверки актуальных CSV, затем выгрузите презентацию.')
      return
    }
    try {
      const presentation = buildHiringExecutivePptx({
        model: data, summary: res.value, scope: scope.value,
        period: per.value, year: year.value, month: month.value,
        spec: spec.value, level: level.value, city: city.value, otherCities: otherCities.value,
        months: chart.value,
        filters: [spec.value === 'all' ? 'Все специализации' : spec.value,
          level.value === 'all' ? 'Все уровни' : meta.levels[level.value],
          city.value === 'all' ? 'Все города' : city.value === 'other' ? 'Прочие города' : meta.cities[Number(city.value)]],
        dataDate: hiringPresentationDate({year: year.value, month: month.value, dataDate: meta.dataDate})
      })
      downloadBlob(presentation, 'Презентация PowerPoint.pptx')
      showToast('Управленческая презентация сформирована по выбранному периоду и фильтрам.')
    } catch (error) {
      showToast('Не удалось создать управленческую презентацию. Проверьте данные.')
      console.error('Ошибка экспорта управленческой презентации:', error)
    }
  } else if (kind === 'csv') {
    const text = hiringCsvText(reportTable())
    downloadBlob(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }), base + '.csv')
    showToast(title + ' сохранён в CSV: ' + base + '.csv')
  } else {
    showToast('В окне печати выберите «Сохранить как PDF».')
    setTimeout(() => window.print(), 300)
  }
}

// Ошибки загрузки показываются только если страницу не из чего построить.
const loadErrors = (data.protocol?.issues ?? []).filter((i) => i.level === 'error')

import HiringHeader from './HiringHeader.vue'
import HiringFilters from './HiringFilters.vue'
import HiringKpis from './HiringKpis.vue'
import HiringChart from './HiringChart.vue'
import HiringTable from './HiringTable.vue'
</script>
<template>
<div class="hp" lang="ru">
  <HiringHeader :ok="ok" :meta="meta" :toast="toast" :fmt-date="fmtDate" :loading-data="serverDataState.status === 'loading'" @export="exportAs" />
  <template v-if="ok">
    <HiringFilters v-model:year="year" v-model:month="month" v-model:spec="spec" v-model:level="level" v-model:city="city" :year-options="yearOptions" :MONR="MONR" :meta="meta" :shown-cities="shownCities" :other-cities="otherCities" @reset="resetFilters" />
    <HiringKpis :kpis="kpis" />
    <HiringChart :chart-title="chartTitle" :chart="chart" :year="year" :res="res" />
    <HiringTable :fc-head="fcHead" :has-actual-period-data="hasActualPeriodData" :plan-completion="hiringPlanCompletion" :table-rows="tableRows" :total-cols="totalCols" :is-all="isAll" :res="res" :hint="hint" :dash="dash" :num="num" :window-months="meta.windowMonths" />
  </template>
  <section v-else class="hp-card hp-empty">
    <h2 class="hp-h2">Данных пока нет</h2>
    <p>Проверьте, что на корпоративном сервере опубликован полный набор CSV UTF-8 с актуальным manifest.json, затем обновите страницу. При повторении ошибки обратитесь к администратору.</p>
    <ul class="hp-issues"><li v-for="(it, i) in loadErrors" :key="i">{{ it.text }}</li></ul>
  </section>
</div>
</template>

