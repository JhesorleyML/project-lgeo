import JSZip from 'jszip';

export interface SddChartSeriesSpec {
  name: string;
  headerCell: string; // e.g. "$B$5"
  valueRange: string; // e.g. "$B$6:$B$10"
  values: readonly number[];
  colorHex: string; // 6-char RGB hex without '#', e.g. "0284C7"
}

export interface SddBarChartSpec {
  kind: 'bar';
  title: string;
  barDir: 'col' | 'bar';
  categoryRange: string; // e.g. "$A$6:$A$10"
  categories: readonly string[];
  series: readonly SddChartSeriesSpec[];
}

export interface SddPieChartSpec {
  kind: 'pie';
  title: string;
  categoryRange: string; // e.g. "$C$5:$D$5"
  categories: readonly string[];
  seriesTitle: string;
  valueRange: string; // e.g. "$C$6:$D$6"
  values: readonly number[];
  sliceColorsHex: readonly string[];
}

export type SddExcelChartSpec = SddBarChartSpec | SddPieChartSpec;

export interface SddChartLayout {
  sheetName: string;
  sheetIndex: number; // 1-based worksheet file index (e.g., 2 => xl/worksheets/sheet2.xml)
  anchorStartRowZeroBased: number; // First 0-based row below SDD tables for vertical stacking
  charts: SddExcelChartSpec[];
}

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Escapes XML element text content (like `<c:f>` Excel formulas) without converting
 * single quotes `'` to `&apos;`, keeping sheet references `'Sheet Name'!$A$6:$A$10` clean.
 */
function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildSheetFormulaRef(sheetName: string, range: string): string {
  const safeSheet = sheetName.replace(/'/g, "''");
  return `'${safeSheet}'!${range}`;
}

function buildStrCacheXml(values: readonly string[]): string {
  const pts = values
    .map((v, idx) => `<c:pt idx="${idx}"><c:v>${escapeXml(v)}</c:v></c:pt>`)
    .join('');
  return `<c:strCache><c:ptCount val="${values.length}"/>${pts}</c:strCache>`;
}

function buildNumCacheXml(values: readonly number[], formatCode = '#,##0'): string {
  const pts = values
    .map((v, idx) => `<c:pt idx="${idx}"><c:v>${Number.isFinite(v) ? v : 0}</c:v></c:pt>`)
    .join('');
  return `<c:numCache><c:formatCode>${escapeXml(formatCode)}</c:formatCode><c:ptCount val="${values.length}"/>${pts}</c:numCache>`;
}

function buildChartTitleXml(title: string): string {
  return (
    `<c:title>` +
    `<c:tx><c:rich>` +
    `<a:bodyPr/>` +
    `<a:lstStyle/>` +
    `<a:p>` +
    `<a:pPr><a:defRPr sz="1150" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:defRPr></a:pPr>` +
    `<a:r><a:rPr lang="en-US" sz="1150" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr><a:t>${escapeXml(title)}</a:t></a:r>` +
    `</a:p>` +
    `</c:rich></c:tx>` +
    `<c:layout/>` +
    `<c:overlay val="0"/>` +
    `</c:title>`
  );
}

/**
 * Generates ECMA-376 OOXML `<c:chartSpace>` XML for a clustered Column or Horizontal Bar chart.
 */
export function buildBarChartXml(sheetName: string, spec: SddBarChartSpec): string {
  const catFormula = escapeXmlText(buildSheetFormulaRef(sheetName, spec.categoryRange));
  const catCache = buildStrCacheXml(spec.categories);

  const seriesXml = spec.series
    .map((ser, idx) => {
      const txFormula = escapeXmlText(buildSheetFormulaRef(sheetName, ser.headerCell));
      const valFormula = escapeXmlText(buildSheetFormulaRef(sheetName, ser.valueRange));
      return (
        `<c:ser>` +
        `<c:idx val="${idx}"/>` +
        `<c:order val="${idx}"/>` +
        `<c:tx><c:strRef><c:f>${txFormula}</c:f>${buildStrCacheXml([ser.name])}</c:strRef></c:tx>` +
        `<c:spPr><a:solidFill><a:srgbClr val="${ser.colorHex}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>` +
        `<c:invertIfNegative val="0"/>` +
        `<c:cat><c:strRef><c:f>${catFormula}</c:f>${catCache}</c:strRef></c:cat>` +
        `<c:val><c:numRef><c:f>${valFormula}</c:f>${buildNumCacheXml(ser.values)}</c:numRef></c:val>` +
        `</c:ser>`
      );
    })
    .join('');

  const catAxPos = spec.barDir === 'bar' ? 'l' : 'b';
  const valAxPos = spec.barDir === 'bar' ? 'b' : 'l';
  const catOrientation = spec.barDir === 'bar' ? 'maxMin' : 'minMax';

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:date1904 val="0"/>` +
    `<c:lang val="en-US"/>` +
    `<c:roundedCorners val="0"/>` +
    `<c:chart>` +
    buildChartTitleXml(spec.title) +
    `<c:autoTitleDeleted val="0"/>` +
    `<c:plotArea>` +
    `<c:layout/>` +
    `<c:barChart>` +
    `<c:barDir val="${spec.barDir}"/>` +
    `<c:grouping val="clustered"/>` +
    `<c:varyColors val="0"/>` +
    seriesXml +
    `<c:dLbls>` +
    `<c:showLegendKey val="0"/>` +
    `<c:showVal val="1"/>` +
    `<c:showCatName val="0"/>` +
    `<c:showSerName val="0"/>` +
    `<c:showPercent val="0"/>` +
    `<c:showBubbleSize val="0"/>` +
    `</c:dLbls>` +
    `<c:gapWidth val="120"/>` +
    `<c:axId val="1001"/>` +
    `<c:axId val="1002"/>` +
    `</c:barChart>` +
    `<c:catAx>` +
    `<c:axId val="1001"/>` +
    `<c:scaling><c:orientation val="${catOrientation}"/></c:scaling>` +
    `<c:delete val="0"/>` +
    `<c:axPos val="${catAxPos}"/>` +
    `<c:numFmt formatCode="General" sourceLinked="1"/>` +
    `<c:majorTickMark val="none"/>` +
    `<c:minorTickMark val="none"/>` +
    `<c:tickLblPos val="nextTo"/>` +
    `<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>` +
    `<c:crossAx val="1002"/>` +
    `<c:crosses val="autoZero"/>` +
    `<c:auto val="1"/>` +
    `<c:lblAlgn val="ctr"/>` +
    `<c:lblOffset val="100"/>` +
    `</c:catAx>` +
    `<c:valAx>` +
    `<c:axId val="1002"/>` +
    `<c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:delete val="0"/>` +
    `<c:axPos val="${valAxPos}"/>` +
    `<c:majorGridlines><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
    `<c:numFmt formatCode="#,##0" sourceLinked="0"/>` +
    `<c:majorTickMark val="none"/>` +
    `<c:minorTickMark val="none"/>` +
    `<c:tickLblPos val="nextTo"/>` +
    `<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>` +
    `<c:crossAx val="1001"/>` +
    `<c:crosses val="autoZero"/>` +
    `<c:crossBetween val="between"/>` +
    `</c:valAx>` +
    `</c:plotArea>` +
    `<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>` +
    `<c:plotVisOnly val="1"/>` +
    `<c:dispBlanksAs val="gap"/>` +
    `</c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>` +
    `</c:chartSpace>`
  );
}

