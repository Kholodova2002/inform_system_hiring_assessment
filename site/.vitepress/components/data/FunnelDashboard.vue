<script setup>
// Общие стили подключаются импортом, а не <style src>: один CSS-файл в нескольких компонентах
// с разными номерами блоков <style> вызывает ошибку сборки @vitejs/plugin-vue.
import '../hiring/hiring.css'
import './data.css'
import '../report-design.css'
import {ref,computed,watch} from 'vue'
import {data} from '../../lib/model-store.js'
import {funnelReport} from '../../lib/funnel-report.js'
import {buildXlsx} from '../../lib/xlsx.js'
import {downloadBlob} from '../../lib/browser-download.js'
import ReportExportMenu from '../ReportExportMenu.vue'
const latestYear=computed(()=>Math.floor(data.meta.lastYm/100))
const year=ref(latestYear.value)
watch(latestYear,(next,prev)=>{if(year.value===prev)year.value=next})
const month=ref('all'),spec=ref('all'),level=ref('all'),city=ref('all')
function resetFilters() {
  year.value = Math.floor(data.meta.lastYm / 100)
  month.value = 'all'
  spec.value = 'all'
  level.value = 'all'
  city.value = 'all'
}
const months=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const years=computed(()=>data.meta.years.filter(y=>y<=Math.floor(data.meta.lastYm/100)))
const r=computed(()=>funnelReport(data,{year:year.value,month:month.value,spec:spec.value,level:level.value,city:city.value}))
const reportFormats=computed(()=>[{id:'xlsx',label:'Excel (.xlsx)',disabled:!r.value.ok},{id:'pdf',label:'PDF'}])
function exportReport(kind){if(kind==='pdf')window.print();else if(kind==='xlsx')exportXlsx()}
const pct=x=>x===null||!Number.isFinite(x)?'—':(x*100).toFixed(2).replace('.',',')+' %'
const fmt=x=>(x??0).toLocaleString('ru-RU')
function exportXlsx(){
 if(!r.value.ok)return
 const rows=[['Воронка и данные — '+year.value],['Данные по этапам: когорта откликов; источники: по датам выхода'],[],['Этап','Дошли до этапа','База предыдущего этапа','Конверсия этапа, %','От всех откликов, %'],['Отклики',r.value.responses,'','100','100'],...r.value.stages.map(s=>[s.label,s.count,s.base,s.rate===null?'':+(100*s.rate).toFixed(2),s.overall===null?'':+(100*s.overall).toFixed(2)]),[],['Источник выхода на работу','Наймов','Доля, %'],...r.value.sources.map(s=>[s.name,s.hires,+(100*s.share).toFixed(2)])]
 const blob=buildXlsx(rows,{sheetName:'Воронка и данные',widths:[49,26,28,25,28]})
 downloadBlob(blob, `воронка_${year.value}.xlsx`)
}
</script>
<template>
<div class="hp" lang="ru">
 <header class="hp-head"><div><h1 class="hp-title">Воронка и данные</h1><p class="st-sub">Переходы между этапами подбора и источники выходов на работу по синтетическим HR-данным.</p></div><div class="hp-head-actions"><ReportExportMenu :formats="reportFormats" @select="exportReport" /></div></header>
 <section class="hp-card hp-filters fd-filters" aria-label="Фильтры воронки">
  <label class="hp-field"><span class="hp-flabel">Год</span><span class="hp-select"><select v-model.number="year"><option v-for="y in years" :key="y" :value="y">{{y}}</option></select></span></label>
  <label class="hp-field"><span class="hp-flabel">Месяц</span><span class="hp-select"><select v-model="month"><option value="all">Весь год</option><option v-for="(m,i) in months" :key="i" :value="i+1">{{m}}</option></select></span></label>
  <label class="hp-field"><span class="hp-flabel">Специализация</span><span class="hp-select"><select v-model="spec"><option value="all">Все специализации</option><option v-for="(s,i) in data.meta.specs" :key="i" :value="i">{{s}}</option></select></span></label>
  <label class="hp-field"><span class="hp-flabel">Уровень должности</span><span class="hp-select"><select v-model="level"><option value="all">Все уровни</option><option v-for="(s,i) in data.meta.levels" :key="i" :value="i">{{s}}</option></select></span></label>
  <label class="hp-field"><span class="hp-flabel">Город</span><span class="hp-select"><select v-model="city"><option value="all">Все города</option><option v-for="(s,i) in data.meta.cities" :key="i" :value="i">{{s}}</option></select></span></label>
  <button type="button" class="hp-btn hp-filter-reset" @click="resetFilters">Сбросить фильтры</button>
 </section>
 <section v-if="!r.ok" class="hp-card fd-message">{{r.reason}}</section>
 <template v-else>
  <div class="fd-summary">
   <article class="hp-card"><span>Получено откликов</span><strong>{{fmt(r.responses)}}</strong></article>
   <article class="hp-card"><span>Сквозная конверсия откликов</span><strong>{{pct(r.overall)}}</strong></article>
   <article class="hp-card"><span>Выходов на работу по источникам</span><strong>{{fmt(r.totalHires)}}</strong></article>
  </div>
  <section class="hp-card fd-card"><h2 class="hp-h2">Воронка подбора</h2><p class="fd-note">Конверсия этапа = кандидаты этапа / кандидаты предыдущего этапа × 100 %. Выбор периода относится к дате отклика, поэтому поздние этапы учитываются для этой же группы.</p>
   <div v-if="!r.responses" class="fd-message">Для выбранного периода и профиля нет откликов.</div>
   <div v-else class="fd-table-wrap"><table class="fd-table"><thead><tr><th>Этап</th><th>Кандидатов</th><th>Доля от откликов</th><th>Конверсия этапа</th></tr></thead><tbody>
    <tr><th>Отклики</th><td>{{fmt(r.responses)}}</td><td><div class="fd-bar" style="width:100%"></div>100,00 %</td><td>—</td></tr>
    <tr v-for="s in r.stages" :key="s.key"><th>{{s.label}}</th><td>{{fmt(s.count)}}</td><td><div class="fd-bar" :style="{width:Math.max(0,100*(s.overall??0))+'%'}"></div>{{pct(s.overall)}}</td><td>{{pct(s.rate)}}</td></tr>
   </tbody></table></div>
  </section>
  <section class="hp-card fd-card"><h2 class="hp-h2">Источники найма</h2><p class="fd-note">Количество подтверждённых выходов и их доля по источникам. В отличие от воронки, здесь учитывается месяц фактического выхода, а не месяц отклика.</p>
   <div v-if="!r.sources.length" class="fd-message">Подтверждённых выходов за выбранный период нет.</div>
   <div v-else class="fd-table-wrap"><table class="fd-table"><thead><tr><th>Источник</th><th>Вышли на работу</th><th>Доля</th></tr></thead><tbody><tr v-for="s in r.sources" :key="s.name"><th>{{s.name}}</th><td>{{fmt(s.hires)}}</td><td><div class="fd-bar" :style="{width:Math.max(0,100*s.share)+'%'}"></div>{{pct(s.share)}}</td></tr></tbody></table></div>
  </section>
 </template>
</div>
</template>

