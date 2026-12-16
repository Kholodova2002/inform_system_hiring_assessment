<script setup>
import { computed } from 'vue'
import ReportExportMenu from '../ReportExportMenu.vue'
const props = defineProps({ ok: Boolean, meta: Object, toast: Object, fmtDate: Function, loadingData: Boolean })
defineEmits(['export'])
const formats = computed(() => [
  { id: 'xlsx', label: 'Excel (.xlsx)' },
  { id: 'pptx-exec', label: 'Презентация PowerPoint.pptx', disabled: props.loadingData },
  { id: 'pdf', label: 'PDF' },
  { id: 'csv', label: 'CSV для BI' }
])
</script>
<template>
  <header class="hp-head">
    <div>
      <h1 class="hp-title">Выполнение плана найма</h1>
      <p v-if="ok" class="hp-sub">Данные по {{ fmtDate(meta.dataDate) }}</p>
    </div>
    <div class="hp-head-actions" v-if="ok">
      <ReportExportMenu :formats="formats" @select="$emit('export', $event)" />
    </div>
  </header>
  <div class="hp-toast" :class="{ on: toast.on }" role="status" aria-live="polite">{{ toast.text }}</div>
</template>
