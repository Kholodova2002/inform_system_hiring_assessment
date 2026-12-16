// Получает опубликованные сервером CSV-файлы (строго UTF-8), без обязательного GZIP.
// manifest.json — только перечень имён файлов; размер файлов не сверяется, поэтому
// дописывание строк в существующие CSV не требует изменения manifest.json.
// Важно: публикация набора — обязанность внешнего источника/серверного процесса, а не интерфейса.
import {decodeCsvBytes} from './csv-core.js'
import {buildModelFromTables} from './model-core.js'
import {validateUploadedFiles} from './csv-import.js'
import {checkServerManifest,checkDataCollection} from './dataset-contract.js'
const note=phase=>postMessage({phase})
const pause=ms=>new Promise(r=>setTimeout(r,ms))
export function serverDataUrl(base,name,origin=self.location?.origin||'http://localhost'){
  return new URL(`hr-source/${encodeURIComponent(name)}`,new URL(String(base||'/'),`${origin}/`)).href
}
async function fetchServer(url,label,attempts=3){
 let last
 for(let i=1;i<=attempts;i++){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),90000)
  try{
   const res=await fetch(url,{cache:'no-store',signal:controller.signal})
   if(!res.ok){const e=new Error(`HTTP ${res.status}`);e.noRetry=res.status!==408&&res.status!==429&&res.status<500;throw e}
   return res
  }catch(e){last=e;if(e.noRetry||i===attempts)break;await pause(300*i)}
  finally{clearTimeout(timer)}
 }
 throw new Error(`Не удалось получить ${label} с сервера: ${last?.message||String(last)}`)
}
self.onmessage=async ev=>{
 try{
  const base=ev.data.base
  note('Получение перечня данных с сервера')
  const res=await fetchServer(serverDataUrl(base,'manifest.json'),'manifest.json')
  const manifest=await res.json()
  checkServerManifest(manifest)
  const seen=new Set(),tables=[]
  for(let i=0;i<manifest.length;i++){
   const entry=manifest[i]
   if(!entry||!/^[a-z0-9_-]+\.csv$/i.test(entry.name)||entry.path!==entry.name||seen.has(entry.name.toLowerCase()))throw new Error('Ошибка структуры manifest.json')
   seen.add(entry.name.toLowerCase())
   note(`Серверные данные: ${i+1} из ${manifest.length}`)
   const bytes=await (await fetchServer(serverDataUrl(base,entry.path),entry.name)).arrayBuffer()
   const table=decodeCsvBytes(bytes)
   if(table.header.some(h=>/^(ФИО|Имя|Фамилия|Отчество|Телефон|Электронная почта|Email|Паспорт)$/i.test(h.trim()))) throw new Error(`${entry.name}: прямые персональные идентификаторы не допускаются`)
   tables.push({name:entry.name,table})
  }
  note('Проверка структуры и связей серверных CSV')
  checkDataCollection(tables)
  const validation=validateUploadedFiles(tables,tables)
  if(!validation.ok)throw new Error(`Серверные данные не прошли проверку: ${validation.errors[0]?.file||''}, строка ${validation.errors[0]?.line||''}: ${validation.errors[0]?.message||''}`)
  note('Расчёт показателей и прогнозов')
  const model=buildModelFromTables(tables)
  if(!model.ok||model.protocol?.issues?.some(i=>i.level==='error'))throw new Error(`Серверная модель не прошла проверку: ${model.protocol?.issues?.find(i=>i.level==='error')?.text||'неизвестная ошибка'}`)
  postMessage({model})
 }catch(e){postMessage({error:e?.message||String(e)})}
}
