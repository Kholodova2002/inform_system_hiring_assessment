<script setup>
defineProps({ sources: Array })
</script>
<template>
  <section class="hp-card st-col">
    <h3 class="hp-h2">Источники расчётных параметров</h3>
    <table class="st-src">
      <tbody>
        <tr v-for="s in sources" :key="s.title">
          <td>
            <span class="st-src-title">{{ s.title }}</span><br />
            <span class="st-sub">{{ s.value }}</span>
          </td>
          <td>
            <span class="st-tag" :class="s.warn ? 'st-tag-warn' : 'st-tag-src'">{{ s.level }}</span><br />
            <span class="st-sub">{{ s.note }}</span>
          </td>
        </tr>
      </tbody>
    </table>
    <p class="st-sub st-src-foot">Жёлтая метка означает, что использован более широкий статистический срез либо число наблюдений ниже установленного порога.</p>
  </section>
</template>
