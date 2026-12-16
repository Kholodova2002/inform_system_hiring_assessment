<script setup>
import {ref,watch,nextTick,onBeforeUnmount} from 'vue'
import {serverDataState} from '../lib/model-store.js'
// Полоса уведомления выводится в слот layout-top темы VitePress. Чтобы боковое меню
// и верхняя панель не перекрывали её, тема сдвигается на высоту полосы.
const bar=ref(null)
function syncTop(){
 if(typeof document==='undefined')return
 const h=bar.value?bar.value.offsetHeight:0
 if(h)document.documentElement.style.setProperty('--vp-layout-top-height',h+'px')
 else document.documentElement.style.removeProperty('--vp-layout-top-height')
}
watch(()=>[serverDataState.status,serverDataState.phase,serverDataState.error],()=>nextTick(syncTop),{immediate:true})
if(typeof window!=='undefined')window.addEventListener('resize',syncTop)
onBeforeUnmount(()=>{if(typeof window!=='undefined')window.removeEventListener('resize',syncTop)})
</script>
<template>
 <div v-if="serverDataState.status==='loading'" ref="bar" class="sd-status" role="status">
  Проверка актуальных данных на корпоративном сервере…
  <span v-if="serverDataState.phase">{{serverDataState.phase}}</span>
 </div>
 <div v-else-if="serverDataState.status==='error'" ref="bar" class="sd-warning" role="alert">
  Серверные HR-данные недоступны или не прошли проверку. Показана версия, включённая в сборку сайта.
  <span>{{serverDataState.error}}</span>
 </div>
</template>
<style scoped>
.sd-status,.sd-warning{position:relative;z-index:30;padding:9px 24px;font-size:13px;line-height:1.45;border-bottom:1px solid var(--vp-c-divider)}
.sd-status{background:var(--vp-c-bg-soft);color:var(--vp-c-text-2)}
.sd-warning{background:#fff1db;color:#522c00;border-color:#b77b16}
.sd-status span,.sd-warning span{display:block;font-size:12px;opacity:.85;word-break:break-word}
</style>
