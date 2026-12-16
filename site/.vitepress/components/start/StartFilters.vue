<script setup>
defineProps({
  spec: [Number, String], level: [Number, String], city: [Number, String], title: String, jobOptions: Array,
  startDate: String, headcount: [Number, String],
  meta: Object, shownCities: Array
})
defineEmits(['update:spec', 'update:level', 'update:city', 'update:title', 'update:startDate', 'update:headcount', 'submit', 'reset'])
</script>
<template>
  <section class="hp-card hp-filters" aria-label="Профиль вакансии">
    <label class="hp-field hp-w-spec">
      <span class="hp-flabel">Специализация</span>
      <span class="hp-select">
        <select :value="spec" @change="$emit('update:spec', $event.target.value)">
          <option value="all">Любая</option>
          <option v-for="(s, i) in meta.specs" :key="s" :value="i">{{ s }}</option>
        </select>
      </span>
    </label>
    <label class="hp-field hp-w-level">
      <span class="hp-flabel">Уровень должности</span>
      <span class="hp-select">
        <select :value="level" @change="$emit('update:level', $event.target.value)">
          <option value="all">Любой</option>
          <option v-for="(l, i) in meta.levels" :key="l" :value="i">{{ l }}</option>
        </select>
      </span>
    </label>
    <label class="hp-field hp-w-city">
      <span class="hp-flabel">Город</span>
      <span class="hp-select">
        <select :value="city" @change="$emit('update:city', $event.target.value)">
          <option value="all">Любой</option>
          <option v-for="c in shownCities" :key="c.name" :value="c.i">{{ c.name }}</option>
        </select>
      </span>
    </label>
    <label class="hp-field st-w-title">
      <span class="hp-flabel">Должность</span>
      <span class="hp-select">
        <select :value="title" @change="$emit('update:title', $event.target.value)">
          <option value="all">Любая должность</option>
          <option v-for="job in jobOptions" :key="job" :value="job">{{ job }}</option>
        </select>
      </span>
    </label>
    <label class="hp-field st-w-date">
      <span class="hp-flabel">Дата выхода под проект</span>
      <input class="st-inp" type="date" :value="startDate" @input="$emit('update:startDate', $event.target.value)" />
    </label>
    <label class="hp-field st-w-n">
      <span class="hp-flabel">Сколько человек</span>
      <input class="st-inp" type="number" min="1" max="99" :value="headcount" @input="$emit('update:headcount', Number($event.target.value))" />
    </label>
    <div class="hp-field st-w-btn">
      <span class="hp-flabel" aria-hidden="true">&nbsp;</span>
      <button type="button" class="hp-btn" @click="$emit('submit')">Рассчитать</button>
      <button type="button" class="hp-btn st-reset-btn" @click="$emit('reset')">Сбросить фильтры</button>
    </div>
  </section>
</template>
