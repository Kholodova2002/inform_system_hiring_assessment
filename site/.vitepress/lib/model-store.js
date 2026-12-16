// Единая модель для всех страниц: начальные данные сборки, затем проверенная версия с корпоративного сервера.
import {reactive} from 'vue'
import {data as initial} from '../../hiring.data.js'
export const data=reactive({...initial,meta:{...initial.meta}})
export const serverDataState=reactive({status:'loading',phase:'',error:'',lastLoadedAt:null})
export function commitModel(next){
  if(!next?.ok) throw new Error('Серверная модель не прошла проверку')
  const oldMeta=data.meta
  const oldTargets=oldMeta.targets
  for(const k of Object.keys(data)) if(!(k in next)) delete data[k]
  for(const [k,v] of Object.entries(next)) if(k!=='meta') data[k]=v
  for(const k of Object.keys(oldMeta)) if(!(k in next.meta)) delete oldMeta[k]
  for(const [k,v] of Object.entries(next.meta)) {
    if(Array.isArray(oldMeta[k])&&Array.isArray(v)) oldMeta[k].splice(0,oldMeta[k].length,...v)
    else oldMeta[k]=v
  }
  if(oldTargets&&next.meta.targets){Object.assign(oldTargets,next.meta.targets);oldMeta.targets=oldTargets}
  data.meta=oldMeta
}
