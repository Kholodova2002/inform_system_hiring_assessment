// Проверка полного набора CSV из внешнего серверного источника перед публикацией / пересчётом.
import {toDate, toNumber, clean} from './csv-core.js'
import {MODEL_CSV_TYPES, classifyModelCsv} from './model-core.js'

const dateCols = col => /^Дата($|\s)/.test(col)
const numberCols = new Set(['Год', 'Номер месяца', 'Численность', 'Номер уровня', 'Значение'])
const requiredRowFields = {
  events:['Дата','Вид мероприятия','Город','Должность','Код функционального блока','Идентификатор штатной позиции'],
  funnel:['Дата отклика','Номер заявки','Город','Должность','Код функционального блока'],
  hiringPlan:['Год','Дата','Город','Должность','Код функционального блока','Идентификатор штатной позиции','Численность'],
  plan:['Год','Город','Должность','Код функционального блока','Идентификатор штатной позиции','Численность'],
  fact:['Год','Город','Должность','Код функционального блока','Идентификатор штатной позиции','Численность'],
  avg:['Год','Город','Должность','Код функционального блока','Идентификатор штатной позиции','Численность'],
  refSpec:['Код функционального блока','Специализация'],
  refLevel:['Должность','Номер уровня','Уровень должности'],
  refCodes:['Код','Расшифровка','Тип'],
  refParams:['Код','Параметр','Значение'],
  refCities:['Город','Отдельно в фильтре'],
  statusHistory:['Идентификатор отклика','Номер заявки','Дата события','Статус']
}
const isValidDate = s => {
  const t=toDate(s)
  if (!Number.isFinite(t)) return false
  const d=new Date(t)
  const match=String(s).match(/^(\d{4})-(\d\d)-(\d\d)/) || String(s).match(/^(\d\d)\.(\d\d)\.(\d{4})/)
  if (!match) return false
  let y,m,day
  if (String(s).includes('-')) [y,m,day]=match.slice(1).map(Number)
  else [day,m,y]=match.slice(1).map(Number)
  return d.getUTCFullYear()===y && d.getUTCMonth()===m-1 && d.getUTCDate()===day
}