/**
 * Generates ECMA-376 OOXML `<c:chartSpace>` XML for a Pie chart (used for Household Resident Sex Split).
 */
export function buildPieChartXml(sheetName: string, spec: SddPieChartSpec): string {
  const catFormula = escapeXmlText(buildSheetFormulaRef(sheetName, spec.categoryRange));
  const valFormula = escapeXmlText(buildSheetFormulaRef(sheetName, spec.valueRange));

  const dPtsXml = spec.sliceColorsHex
    .map(
      (colorHex, idx) =>
        `<c:dPt><c:idx val="${idx}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`,
    )
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<c:date1904 val="0"/>` +
    `<c:lang val="en-US"/>` +
    `<c:roundedCorners val="0"/>` +
    `<c:chart>` +
    buildChartTitleXml(spec.title) +
    `<c:autoTitleDeleted val="0"/>` +
    `<c:plotArea>` +
    `<c:layout/>` +
    `<c:pieChart>` +
    `<c:varyColors val="1"/>` +
    `<c:ser>` +
    `<c:idx val="0"/>` +
    `<c:order val="0"/>` +
    `<c:tx><c:v>${escapeXml(spec.seriesTitle)}</c:v></c:tx>` +
    dPtsXml +
    `<c:cat><c:strRef><c:f>${catFormula}</c:f>${buildStrCacheXml(spec.categories)}</c:strRef></c:cat>` +
    `<c:val><c:numRef><c:f>${valFormula}</c:f>${buildNumCacheXml(spec.values)}</c:numRef></c:val>` +
    `</c:ser>` +
    `<c:dLbls>` +
    `<c:showLegendKey val="0"/>` +
    `<c:showVal val="1"/>` +
    `<c:showCatName val="1"/>` +
    `<c:showSerName val="0"/>` +
    `<c:showPercent val="1"/>` +
    `<c:showBubbleSize val="0"/>` +
    `<c:showLeaderLines val="1"/>` +
    `</c:dLbls>` +
    `<c:firstSliceAng val="0"/>` +
    `</c:pieChart>` +
    `</c:plotArea>` +
    `<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>` +
    `<c:plotVisOnly val="1"/>` +
    `</c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln></c:spPr>` +
    `</c:chartSpace>`
  );
}

/**
 * Generates `xl/drawings/drawing1.xml` stacking charts vertically below the SDD tables
 * across columns A–H (0-based cols 0..8) for clean landscape & portrait printing.
 */
function buildDrawingXml(layout: SddChartLayout): string {
  const CHART_HEIGHT_ROWS = 17;
  const GAP_ROWS = 2;
  let cursorRow = layout.anchorStartRowZeroBased;

  const anchors = layout.charts
    .map((chart, idx) => {
      const fromRow = cursorRow;
      // Horizontal bar charts with many active criteria grow slightly taller so labels stay crisp
      const extraRows =
        chart.kind === 'bar' && chart.barDir === 'bar' && chart.categories.length > 5
          ? Math.min(10, chart.categories.length - 5)
          : 0;
      const toRow = fromRow + CHART_HEIGHT_ROWS + extraRows;
      cursorRow = toRow + GAP_ROWS;
      const relId = `rId${idx + 1}`;
      const shapeId = idx + 2;

      return (
        `<xdr:twoCellAnchor>` +
        `<xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
        `<xdr:to><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
        `<xdr:graphicFrame macro="">` +
        `<xdr:nvGraphicFramePr>` +
        `<xdr:cNvPr id="${shapeId}" name="SDD Chart ${idx + 1}"/>` +
        `<xdr:cNvGraphicFramePr/>` +
        `</xdr:nvGraphicFramePr>` +
        `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
        `<a:graphic>` +
        `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">` +
        `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${relId}"/>` +
        `</a:graphicData>` +
        `</a:graphic>` +
        `</xdr:graphicFrame>` +
        `<xdr:clientData/>` +
        `</xdr:twoCellAnchor>`
      );
    })
    .join('');

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    anchors +
    `</xdr:wsDr>`
  );
}

