// Низкоуровневые операции с OOXML предоставленного PPTX:
// идентификаторы фигур, текст, размеры, координаты, цвета.
// Никакой бизнес-логики расчётов или Vue здесь нет.
import { correctedPresentationParts } from './protech-corrected-template.js'

const EMU = 914400
const toEmu = inches => String(Math.round(inches * EMU))
const xmlEsc = value => String(value ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder('utf-8')
let originalParts
function decodeBase64(value) {
  const raw = atob(value)
  const bytes = new Uint8Array(raw.length)
  for (let i=0;i<raw.length;i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
export function templateFiles() {
  if (!originalParts) originalParts = correctedPresentationParts.map(([name, b64]) => [name, decodeBase64(b64)])
  return originalParts
}
function shapeId(block) {
  return Number(block.match(/<p:cNvPr\b[^>]*\bid="(\d+)"/)?.[1] ?? -1)
}
function editShape(xml, id, update) {
  const re=/<p:(?:sp|cxnSp)>[\s\S]*?<\/p:(?:sp|cxnSp)>/g
  return xml.replace(re, block=>shapeId(block)===id?update(block):block)
}
export function putText(xml, id, value, paragraphs = null) {
  return editShape(xml,id, block=>{
    if (!block.includes('<a:t>') && !block.includes('<a:t ')) return block
    if (paragraphs) {
      let j=0
      return block.replace(/<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g, par=>{
        if (j>=paragraphs.length) return par
        let first=true, v=xmlEsc(paragraphs[j++])
        return par.replace(/<a:t(?:\s[^>]*)?>[\s\S]*?<\/a:t>/g,()=>{
          if(!first)return '<a:t></a:t>'
          first=false
          return `<a:t>${v}</a:t>`
        })
      })
    }
    let first=true, v=xmlEsc(value)
    return block.replace(/<a:t(?:\s[^>]*)?>[\s\S]*?<\/a:t>/g,()=>{
      if(!first)return '<a:t></a:t>'
      first=false
      return `<a:t>${v}</a:t>`
    })
  })
}
export function putBox(xml,id,x,y,w,h,flipV=null) {
  return editShape(xml,id,block=>block.replace(/<a:xfrm\b[^>]*>[\s\S]*?<\/a:xfrm>/, old=>{
    const attrs = old.match(/^<a:xfrm\b([^>]*)>/)?.[1] || ''
    const dir=flipV === null ? (attrs.includes('flipV="1"') ? ' flipV="1"' : '') : flipV?' flipV="1"':''
    const flipH=attrs.includes('flipH="1"')?' flipH="1"':''
    return `<a:xfrm${flipH}${dir}><a:off x="${toEmu(x)}" y="${toEmu(y)}"/><a:ext cx="${toEmu(Math.max(0,w))}" cy="${toEmu(Math.max(0,h))}"/></a:xfrm>`
  }))
}
export function setRectWidth(xml,id,width) {
  return editShape(xml,id,block=>block.replace(/(<a:ext\b[^>]*\bcx=")(\d+)(")/, (_,l,v,r)=>l+toEmu(Math.max(0,width))+r))
}
export function setShapeColor(xml,id,color) {
  return editShape(xml,id,block=>block.replace(/(<p:spPr>[\s\S]*?<a:srgbClr\s+val=")[0-9A-Fa-f]{6}("\/?>)/,`$1${color}$2`))
}
export function removeShapes(xml, ids) {
  const rem = new Set(ids)
  return xml.replace(/<p:(?:sp|cxnSp)>[\s\S]*?<\/p:(?:sp|cxnSp)>/g,block=>rem.has(shapeId(block))?'':block)
}
export function line(xml,id,x1,y1,x2,y2) {
  const minX=Math.min(x1,x2),minY=Math.min(y1,y2)
  return putBox(xml,id,minX,minY,Math.max(.0005,Math.abs(x2-x1)),Math.max(.0005,Math.abs(y2-y1)), y2<y1)
}
export function point(xml,id,x,y,size=.10) {return putBox(xml,id,x-size/2,y-size/2,size,size)}
export { textEncoder, textDecoder }
