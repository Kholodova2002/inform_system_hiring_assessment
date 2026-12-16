// Node.js адаптер: строит общую модель по файлам при сборке VitePress и в тестах.
import path from 'node:path'
import {readCsv} from './csv.js'
import {buildModelFromTables} from './model-core.js'
export {buildModelFromTables} from './model-core.js'
export function buildModel(files) {
  return buildModelFromTables([...files].map(file=>{
    try {return {name:path.basename(file),table:readCsv(file)}}
    catch(e){return {name:path.basename(file),error:e.message}}
  }))
}