function buildDrawingRelsXml(chartCount: number): string {
  const rels = Array.from({ length: chartCount }, (_, idx) => {
    const n = idx + 1;
    return `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${n}.xml"/>`;
  }).join('');
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`
  );
}

/**
 * Injects native editable OOXML Excel charts onto the SDD worksheet (`xl/worksheets/sheet{sheetIndex}.xml`)
 * inside an `.xlsx` Buffer produced by ExcelJS, preserving clean OOXML ZIP paths (no leading slashes).
 */
export async function injectSddChartsIntoXlsxBuffer(
  xlsxBuffer: Buffer,
  layout: SddChartLayout,
): Promise<Buffer> {
  if (layout.charts.length === 0) {
    return xlsxBuffer;
  }

  const zip = await JSZip.loadAsync(xlsxBuffer);
  const sheetPath = `xl/worksheets/sheet${layout.sheetIndex}.xml`;
  const sheetFile = zip.file(sheetPath);
  const contentTypesFile = zip.file('[Content_Types].xml');

  if (!sheetFile || !contentTypesFile) {
    return xlsxBuffer;
  }

  // 1. Add each chart XML (`xl/charts/chart1.xml`, ...)
  const chartOverrides: string[] = [];
  layout.charts.forEach((chart, idx) => {
    const n = idx + 1;
    const chartXml =
      chart.kind === 'pie'
        ? buildPieChartXml(layout.sheetName, chart)
        : buildBarChartXml(layout.sheetName, chart);
    zip.file(`xl/charts/chart${n}.xml`, chartXml);
    chartOverrides.push(
      `<Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
    );
  });

  // 2. Add drawing & drawing relationships
  zip.file('xl/drawings/drawing1.xml', buildDrawingXml(layout));
  zip.file('xl/drawings/_rels/drawing1.xml.rels', buildDrawingRelsXml(layout.charts.length));

  // 3. Add or update worksheet relationships (`xl/worksheets/_rels/sheet{N}.xml.rels`)
  const sheetRelsPath = `xl/worksheets/_rels/sheet${layout.sheetIndex}.xml.rels`;
  const existingRelsFile = zip.file(sheetRelsPath);
  let drawingRelId = 'rId1';
  if (existingRelsFile) {
    const existingXml = await existingRelsFile.async('string');
    const existingIds = Array.from(existingXml.matchAll(/Id="rId(\d+)"/g)).map((m) =>
      Number(m[1]),
    );
    const nextId = existingIds.length > 0 ? Math.max(...existingIds) + 1 : 1;
    drawingRelId = `rId${nextId}`;
    const updatedRels = existingXml.replace(
      '</Relationships>',
      `<Relationship Id="${drawingRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`,
    );
    zip.file(sheetRelsPath, updatedRels);
  } else {
    const newRelsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="${drawingRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>` +
      `</Relationships>`;
    zip.file(sheetRelsPath, newRelsXml);
  }

  // 4. Insert `<drawing r:id="..."/>` in valid ECMA-376 position (right before `</worksheet>`, after `<pageSetup/>`)
  const sheetXml = await sheetFile.async('string');
  const updatedSheetXml = sheetXml.includes('<extLst')
    ? sheetXml.replace('<extLst', `<drawing r:id="${drawingRelId}"/><extLst`)
    : sheetXml.replace('</worksheet>', `<drawing r:id="${drawingRelId}"/></worksheet>`);
  zip.file(sheetPath, updatedSheetXml);

  // 5. Register Drawing & Chart Content-Type overrides in `[Content_Types].xml`
  const contentTypesXml = await contentTypesFile.async('string');
  const drawingOverride =
    `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`;
  const updatedContentTypes = contentTypesXml.replace(
    '</Types>',
    `${drawingOverride}${chartOverrides.join('')}</Types>`,
  );
  zip.file('[Content_Types].xml', updatedContentTypes);

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
  });
}
