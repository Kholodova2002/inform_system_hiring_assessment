<script setup>
import { computed } from 'vue'
const props = defineProps({ fcHead: String, hasActualPeriodData: Boolean, planCompletion: Function, tableRows: Array, totalCols: Object, isAll: Boolean, res: Object, hint: String, dash: Function, num: Function, windowMonths: Number })
const closingDaysTooltip = computed(() => `50-й процентиль по Каплану — Мейеру за предшествующие ${props.windowMonths} мес., включая незакрытые вакансии`)
</script>
<template>
    <section class="hp-card hp-table-card">
      <h2 class="hp-h2 hp-pad">По специализациям</h2>
      <div class="hp-table-scroll">
        <table class="hp-table">
          <thead>
            <tr>
              <th scope="col">Специализация</th>
              <th scope="col">План найма, чел.</th>
              <th scope="col">Факт, чел.</th>
              <th scope="col" title="Фактические наймы за выбранный период / План найма за тот же период × 100 %. При нулевом плане процент не рассчитывается.">Выполнение плана, %</th>
              <th scope="col">{{ fcHead }}</th>
              <th scope="col">Укомплектован&shy;ность, %</th>
              <th scope="col" :title="closingDaysTooltip">Срок закрытия, дней</th>
              <th scope="col">Текучесть, %</th>
              <th scope="col">Оборот по выбытию, %</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in tableRows" :key="row.r.name">
              <th scope="row">{{ row.r.name }}</th>
              <td>{{ dash(row.c.plan) }}</td>
              <td>{{ dash(row.c.fact) }}</td>
              <td>{{ hasActualPeriodData ? num(planCompletion(row.c.fact, row.c.plan), 1) : '–' }}</td>
              <td>{{ dash(row.c.fc) }}</td>
              <td>{{ row.r.nil ? '–' : num(row.r.staffing, 1) }}</td>
              <td>{{ row.r.nil ? '–' : dash(row.r.closeDays) }}</td>
              <td>{{ row.r.nil ? '–' : num(row.r.turnover, 1) }}</td>
              <td>{{ row.r.nil ? '–' : num(row.r.attrition, 1) }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr :class="{ 'hp-muted-row': !isAll }">
              <th scope="row">{{ isAll ? 'Итого' : 'Все специализации' }}</th>
              <td>{{ dash(totalCols.plan) }}</td>
              <td>{{ dash(totalCols.fact) }}</td>
              <td>{{ hasActualPeriodData ? num(planCompletion(totalCols.fact, totalCols.plan), 1) : '–' }}</td>
              <td>{{ dash(totalCols.fc) }}</td>
              <td>{{ res.total.nil ? '–' : num(res.total.staffing, 1) }}</td>
              <td>{{ res.total.nil ? '–' : dash(res.total.closeDays) }}</td>
              <td>{{ res.total.nil ? '–' : num(res.total.turnover, 1) }}</td>
              <td>{{ res.total.nil ? '–' : num(res.total.attrition, 1) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p v-if="hint" class="hp-note">{{ hint }}</p>
    </section>
</template>
