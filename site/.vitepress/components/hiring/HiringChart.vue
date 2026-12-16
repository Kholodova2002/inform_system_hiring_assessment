
<script setup>
defineProps({
  chartTitle: String,
  chart: Array,
  year: Number,
  res: Object
})
</script>

<template>
  <section class="hp-card hp-chart-card">
    <h2 class="hp-h2">{{ chartTitle }}</h2>

    <div class="hp-chart-scroll">
      <div
        class="hp-chart"
        role="list"
        :aria-label="'План найма и принято за ' + year"
      >
        <div
          v-for="m in chart"
          :key="m.i"
          class="hp-month"
          :class="{ 'hp-dim': m.dim }"
          role="listitem"
          tabindex="0"
          :aria-label="m.aria"
        >
          <div class="hp-plot">
            <div class="hp-pair">
              <!-- Составной столбик вакансий -->
              <div class="hp-col">
                <span v-if="m.plan" class="hp-val">
                  {{ m.plan }}
                </span>

                <div
                  class="hp-bar hp-stacked"
                  :class="{ 'hp-plan-forecast': m.planForecast }"
                  :style="m.planStyle"
                >
                  <span
                    class="hp-segment hp-budget"
                    :style="m.budStyle"
                  ></span>
                  <span
                    class="hp-segment hp-dismissal"
                    :style="m.disStyle"
                  ></span>
                </div>
              </div>

              <!-- Принято / прогноз -->
              <div class="hp-col">
                <span v-if="m.value" class="hp-val">
                  {{ m.value }}
                </span>

                <span
                  class="hp-bar"
                  :class="'hp-' + m.kind"
                  :style="m.valueStyle"
                ></span>
              </div>
            </div>
          </div>

          <div class="hp-mlabel">{{ m.label }}</div>

          <!-- Подсказка -->
          <div class="hp-mtip" aria-hidden="true">
            <div class="hp-mtip-title">
              {{ m.full }} {{ year }}
            </div>

            <div class="hp-mtip-row">
              <span class="hp-key hp-budget"></span>
              <b>{{ m.bud }}</b>
              <span>Бюджет численности</span>
            </div>

            <div class="hp-mtip-row">
              <span class="hp-key hp-dismissal"></span>
              <b>{{ m.dis }}</b>
              <span>Увольнения и переходящие вакансии (с предыдущего года)</span>
            </div>

            <div class="hp-mtip-row">
              <span class="hp-key" :class="'hp-' + m.kind"></span>
              <b>{{ m.value }}</b>
              <span>{{ m.kindLabel }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="hp-legend">
      <span>
        <i class="hp-key hp-budget"></i>
        Бюджет численности
      </span>
      <span>
        <i class="hp-key hp-dismissal"></i>
        Увольнения и переходящие вакансии (с предыдущего года)
      </span>
      <span>
        <i class="hp-key hp-fact"></i>
        Факт
      </span>
      <span v-if="res?.isCurrentYear && res?.forecastReady">
        <i class="hp-key hp-forecast"></i>
        Прогноз
      </span>
    </div>
    <p v-if="res?.isCurrentYear && res?.replacementForecastReady && !res?.forecastReady" class="hp-note">
      Для будущих месяцев потребность в замещениях оценена по историческим увольнениям. Прогноз фактического числа наймов появится после проверки модели воронки.
    </p>
    <p v-else-if="res?.isCurrentYear && !res?.replacementForecastReady" class="hp-note">
      Прогноз замещений и прогноз наймов пока недоступны.
    </p>
  </section>
</template>
