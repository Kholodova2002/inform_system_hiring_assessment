<script setup>
defineProps({ year: Number, month: [Number, String], spec: String, level: [Number, String], city: String, yearOptions: Array, MONR: Array, meta: Object, shownCities: Array, otherCities: Array })
defineEmits(['update:year', 'update:month', 'update:spec', 'update:level', 'update:city', 'reset'])
</script>
<template>
    <section class="hp-card hp-filters" aria-label="Фильтры">
      <label class="hp-field hp-w-year">
        <span class="hp-flabel">Год</span>
        <span class="hp-select"><select :value="year" @change="$emit('update:year', Number($event.target.value))"><option v-for="y in yearOptions" :key="y" :value="y">{{ y }}</option></select></span>
      </label>
      <label class="hp-field hp-w-month">
        <span class="hp-flabel">Месяц</span>
        <span class="hp-select"><select :value="month" @change="$emit('update:month', ($event.target.value === 'all' ? 'all' : Number($event.target.value)))"><option value="all">Весь год</option><option v-for="(m, i) in MONR" :key="m" :value="i + 1">{{ m }}</option></select></span>
      </label>
      <label class="hp-field hp-w-spec">
        <span class="hp-flabel">Специализация</span>
        <span class="hp-select"><select :value="spec" @change="$emit('update:spec', $event.target.value)"><option value="all">Все специализации</option><option v-for="s in meta.specs" :key="s" :value="s">{{ s }}</option></select></span>
      </label>
      <label class="hp-field hp-w-level">
        <span class="hp-flabel">Уровень должности</span>
        <span class="hp-select"><select :value="level" @change="$emit('update:level', ($event.target.value === 'all' ? 'all' : Number($event.target.value)))"><option value="all">Все уровни</option><option v-for="(l, i) in meta.levels" :key="l" :value="i">{{ l }}</option></select></span>
      </label>
      <label class="hp-field hp-w-city">
        <span class="hp-flabel">Город</span>
        <span class="hp-select"><select :value="city" @change="$emit('update:city', $event.target.value)"><option value="all">Все города</option><option v-for="c in shownCities" :key="c.name" :value="String(c.i)">{{ c.name }}</option><option v-if="otherCities.length" value="other">Прочие города</option></select></span>
      </label>
      <button type="button" class="hp-btn hp-filter-reset" @click="$emit('reset')">Сбросить фильтры</button>
    </section>
</template>
