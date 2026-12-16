// PowerPoint-выгрузка отчёта «Выполнение плана найма» без сторонних библиотек.
// Слайды состоят из редактируемых фигур и текстовых блоков OOXML.
// Значения передаются непосредственно из тех же вычислений, что используются
// для карточек, диаграммы и CSV/Excel при выбранных фильтрах.
import { zipFiles } from './zip-store.js'

const MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const EMU = 914400
const W = 13.333333, H = 7.5
const E = value => String(Math.round(value * EMU))
const X = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const c = {
  dark: '1E324B', main: '315D89', forecast: '7FA3C9', plan: 'C3D1E2',
  white: 'FFFFFF', soft: 'F0F4F8', text: '26384B', muted: '64748B', line: 'DCE4ED'
}
const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const NS = 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const clampText = (s, max = 130) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + '…'
}
const str = value => value === '' || value == null ? '—' : String(value).replace('.', ',')

// Базовые редактируемые фигуры в координатах презентации 16:9.
function shapes() {
  let nextId = 2
  let nextMedia = 1
  const all = []
  const media = []
  function rect(x, y, w, h, fill, { radius = false, stroke = null } = {}) {
    const id = nextId++
    all.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Прямоугольник ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>`+
      `<p:spPr><a:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm>`+
      `<a:prstGeom prst="${radius ? 'roundRect' : 'rect'}"><a:avLst/></a:prstGeom>`+
      `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>`+
      (stroke ? `<a:ln w="9525"><a:solidFill><a:srgbClr val="${stroke}"/></a:solidFill></a:ln>` : '<a:ln><a:noFill/></a:ln>')+
      '</p:spPr></p:sp>')
  }
  function line(x1, y1, x2, y2, color = c.line, width = 1.5) {
    const id = nextId++
    const left = Math.min(x1, x2), top = Math.min(y1, y2)
    const ww = Math.max(0.001, Math.abs(x2 - x1)), hh = Math.max(0.001, Math.abs(y2 - y1))
    const flipH = x1 > x2 ? ' flipH="1"' : ''
    const flipV = y1 > y2 ? ' flipV="1"' : ''
    all.push(`<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="Линия ${id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>`+
      `<p:spPr><a:xfrm${flipH}${flipV}><a:off x="${E(left)}" y="${E(top)}"/><a:ext cx="${E(ww)}" cy="${E(hh)}"/></a:xfrm>`+
      `<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${Math.round(width * 12700)}">`+
      `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:prstDash val="solid"/></a:ln></p:spPr></p:cxnSp>`)
  }
  function txt(value, x, y, w, h, { pt = 15, color = c.text, bold = false, align = 'l', vertical = 'ctr', margin = 0.02 } = {}) {
    const id = nextId++
    const paragraphs = String(value ?? '—').split('\n').map(line =>
      `<a:p><a:pPr algn="${align}"/><a:r><a:rPr lang="ru-RU" sz="${Math.round(pt * 100)}"${bold ? ' b="1"' : ''}>`+
      `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Aptos"/></a:rPr><a:t>${X(line)}</a:t></a:r>`+
      '<a:endParaRPr lang="ru-RU"/></a:p>').join('')
    all.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Текст ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`+
      `<p:spPr><a:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm>`+
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>'+
      `<p:txBody><a:bodyPr wrap="square" anchor="${vertical}" lIns="${E(margin)}" rIns="${E(margin)}" tIns="0" bIns="0"/>`+
      `<a:lstStyle/>${paragraphs}</p:txBody></p:sp>`)
  }
  function image(data, ext, x, y, w, h, { name = 'Изображение' } = {}) {
    const id = nextId++
    const mediaId = nextMedia++
    const token = `media_${mediaId}.${ext}`
    media.push({ token, ext, data })
    all.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${X(name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`+
      `<p:blipFill><a:blip r:embed="rIdImg${mediaId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>`+
      `<p:spPr><a:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm>`+
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>')
  }
  return { rect, txt, line, image, body: () => all.join(''), media: () => media.slice() }
}
function slideXml(s) {
  return xmlHead + `<p:sld ${NS}><p:cSld><p:spTree>`+
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'+
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>'+
    '<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'+
    s.body()+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
}
function foundation(s, heading, subtitle) {
  s.rect(0, 0, W, H, c.white)
  s.rect(0, 0, W, 0.17, c.main)
  s.txt('ВЫПОЛНЕНИЕ ПЛАНА НАЙМА', 0.7, 0.32, 7.7, 0.28, { pt: 10, bold: true, color: c.main })
  s.txt(heading, 0.7, 0.7, 11.9, 0.53, { pt: 27, bold: true, color: c.dark })
  s.txt(clampText(subtitle, 165), 0.7, 1.28, 12, 0.33, { pt: 11, color: c.muted })
  s.rect(0.7, 6.94, 11.93, 0.015, c.line)
}
function foot(s, dataDate, number, total) {
  s.txt('Синтетические HR-данные'+(dataDate ? '  ·  Фактические данные по '+dataDate : ''), 0.7, 6.99, 10.1, 0.26, { pt: 9, color: c.muted })
  s.txt(`${number} / ${total}`, 11.5, 6.99, 1.1, 0.26, { pt: 9, color: c.muted, align: 'r' })
}
function splitRows(rows, size) {
  if (!rows.length) return [[]]
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size))
}
function drawTable(s, headers, items, total, indices, widths) {
  const x = 0.7, y0 = 1.76, headerH = 0.68, rh = 0.405
  const totalW = widths.reduce((a, b) => a + b, 0)
  s.rect(x, y0, totalW, headerH, c.main, { radius: false })
  let xx = x
  headers.forEach((head, i) => {
    s.txt(head, xx + 0.09, y0 + 0.06, widths[i] - 0.18, headerH - 0.12,
      { pt: i === 0 ? 11 : 10.2, bold: true, color: c.white, align: i === 0 ? 'l' : 'ctr' })
    xx += widths[i]
  })
  const lines = [...items, total]
  lines.forEach((row, i) => {
    const yy = y0 + headerH + i * rh
    s.rect(x, yy, totalW, rh, i === lines.length - 1 ? 'E3EBF3' : i % 2 ? c.white : 'F6F9FC')
    let left = x
    indices.forEach((ix, k) => {
      let val = str(row[ix])
      if (k === 0) val = clampText(val, 40)
      s.txt(val, left + 0.09, yy + 0.025, widths[k] - 0.18, rh - 0.05,
        { pt: k === 0 ? 10.5 : 11, color: c.text, bold: i === lines.length - 1, align: k === 0 ? 'l' : 'ctr' })
      left += widths[k]
    })
  })
}
function pptxParts(slides) {
  const types = xmlHead + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
    '<Default Extension="xml" ContentType="application/xml"/>'+
    '<Default Extension="png" ContentType="image/png"/>'+
    '<Default Extension="jpg" ContentType="image/jpeg"/>'+
    '<Default Extension="jpeg" ContentType="image/jpeg"/>'+
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'+
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>'+
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>'+
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'+
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'+
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'+
    slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('') + '</Types>'
  const rels = (content) => xmlHead+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+content+'</Relationships>'
  const rel = (id, type, target) => `<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`
  const files = {
    '[Content_Types].xml': types,
    '_rels/.rels': rels(rel(1,'officeDocument','ppt/presentation.xml')+
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'+
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'),
    'ppt/presentation.xml': xmlHead + `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>`+
      '<p:sldIdLst>'+slides.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join('')+'</p:sldIdLst>'+
      `<p:sldSz cx="${E(W)}" cy="${E(H)}" type="screen16x9"/><p:notesSz cx="${E(H)}" cy="${E(W)}"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels(rel(1,'slideMaster','slideMasters/slideMaster1.xml')+
      slides.map((_,i)=>rel(i+2,'slide',`slides/slide${i+1}.xml`)).join('')),
    'ppt/slideMasters/slideMaster1.xml': xmlHead+`<p:sldMaster ${NS}><p:cSld><p:spTree>`+
      '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'+
      '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'+
      '</p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/>'+
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>'+
      '<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>',
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels(rel(1,'slideLayout','../slideLayouts/slideLayout1.xml')+rel(2,'theme','../theme/theme1.xml')),
    'ppt/slideLayouts/slideLayout1.xml': xmlHead+`<p:sldLayout ${NS} type="blank" preserve="1">`+
      '<p:cSld name="Пустой"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'+
      '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'+
      '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>',
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels(rel(1,'slideMaster','../slideMasters/slideMaster1.xml')),
    'ppt/theme/theme1.xml': xmlHead+'<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Hiring Plan"><a:themeElements>'+
      '<a:clrScheme name="Hiring Plan"><a:dk1><a:srgbClr val="1E324B"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>'+
      '<a:dk2><a:srgbClr val="26384B"/></a:dk2><a:lt2><a:srgbClr val="F0F4F8"/></a:lt2>'+
      ['315D89','7FA3C9','C3D1E2','566E88','8BA0B4','A6B6C7'].map((v,i)=>`<a:accent${i+1}><a:srgbClr val="${v}"/></a:accent${i+1}>`).join('')+
      '<a:hlink><a:srgbClr val="315D89"/></a:hlink><a:folHlink><a:srgbClr val="64748B"/></a:folHlink></a:clrScheme>'+
      '<a:fontScheme name="Hiring"><a:majorFont><a:latin typeface="Aptos Display"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>'+
      '<a:minorFont><a:latin typeface="Aptos"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>'+
      '<a:fmtScheme name="Hiring"><a:fillStyleLst><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:fillStyleLst>'+
      '<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:ln></a:lnStyleLst>'+
      '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'+
      '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="lt1"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>'+
      '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>',
    'docProps/core.xml': xmlHead+'<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '+
      'xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Выполнение плана найма</dc:title><dc:creator>Информационная система оценки количества наймов</dc:creator></cp:coreProperties>',
    'docProps/app.xml': xmlHead+'<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" '+
      'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Hiring Information System</Application><Slides>'+slides.length+'</Slides></Properties>'
  }
  slides.forEach((s,i)=>{
    files[`ppt/slides/slide${i+1}.xml`] = slideXml(s)
    const media = typeof s.media === 'function' ? s.media() : []
    let relXml = rel(1,'slideLayout','../slideLayouts/slideLayout1.xml')
    media.forEach((item, j) => {
      const index = j + 1
      const ext = String(item.ext || 'png').toLowerCase()
      const target = `../media/slide${i+1}_${index}.${ext}`
      relXml += `<Relationship Id="rIdImg${index}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`
      files[`ppt/media/slide${i+1}_${index}.${ext}`] = item.data
    })
    files[`ppt/slides/_rels/slide${i+1}.xml.rels`] = rels(relXml)
  })
  const enc = new TextEncoder()
  return zipFiles(Object.entries(files).map(([name,value])=>({ name, data: enc.encode(value) })), MIME)
}

