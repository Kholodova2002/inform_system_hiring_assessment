<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'

defineProps({
  formats: { type: Array, required: true }
})
const emit = defineEmits(['select'])
const open = ref(false)
const root = ref(null)
function choose(format) {
  if (format.disabled) return
  open.value = false
  emit('select', format.id)
}
function closeOutside(event) {
  if (root.value && !root.value.contains(event.target)) open.value = false
}
function closeOnEscape(event) {
  if (event.key === 'Escape') open.value = false
}
onMounted(() => document.addEventListener('pointerdown', closeOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', closeOutside))
</script>

<template>
  <div ref="root" class="hp-report-export">
    <button type="button" class="hp-btn hp-report-trigger"
      title="Выгрузить отчёт" aria-label="Выгрузить отчёт"
      aria-haspopup="menu" :aria-expanded="open"
      @click="open = !open" @keydown="closeOnEscape">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
      </svg>
    </button>
    <div v-if="open" class="hp-report-options" role="menu" aria-label="Формат отчёта" @keydown="closeOnEscape">
      <button v-for="format in formats" :key="format.id" type="button" role="menuitem"
        :disabled="format.disabled" @click="choose(format)">{{ format.label }}</button>
    </div>
  </div>
</template>

<style scoped>
.hp-report-export { position: relative; flex: none; }
.hp-report-trigger {
  display: inline-flex; align-items: center; justify-content: center;
  width: 40px; height: 40px; padding: 0;
}
.hp-report-options {
  position: absolute; top: calc(100% + 8px); right: 0; z-index: 100;
  min-width: 206px; padding: 5px; border-radius: 8px;
  border: 1px solid var(--hp-border); background: var(--hp-card);
  box-shadow: 0 10px 28px rgba(0,0,0,.22);
}
.hp-report-options button {
  display: block; width: 100%; text-align: left; border-radius: 5px;
  padding: 11px 12px; font-size: 14px; line-height: 20px;
  color: var(--hp-text); cursor: pointer;
}
.hp-report-options button:is(:hover,:focus-visible) { background: var(--hp-soft); outline: none; }
.hp-report-options button:disabled { color: var(--hp-muted); opacity: .45; cursor: not-allowed; }
@media print { .hp-report-export { display: none !important; } }
</style>
