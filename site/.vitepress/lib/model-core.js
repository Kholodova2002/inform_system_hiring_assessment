// Расчётная модель: читает CSV-выгрузки, сводит их к компактному кубу
// «месяц × специализация × уровень × город» и вычисляет показатели, требующие не только простого суммирования:
// вакансии по штатным позициям, потребность в найме и прогноз.
import { toNumber, toDate, clean } from './csv-core.js'
import { forecastAttrition } from './attrition.js'
import { forecastHires } from './hiring-forecast.js'
import { kaplanMeier, survival, quantile } from './survival.js'

const DAY = 86400000
// Значения по умолчанию; рабочие значения берутся из справочника «Параметры расчёта».
const DEFAULT_PARAMS = {
  staffing_target: { label: 'Целевая укомплектованность, не менее, %', value: 95 },
  turnover_target: { label: 'Целевая текучесть за год, не более, %', value: 12 },
  min_obs: { label: 'Минимум закрытых вакансий в группе для прогноза', value: 30 },
  min_resp: { label: 'Минимум откликов в группе для конверсий воронки', value: 300 },
  window_months: { label: 'Окно для сроков закрытия вакансий, мес.', value: 36 },
  season_years: { label: 'Сколько полных прошлых лет берётся для сезонности увольнений', value: 3 },
  min_leave_events: { label: 'Минимум увольнений в группе для прогноза', value: 5 },
  min_leave_exposure: { label: 'Минимум человеко-месяцев в группе для прогноза', value: 120 }
}
const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь']

const ymOf = (t) => {
  const d = new Date(t)
  return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1
}
const yearOf = (k) => Math.floor(k / 100)
const monthStart = (k) => Date.UTC(yearOf(k), (k % 100) - 1, 1)
const monthEnd = (k) => Date.UTC(yearOf(k), k % 100, 0)
const prevYm = (k) => (k % 100 === 1 ? k - 89 : k - 1)
const addMonths = (k, n) => {
  const t = yearOf(k) * 12 + (k % 100) - 1 + n
  return Math.floor(t / 12) * 100 + (t % 12) + 1
}
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d

const TYPES = {
  events: { label: 'Кадровые события', need: ['Дата', 'Вид мероприятия', 'Город', 'Должность', 'Код функционального блока', 'Идентификатор штатной позиции'] },
  hiringPlan: { label: 'План найма на новые позиции', need: ['Год', 'Номер месяца', 'Дата', 'Город', 'Должность', 'Код функционального блока', 'Идентификатор штатной позиции', 'Численность'] },
  plan: { label: 'Плановая численность', need: ['Год', 'Город', 'Должность', 'Код функционального блока', 'Идентификатор штатной позиции', 'Численность'] },
  fact: { label: 'Фактическая численность', need: ['Год', 'Город', 'Должность', 'Код функционального блока', 'Идентификатор штатной позиции', 'Численность'] },
  avg: { label: 'Среднесписочная численность', need: ['Год', 'Город', 'Должность', 'Код функционального блока', 'Идентификатор штатной позиции', 'Численность'] },
  refSpec: { label: 'Справочник специализаций', need: ['Код функционального блока', 'Специализация'] },
  refLevel: { label: 'Справочник уровней должностей', need: ['Должность', 'Номер уровня', 'Уровень должности'] },
  refCodes: { label: 'Справочник кадровых мероприятий', need: ['Код', 'Расшифровка', 'Тип', 'Учитывать в текучести'] },
  refParams: { label: 'Параметры расчёта', need: ['Код', 'Параметр', 'Значение'] },
  refCities: { label: 'Справочник городов', need: ['Город', 'Отдельно в фильтре'] },
  statusHistory: { label: 'История статусов кандидатов', need: ['Идентификатор отклика', 'Номер заявки', 'Дата события', 'Статус', 'Этап', 'Источник даты'] },
  funnel: { label: 'Воронка подбора', need: ['Дата отклика', 'Последний пройденный этап', 'Город', 'Должность', 'Код функционального блока'] }
}

// Тип файла определяется по колонкам, а плановая и фактическая численность (у них одинаковая шапка) — по имени файла.
function classify(name, header) {
  const h = new Set(header)
  const n = name.toLowerCase()
  if (h.has('Дата события') && h.has('Идентификатор отклика') && h.has('Статус')) return 'statusHistory'
  if (h.has('Последний пройденный этап')) return 'funnel'
  if (h.has('Вид мероприятия')) return 'events'
  if (h.has('Учитывать в текучести')) return 'refCodes'
  if (h.has('Параметр') && h.has('Значение')) return 'refParams'
  if (h.has('Отдельно в фильтре')) return 'refCities'
  if (h.has('Номер уровня')) return 'refLevel'
  if (h.has('Специализация') && !h.has('Год')) return 'refSpec'
  if (h.has('Год') && h.has('Численность')) {
    // New position hiring plan is a separate business dataset, NOT planned headcount.
    if (h.has('Дата') && h.has('Идентификатор штатной позиции')) return 'hiringPlan'
    if (h.has('Занято дней в месяце') || n.includes('среднесп') || n.includes('average')) return 'avg'
    if (n.includes('план') || n.includes('plan')) return 'plan'
    if (n.includes('факт') || n.includes('списоч') || n.includes('actual') || n.includes('fact')) return 'fact'
    return 'headcount' // по имени не понять — решим после чтения всех файлов
  }
  return null
}

function monthKey(r) {
  const y = Number(r['Год'])
  let m = Number(r['Номер месяца'])
  if (!m) m = MONTHS.indexOf(clean(r['Месяц']).toLowerCase()) + 1
  return y && m ? y * 100 + m : NaN
}

