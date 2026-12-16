// Файловая оболочка CSV-парсера для Node.js. В браузере используют csv-core.js.
import fs from 'node:fs'
import {decodeCsvBytes} from './csv-core.js'
export {toNumber,toDate,clean,parseCsvText,decodeCsvBytes} from './csv-core.js'
export function readCsv(file){ return decodeCsvBytes(fs.readFileSync(file)) }