export function buildHiringPptx({ period, filters = [], kpis = [], months = [], rows = [], dataDate = '', selectedMonth = null, forecastReady = true }) {
  if (!Array.isArray(rows) || rows.length < 5 || !Array.isArray(months)) throw new Error('Нет данных для презентации')
  const scope = filters.filter(Boolean).join(' · ')
  const all = []
  const overview = shapes()
  foundation(overview, `Результаты за ${period}`, scope)
  kpis.slice(0,8).forEach((k,i)=>{
    const x = 0.7 + (i % 4) * 3.03, y = 1.87 + Math.floor(i/4)*2.12
    overview.rect(x, y, 2.87, 1.85, c.soft, { radius: true })
    overview.txt(clampText(k.lbl,55), x+0.18, y+0.19, 2.5, 0.42, { pt: 11.5, color: c.muted })
    overview.txt(k.val, x+0.18, y+0.72, 2.49, 0.49, { pt: 25, color: c.dark, bold: true })
    overview.txt(clampText(k.note, 65), x+0.18, y+1.25, 2.48, 0.50, { pt: 9.3, color: c.muted })
  })
  all.push(overview)

  // При месячном выборе в презентации только выбранный месяц; для всего года — 12.
  // Источник каждого столбца — актуальный график пересчитанного среза, а не шаблонные значения.
  const monthly = Number.isInteger(selectedMonth) && selectedMonth >= 1 && selectedMonth <= 12
  const visibleMonths = monthly
    ? months.filter((m, i) => (Number.isInteger(m.i) ? m.i : i) === selectedMonth - 1)
    : months.slice(0, 12)
  if (!visibleMonths.length) throw new Error('В выбранном периоде отсутствуют показатели найма')
  const plottedValue = m => m.kind === 'forecast' && !forecastReady ? null : Number(m.value) || 0
  const graph = shapes()
  foundation(graph, monthly ? 'План и результат за месяц' : 'Помесячная динамика',
    `План, факт и прогноз найма за ${period} · ${scope}`)
  if (monthly) {
    const m = visibleMonths[0]
    const a = Math.max(0, Number(m.plan) || 0)
    const value = plottedValue(m)
    const b = value === null ? 0 : Math.max(0, value)
    const max = Math.max(1, a, b)
    const y = 5.3, scale = 2.88 / max
    graph.rect(2.15, y, 9.0, 0.015, c.line)
    if (a) graph.rect(3.65, y - a * scale, 1.18, a * scale, c.plan)
    if (value !== null && b) graph.rect(7.87, y - b * scale, 1.18, b * scale, m.kind === 'forecast' ? c.forecast : c.main)
    graph.txt(String(a), 3.64, y - a * scale - 0.45, 1.2, 0.35, { pt: 20, bold: true, color: c.dark, align: 'ctr' })
    graph.txt(value === null ? '—' : String(b), 7.85, y - b * scale - 0.45, 1.23, 0.35,
      { pt: 20, bold: true, color: c.dark, align: 'ctr' })
    graph.txt('План найма', 2.95, 5.47, 2.58, 0.38, { pt: 14, align: 'ctr', color: c.muted })
    graph.txt(m.kind === 'forecast' ? 'Прогноз найма' : 'Фактический найм',
      7.13, 5.47, 2.62, 0.38, { pt: 14, align: 'ctr', color: c.muted })
    graph.txt(value === null ? 'Подтверждённый прогноз пока недоступен' :
      `Бюджет численности: ${Number(m.bud) || 0} · Увольнения и переходящие вакансии: ${Number(m.dis) || 0}`,
      1.48, 6.05, 10.37, 0.34, { pt: 11, color: c.muted, align: 'ctr' })
  } else {
    const max = Math.max(1, ...visibleMonths.flatMap(m => [Number(m.plan) || 0, plottedValue(m) || 0]))
    graph.rect(0.94, 5.85, 0.19, 0.14, c.plan)
    graph.txt('План', 1.21, 5.76, 1.4, 0.3, { pt: 10.5, color: c.muted })
    graph.rect(2.9, 5.85, 0.19, 0.14, c.main)
    graph.txt('Факт', 3.17, 5.76, 1.4, 0.3, { pt: 10.5, color: c.muted })
    if (forecastReady) {
      graph.rect(4.86, 5.85, 0.19, 0.14, c.forecast)
      graph.txt('Прогноз', 5.13, 5.76, 1.6, 0.3, { pt: 10.5, color: c.muted })
    }
    const originY = 5.45, barScale = 3.47/max, colW=0.25, monthStep=0.97
    graph.rect(0.92, originY, 11.52, 0.015, c.line)
    visibleMonths.forEach((m,i)=>{
      const xx = 1.03 + i*monthStep
      const a = Math.max(0, Number(m.plan)||0)
      const val = plottedValue(m)
      const b = val === null ? 0 : Math.max(0, val)
      const ah = a * barScale, bh = b * barScale
      if (a > 0) graph.rect(xx, originY - ah, colW, ah, c.plan)
      if (b > 0) graph.rect(xx+0.32, originY - bh, colW, bh, m.kind === 'forecast' ? c.forecast : c.main)
      if (a > 0) graph.txt(String(a),xx-0.085,originY-ah-0.32,0.42,0.24,{pt:9,color:c.muted,align:'ctr'})
      if (b > 0) graph.txt(String(b),xx+0.23,originY-bh-0.32,0.42,0.24,{pt:9,color:c.dark,align:'ctr'})
      graph.txt(m.label ?? String(i+1), xx-0.06, 5.48, 0.72, 0.3, {
        pt: 10.5, color: c.muted, align: 'ctr'
      })
    })
    if (!forecastReady && visibleMonths.some(m => m.kind === 'forecast')) {
      graph.txt('Прогноз будущих наймов пока недоступен', 7.25, 5.77, 5.0, 0.3, { pt: 10, color: c.muted, align: 'r' })
    }
  }
  all.push(graph)

  const entries = rows.slice(4,-1)
  const grandTotal = rows.at(-1)
  const groups = splitRows(entries, 10)
  for (let ix=0; ix<groups.length; ix++) {
    const s = shapes()
    foundation(s, 'План и выполнение по специализациям', `${period} · ${scope} · часть ${ix+1} из ${groups.length}`)
    drawTable(s,
      ['Специализация','План найма, чел.','Факт, чел.','Выполнение, %',clampText(rows[3][4],34)],
      groups[ix], grandTotal, [0,1,2,3,4], [4.0,1.9,1.5,1.8,2.7])
    all.push(s)
  }
  for (let ix=0; ix<groups.length; ix++) {
    const s = shapes()
    foundation(s, 'Кадровые показатели по специализациям', `${period} · ${scope} · часть ${ix+1} из ${groups.length}`)
    drawTable(s,
      ['Специализация','Укомплектованность, %','Срок закрытия P50, дни','Текучесть, %','Оборот по выбытию, %'],
      groups[ix], grandTotal, [0,5,6,7,8], [4.0,2.3,2.0,1.8,1.8])
    all.push(s)
  }
  all.forEach((s,i)=>foot(s,dataDate,i+1,all.length))
  return pptxParts(all)
}

// Экспортируем общий OOXML-движок для расширенного управленческого отчёта.
export { shapes, pptxParts }