export function buildModelFromTables(tables) {
  const protocol = { files: [], issues: [] }
  const issue = (level, text) => protocol.issues.push({ level, text })

  // ─── 1. Чтение файлов ───
  const src = Object.fromEntries(Object.keys(TYPES).map((k) => [k, []]))
  const undecided = []
  for (const item of [...tables].sort((a,b)=>a.name.localeCompare(b.name))) {
    const name = item.name
    let t
    try {
      if (item.error) throw new Error(item.error)
      t = item.table
      if (!t?.header || !t?.rows) throw new Error('CSV не прочитан')
    } catch (e) {
      issue('error', name + ': файл не прочитан — ' + e.message)
      continue
    }
    const type = classify(name, t.header)
    if (!type) {
      issue('warn', name + ': тип файла не распознан, файл пропущен. Проверьте шапку и имя файла.')
      continue
    }
    if (type === 'headcount') {
      undecided.push({ name, t })
      continue
    }
    const miss = TYPES[type].need.filter((c) => !t.header.includes(c))
    if (['plan', 'fact', 'avg', 'hiringPlan'].includes(type) && !t.header.includes('Номер месяца') && !t.header.includes('Месяц')) {
      miss.push('Номер месяца')
    }
    if (miss.length) {
      issue('error', name + ': нет колонок «' + miss.join('», «') + '», файл пропущен')
      continue
    }
    for (const row of t.rows) src[type].push(row)
    protocol.files.push({ name, type: TYPES[type].label, rows: t.rows.length, encoding: t.encoding })
  }
  // Файлы численности без «план»/«факт» в имени: плановая численность — та, где строк больше
  // (в плане есть и вакантные позиции).
  undecided.sort((a, b) => b.t.rows.length - a.t.rows.length)
  for (const { name, t } of undecided) {
    const type = !src.plan.length ? 'plan' : !src.fact.length ? 'fact' : null
    if (!type) {
      issue('warn', name + ': третий файл численности без «план» или «факт» в имени, пропущен')
      continue
    }
    for (const row of t.rows) src[type].push(row)
    protocol.files.push({ name, type: TYPES[type].label + ' (определено по числу строк)', rows: t.rows.length, encoding: t.encoding })
  }
  const missing = ['events', 'plan', 'avg'].filter((k) => !src[k].length).map((k) => TYPES[k].label)
  if (missing.length) {
    issue('error', 'Не хватает данных: ' + missing.join(', ') + '. Проверьте комплектность CSV UTF-8 на корпоративном сервере и обновите страницу.')
    return { ok: false, protocol }
  }
  if (!src.fact.length) {
    issue('warn', 'Нет файла фактической численности — занятость позиций взята из среднесписочной численности.')
    src.fact = src.avg
  }

  // ─── 2. Справочники ───
  const params = Object.fromEntries(Object.entries(DEFAULT_PARAMS).map(([k, v]) => [k, v.value]))
  const seenParams = new Set()
  for (const r of src.refParams) {
    const code = clean(r['Код']).toLowerCase()
    const v = toNumber(r['Значение'])
    if (code in params) seenParams.add(code)
    if (!(code in params)) {
      issue('warn', 'Параметры расчёта: неизвестный код «' + clean(r['Код']) + '», строка пропущена')
    } else if (!(v > 0)) {
      issue('warn', 'Параметры расчёта: у «' + clean(r['Параметр']) + '» значение «' + clean(r['Значение']) + '» не число, взято ' + params[code])
    } else {
      params[code] = v
    }
  }
  const missedParams = Object.keys(params).filter((k) => !seenParams.has(k))
  if (missedParams.length) {
    issue('warn', 'Параметры расчёта по умолчанию: ' + missedParams.map((k) => DEFAULT_PARAMS[k].label + ' — ' + params[k]).join('; '))
  }
  // Города, которые показываются в фильтре отдельно; остальные — «Прочие города».
  const filterCities = src.refCities
    .filter((r) => clean(r['Отдельно в фильтре']).toLowerCase() === 'да')
    .map((r) => clean(r['Город']))
    .filter(Boolean)
  const MIN_OBS = Math.round(params.min_obs)
  const WINDOW_MONTHS = Math.round(params.window_months)
  const SEASON_YEARS = Math.round(params.season_years)

  const specByCode = new Map()
  const specs = []
  for (const r of src.refSpec) {
    const code = clean(r['Код функционального блока'])
    const s = clean(r['Специализация'])
    if (!code || !s) continue
    specByCode.set(code, s)
    if (!specs.includes(s)) specs.push(s)
  }
  const levelByTitle = new Map()
  const levelNames = new Map()
  for (const r of src.refLevel) {
    const num = Number(r['Номер уровня'])
    const name = clean(r['Уровень должности'])
    if (!num || !name) continue
    levelByTitle.set(clean(r['Должность']).toLowerCase(), num)
    levelNames.set(num, name)
  }
  const levelNums = [...levelNames.keys()].sort((a, b) => a - b)
  const levels = levelNums.map((n) => levelNames.get(n))
  const codes = new Map()
  for (const r of src.refCodes) {
    codes.set(clean(r['Код']).toUpperCase(), {
      name: clean(r['Расшифровка']),
      kind: { 'приём': 'hire', 'прием': 'hire', 'увольнение': 'leave', 'перевод': 'transfer' }[clean(r['Тип']).toLowerCase()] ?? null,
      turnover: clean(r['Учитывать в текучести']).toLowerCase() === 'да'
    })
  }
  if (!codes.size) {
    issue('warn', 'Нет справочника кадровых мероприятий: Z1 считается приёмом, остальные коды — увольнением, в текучесть идёт только Z10.')
  }
  const codeInfo = (code) =>
    codes.get(code) ?? (codes.size ? null : { name: code, kind: code === 'Z1' ? 'hire' : 'leave', turnover: code === 'Z10' })

  // ─── 3. Измерения ───
  const UNKNOWN_SPEC = 'Специализация не определена'
  const UNKNOWN_LEVEL = 'Уровень не определён'
  const unknownCodes = new Set()
  const unknownTitles = new Set()
  const cities = []
  const cityIdx = new Map()
  const combos = []
  const comboIdx = new Map()
  const specOf = (code) => {
    const c = clean(code)
    if (specByCode.has(c)) return specByCode.get(c)
    const mnemo = c.split(' ').slice(1).join(' ')
    for (const [k, v] of specByCode) if (k.split(' ').slice(1).join(' ') === mnemo && mnemo) return v
    unknownCodes.add(c)
    return UNKNOWN_SPEC
  }
  const comboCache = new Map()
  function comboOf(r) {
    const key = r['Код функционального блока'] + '|' + r['Должность'] + '|' + r['Город']
    let c = comboCache.get(key)
    if (c !== undefined) return c
    const sName = specOf(r['Код функционального блока'])
    if (!specs.includes(sName)) specs.push(sName)
    const title = clean(r['Должность']).toLowerCase()
    let lvl
    if (levelByTitle.has(title)) lvl = levels.indexOf(levelNames.get(levelByTitle.get(title)))
    else {
      unknownTitles.add(clean(r['Должность']))
      if (!levels.includes(UNKNOWN_LEVEL)) levels.push(UNKNOWN_LEVEL)
      lvl = levels.indexOf(UNKNOWN_LEVEL)
    }
    const city = clean(r['Город']) || 'Город не указан'
    if (!cityIdx.has(city)) {
      cityIdx.set(city, cities.length)
      cities.push(city)
    }
    const triple = [specs.indexOf(sName), lvl, cityIdx.get(city)]
    const tk = triple.join('|')
    if (!comboIdx.has(tk)) {
      comboIdx.set(tk, combos.length)
      combos.push(triple)
    }
    c = comboIdx.get(tk)
    comboCache.set(key, c)
    return c
  }

  // ─── 4. Численность по позициям и месяцам ───
  const cube = new Map()
  const cell = (k, c) => {
    const key = k * 10000 + c
    let v = cube.get(key)
    if (!v) {
      v = { k, c, plan: 0, fact: 0, hc: 0, avg: 0, hires: 0, leav: 0, turn: 0 }
      cube.set(key, v)
    }
    return v
  }
  const planPos = new Map() // позиция → (месяц → комбинация)
  const plannedTitle = new Map() // позиция → название должности
  const planYms = new Set()
  for (const r of src.plan) {
    const k = monthKey(r)
    if (!k) continue
    const pos = clean(r['Идентификатор штатной позиции'])
    const c = comboOf(r)
    plannedTitle.set(pos, clean(r['Должность']))
    cell(k, c).plan += toNumber(r['Численность']) || 0
    if (!planPos.has(pos)) planPos.set(pos, new Map())
    planPos.get(pos).set(k, c)
    planYms.add(k)
  }
  const factPos = new Map()
  const factYms = new Set()
  let factOutsidePlan = 0
  for (const r of src.fact) {
    const k = monthKey(r)
    if (!k || !(toNumber(r['Численность']) > 0)) continue
    const pos = clean(r['Идентификатор штатной позиции'])
    if (!factPos.has(pos)) factPos.set(pos, new Map())
    const c = comboOf(r)
    factPos.get(pos).set(k, c)
    cell(k, c).fact += toNumber(r['Численность'])
    factYms.add(k)
    if (!planPos.get(pos)?.has(k)) factOutsidePlan++
  }
  const avgYms = new Set()
  for (const r of src.avg) {
    const k = monthKey(r)
    if (!k) continue
    cell(k, comboOf(r)).avg += toNumber(r['Численность']) || 0
    avgYms.add(k)
  }
  const firstYm = Math.min(...planYms)
  const lastYm = Math.max(...[...avgYms].filter((k) => factYms.has(k)))
  const T = monthEnd(lastYm)
  const dataStart = monthStart(firstYm)

  // ─── 5. Кадровые события ───
  const eventsByPos = new Map()
  const decodeDiff = new Set()
  let badDates = 0
  let afterEnd = 0
  let outsidePlan = 0
  for (const r of src.events) {
    const t = toDate(r['Дата'])
    if (Number.isNaN(t)) {
      badDates++
      continue
    }
    if (t > T) {
      afterEnd++
      continue
    }
    const code = clean(r['Вид мероприятия']).toUpperCase()
    const info = codeInfo(code)
    if (!info || !info.kind) {
      unknownCodes.add('код ' + code)
      continue
    }
    if (r['Расшифровка'] && info.name && clean(r['Расшифровка']).toLowerCase() !== info.name.toLowerCase()) {
      decodeDiff.add(code + ': в выгрузке «' + clean(r['Расшифровка']) + '», в справочнике «' + info.name + '»')
    }
    const pos = clean(r['Идентификатор штатной позиции'])
    if (!planPos.has(pos)) outsidePlan++
    const c = comboOf(r)
    const x = cell(ymOf(t), c)
    if (info.kind === 'hire') x.hires++
    if (info.kind === 'leave') {
      x.leav++
      if (info.turnover) x.turn++
    }
    if (!eventsByPos.has(pos)) eventsByPos.set(pos, [])
    eventsByPos.get(pos).push({ t, kind: info.kind, c, title: clean(r['Должность']), pos })
  }
  for (const list of eventsByPos.values()) list.sort((a, b) => a.t - b.t)

  // Численность на конец месяца: позиция занята в месяце и последнее событие месяца — не увольнение.
  const hcStartFirst = new Map()
  for (const [pos, months] of factPos) {
    const evs = eventsByPos.get(pos) ?? []
    for (const [k, c] of months) {
      const inMonth = evs.filter((e) => ymOf(e.t) === k)
      const last = inMonth[inMonth.length - 1]
      if (!last || last.kind !== 'leave') cell(k, c).hc++
      if (k === firstYm && (!inMonth.length || inMonth[0].kind !== 'hire')) hcStartFirst.set(c, (hcStartFirst.get(c) ?? 0) + 1)
    }
  }

  // Открытые позиции по месяцам:
  // bud — позиция ранее не была занята;
  // dis — позиция была занята в текущем году
  //       или на 31 декабря предыдущего года.

  const vacancyCube = new Map()

  const addVacancy = (k, c, type) => {
    const key = `${k}|${c}`
    if (!vacancyCube.has(key)) {
      vacancyCube.set(key, {
        k, c, bud: 0, dis: 0
      })
    }
    vacancyCube.get(key)[type]++
  }

  for (const [pos, months] of planPos) {
    const occupiedMonths = factPos.get(pos) ?? new Map()
    const events = eventsByPos.get(pos) ?? []

    for (const [k, c] of months) {
      if (k > lastYm) continue

      const monthEvents = events.filter(
        e => ymOf(e.t) === k
      )

      const lastEvent = monthEvents.at(-1)

      const occupied =
        occupiedMonths.has(k) &&
        lastEvent?.kind !== 'leave'

      if (occupied) continue

      const y = yearOf(k)
      const previousDecember = (y - 1) * 100 + 12

      const wasOccupied = [...occupiedMonths.keys()]
        .some(previous =>
          previous === previousDecember ||
          (yearOf(previous) === y && previous <= k)
        )

      addVacancy(
        k,
        c,
        wasOccupied ? 'dis' : 'bud'
      )
    }
  }

  // ─── 5в. Бюджет найма: новые позиции из отдельных CSV + фактические замещения ───
  // Единица бюджета — конкретная штатная позиция и месяц её появления.
  // Численность из hiring_plan НЕ добавляется к плановой численности (cube.plan).
  const hiringNeedCube = new Map()
  const addHiringNeed = (k, c, field, count) => {
    const key = k + '|' + c
    if (!hiringNeedCube.has(key)) hiringNeedCube.set(key, { k, c, bud: 0, dis: 0, disObserved: 0, carryover: 0, disForecast: 0 })
    const row = hiringNeedCube.get(key)
    row[field] += count
    if (field === 'disObserved' || field === 'carryover' || field === 'disForecast') row.dis += count
  }
  const planMonths = [...planYms].sort((a, b) => a - b)
  const maxPlanYm = planMonths.at(-1)
  // Даты потребности нужны только обзорной диаграмме второй страницы.
  // На агрегаты штата и бюджет первой страницы этот журнал не влияет.
  const planningSchedule = { date: [], c: [], kind: [], count: [], basis: [], title: [], position: [] }
  const addPlanningDate = (date, c, kind, count, basis, title = '', position = '') => {
    if (!(Number.isFinite(date) && Number.isInteger(count) && count > 0)) return
    planningSchedule.date.push(date)
    planningSchedule.c.push(c)
    planningSchedule.kind.push(kind)
    planningSchedule.count.push(count)
    planningSchedule.basis.push(basis)
    planningSchedule.title.push(clean(title) || 'Должность не определена')
    planningSchedule.position.push(String(position || ''))
  }
  const seenHiringPositions = new Set()
  let rejectedHiringRows = 0
  let missingInHeadcount = 0
  for (const r of src.hiringPlan) {
    const k = monthKey(r)
    const t = toDate(r['Дата'])
    const pos = clean(r['Идентификатор штатной позиции'])
    const amount = toNumber(r['Численность'])
    if (!Number.isInteger(k) || k % 100 < 1 || k % 100 > 12 ||
        !Number.isFinite(t) || ymOf(t) !== k || !pos ||
        !Number.isInteger(amount) || amount <= 0 || seenHiringPositions.has(pos)) {
      rejectedHiringRows++
      continue
    }
    seenHiringPositions.add(pos)
    const c = comboOf(r) // специализация и уровень только через справочники
    const actualPlanCombo = planPos.get(pos)?.get(k)
    // Для будущих лет данные о новых позициях могут опережать публикацию штатного плана.
    if (k <= maxPlanYm && yearOf(k) <= yearOf(lastYm) && actualPlanCombo === undefined) {
      missingInHeadcount++
      continue
    }
    if (actualPlanCombo !== undefined && actualPlanCombo !== c) {
      issue('warn', 'План найма: позиция ' + pos + ' имеет другую специализацию, уровень или город в плане численности за ' + k)
    }
    addHiringNeed(k, c, 'bud', amount)
    addPlanningDate(t, c, 'bud', amount, 'Дата новой позиции из CSV плана найма', r['Должность'], pos)
  }
  if (rejectedHiringRows) issue('warn', 'План найма: пропущено некорректных или повторных позиций — ' + rejectedHiringRows)
  if (missingInHeadcount) issue('warn', 'План найма: позиций нет в штатном плане за тот же месяц — ' + missingInHeadcount)
  if (!src.hiringPlan.length) issue('warn', 'Отдельные CSV плана найма не загружены: бюджет новых позиций недоступен')

  // Замещение считаем по КАЖДОМУ увольнению, но только если позиция сохранена
  // в штатном плане после увольнения (или повторно занята в том же месяце).
  // Это подтверждённая по событиям потребность. Будущие увольнения будут
  // прогнозироваться отдельно (этап 18 ноября) и сейчас в неё не включаются.
  let excludedLeavings = 0
  for (const [pos, evs] of eventsByPos) {
    const planned = planPos.get(pos)
    for (const e of evs) {
      if (e.kind !== 'leave') continue
      const k = ymOf(e.t)
      const keptInLaterMonth = planned && [...planned.keys()].some((pk) => pk > k)
      const rehiredSameMonth = evs.some((h) => h.t > e.t && ymOf(h.t) === k &&
        (h.kind === 'hire' || h.kind === 'transfer'))
      if (!planned?.has(k) || (!keptInLaterMonth && !rehiredSameMonth)) {
        excludedLeavings++
        continue
      }
      addHiringNeed(k, e.c, 'disObserved', 1)
      addPlanningDate(e.t, e.c, 'dis', 1, 'Дата фактического увольнения', e.title, pos)
    }
  }

  // Переходящий остаток: вакантные на 31 декабря позиции прошлого года,
  // которые остаются в штатном плане на январь. Включаем в потребность января,
  // а не в новые позиции (они учтены в отдельном CSV).
  const carryoverByYear = {}
  for (const y of [...new Set([...planYms].map(yearOf))].filter((y) => y > yearOf(firstYm))) {
    const prevDecember = (y - 1) * 100 + 12
    if (prevDecember > lastYm) continue // перенос подтверждается только фактическим декабрьским срезом
    const january = y * 100 + 1
    let count = 0
    for (const [pos, months] of planPos) {
      if (!months.has(prevDecember) || !months.has(january)) continue
      const decemberEvents = (eventsByPos.get(pos) ?? []).filter((e) => ymOf(e.t) === prevDecember)
      const lastEvent = decemberEvents.at(-1)
      const occupied = factPos.get(pos)?.has(prevDecember) && lastEvent?.kind !== 'leave'
      if (!occupied) {
        addHiringNeed(january, months.get(january), 'carryover', 1)
        addPlanningDate(monthStart(january), months.get(january), 'dis', 1, 'Переходящая вакансия на 1 января', plannedTitle.get(pos), pos)
        count++
      }
    }
    carryoverByYear[y] = count
  }

  // ─── 5г. Прогноз увольнений на основе подтверждённой исторической интенсивности ───
  // История содержит только месяцы с фактом. Новые планы найма и будущая
  // плановая численность не используются в качестве фактической экспозиции.
  const departureObservations = new Map()
  const profileOf = (r) => {
    const c = comboOf(r)
    const [spec, level, cityIndex] = combos[c]
    return { combo: c, spec, level, title: clean(r['Должность']).toLowerCase(), city: cities[cityIndex] }
  }
  const departureRow = (k, p) => {
    const key = JSON.stringify([k, p.spec, p.level, p.title, p.city])
    if (!departureObservations.has(key)) departureObservations.set(key, {
      ym: k, spec: p.spec, level: p.level, title: p.title, city: p.city,
      exposure: 0, leaves: 0
    })
    return departureObservations.get(key)
  }
  for (const r of src.avg) {
    const k = monthKey(r)
    if (!Number.isFinite(k) || k > lastYm) continue
    departureRow(k, profileOf(r)).exposure += Math.max(0, toNumber(r['Численность']) || 0)
  }
  for (const r of src.events) {
    const t = toDate(r['Дата'])
    if (!Number.isFinite(t) || t > T) continue
    const code = codeInfo(clean(r['Вид мероприятия']).toUpperCase())
    if (code?.kind !== 'leave') continue
    departureRow(ymOf(t), profileOf(r)).leaves++
  }
  const futureYms = [...planYms].filter((k) => k > lastYm && yearOf(k) === yearOf(lastYm)).sort((a, b) => a - b)
  const futureSet = new Set(futureYms)
  const lastFactRows = new Map()
  for (const r of src.fact) {
    if (monthKey(r) === lastYm && toNumber(r['Численность']) > 0) {
      lastFactRows.set(clean(r['Идентификатор штатной позиции']), r)
    }
  }
  const occupants = []
  for (const [pos, r] of lastFactRows) {
    const lastEvent = (eventsByPos.get(pos) ?? []).filter((e) => ymOf(e.t) === lastYm).at(-1)
    if (lastEvent?.kind === 'leave') continue
    const plannedMonths = [...(planPos.get(pos)?.keys() ?? [])].filter((k) => futureSet.has(k))
    if (!plannedMonths.length) continue // нет ставки в будущем штатном плане
    occupants.push({ ...profileOf(r), plannedMonths })
  }
  const attritionForecast = futureYms.length ? forecastAttrition({
    observations: [...departureObservations.values()], occupants,
    lastObservedYm: lastYm, futureYms,
    windowMonths: WINDOW_MONTHS, seasonYears: SEASON_YEARS,
    minLeaves: Math.round(params.min_leave_events),
    minExposure: params.min_leave_exposure
  }) : null
  const displayTitles = new Map([...plannedTitle.values()].map(title => [clean(title).toLowerCase(), title]))
  const historyDays = new Map()
  for (const evs of eventsByPos.values()) {
    for (const e of evs) {
      if (e.kind !== 'leave' || e.t > T) continue
      const day = new Date(e.t).getUTCDate()
      const keys = [String(e.c), e.c + '|' + clean(e.title).toLowerCase()]
      for (const key of keys) {
        if (!historyDays.has(key)) historyDays.set(key, [])
        historyDays.get(key).push(day)
      }
    }
  }
  for (const days of historyDays.values()) days.sort((a,b)=>a-b)
  const estimateDay = (ym, combo, title, index, count) => {
    const precise = historyDays.get(combo + '|' + clean(title).toLowerCase())
    const days = precise?.length >= 5 ? precise : historyDays.get(String(combo))
    const day = days?.length ? days[Math.min(days.length-1, Math.floor((index + 0.5) / count * days.length))] : 15
    return Date.UTC(yearOf(ym), (ym % 100) - 1,
      Math.min(day, new Date(Date.UTC(yearOf(ym), ym % 100, 0)).getUTCDate()))
  }
  const addForecastPlanningRows = (row, basis) => {
    const roles = (row.titles ?? []).filter(r=>r.count>0)
    if (!roles.length && row.replacementCount) roles.push({title:'Должность не определена',count:row.replacementCount})
    for (const role of roles) {
      for (let i=0; i<role.count; i++) {
        addPlanningDate(estimateDay(row.ym,row.combo,role.title,i,role.count),row.combo,'dis',1,basis,displayTitles.get(clean(role.title).toLowerCase()) ?? role.title)
      }
    }
  }
  for (const row of attritionForecast?.months ?? []) {
    if (row.replacementCount > 0) {
      addHiringNeed(row.ym, row.combo, 'disForecast', row.replacementCount)
      addForecastPlanningRows(row, 'Прогноз замещения (дата внутри месяца оценочная)')
    }
  }

  // Все годы после последнего подтверждённого факта: сценарный прогноз замещений.
  // Источник — исторические интенсивности и занятость на дату последнего факта.
  // Переходящие вакансии нельзя реконструировать без факта на 31 декабря прошлого года.
  const scenarioYears = [...new Set([...planYms].map(yearOf))]
    .filter(y => y > yearOf(lastYm) && src.hiringPlan.some(r => yearOf(monthKey(r)) === y)).sort()
  const scenarioForecastByYear = {}
  for (const scenarioYear of scenarioYears) {
    const endYm = scenarioYear * 100 + 12
    const horizon = [...planYms].filter(k => k > lastYm && k <= endYm).sort((a,b)=>a-b)
    const forecastPositions = []
    for (const [pos, r] of lastFactRows) {
      const lastEvent = (eventsByPos.get(pos) ?? []).filter(e => ymOf(e.t) === lastYm).at(-1)
      if (lastEvent?.kind === 'leave') continue
      const plannedMonths = horizon.filter(k => planPos.get(pos)?.has(k))
      if (plannedMonths.some(k => yearOf(k) === scenarioYear)) {
        forecastPositions.push({ ...profileOf(r), plannedMonths })
      }
    }
    if (!forecastPositions.length || !horizon.some(k => yearOf(k) === scenarioYear)) continue
    const scenario = forecastAttrition({
      observations: [...departureObservations.values()], occupants: forecastPositions,
      lastObservedYm: lastYm, futureYms: horizon,
      windowMonths: WINDOW_MONTHS, seasonYears: SEASON_YEARS,
      minLeaves: Math.round(params.min_leave_events), minExposure: params.min_leave_exposure
    })
    let count = 0
    for (const row of scenario.months) {
      if (yearOf(row.ym) !== scenarioYear || !row.replacementCount) continue
      addHiringNeed(row.ym, row.combo, 'disForecast', row.replacementCount)
      addForecastPlanningRows(row, 'Сценарный прогноз замещения (дата внутри месяца оценочная)')
      count += row.replacementCount
    }
    scenarioForecastByYear[scenarioYear] = { replacements: count, atRisk: forecastPositions.length,
      referenceDate: T, method: 'сезонная интенсивность выбытия; базовая занятость на дату последнего факта' }
  }
  const replacementForecastReady = !!attritionForecast && occupants.length > 0 &&
    [...departureObservations.values()].some((r) => r.leaves > 0 && r.exposure > 0)
  if (futureYms.length && !replacementForecastReady) {
    issue('warn', 'Прогноз увольнений не сформирован: отсутствует достаточная история или занятые позиции для расчёта.')
  }

  // ─── 6. Исторические сроки вакансий из источника «Воронка подбора» ───
  // Одна заявка = одна вакансия. Дата открытия — поле CSV, закрытия — дата
  // выхода нанятого кандидата. Незакрытые заявки цензурируются на T.
  // Нельзя выводить дату открытия из увольнения или появления штатной ставки,
  // потому что это другой бизнес-факт.
  const reqById = new Map()
  let badReqOpeningDates = 0
  for (const r of src.funnel) {
    const req = clean(r['Номер заявки'])
    const open = toDate(r['Дата открытия вакансии'])
    if (!req || !Number.isFinite(open) || open > T) {
      if (req && !Number.isFinite(open)) badReqOpeningDates++
      continue
    }
    const c = comboOf(r)
    if (!reqById.has(req)) reqById.set(req, {
      req, pos: clean(r['Идентификатор штатной позиции']), start: open,
      end: NaN, c, block: clean(r['Код функционального блока']),
      title: clean(r['Должность']).toLowerCase(), displayTitle: clean(r['Должность']),
      active: false, sourceCount: 0
    })
    const x = reqById.get(req)
    x.start = Math.min(x.start, open)
    x.sourceCount++
    const end = toDate(r['Дата выхода на работу'])
    if (Number.isFinite(end) && end <= T && end >= x.start) {
      x.end = Number.isFinite(x.end) ? Math.min(x.end, end) : end
    }
    if (clean(r['Результат']).toLowerCase() === 'в работе') x.active = true
  }
  const spells = []
  for (const x of reqById.values()) {
    const closed = Number.isFinite(x.end)
    const evs = eventsByPos.get(x.pos) ?? []
    const wasOccupied = evs.some(e => (e.kind === 'hire' || e.kind === 'transfer') && e.t < x.start)
    spells.push({
      start: x.start, end: closed ? x.end : null, type: wasOccupied ? 'repl' : 'new',
      left: false, byHire: closed, open: !closed, c: x.c, title: x.title, pos: x.pos, req: x.req
    })
  }
  const closed = spells.filter(s => s.byHire)
  const spellsOut = { ym: [], c: [], d: [], t: [] }
  for (const s of closed) {
    spellsOut.ym.push(ymOf(s.end))
    spellsOut.c.push(s.c)
    spellsOut.d.push(Math.round((s.end - s.start) / DAY))
    spellsOut.t.push(s.type === 'repl' ? 0 : 1)
  }
  // Для единого KM-расчёта в остальных страницах передаём дату открытия и
  // дату закрытия (null для цензурированных) по каждой заявке.
  const closingRecords = {
    start: spells.map(x=>x.start),
    end: spells.map(x=>x.end),
    c: spells.map(x=>x.c)
  }
  // Отдельный слой профилей вакансий: одна запись на номер заявки.
  // Не меняет расчётные ключи уже согласованных страниц.
  const profileRecords = {
    start: [...reqById.values()].map(x => x.start),
    end: [...reqById.values()].map(x => Number.isFinite(x.end) ? x.end : null),
    c: [...reqById.values()].map(x => x.c),
    block: [...reqById.values()].map(x => x.block),
    title: [...reqById.values()].map(x => x.displayTitle),
    req: [...reqById.values()].map(x => x.req)
  }
  if(badReqOpeningDates)issue('warn', 'Воронка: заявки с некорректной датой открытия — ' + badReqOpeningDates)

  // Кривые закрытия вакансий с откатом: специализация × уровень × город → специализация × уровень → специализация → компания.
  const windowStart = monthStart(addMonths(lastYm, -(WINDOW_MONTHS - 1)))
  const groups = new Map()
  const groupKeys = (type, c) => {
    const [s, l, ci] = combos[c]
    return [type + '|' + s + '|' + l + '|' + ci, type + '|' + s + '|' + l, type + '|' + s, type]
  }
  // Экран «Когда начинать подбор» не разделяет замещение и новую позицию,
  // поэтому поверх типовых ключей ведётся общий пул.
  // Дополнительные срезы, чтобы город и уровень действительно работали и без
  // выбора специализации. Прежние 4 ключа сохраняются без изменения.
  const anyKeys = (c) => {
    const [s, l, city] = combos[c]
    return [
      'any|' + s + '|' + l + '|' + city,
      'any|' + s + '|' + l,
      'any|' + s + '|*|' + city,
      'any|*|' + l + '|' + city,
      'any|' + s,
      'any|*|' + l,
      'any|*|*|' + city,
      'any'
    ]
  }
  const titleKeys = (c, title) => anyKeys(c).map(k => 'job:' + JSON.stringify([title, k]))
  const LEVEL_NAME = ['специализация × уровень × город', 'специализация × уровень', 'специализация', 'компания']
  for (const s of spells) {
    if (s.left || s.start == null || s.start < windowStart) continue
    const obs = s.byHire && s.end <= T
    const d = Math.round(((obs ? s.end : (s.end ?? T)) - s.start) / DAY)
    for (const key of [...groupKeys(s.type, s.c), ...anyKeys(s.c), ...titleKeys(s.c, s.title)]) {
      if (!groups.has(key)) groups.set(key, { items: [], obs: 0 })
      const g = groups.get(key)
      g.items.push({ d, obs })
      if (obs) g.obs++
    }
  }
  const curves = new Map()
  const curveFor = (type, c) => {
    const keys = groupKeys(type, c)
    const key = keys.find((k) => (groups.get(k)?.obs ?? 0) >= MIN_OBS) ?? keys[keys.length - 1]
    if (!curves.has(key)) curves.set(key, groups.has(key) ? kaplanMeier(groups.get(key).items) : { times: [], surv: [] })
    return curves.get(key)
  }

  // ─── 5а. Воронка подбора ───
  // Строка на отклик: сколько кандидатов дошло до каждого этапа. Откат по тем же уровням,
  // что у сроков закрытия, но с собственным порогом — откликов на порядок больше, чем вакансий.
  const STAGES = [
    { key: 'screen', col: 'Дата первичного отбора', label: 'Прошли первичный отбор' },
    { key: 'rec', col: 'Дата интервью с рекрутером', label: 'Интервью с рекрутером' },
    { key: 'prof', col: 'Дата профессионального интервью', label: 'Профессиональное интервью с руководителем' },
    { key: 'sec', col: 'Дата проверки службой безопасности', label: 'Проверка службой безопасности' },
    { key: 'offer', col: 'Дата предложения о работе', label: 'Сделано предложение о работе' },
    { key: 'accept', col: 'Дата принятия предложения', label: 'Предложение принято' },
    { key: 'start', col: 'Дата выхода на работу', label: 'Вышли на работу' }
  ]
  const MIN_RESP = Math.round(params.min_resp)
  const fgroups = new Map()
  let funnelNoDate = 0
  let funnelOld = 0
  for (const r of src.funnel) {
    const t = toDate(r['Дата отклика'])
    if (!t) {
      funnelNoDate++
      continue
    }
    if (t < windowStart) {
      funnelOld++
      continue
    }
    const c = comboOf(r)
    const passed = STAGES.map((st) => (toDate(r[st.col]) ? 1 : 0))
    for (const key of [...anyKeys(c), ...titleKeys(c, clean(r['Должность']).toLowerCase())]) {
      let g = fgroups.get(key)
      if (!g) {
        g = { n: 0, st: STAGES.map(() => 0) }
        fgroups.set(key, g)
      }
      g.n++
      for (let i = 0; i < passed.length; i++) g.st[i] += passed[i]
    }
  }

  // ─── 5б. Параметры профиля для обратного расчёта ───
  // Своды по ключам групп: экран «Когда начинать подбор» может спросить любой срез —
  // специализацию целиком, специализацию с уровнем или полный профиль с городом.
  const curveCache = (k) => {
    if (!curves.has(k)) curves.set(k, groups.has(k) ? kaplanMeier(groups.get(k).items) : { times: [], surv: [] })
    return curves.get(k)
  }
  const closingByKey = {}
  for (const [k, g] of groups) {
    if (!k.startsWith('any') && !k.startsWith('job:')) continue
    const curve = curveCache(k)
    const p50 = quantile(curve, 0.5)
    const p80 = quantile(curve, 0.8)
    closingByKey[k] = {
      p50: Number.isFinite(p50) ? Math.round(p50) : null,
      p80: Number.isFinite(p80) ? Math.round(p80) : null,
      n: g.obs,
      censored: g.items.length - g.obs,
      total: g.items.length
    }
  }
  const funnelByKey = {}
  for (const [k, g] of fgroups) funnelByKey[k] = { n: g.n, st: g.st }

  // Для страницы «Показатели найма» группируем отклики по месяцу их получения,
  // а наймы по источникам и сроки кандидатов — по месяцу фактического выхода.
  // Конверсии «предложение принято / предложение сделано» относятся к одной
  // когорте откликов; результаты 2026 могут быть незрелыми на дату среза.
  const responseBuckets = new Map()
  const hireSourceBuckets = new Map()
  for (const r of src.funnel) {
    const t = toDate(r['Дата отклика'])
    if (!Number.isFinite(t) || t > T) continue
    const c = comboOf(r)
    const ym = ymOf(t)
    const key = ym + '|' + c
    if (!responseBuckets.has(key)) responseBuckets.set(key, {
      ym, c, responses: 0, stage: STAGES.map(() => 0)
    })
    const bucket = responseBuckets.get(key)
    bucket.responses++
    for (let j = 0; j < STAGES.length; j++) {
      const reached = toDate(r[STAGES[j].col])
      if (Number.isFinite(reached) && reached <= T) bucket.stage[j]++
    }
    const exit = toDate(r['Дата выхода на работу'])
    if (!Number.isFinite(exit) || exit < t || exit > T) continue
    const source = clean(r['Источник']) || 'Источник не указан'
    const hYm = ymOf(exit)
    const hKey = JSON.stringify([hYm, c, source])
    if (!hireSourceBuckets.has(hKey)) hireSourceBuckets.set(hKey, {
      ym: hYm, c, source, hires: 0, days: 0
    })
    const h = hireSourceBuckets.get(hKey)
    h.hires++
    h.days += Math.round((exit - t) / DAY)
  }
  const recruitmentPeriod = [...responseBuckets.values()].sort((a,b)=>a.ym-b.ym||a.c-b.c)
  const recruitmentSources = [...hireSourceBuckets.values()].sort((a,b)=>a.ym-b.ym||a.c-b.c)

  // Шестимесячное качество найма: только реальные (синтетические) связанные
  // эпизоды Z1 -> Z10/Z11/Z12/Z13/Z14/Z15 по ID сотрудника.
  // Даты увольнения не подменяются датами отсутствия в штатной позиции.
  // Неимевшие 6 месяцев наблюдения при срезе T исключаются из знаменателя.
  const employeeMap = new Map()
  for (const r of src.events) {
    const id = clean(r['ID сотрудника'])
    const t = toDate(r['Дата'])
    if (!id || !Number.isFinite(t) || t > T) continue
    const kind = codeInfo(clean(r['Вид мероприятия']).toUpperCase())?.kind
    if (!employeeMap.has(id)) employeeMap.set(id, { id, hire: null, exit: null, c: null })
    const e = employeeMap.get(id)
    if (kind === 'hire' && (e.hire === null || t < e.hire)) {
      e.hire = t
      e.c = comboOf(r)
    }
    if (kind === 'leave' && (e.exit === null || t < e.exit)) e.exit = t
  }
  const employeeCohorts = [...employeeMap.values()]
    .filter(e => e.hire !== null && e.c !== null)
    .map(e => ({ hire: e.hire, exit: e.exit, c: e.c }))

  const closing = {}
  const funnel = {}
  for (let c = 0; c < combos.length; c++) {
    const keys = anyKeys(c)

    const curveAt = curveCache
    let ci = keys.findIndex((k) => (groups.get(k)?.obs ?? 0) >= MIN_OBS)
    if (ci === -1) ci = keys.length - 1
    // Поднимаемся выше, пока оба квантиля не определятся: иначе 80-й процентиль упрётся
    // в конец наблюдения и даст неустойчивую оценку P80.
    let p50 = quantile(curveAt(keys[ci]), 0.5)
    let p80 = quantile(curveAt(keys[ci]), 0.8)
    while (!(Number.isFinite(p50) && Number.isFinite(p80)) && ci < keys.length - 1) {
      ci++
      p50 = quantile(curveAt(keys[ci]), 0.5)
      p80 = quantile(curveAt(keys[ci]), 0.8)
    }
    closing[c] = {
      p50: Number.isFinite(p50) ? Math.round(p50) : null,
      p80: Number.isFinite(p80) ? Math.round(p80) : null,
      n: groups.get(keys[ci])?.obs ?? 0,
      lvl: ci,
      lvlName: LEVEL_NAME[ci]
    }

    let fi = keys.findIndex((k) => (fgroups.get(k)?.n ?? 0) >= MIN_RESP)
    if (fi === -1) fi = keys.length - 1
    const g = fgroups.get(keys[fi]) ?? { n: 0, st: STAGES.map(() => 0) }
    funnel[c] = { n: g.n, st: g.st, lvl: fi, lvlName: LEVEL_NAME[fi] }
  }

  const cellsList = [...cube.values()]

  // ─── 7. План найма: независимый CSV новых позиций + подтверждённые замещения ───
  // Упразднена формула «плановый штат − начальный штат + выбытия»:
  // в модели теперь два прозрачных источника потребности.
  // Не заменять годовую потребность только новыми позициями (37 вместо всех наймов).
  const years = [...new Set([...avgYms].map(yearOf))].sort()
  const planAnnual = { y: [], c: [], v: [] }
  const annualNeeds = new Map()
  for (const v of hiringNeedCube.values()) {
    const y = yearOf(v.k)
    const key = y + '|' + v.c
    annualNeeds.set(key, (annualNeeds.get(key) ?? 0) + v.bud + v.dis)
  }
  for (const [key, amount] of annualNeeds) {
    const [y, c] = key.split('|').map(Number)
    planAnnual.y.push(y)
    planAnnual.c.push(c)
    planAnnual.v.push(amount)
  }
  const hiringPlanYears = [...new Set([...src.hiringPlan].map(monthKey).filter(Number.isFinite).map(yearOf))].sort()
  // ─── 8. Прогноз выходов на работу: действующая воронка + новые отклики ───
  // Прогноз ведётся по конкретным вакансиям (по существующим заявкам и будущим
  // позициям), чтобы кандидаты одной заявки не учитывались как разные наймы.
  const Y = yearOf(lastYm)
  const forecast = { m: [], c: [], v: [] }
  const futureMonths = futureYms.filter(k=>yearOf(k)===Y)
  let hiringPrediction = {ready:false,months:[],method:{reason:'Нет будущих месяцев'}}
  if(futureMonths.length && src.funnel.length){
    const vacancySlots = []
    const existingReqByPosition = new Map()
    for(const s of spells){
      if(!s.open || !s.pos || !planPos.get(s.pos)?.has(lastYm))continue
      existingReqByPosition.set(s.pos,s)
    }
    // Незанятые на отчётную дату ставки, в том числе без открытой заявки.
    const alreadyVacant = new Set()
    for(const [pos, months] of planPos){
      if(!months.has(lastYm))continue
      const lastEvent=(eventsByPos.get(pos)??[]).filter(e=>ymOf(e.t)===lastYm).at(-1)
      const occupied=factPos.get(pos)?.has(lastYm)&&lastEvent?.kind!=='leave'
      if(occupied)continue
      alreadyVacant.add(pos)
      const s=existingReqByPosition.get(pos)
      vacancySlots.push({
        c: months.get(lastYm), pos,
        req:s?.req??null,
        open:s?.start??(T+DAY)
      })
    }
    // Новые позиции, запланированные в будущих месяцах. Существующие вакансии
    // не создаём повторно, даже если позиция встречается в двух источниках.
    for(const r of src.hiringPlan){
      const ym=monthKey(r)
      if(!futureSet.has(ym))continue
      const pos=clean(r['Идентификатор штатной позиции'])
      if(alreadyVacant.has(pos))continue
      const count=toNumber(r['Численность'])
      if(!(count>0))continue
      for(let i=0;i<count;i++)vacancySlots.push({c:comboOf(r),pos,req:null,open:toDate(r['Дата'])})
    }
    // Прогнозируемые увольнения 18 ноября становятся будущими заявками на
    // замещение. В одной и той же занятой позиции повторного выбытия нет.
    for(const row of attritionForecast?.months??[]){
      for(let i=0;i<row.replacementCount;i++){
        vacancySlots.push({c:row.combo,pos:null,req:null,open:Date.UTC(yearOf(row.ym),(row.ym%100)-1,1)})
      }
    }
    const availableByCombo=new Map()
    let totalNeed=0,totalHired=0
    for(const [key,need] of annualNeeds){
      const [y,c]=key.split('|').map(Number)
      if(y===Y){availableByCombo.set(c,(availableByCombo.get(c)??0)+need);totalNeed+=need}
    }
    for(const x of cellsList)if(yearOf(x.k)===Y){
      availableByCombo.set(x.c,(availableByCombo.get(x.c)??0)-x.hires)
      totalHired+=x.hires
    }
    // Сезонный профиль наймов: среднее число приёмов в каждом календарном
    // месяце за SEASON_YEARS полных лет до отчётного года (только данные,
    // известные на отчётную дату). Если какой-то месяц ни разу не наблюдался,
    // профиль не применяется и остаётся раскладка воронко-временной модели.
    const profileYears=new Set(Array.from({length:SEASON_YEARS},(_,i)=>Y-1-i))
    const monthHires=Array(12).fill(0), monthSeen=Array.from({length:12},()=>new Set())
    for(const x of cellsList){
      const y=yearOf(x.k)
      if(!profileYears.has(y)||x.k>lastYm)continue
      monthHires[(x.k%100)-1]+=x.hires||0
      monthSeen[(x.k%100)-1].add(y)
    }
    const monthlyProfile=monthSeen.every(s=>s.size>0)
      ? monthHires.map((v,i)=>v/monthSeen[i].size) : null
    hiringPrediction=forecastHires({
      rows:src.funnel,statusHistory:src.statusHistory,comboOf,combos,cutoff:T,lastYm,futureYms:futureMonths,
      vacancySlots,availableByCombo,maxTotal:Math.max(0,totalNeed-totalHired),
      windowMonths:WINDOW_MONTHS,minResponses:MIN_RESP,monthlyProfile
    })
    for(const r of hiringPrediction.months){
      forecast.m.push(r.ym%100)
      forecast.c.push(r.c)
      forecast.v.push(r.hires)
    }
    if(!hiringPrediction.ready) issue('warn', 'Прогноз наймов: '+hiringPrediction.method.reason)
  }

  // ─── 9. Протокол загрузки ───
  const list = (set) => [...set].slice(0, 6).join('; ') + (set.size > 6 ? ' и ещё ' + (set.size - 6) : '')
  if (unknownCodes.size) issue('warn', 'Нет в справочниках: ' + list(unknownCodes))
  if (unknownTitles.size) issue('warn', 'Должностей нет в справочнике уровней: ' + list(unknownTitles))
  if (decodeDiff.size) issue('warn', 'Расшифровка кодов расходится со справочником — ' + list(decodeDiff))
  if (badDates) issue('warn', badDates + ' событий без распознанной даты пропущено')
  if (funnelNoDate) issue('warn', funnelNoDate + ' откликов без распознанной даты пропущено')
  if (!src.funnel.length) issue('warn', 'Воронка подбора не загружена: экран «Когда начинать подбор» работать не будет')
  if (afterEnd) issue('warn', afterEnd + ' событий позже последнего месяца численности пропущено')
  if (outsidePlan) issue('warn', outsidePlan + ' событий по позициям, которых нет в плановой численности')
  if (factOutsidePlan) issue('warn', factOutsidePlan + ' строк фактической численности по позициям вне плана')
  const p = (k) => MONTHS[(k % 100) - 1] + ' ' + yearOf(k)
  issue('info', 'Период данных: ' + p(firstYm) + ' — ' + p(lastYm) + '. Штатных позиций: ' + planPos.size + ', кадровых событий: ' + src.events.length + '.')
  issue('info', 'План найма: новые позиции из hiring_plan.csv + переходящие вакансии + подтверждённые замещения + прогноз замещений. Будущие годы помечены как сценарные; даты прогнозных замещений внутри месяца оценочные.')
  if (Object.keys(scenarioForecastByYear).length) issue('warn','Будущие годы: сценарный план численности и замещения без подтверждённого факта на 31 декабря предыдущего года; перенос вакансий не оценён.')
  issue('info', 'Переходящие вакансии: ' + Object.entries(carryoverByYear).map(([y, n]) => y + ' — ' + n).join('; ') + '. Для первого года нет снимка на конец предыдущего года.')
  issue('info', 'Срок закрытия вакансии — от даты открытия заявки в воронке до выхода сотрудника; KM с цензурированием. Вакансий закрыто: ' + closed.length + ', открыто на конец периода: ' + spells.filter((s) => s.open).length + '.')
  if (src.statusHistory.length) {
    issue('info', 'История статусов кандидатов: ' + src.statusHistory.length + ' событий; даты отказов и отклонений синтетические.')
    const futureStatusEvents = src.statusHistory.filter(r => toDate(r['Дата события']) > T).length
    if (futureStatusEvents) issue('warn', 'В журнале статусов ' + futureStatusEvents + ' событий после отчётной даты: они не участвуют в текущем прогнозе.')
  }
  if (src.funnel.length) {
    const inWindow = src.funnel.length - funnelNoDate - funnelOld
    issue('info', 'Воронка подбора: откликов в окне ' + WINDOW_MONTHS + ' мес. — ' + inWindow + ', за пределами окна — ' + funnelOld + '. Конверсии берутся с уровня, где не меньше ' + MIN_RESP + ' откликов.')
  }

  const cubeOut = { ym: [], c: [], plan: [], fact: [], avg: [], hires: [], leav: [], turn: [] }
  for (const x of [...cube.values()].sort((a, b) => a.k - b.k || a.c - b.c)) {
    if (x.k > lastYm && !x.plan) continue
    cubeOut.ym.push(x.k)
    cubeOut.c.push(x.c)
    cubeOut.plan.push(x.plan)
    cubeOut.fact.push(x.fact)
    cubeOut.avg.push(round(x.avg, 3))
    cubeOut.hires.push(x.hires)
    cubeOut.leav.push(x.leav)
    cubeOut.turn.push(x.turn)
  }

  const hiringNeedOut = { ym: [], c: [], bud: [], dis: [], disObserved: [], carryover: [], disForecast: [] }
  for (const v of [...hiringNeedCube.values()].sort((a, b) => a.k - b.k || a.c - b.c)) {
    hiringNeedOut.ym.push(v.k)
    hiringNeedOut.c.push(v.c)
    hiringNeedOut.bud.push(v.bud)
    hiringNeedOut.dis.push(v.dis)
    hiringNeedOut.disObserved.push(v.disObserved)
    hiringNeedOut.carryover.push(v.carryover)
    hiringNeedOut.disForecast.push(v.disForecast)
  }

  const vacancyOut = {
    ym: [],
    c: [],
    bud: [],
    dis: []
  }

  for (const v of vacancyCube.values()) {
    vacancyOut.ym.push(v.k)
    vacancyOut.c.push(v.c)
    vacancyOut.bud.push(v.bud)
    vacancyOut.dis.push(v.dis)
  }

  const jobs = []
  const seenJobs = new Set()
  for (const r of [...src.plan, ...src.hiringPlan, ...src.funnel]) {
    const title = clean(r['Должность'])
    if (!title) continue
    const c = comboOf(r)
    const key = JSON.stringify([title.toLowerCase(), c])
    if (seenJobs.has(key)) continue
    seenJobs.add(key)
    const [spec, level, city] = combos[c]
    jobs.push({ title, spec, level, city })
  }
  jobs.sort((a,b)=>a.title.localeCompare(b.title, 'ru'))
  return {
    ok: true,
    meta: {
      firstYm,
      lastYm,
      years,
      hiringPlanYears,
      scenarioForecastByYear,
      jobs,
      replacementForecastReady,
      attritionMethod: {
        windowMonths: WINDOW_MONTHS, seasonYears: SEASON_YEARS,
        minLeaves: Math.round(params.min_leave_events), minExposure: params.min_leave_exposure,
        positionsAtRisk: occupants.length,
        fallbackStats: attritionForecast?.fallbackStats ?? {},
        seasonalFactors: attritionForecast?.season ?? Array(12).fill(1),
        predictedDepartures: attritionForecast?.expectedLeaves ?? 0,
        predictedReplacements: attritionForecast?.plannedReplacements ?? 0
      },
      hiringForecastReady: hiringPrediction.ready,
      hiringForecastMethod: hiringPrediction.method,
      carryoverByYear,
      specs,
      levels,
      cities,
      turnoverNames: [...codes.values()].filter((v) => v.turnover).map((v) => v.name.toLowerCase()),
      turnoverExcluded: [...codes.values()].filter((v) => v.kind === 'leave' && !v.turnover).map((v) => v.name.toLowerCase()),
      filterCities: filterCities.filter((c) => cityIdx.has(c)),
      dataDate: monthEnd(lastYm),
      loadedText: new Date().toLocaleDateString('ru-RU'),
      targets: { staffing: params.staffing_target, turnoverYear: params.turnover_target },
      windowMonths: WINDOW_MONTHS,
      minObs: MIN_OBS,
      minResp: MIN_RESP
    },
    combos,
    cube: cubeOut,
    vacancy: vacancyOut, // исторический остаток свободных ставок, не бюджет найма
    hiringNeed: hiringNeedOut, // бюджет, фактические и прогнозные замещения
    planningSchedule, // даты появления позиций и освобождения ставок для обзора второй страницы
    attritionForecast: {
      ym: (attritionForecast?.months ?? []).map((r) => r.ym),
      c: (attritionForecast?.months ?? []).map((r) => r.combo),
      leav: (attritionForecast?.months ?? []).map((r) => round(r.leavesExpected, 6)),
      repl: (attritionForecast?.months ?? []).map((r) => r.replacementCount)
    },
    closing,
    funnel,
    closingByKey,
    funnelByKey,
    levelNames: LEVEL_NAME,
    stages: STAGES.map(({ key, label }) => ({ key, label })),
    planAnnual,
    forecast,
    spells: spellsOut,
    closingRecords,
    profileRecords, recruitmentPeriod, recruitmentSources, employeeCohorts,
    references: {
      specializations: src.refSpec, levels: src.refLevel, cities: src.refCities,
      eventCodes: src.refCodes, parameters: src.refParams
    },
    protocol
  }
}

export const MODEL_CSV_TYPES = TYPES
export const classifyModelCsv = classify
