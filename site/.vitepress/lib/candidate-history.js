// Журнал переходов кандидатов: восстановление СОСТОЯНИЯ на историческую дату.
// В источнике могут быть синтетические даты отказов; это модельное допущение.
import { toDate, clean } from './csv-core.js'

/** @returns {Map<string, Array<{t:number,order:number,status:string,stage:string}>>} */
export function indexCandidateHistory(rows) {
  const result = new Map()
  for (const row of rows) {
    const id = clean(row['Идентификатор отклика'])
    const t = toDate(row['Дата события'])
    if (!id || !Number.isFinite(t)) continue
    if (!result.has(id)) result.set(id, [])
    result.get(id).push({
      t,
      order: Number(row['Порядок события']) || 0,
      status: clean(row['Статус']).toLowerCase(),
      stage: clean(row['Этап'])
    })
  }
  for (const events of result.values()) {
    events.sort((a,b) => a.t - b.t || a.order - b.order)
  }
  return result
}

/** Возвращает последнюю ЗАРЕГИСТРИРОВАННУЮ к cutoff запись или null. */
export function candidateStatusAt(index, id, cutoff) {
  const events = index.get(id)
  if (!events?.length) return null
  let lo = 0, hi = events.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (events[mid].t <= cutoff) lo = mid + 1
    else hi = mid
  }
  return lo ? events[lo - 1] : null
}

export function snapshotCandidates(candidates, statusRows, cutoff) {
  if (!statusRows?.length) return candidates
  const index = indexCandidateHistory(statusRows)
  return candidates.map(x => ({
    ...x,
    // Кандидата без событий на cutoff нельзя считать действующим.
    status: candidateStatusAt(index, x.id, cutoff)?.status ?? 'неизвестно'
  }))
}
