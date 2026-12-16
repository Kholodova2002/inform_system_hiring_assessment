<script setup>
import { computed } from 'vue'
import { MONTH_SHORT } from '../../lib/start-overview.js'

const props = defineProps({
  overview: Object,
  year: Number,
  years: Array,
  spec: [String, Number],
  meta: Object
})
defineEmits(['update:year', 'update:spec', 'reset'])

const formatNum = n => Number(n || 0).toLocaleString('ru-RU')
const formatPct = v => v === null || !Number.isFinite(v) ? '—' : (v * 100).toFixed(2).replace('.', ',') + ' %'
const scale = computed(() => props.overview?.maxBar || 1)
const bar = n => ({ height: Math.max(n ? 3 : 0, Math.round((n / scale.value) * 150)) + 'px' })
const title = m => `${MONTH_SHORT[m.month - 1]} ${props.year}: потребность — ${m.needBud} бюджет, ${m.needDis} увольнения и переходящие вакансии (с предыдущего года); открыть заявки — ${m.openBud} бюджет, ${m.openDis} под увольнения и переходящие вакансии (с предыдущего года)`
</script>

<template>
  <section class="hp-card st-overview" aria-labelledby="st-overview-heading">
    <div class="st-ov-head">
      <div class="st-ov-intro">
        <h2 id="st-overview-heading" class="hp-h2">Прогноз формирования заявок на подбор</h2>
        <p class="st-sub">Потребность по месяцам и рекомендуемые месяцы открытия заявок для выполнения плана численности, рассчитанные по 50-му процентилю срока закрытия каждого профиля.</p>
      </div>
      <div class="st-ov-controls">
        <label class="hp-field st-year-field">
          <span class="hp-flabel">Год</span>
          <span class="hp-select"><select :value="year" @change="$emit('update:year', Number($event.target.value))">
            <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
          </select></span>
        </label>
        <label class="hp-field st-ov-spec-field">
          <span class="hp-flabel">Специализация</span>
          <span class="hp-select"><select :value="spec" @change="$emit('update:spec', $event.target.value)">
            <option value="all">Все специализации</option>
            <option v-for="(s, i) in meta.specs" :key="i" :value="i">{{ s }}</option>
          </select></span>
        </label>
        <button type="button" class="hp-btn hp-filter-reset" @click="$emit('reset')">Сбросить фильтры</button>
      </div>
    </div>

    <div v-if="!overview?.ok" class="st-sub">{{ overview?.reason || 'Нет данных для обзора' }}</div>
    <template v-else>
      <div class="st-ov-topline">
        <span>Потребность за {{ year }} год: <strong>{{ formatNum(overview.totals.needBud + overview.totals.needDis) }} позиций</strong></span>
        <span>Рекомендовано открыть: <strong>{{ formatNum(overview.totals.openBud + overview.totals.openDis) }} заявок</strong></span>
      </div>
      <div class="st-chart-scroll" tabindex="0" aria-label="Диаграмма по месяцам, можно прокрутить горизонтально">
        <div class="st-bar-chart" role="list" :aria-label="`Плановые потребности и открытие заявок за ${year} год`">
          <div v-for="m in overview.months" :key="m.month" class="st-chart-month" role="listitem" tabindex="0" :aria-label="title(m)" :title="title(m)">
            <div class="st-chart-bars">
              <div class="st-chart-slot">
                <span class="st-bar-value">{{ m.needBud + m.needDis || '·' }}</span>
                <div class="st-chart-bar" aria-hidden="true">
                  <span class="st-stack st-stack-need-dis" :style="bar(m.needDis)"></span>
                  <span class="st-stack st-stack-need-bud" :style="bar(m.needBud)"></span>
                </div>
              </div>
              <div class="st-chart-slot">
                <span class="st-bar-value">{{ m.openBud + m.openDis || '·' }}</span>
                <div class="st-chart-bar" aria-hidden="true">
                  <span class="st-stack st-stack-open-dis" :style="bar(m.openDis)"></span>
                  <span class="st-stack st-stack-open-bud" :style="bar(m.openBud)"></span>
                </div>
              </div>
            </div>
            <div class="st-chart-month-label">{{ m.label }}</div>
            <div class="st-chart-tip" aria-hidden="true">
              <strong>{{ m.label }} {{ year }}</strong>
              <span>Потребность: {{ m.needBud + m.needDis }}</span>
              <small>Бюджет численности — {{ m.needBud }}</small>
              <small>Увольнения и переходящие вакансии (с предыдущего года) — {{ m.needDis }}</small>
              <span>Открыть: {{ m.openBud + m.openDis }}</span>
              <small>Под новые позиции — {{ m.openBud }}</small>
              <small>Под увольнения и переходящие вакансии (с предыдущего года) — {{ m.openDis }}</small>
            </div>
          </div>
        </div>
      </div>
      <div class="st-chart-legend" aria-label="Легенда диаграммы">
        <span><i class="st-leg st-stack-need-bud"></i>Потребность: бюджет численности</span>
        <span><i class="st-leg st-stack-need-dis"></i>Потребность: увольнения и переходящие вакансии (с предыдущего года)</span>
        <span><i class="st-leg st-stack-open-bud"></i>Открыть заявки: под бюджет численности</span>
        <span><i class="st-leg st-stack-open-dis"></i>Открыть заявки: под увольнения и переходящие вакансии (с предыдущего года)</span>
      </div>
      <p v-if="overview.totals.beforeBud + overview.totals.beforeDis" class="st-ov-foot">
        {{ formatNum(overview.totals.beforeBud + overview.totals.beforeDis) }} заявок для потребности {{ year }} года рекомендовано открыть ещё в предыдущем году — они не входят в правые столбцы текущего года.
      </p>
      <p v-if="overview.totals.noP50" class="st-ov-foot st-ov-warning">
        Для {{ formatNum(overview.totals.noP50) }} позиций отсутствует определённый P50: месяц открытия не рассчитан.
      </p>
      <p class="st-sub st-ov-foot">
        Период потребности задан по датам плана найма, увольнений и переходящих вакансий. Сдвиг на P50 — прогнозный ориентир, не гарантирует закрытия вакансии в срок.
        <template v-if="year === 2023"> Остаток незакрытых вакансий на конец 2022 года неизвестен.</template>
        <template v-if="year < new Date(overview.dataDate).getUTCFullYear()"> Исторический обзор рассчитан с параметрами подбора на дату последнего среза, а не является историческим прогнозом.</template>
      </p>
    </template>
  </section>

  <section v-if="overview?.ok" class="st-overview-kpis" aria-labelledby="st-indicators-heading">
    <div class="st-ov-head st-indicators-head">
      <h2 id="st-indicators-heading" class="st-section-title">Показатели подбора</h2>
      <span class="st-sub">Исторические данные за {{ overview.windowMonths }} мес. до {{ new Date(overview.dataDate).toLocaleDateString('ru-RU', { timeZone:'UTC' }) }}</span>
    </div>
    <div class="st-ind-grid">
      <article class="hp-card st-ind-card">
        <div class="hp-kpi-top st-ind-top">
          <div class="st-ind-label">50-й процентиль закрытия</div>
          <span class="hp-info-wrap">
            <button type="button" class="hp-info" aria-label="О показателе «50-й процентиль закрытия»" aria-describedby="st-tip-p50">i</button>
            <span id="st-tip-p50" role="tooltip" class="hp-tip hp-tip-left">Оценка срока от открытия вакансии до выхода сотрудника, к которому закрывается 50 % заявок. Срез: {{ overview.closingLevel }}.</span>
          </span>
        </div>
        <div class="st-ind-value">{{ overview.p50 ?? '—' }} <small v-if="overview.p50 !== null">дн.</small></div>
      </article>
      <article class="hp-card st-ind-card">
        <div class="hp-kpi-top st-ind-top">
          <div class="st-ind-label">80-й процентиль закрытия</div>
          <span class="hp-info-wrap">
            <button type="button" class="hp-info" aria-label="О показателе «80-й процентиль закрытия»" aria-describedby="st-tip-p80">i</button>
            <span id="st-tip-p80" role="tooltip" class="hp-tip hp-tip-left">Оценка времени, к которому закрывается около 80 % заявок. Используется для более осторожного планирования, но не гарантирует закрытие в срок. Срез: {{ overview.closingLevel }}.</span>
          </span>
        </div>
        <div class="st-ind-value">{{ overview.p80 ?? '—' }} <small v-if="overview.p80 !== null">дн.</small></div>
      </article>
      <article class="hp-card st-ind-card">
        <div class="hp-kpi-top st-ind-top">
          <div class="st-ind-label">Сквозная конверсия</div>
          <span class="hp-info-wrap">
            <button type="button" class="hp-info" aria-label="О показателе «Сквозная конверсия»" aria-describedby="st-tip-conv">i</button>
            <span id="st-tip-conv" role="tooltip" class="hp-tip">Доля откликов, завершившихся выходом кандидата на работу: {{ formatNum(overview.hired) }} выходов из {{ formatNum(overview.responses) }} откликов за расчётное окно. Срез: {{ overview.funnelLevel }}.</span>
          </span>
        </div>
        <div class="st-ind-value">{{ formatPct(overview.conversion) }}</div>
      </article>
      <article class="hp-card st-ind-card">
        <div class="hp-kpi-top st-ind-top">
          <div class="st-ind-label">Закрытые вакансии</div>
          <span class="hp-info-wrap">
            <button type="button" class="hp-info" aria-label="О показателе «Закрытые вакансии»" aria-describedby="st-tip-closed">i</button>
            <span id="st-tip-closed" role="tooltip" class="hp-tip">Число заявок с подтверждённой датой выхода сотрудника, включённых в оценку срока закрытия. Незакрытых заявок (цензурированных наблюдений): {{ formatNum(overview.censored) }}.</span>
          </span>
        </div>
        <div class="st-ind-value">{{ formatNum(overview.closed) }}</div>
      </article>
    </div>
  </section>
</template>
