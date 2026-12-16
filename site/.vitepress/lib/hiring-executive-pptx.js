// Точка входа экспорта: расчётный срез → девять слайдов → файл PowerPoint.
// Исходный PPTX, его изображения, стили и размеры не модифицируются при рефакторинге.
import { zipFiles } from './zip-store.js'
import { selectedScope } from './hiring-presentation-data.js'
import { templateFiles, putText, putBox, setRectWidth, textEncoder, textDecoder } from './pptx-template-xml.js'
import {
  presentationFooter, renderCover, renderOverview, renderDynamics,
  renderSpecializations, renderFunnel, renderHiringSources,
  renderStaffing, renderScenario, renderRecommendations
} from './hiring-presentation-slides.js'

const MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const RENDERERS = [
  renderCover, renderOverview, renderDynamics, renderSpecializations,
  renderFunnel, renderHiringSources, renderStaffing, renderScenario, renderRecommendations
]

export function executivePresentationData(model, opts) {return selectedScope(model,opts)}

export function buildHiringExecutivePptx({model, ...opts}) {
  const d=selectedScope(model,opts)
  const slides=Array.from({length:9},(_,i)=>'ppt/slides/slide'+(i+1)+'.xml')
  const source=Object.fromEntries(templateFiles().filter(([name])=>slides.includes(name)).map(([name,bytes])=>[name,textDecoder.decode(bytes)]))
  const put=(sn,id,text)=>{const key=slides[sn-1];source[key]=putText(source[key],id,text)}
  const box=(sn,id,x,y,w,h)=>{const key=slides[sn-1];source[key]=putBox(source[key],id,x,y,w,h)}
  const width=(sn,id,value)=>{const key=slides[sn-1];source[key]=setRectWidth(source[key],id,value)}
  const foot=presentationFooter(d)
  for(const [sn,id] of [[2,4],[3,5],[4,5],[5,5],[6,5],[7,5],[8,7],[9,5]]) put(sn,id,foot)

  const context={d,model,slides,source,put,box,width}
  for (const renderSlide of RENDERERS) renderSlide(context)

  const files=templateFiles().map(([name,data])=>({name,data:source[name]?textEncoder.encode(source[name]):data}))
  return zipFiles(files,MIME)
}
