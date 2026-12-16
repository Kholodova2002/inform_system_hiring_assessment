<script setup>
// Боковое меню ИС — общее для всех экранов. Экраны без ссылки ещё не сделаны.
import { withBase } from 'vitepress'

defineProps({
  current: { type: String, default: '' },
  foot: { type: Array, default: () => [] }
})

const ITEMS = [
  { key: 'plan', text: 'План найма', link: '/plan-naima' },
  { key: 'start', text: 'Когда начинать подбор', link: '/recruitment-start' },
  { key: 'metrics', text: 'Показатели найма', link: '/hiring-metrics' },
  { key: 'funnel', text: 'Воронка и данные', link: '/recruitment-funnel' },
  { key: 'refs', text: 'Справочники', link: '/reference-books' }
]
</script>

<template>
  <nav class="is-nav" aria-label="Разделы системы">
    <div class="is-brand">Оценка количества наймов<br /><span>ООО «ПроТех Инжиниринг»</span></div>
    <template v-for="it in ITEMS" :key="it.key">
      <a v-if="it.link" class="is-item" :href="withBase(it.link)" :aria-current="it.key === current ? 'page' : undefined">{{ it.text }}</a>
      <span v-else class="is-item is-soon" aria-disabled="true" title="Экран в разработке">{{ it.text }}</span>
    </template>
    <div class="is-foot">
      <template v-for="(line, i) in foot" :key="i">{{ line }}<br v-if="i < foot.length - 1" /></template>
    </div>
  </nav>
</template>

<style scoped>
.is-nav {
  flex: 1 1 212px;
  max-width: 248px;
  background: #1a1a18;
  color: #f3f3f1;
  padding: 22px 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.is-brand {
  padding: 0 20px 22px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
}
.is-brand span {
  font-weight: 400;
  color: #9a9a95;
  font-size: 13px;
}
.is-item {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 42px;
  padding: 10px 20px;
  color: #d6d6d2;
  font-size: 14px;
  line-height: 1.3;
  text-align: left;
  text-decoration: none;
}
.is-item[aria-current='page'] {
  background: #2f5d8c;
  color: #fff;
  font-weight: 500;
}
a.is-item:focus-visible {
  outline: 2px solid #cbd9e6;
  outline-offset: -2px;
}
.is-soon {
  cursor: default;
}
.is-foot {
  margin-top: auto;
  padding: 20px;
  font-size: 13px;
  color: #78786f;
  line-height: 1.5;
}
@media (max-width: 760px) {
  .is-nav {
    flex-basis: 100%;
    max-width: none;
  }
}
@media print {
  .is-nav {
    display: none;
  }
}
</style>
