// Минимальная запись .xlsx в браузере без библиотек: один лист, строки и числа.
// Файл .xlsx — это ZIP-архив с XML-частями; здесь архив собирается без сжатия (метод STORE).

import { zipFiles } from './zip-store.js'

const enc = new TextEncoder()
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const colName = (i) => {
  let s = ''
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}

// rows — массив строк; ячейка: число (пишется как число) или текст. boldRows — номера строк жирным.
export function buildXlsx(rows, { sheetName = 'Отчёт', boldRows = [], widths = [], chart = false } = {}) {
  const bold = new Set(boldRows)
  const sheetRows = rows
    .map((row, r) => {
      const cells = row
        .map((v, c) => {
          const ref = colName(c) + (r + 1)
          const s = bold.has(r) ? ' s="1"' : ''
          if (typeof v === 'number' && Number.isFinite(v)) return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>'
          if (v === '' || v == null) return ''
          return '<c r="' + ref + '" t="inlineStr"' + s + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>'
        })
        .join('')
      return '<row r="' + (r + 1) + '">' + cells + '</row>'
    })
    .join('')
  const cols = widths.length
    ? '<cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>'
    : ''
  const parts = {
    '[Content_Types].xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + esc(sheetName.slice(0, 31)) + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + cols + '<sheetData>' + sheetRows + '</sheetData></worksheet>'
  }
  if (chart) {
    // Диаграмма Excel: четыре серии из сводки в строках 7–18, рядом с таблицей.
    // Кеш данных позволяет показать столбцы даже без пересчёта формул Excel.
    const monthly = rows.slice(6, 18)
    const q = "'" + sheetName.slice(0,31).replace(/'/g, "''") + "'!"
    const categorical = '<c:strRef><c:f>' + esc(q+'$A$7:$A$18') + '</c:f><c:strCache>' +
      '<c:ptCount val="12"/>' + monthly.map((r,i)=>'<c:pt idx="'+i+'"><c:v>'+esc(r[0] ?? '')+'</c:v></c:pt>').join('') +
      '</c:strCache></c:strRef>'
    const labels = [
      'Потребность: бюджет численности', 'Потребность: увольнения и переходящие вакансии (с предыдущего года)',
      'Открыть: бюджет численности', 'Открыть: увольнения и переходящие вакансии (с предыдущего года)'
    ]
    const series = labels.map((name, i) => {
      const col = colName(i + 1)
      const cache = monthly.map((r,j)=>'<c:pt idx="'+j+'"><c:v>'+Number(r[i+1]||0)+'</c:v></c:pt>').join('')
      return '<c:ser><c:idx val="'+i+'"/><c:order val="'+i+'"/>'+
        '<c:tx><c:v>'+esc(name)+'</c:v></c:tx>'+
        '<c:cat>'+categorical+'</c:cat>'+
        '<c:val><c:numRef><c:f>'+esc(q+'$'+col+'$7:$'+col+'$18')+'</c:f>'+
        '<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="12"/>'+cache+'</c:numCache></c:numRef></c:val></c:ser>'
    }).join('')
    parts['xl/charts/chart1.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '+
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'+
      '<c:chart><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>'+series+
      '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/></c:dLbls>'+
      '<c:axId val="50001"/><c:axId val="50002"/></c:barChart>'+
      '<c:catAx><c:axId val="50001"/><c:scaling><c:orientation val="minMax"/></c:scaling>'+
      '<c:axPos val="b"/><c:tickLblPos val="nextTo"/><c:crossAx val="50002"/><c:crosses val="autoZero"/></c:catAx>'+
      '<c:valAx><c:axId val="50002"/><c:scaling><c:orientation val="minMax"/></c:scaling>'+
      '<c:axPos val="l"/><c:tickLblPos val="nextTo"/><c:crossAx val="50001"/><c:crosses val="autoZero"/></c:valAx>'+
      '</c:plotArea><c:legend><c:legendPos val="b"/></c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>'
    const cell = (col, row) => '<xdr:col>'+col+'</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>'+row+'</xdr:row><xdr:rowOff>0</xdr:rowOff>'
    parts['xl/drawings/drawing1.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" '+
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '+
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'+
      '<xdr:twoCellAnchor><xdr:from>'+cell(13,2)+'</xdr:from><xdr:to>'+cell(25,19)+'</xdr:to>'+
      '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Прогноз заявок"/>'+ 
      '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/>'+
      '<a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData '+
      'uri="http://schemas.openxmlformats.org/drawingml/2006/chart">'+
      '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId1"/>'+
      '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>'
    parts['xl/drawings/_rels/drawing1.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/></Relationships>'
    // Связь графика с worksheet обязательна: одного chart1.xml недостаточно.
    // Без drawing r:id Excel открывает лист, но не показывает диаграмму.
    parts['xl/worksheets/sheet1.xml'] = parts['xl/worksheets/sheet1.xml']
      .replace('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">')
      .replace('</worksheet>', '<drawing r:id="rId1"/></worksheet>')
    parts['xl/worksheets/_rels/sheet1.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>'
    parts['[Content_Types].xml'] = parts['[Content_Types].xml'].replace('</Types>',
      '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'+ 
      '<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>')
  }
  return zipFiles(Object.entries(parts).map(([name, xml]) => ({ name, data: enc.encode(xml) })),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}
