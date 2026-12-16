// Без ручного импорта: браузер получает опубликованный серверный набор при открытии сайта.
import {commitModel,serverDataState} from './model-store.js'
let running=null
export function loadServerData(){
  if(typeof window==='undefined') return Promise.resolve()
  if(running) return running
  serverDataState.status='loading'
  const worker=new Worker(new URL('./server-data-worker.js',import.meta.url),{type:'module'})
  running=new Promise((resolve)=>{
    let finished=false
    function finish(err,model){
      if(finished)return
      finished=true
      worker.terminate()
      try{
        if(err) throw new Error(err)
        commitModel(model)
        serverDataState.status='ready'
        serverDataState.error=''
        serverDataState.lastLoadedAt=new Date().toLocaleString('ru-RU')
      }catch(e){
        serverDataState.status='error'
        serverDataState.error=String(e?.message||e)
      }
      serverDataState.phase=''
      resolve(serverDataState.status)
    }
    worker.onmessage=e=>{
      if(e.data.phase){serverDataState.phase=e.data.phase;return}
      finish(e.data.error,e.data.model)
    }
    worker.onerror=e=>finish(e.message||'Сбой фоновой обработки серверных данных')
    worker.onmessageerror=()=>finish('Ошибка передачи рассчитанной модели')
    worker.postMessage({base:import.meta.env.BASE_URL??'/'})
  })
  return running
}
