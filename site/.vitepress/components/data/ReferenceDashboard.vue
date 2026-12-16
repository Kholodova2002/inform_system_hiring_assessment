<script setup>
// Общие стили подключаются импортом, а не <style src>: один CSS-файл в нескольких компонентах
// с разными номерами блоков <style> вызывает ошибку сборки @vitejs/plugin-vue.
import '../hiring/hiring.css'
import '../start/start.css'
import './data.css'
import '../report-design.css'
import {ref,computed} from 'vue'
import {data,serverDataState} from '../../lib/model-store.js'
import ReportExportMenu from '../ReportExportMenu.vue'
const dictionaries=[
  {key:'specializations',label:'Функциональные блоки и специализации',columns:['Код функционального блока','Специализация']},
  {key:'levels',label:'Должности и уровни',columns:['Должность','Номер уровня','Уровень должности']},
  {key:'cities',label:'Города',columns:['Город','Отдельно в фильтре']},
  {key:'eventCodes',label:'Кадровые события',columns:['Код','Расшифровка','Тип','Учитывать в текучести']}
]
const selected=ref('specializations'),query=ref(''),limit=ref(80)
const current=computed(()=>dictionaries.find(d=>d.key===selected.value)||dictionaries[0])
const rows=computed(()=>data.references?.[selected.value]??[])
const filtered=computed(()=>rows.value.filter(r=>current.value.columns.some(col=>String(r[col]??'').toLocaleLowerCase('ru-RU').includes(query.value.trim().toLocaleLowerCase('ru-RU')))))
const visible=computed(()=>filtered.value.slice(0,limit.value))
function resetFilters(){selected.value='specializations';query.value='';limit.value=80}
function exportReport(kind){if(kind==='pdf')window.print()}
</script>
<template>
<div class="hp" lang="ru">
 <header class="hp-head"><div><h1 class="hp-title">Справочники</h1><p class="st-sub">Классификаторы HR-данных. Актуальная модель формируется из файлов корпоративного сервера.</p></div><div class="hp-head-actions"><ReportExportMenu :formats="[{id:'pdf',label:'PDF'}]" @select="exportReport" /></div></header>
 <section class="hp-card fd-card"><h2 class="hp-h2">Справочные данные</h2>
  <p class="fd-note">Источник: серверный набор CSV в кодировке UTF-8. <span v-if="serverDataState.status==='loading'">Выполняется проверка серверной версии…</span><span v-else-if="serverDataState.status==='ready'">Серверная версия данных загружена.</span><span v-else-if="serverDataState.status==='error'">Серверный набор не загружен; показана модель из последней сборки.</span></p>
  <div class="fd-filters">
   <label class="hp-field"><span class="hp-flabel">Справочник</span><span class="hp-select"><select v-model="selected" @change="limit=80;query=''"><option v-for="d in dictionaries" :key="d.key" :value="d.key">{{d.label}}</option></select></span></label>
   <label class="hp-field"><span class="hp-flabel">Поиск</span><input v-model="query" class="st-inp" type="search" placeholder="Код, должность или название" @input="limit=80" /></label>
   <button type="button" class="hp-btn hp-filter-reset" @click="resetFilters">Сбросить фильтры</button>
  </div>
  <p class="fd-note">Записей: {{filtered.length.toLocaleString('ru-RU')}}. Данные справочников используются для сопоставления функциональных блоков, должностей и кадровых событий.</p>
  <div class="fd-table-wrap"><table class="fd-table"><thead><tr><th v-for="c in current.columns" :key="c">{{c}}</th></tr></thead>
   <tbody><tr v-for="(r,i) in visible" :key="i"><td v-for="c in current.columns" :key="c">{{r[c]||'—'}}</td></tr></tbody>
  </table></div>
  <button v-if="visible.length<filtered.length" class="hp-btn rb-more" type="button" @click="limit+=80">Показать ещё ({{filtered.length-visible.length}})</button>
 </section>
</div>
</template>
<style scoped>.rb-more{margin-top:16px}</style>