// uploaded: [{name,table}]; allTables: merged with existing dataset for references.
export function validateUploadedFiles(uploaded, allTables = uploaded, maxIssues=100) {
  const errors=[], warnings=[], files=[]
  const push=(arr,name,line,message) => { if(arr.length<maxIssues) arr.push({file:name,line,message}) }
  const used=new Set()
  const byType={}
  for(const x of allTables) {
    if(!x.table?.header) continue
    const type=/^hiring_plan(_.*)?\.csv$/i.test(x.name)?'hiringPlan':classifyModelCsv(x.name,x.table.header)
    if(type && !byType[type]) byType[type]=x.table.rows
  }
  const specCodes=new Set((byType.refSpec??[]).map(r=>clean(r['Код функционального блока'])).filter(Boolean))
  const eventCodes=new Set((byType.refCodes??[]).map(r=>clean(r['Код']).toUpperCase()).filter(Boolean))
  const titles=new Set((byType.refLevel??[]).map(r=>clean(r['Должность']).toLowerCase()).filter(Boolean))
  const cities=new Set((byType.refCities??[]).map(r=>clean(r['Город'])).filter(Boolean))
  for(const x of uploaded) {
    const name=String(x.name??'')
    if (used.has(name.toLowerCase())) {push(errors,name,0,'Повторное имя CSV в наборе');continue}
    used.add(name.toLowerCase())
    if(!/^[^\\/]+\.csv$/i.test(name)) {push(errors,name,0,'Допустимы только CSV-файлы без путей');continue}
    const tab=x.table
    if(!tab || !Array.isArray(tab.header) || !Array.isArray(tab.rows)) {push(errors,name,0,'CSV не прочитан');continue}
    const type=/^hiring_plan(_.*)?\.csv$/i.test(name)?'hiringPlan':classifyModelCsv(name,tab.header)
    if(!type || !MODEL_CSV_TYPES[type]) {push(errors,name,1,'Неизвестный тип CSV или заголовки');continue}
    const required=[...MODEL_CSV_TYPES[type].need]
    if(['plan','fact','avg','hiringPlan'].includes(type) && !tab.header.includes('Номер месяца') && !tab.header.includes('Месяц')) required.push('Номер месяца / Месяц')
    for(const col of required) {
      const missing=col==='Номер месяца / Месяц'? !tab.header.includes('Месяц') && !tab.header.includes('Номер месяца') : !tab.header.includes(col)
      if(missing) push(errors,name,1,`Отсутствует обязательная колонка «${col}»`)
    }
    const dupHeader=new Set()
    for(const col of tab.header) {if(!col || dupHeader.has(col)) push(errors,name,1,`Пустой или повторный заголовок «${col}»`);dupHeader.add(col)}
    if(!tab.rows.length) push(errors,name,2,'Файл не содержит записей')
    files.push({name,type,count:tab.rows.length,encoding:tab.encoding||'UTF-8'})
    const seen=new Set()
    for(let i=0;i<tab.rows.length;i++) {
      const r=tab.rows[i], line=i+2
      if(errors.length >= maxIssues) break
      for(const col of requiredRowFields[type]??[]) {
        if(tab.header.includes(col) && !clean(r[col])) push(errors,name,line,`Не заполнено обязательное поле «${col}»`)
      }
      for(const col of tab.header) {
        const v=clean(r[col]); if(!v) continue
        if(dateCols(col) && !isValidDate(v)) push(errors,name,line,`Некорректная дата «${col}»: ${v.slice(0,48)}`)
        if(numberCols.has(col) && !Number.isFinite(toNumber(v))) push(errors,name,line,`Некорректное число «${col}»: ${v.slice(0,48)}`)
        if(col==='Численность' && !(toNumber(v)>=0)) push(errors,name,line,'Численность должна быть неотрицательной')
        if(col==='Номер месяца' && !(toNumber(v)>=1 && toNumber(v)<=12)) push(errors,name,line,'Номер месяца вне диапазона 1–12')
      }
      if(['events','hiringPlan','plan','fact','avg','funnel'].includes(type)) {
        const code=clean(r['Код функционального блока'])
        if(specCodes.size && !specCodes.has(code)) push(errors,name,line,`Неизвестный код функционального блока: ${code}`)
        const title=clean(r['Должность']).toLowerCase()
        if(title && titles.size && !titles.has(title) && warnings.length < 15) push(warnings,name,line,`Должность отсутствует в справочнике уровней: ${r['Должность']}`)
        const city=clean(r['Город'])
        if(city && cities.size && !cities.has(city) && warnings.length < 15) push(warnings,name,line,`Город отсутствует в справочнике городов: ${city}`)
      }
      if(type==='events' && eventCodes.size && !eventCodes.has(clean(r['Вид мероприятия']).toUpperCase())) push(errors,name,line,`Неизвестный код кадрового события: ${r['Вид мероприятия']}`)
      if(type==='funnel') {
        const id=clean(r['Идентификатор отклика'])
        if(!id) push(errors,name,line,'Не указан идентификатор отклика')
        else if(seen.has(id)) push(errors,name,line,`Дубликат идентификатора отклика: ${id}`)
        else seen.add(id)
      }
      if(type==='hiringPlan') {
        const id=clean(r['Идентификатор штатной позиции'])
        const key=`${r['Год']}|${r['Номер месяца']}|${id}`
        if(id && seen.has(key)) push(errors,name,line,`Повтор штатной позиции в одном месяце: ${id}`)
        else if(id) seen.add(key)
      }
    }
  }
  return {ok:errors.length===0, errors, warnings, files}
}
