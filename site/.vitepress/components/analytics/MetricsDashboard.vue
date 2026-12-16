<script setup>
// Общие стили подключаются импортом, а не <style src>: один CSS-файл в нескольких компонентах
// с разными номерами блоков <style> вызывает ошибку сборки @vitejs/plugin-vue.
import '../hiring/hiring.css'
import './analytics.css'
import '../report-design.css'
import { ref, computed } from 'vue'
import { data } from '../../lib/model-store.js'
import { recruitmentYearReport, RECRUITMENT_METRICS, formatRecruitmentMetric } from '../../lib/recruitment-analytics.js'
import { buildXlsx } from '../../lib/xlsx.js'
import { downloadBlob } from '../../lib/browser-download.js'
import ReportExportMenu from '../ReportExportMenu.vue'
const meta = data.meta ?? {specs:[],levels:[],cities:[]}
const years = computed(() => (meta.years ?? []).filter(y=>y<=Math.floor((meta.lastYm??0)/100)))
const chosenYear = ref('all')
const month=ref('all'),spec=ref('all'),level=ref('all'),city=ref('all')
function resetFilters() {
  chosenYear.value = 'all'
  month.value = 'all'
  spec.value = 'all'
  level.value = 'all'
  city.value = 'all'
}
const shortMonthNames = ['янв.','февр.','мар.','апр.','мая','июн.','июл.','авг.','сент.','окт.','нояб.','дек.']
const latestPeriodLabel=computed(()=>{
 const last=Number(meta.lastYm)||0
 return last%100===12?'':`янв.–${shortMonthNames[last%100-1]??'?'}`
})
const monthNames = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const shownYears=computed(()=>chosenYear.value==='all'?years.value:years.value.filter(y=>y===Number(chosenYear.value)))
const report=computed(()=>shownYears.value.map(year=>recruitmentYearReport(data,{
  year,month:month.value,spec:spec.value,level:level.value,city:city.value
})))
const bySection=kind=>RECRUITMENT_METRICS.filter(x=>x.section===kind)
const fmt = formatRecruitmentMetric
const current=computed(()=>report.value.at(-1))
const reportFormats=computed(()=>[{id:'xlsx',label:'Excel (.xlsx)',disabled:!report.value.length},{id:'pdf',label:'PDF'}])
function exportReport(kind){if(kind==='pdf')window.print();else if(kind==='xlsx')exportXlsx()}
const kpis=computed(()=>[
  {name:'Принято сотрудников',key:'hires',unit:'person',tip:'Фактическое число приёмов за выбранный период по кадровым событиям.'},
  {name:'Укомплектованность',key:'staffing',unit:'percent',tip:'Занятые позиции / плановая численность на отчётную дату. Не среднесписочная численность.'},
  {name:'Коэффициент текучести',key:'turnover',unit:'percent',tip:'Увольнения по учитываемым причинам / среднесписочная численность × 100 %.'},
  {name:'Сквозная конверсия',key:'overallConversion',unit:'percentFractionSmall',tip:'Вышли на работу из когорты откликов / отклики за период. Для недавних откликов результат ещё может измениться.'}
])
const fmtDate=t=>new Date(t).toLocaleDateString('ru-RU',{timeZone:'UTC'})
function exportXlsx(){
  if(!report.value.length)return
  const rows=[['Показатели найма'],['Период',month.value==='all'?'Весь доступный год':monthNames[month.value-1]],
    ['Срез',spec.value==='all'?'Компания':meta.specs[Number(spec.value)]],
    ['Отчётная дата',fmtDate(meta.dataDate)],[],['Показатель','Формула',...shownYears.value.map(String),'Для чего используется']]
  for(const section of ['staff','recruit']) {
    rows.push([section==='staff'?'ПОКАЗАТЕЛИ ДВИЖЕНИЯ ПЕРСОНАЛА':'ПОКАЗАТЕЛИ ПОДБОРА'])
    for(const m of bySection(section))rows.push([m.label,m.formula,...report.value.map(r=>fmt(r[m.key],m.unit)),m.purpose])
    rows.push([])
  }
  rows.push(['Примечание',`Последний фактический период — по ${fmtDate(meta.dataDate)}; конверсии — по когортам откликов; незакрытые заявки учитываются при оценке срока.`])
  const blob=buildXlsx(rows,{sheetName:'Показатели найма',widths:[39,68,...shownYears.value.map(()=>18),62]})
  downloadBlob(blob, 'показатели_найма.xlsx')
}
</script>
<template>
<div class="hp" lang="ru">
  <header class="hp-head"><div>
    <h1 class="hp-title">Показатели найма</h1>
    <p class="am-intro">Движение персонала и эффективность подбора на единой базе HR-данных. Значения рассчитываются по выбранным фильтрам.</p>
  </div><div class="hp-head-actions"><ReportExportMenu :formats="reportFormats" @select="exportReport" /></div></header>
  <section v-if="!data.ok" class="hp-card am-empty">Не удалось сформировать отчёт: проверьте полноту и корректность CSV UTF-8, опубликованных на корпоративном сервере.</section>
  <template v-else>
    <section class="hp-card hp-filters am-filters" aria-label="Фильтры показателей">
      <label class="hp-field am-w-year"><span class="hp-flabel">Год</span><span class="hp-select"><select v-model="chosenYear"><option value="all">Все годы</option><option v-for="y in years" :key="y" :value="String(y)">{{y}}</option></select></span></label>
      <label class="hp-field am-w-month"><span class="hp-flabel">Месяц</span><span class="hp-select"><select v-model="month"><option value="all">Весь год</option><option v-for="(m,i) in monthNames" :key="i" :value="i+1">{{m}}</option></select></span></label>
      <label class="hp-field am-w-spec"><span class="hp-flabel">Специализация</span><span class="hp-select"><select v-model="spec"><option value="all">Все специализации</option><option v-for="(s,i) in meta.specs" :key="i" :value="i">{{s}}</option></select></span></label>
      <label class="hp-field am-w-level"><span class="hp-flabel">Уровень должности</span><span class="hp-select"><select v-model="level"><option value="all">Все уровни</option><option v-for="(s,i) in meta.levels" :key="i" :value="i">{{s}}</option></select></span></label>
      <label class="hp-field am-w-city"><span class="hp-flabel">Город</span><span class="hp-select"><select v-model="city"><option value="all">Все города</option><option v-for="(s,i) in meta.cities" :key="i" :value="i">{{s}}</option></select></span></label>
      <button type="button" class="hp-btn hp-filter-reset" @click="resetFilters">Сбросить фильтры</button>
    </section>
    <section class="am-kpis" aria-label="Основные показатели выбранного года">
      <article v-for="k in kpis" :key="k.key" class="hp-card am-kpi">
        <div class="hp-kpi-top"><span class="am-kpi-label">{{k.name}}</span>
          <span class="hp-info-wrap"><button type="button" class="hp-info" :aria-label="'Пояснение: '+k.name">i</button><span class="hp-tip">{{k.tip}}</span></span>
        </div><strong class="am-kpi-value">{{fmt(current?.[k.key],k.unit)}}</strong>
        <small class="am-kpi-note">{{current?.year}} {{month==='all'?'год':monthNames[month-1]}}</small>
      </article>
    </section>
    <section v-for="(group,g) in [{id:'staff',title:'Показатели движения персонала'},{id:'recruit',title:'Показатели эффективности подбора'}]" :key="g" class="hp-card am-table-card">
      <h2 class="hp-h2 am-section-title">{{group.title}}</h2>
      <div class="am-table-scroll"><table class="am-table">
        <thead><tr><th scope="col">Показатель</th><th scope="col">Как рассчитывается</th><th v-for="y in shownYears" :key="y" scope="col" class="am-number">{{y}}<small v-if="y===Math.floor(meta.lastYm/100) && latestPeriodLabel">{{latestPeriodLabel}}</small></th><th scope="col">Назначение / ограничение</th></tr></thead>
        <tbody><tr v-for="metric in bySection(group.id)" :key="metric.key"><th scope="row">{{metric.label}}</th><td class="am-formula">{{metric.formula}}</td><td v-for="(r,i) in report" :key="i" class="am-number">{{fmt(r[metric.key],metric.unit)}}
        </td><td class="am-note">{{metric.purpose}}</td></tr></tbody>
      </table></div>
    </section>
  </template>
</div>
</template>

