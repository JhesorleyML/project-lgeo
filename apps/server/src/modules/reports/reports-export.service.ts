import type { Writable } from 'node:stream';
import ExcelJS from 'exceljs';
import { format as csvFormat, writeToString } from 'fast-csv';
import {
  AGE_SEX_COHORTS,
  REPORT_INDICATOR_MAP,
  canAccessMemberData,
  computeGenderParityIndex,
  computeSexRatio,
  computeSexSharePct,
  createEmptyAgeCohorts,
  createSddCount,
  getDisplayAgeCohorts,
  hasUnspecifiedSex,
  sumAgeCohorts,
  sumSddCounts,
  type AgeCohortScope,
  type AgeSexCohortId,
  type BarangayAggregatedReportRow,
  type HouseholdReportRosterRow,
  type MemberReportRosterRow,
  type ReportFilterQuery,
  type ReportIndicatorId,
  type ReportPreviewResponse,
  type ReportPreviewSummary,
  type SexDisaggregatedCount,
  type UserRole,
} from '@cbms/shared';
import {
  injectSddChartsIntoXlsxBuffer,
  type SddChartLayout,
  type SddChartSeriesSpec,
  type SddExcelChartSpec,
} from './reports-excel-charts.js';

const FORMULA_INJECTION_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel cells starting with =, +, -, @, tab, CR)
 * while preserving numeric values as numbers for Excel aggregations.
 */
export function sanitizeSpreadsheetCell(
  value: string | number | null | undefined,
): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  const str = String(value);
  if (str.length > 0 && FORMULA_INJECTION_PREFIX_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

export interface ExportColumnDef {
  key: string;
  header: string;
  width: number;
}

/**
 * Computes the strict filter-scoped export column schema for any report mode.
 * RA 10173 Data Minimization:
 * - Only core identifying/demographic columns + actively filtered criteria columns are included.
 * - Zero unrelated sensitive attributes (PWD, Solo Parent, Poverty, 4Ps, Occupation, UUID, GPS)
 *   are exposed when not explicitly requested in `query.criteria`.
 */
export function getExportColumns(
  query: ReportFilterQuery,
  role: UserRole = 'ADMIN',
  options: { showUnspecified?: boolean } = {},
): ExportColumnDef[] {
  const includeMemberData = canAccessMemberData(role);
  const activeIndicators = query.criteria
    .map((id) => REPORT_INDICATOR_MAP.get(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  if (query.reportType === 'BARANGAY_SUMMARY') {
    const showUnspecified = Boolean(options.showUnspecified);
    const cols: ExportColumnDef[] = [
      { key: 'barangayGeoCode', header: 'PSGC Code', width: 15 },
      { key: 'barangayName', header: 'Barangay Name', width: 22 },
      { key: 'totalHouseholds', header: 'Total Households', width: 18 },
      { key: 'totalFamilies', header: 'Total Families', width: 16 },
      { key: 'multiFamilyHouseholds', header: 'Multi-Family HH', width: 17 },
      { key: 'totalPopulation', header: 'Population (Total)', width: 18 },
      { key: 'totalMales', header: 'Population (Male)', width: 17 },
      { key: 'totalFemales', header: 'Population (Female)', width: 18 },
      ...(showUnspecified
        ? [{ key: 'totalUnspecifiedSex', header: 'Population (Unspecified)', width: 21 }]
        : []),
      { key: 'sexRatio', header: 'Sex Ratio (M/100F)', width: 18 },
    ];

    if (activeIndicators.length > 0) {
      cols.push(
        { key: 'matchingHouseholds', header: 'Matching Filter Count (HH)', width: 24 },
        { key: 'matchingRate', header: 'Matching Rate (%)', width: 18 },
      );
    }

    for (const ind of activeIndicators) {
      if (ind.level === 'MEMBER') {
        const prefix = `ind_${ind.id}`;
        cols.push({ key: `${prefix}_total`, header: `${ind.shortLabel} - Total`, width: 24 });
        cols.push({ key: `${prefix}_male`, header: `${ind.shortLabel} - Male`, width: 18 });
        cols.push({ key: `${prefix}_female`, header: `${ind.shortLabel} - Female`, width: 19 });
        if (showUnspecified) {
          cols.push({
            key: `${prefix}_unspec`,
            header: `${ind.shortLabel} - Unspecified`,
            width: 21,
          });
        }
      } else {
        cols.push({
          key: `ind_${ind.id}`,
          header: `${ind.shortLabel} (HH)`,
          width: 24,
        });
      }
    }

    return cols;
  }

  if (query.reportType === 'HOUSEHOLD_ROSTER') {
    const visibleIndicators = includeMemberData
      ? activeIndicators
      : activeIndicators.filter((ind) => ind.level === 'HOUSEHOLD');

    const cols: ExportColumnDef[] = [
      { key: 'barangayGeoCode', header: 'PSGC Code', width: 14 },
      { key: 'barangayName', header: 'Barangay', width: 20 },
      { key: 'sitioPurok', header: 'Sitio / Purok', width: 22 },
      { key: 'houseNumber', header: 'House / Lot No.', width: 18 },
      { key: 'husn', header: 'HUSN', width: 14 },
      { key: 'hsn', header: 'HSN', width: 14 },
      ...(includeMemberData
        ? [{ key: 'headName', header: 'Household Head Name', width: 26 }]
        : []),
      { key: 'hhSize', header: 'HH Size', width: 12 },
      { key: 'males', header: 'Males', width: 10 },
      { key: 'females', header: 'Females', width: 10 },
      ...(query.waiverOnly
        ? [{ key: 'waiverConsented', header: 'Form 3 Waiver Consent', width: 22 }]
        : []),
    ];

    for (const ind of visibleIndicators) {
      cols.push({
        key: `crit_${ind.id}`,
        header: ind.shortLabel,
        width: Math.max(18, ind.shortLabel.length + 4),
      });
    }

    return cols;
  }

  // MEMBER_ROSTER — Standard LGU Roster Base + Active Filter Criteria ONLY
  const cols: ExportColumnDef[] = [
    { key: 'barangayName', header: 'Barangay', width: 20 },
    { key: 'sitioPurok', header: 'Sitio / Purok', width: 22 },
    { key: 'husn', header: 'HUSN', width: 14 },
    { key: 'hsn', header: 'HSN', width: 14 },
    { key: 'lineNumber', header: 'Line No.', width: 10 },
    { key: 'lastName', header: 'Last Name', width: 20 },
    { key: 'firstName', header: 'First Name', width: 20 },
    { key: 'middleName', header: 'Middle Name', width: 18 },
    { key: 'sex', header: 'Sex', width: 12 },
    { key: 'age', header: 'Age', width: 10 },
    { key: 'relationToHead', header: 'Relation to Head', width: 18 },
    ...(query.waiverOnly
      ? [{ key: 'waiverConsented', header: 'Form 3 Waiver Consent', width: 22 }]
      : []),
  ];

  for (const ind of activeIndicators) {
    cols.push({
      key: `crit_${ind.id}`,
      header: ind.shortLabel,
      width: Math.max(18, ind.shortLabel.length + 4),
    });
  }

  return cols;
}

export function mapBarangayRowToExportRecord(
  r: BarangayAggregatedReportRow,
  query: ReportFilterQuery,
  showUnspecified: boolean,
): Record<string, string | number> {
  const activeIndicators = query.criteria
    .map((id) => REPORT_INDICATOR_MAP.get(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  const popSdd =
    r.memberSdd?.population ??
    createSddCount(
      r.totalMales,
      r.totalFemales,
      r.totalUnspecifiedSex ?? Math.max(0, r.totalPopulation - r.totalMales - r.totalFemales),
    );
  const sexRatioVal = r.sexRatio ?? computeSexRatio(popSdd.male, popSdd.female);

  const rec: Record<string, string | number> = {
    barangayGeoCode: sanitizeSpreadsheetCell(r.barangayGeoCode),
    barangayName: sanitizeSpreadsheetCell(r.barangayName),
    totalHouseholds: r.totalHouseholds,
    totalFamilies: r.totalFamilies ?? 0,
    multiFamilyHouseholds: r.multiFamilyHouseholds ?? 0,
    totalPopulation: popSdd.total,
    totalMales: popSdd.male,
    totalFemales: popSdd.female,
    ...(showUnspecified ? { totalUnspecifiedSex: popSdd.unspecified } : {}),
    sexRatio: sexRatioVal !== null ? sexRatioVal : 'N/A',
  };

  if (activeIndicators.length > 0) {
    rec.matchingHouseholds = r.matchingHouseholds;
    rec.matchingRate = r.matchingRate;
  }

  for (const ind of activeIndicators) {
    if (ind.level === 'MEMBER') {
      const indSdd =
        r.memberSdd?.indicatorSdd[ind.id] ??
        createSddCount(0, 0, r.indicatorCounts[ind.id] ?? 0);
      rec[`ind_${ind.id}_total`] = indSdd.total;
      rec[`ind_${ind.id}_male`] = indSdd.male;
      rec[`ind_${ind.id}_female`] = indSdd.female;
      if (showUnspecified) {
        rec[`ind_${ind.id}_unspec`] = indSdd.unspecified;
      }
    } else {
      rec[`ind_${ind.id}`] = r.indicatorCounts[ind.id] ?? 0;
    }
  }

  return rec;
}

export function mapHouseholdRowToExportRecord(
  h: HouseholdReportRosterRow,
  query: ReportFilterQuery,
  role: UserRole = 'ADMIN',
): Record<string, string | number> {
  const includeMemberData = canAccessMemberData(role);
  const activeIndicators = query.criteria
    .map((id) => REPORT_INDICATOR_MAP.get(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
  const visibleIndicators = includeMemberData
    ? activeIndicators
    : activeIndicators.filter((ind) => ind.level === 'HOUSEHOLD');

  const rec: Record<string, string | number> = {
    barangayGeoCode: sanitizeSpreadsheetCell(h.barangayGeoCode),
    barangayName: sanitizeSpreadsheetCell(h.barangayName),
    sitioPurok: sanitizeSpreadsheetCell(h.sitioPurok),
    houseNumber: sanitizeSpreadsheetCell(h.houseNumber),
    husn: sanitizeSpreadsheetCell(h.husn),
    hsn: sanitizeSpreadsheetCell(h.hsn),
    ...(includeMemberData ? { headName: sanitizeSpreadsheetCell(h.headName) } : {}),
    hhSize: h.hhSize,
    males: h.males,
    females: h.females,
    ...(query.waiverOnly
      ? { waiverConsented: h.waiverConsented ? 'Signed (Yes)' : 'No' }
      : {}),
  };

  const matchedSet = new Set(h.matchedIndicators);
  for (const ind of visibleIndicators) {
    rec[`crit_${ind.id}`] = matchedSet.has(ind.id) ? 'Yes' : 'No';
  }

  return rec;
}

export function mapMemberRowToExportRecord(
  m: MemberReportRosterRow,
  query: ReportFilterQuery,
): Record<string, string | number> {
  const activeIndicators = query.criteria
    .map((id) => REPORT_INDICATOR_MAP.get(id))
    .filter((mMeta): mMeta is NonNullable<typeof mMeta> => Boolean(mMeta));

  const rec: Record<string, string | number> = {
    barangayName: sanitizeSpreadsheetCell(m.barangayName),
    sitioPurok: sanitizeSpreadsheetCell(m.sitioPurok),
    husn: sanitizeSpreadsheetCell(m.husn),
    hsn: sanitizeSpreadsheetCell(m.hsn),
    lineNumber: sanitizeSpreadsheetCell(m.lineNumber),
    lastName: sanitizeSpreadsheetCell(m.lastName),
    firstName: sanitizeSpreadsheetCell(m.firstName),
    middleName: sanitizeSpreadsheetCell(m.middleName),
    sex: sanitizeSpreadsheetCell(m.sex),
    age: m.age,
    relationToHead: sanitizeSpreadsheetCell(m.relationToHead),
    ...(query.waiverOnly
      ? { waiverConsented: m.waiverConsented ? 'Signed (Yes)' : 'No' }
      : {}),
  };

  const matchedSet = new Set(m.matchedIndicators);
  for (const ind of activeIndicators) {
    rec[`crit_${ind.id}`] = matchedSet.has(ind.id) ? 'Yes' : 'No';
  }

  return rec;
}

function detectShowUnspecified(
  data: Pick<ReportPreviewResponse, 'summary' | 'barangayRows'>,
  query: ReportFilterQuery,
): boolean {
  if (data.summary.sddTotals?.hasUnspecifiedSex) return true;
  if (query.reportType === 'BARANGAY_SUMMARY' && data.barangayRows) {
    return data.barangayRows.some((r) => {
      if ((r.totalUnspecifiedSex ?? 0) > 0) return true;
      if (!r.memberSdd) return false;
      const countsToCheck: Array<SexDisaggregatedCount | undefined> = [r.memberSdd.population];
      for (const cId of query.criteria) {
        if (REPORT_INDICATOR_MAP.get(cId)?.level === 'MEMBER') {
          countsToCheck.push(r.memberSdd.indicatorSdd[cId]);
        }
      }
      return hasUnspecifiedSex(countsToCheck);
    });
  }
  return false;
}

/**
 * Maps a report response + active criteria into strict filter-scoped flat exportable records
 * for both Excel (.xlsx) and CSV (.csv) exports.
 */
export function buildExportTabularRows(
  data: ReportPreviewResponse,
  query: ReportFilterQuery,
  role: UserRole = 'ADMIN',
): {
  columns: ExportColumnDef[];
  rows: Array<Record<string, string | number>>;
} {
  const showUnspecified = detectShowUnspecified(data, query);
  const columns = getExportColumns(query, role, { showUnspecified });

  if (query.reportType === 'BARANGAY_SUMMARY') {
    const rows = (data.barangayRows ?? []).map((r) =>
      mapBarangayRowToExportRecord(r, query, showUnspecified),
    );
    return { columns, rows };
  }

  if (query.reportType === 'HOUSEHOLD_ROSTER') {
    const rows = (data.householdRows ?? []).map((h) =>
      mapHouseholdRowToExportRecord(h, query, role),
    );
    return { columns, rows };
  }

  const rows = (data.memberRows ?? []).map((m) => mapMemberRowToExportRecord(m, query));
  return { columns, rows };
}

function getSheetTitle(reportType: ReportFilterQuery['reportType']): string {
  if (reportType === 'BARANGAY_SUMMARY') return 'Barangay Summary Report';
  if (reportType === 'HOUSEHOLD_ROSTER') return 'Household Beneficiary Roster';
  return 'Individual Member Roster';
}

function buildMetadataHeaderLines(
  query: ReportFilterQuery,
  role: UserRole,
  sheetTitle: string,
): string[] {
  const activeSexFilter = query.sexFilter ?? 'ALL';
  const criteriaLabels =
    query.criteria.length > 0
      ? query.criteria
          .map((id) => REPORT_INDICATOR_MAP.get(id)?.label ?? id)
          .join(query.matchMode === 'all' ? ' AND ' : ' OR ')
      : 'All Enumerated CBMS Records (Core Demographic Columns Only)';

  return [
    'REPUBLIC OF THE PHILIPPINES • PROVINCE OF DINAGAT ISLANDS • MUNICIPALITY OF SAN JOSE (PSGC 1608506)',
    `CBMS WEB-GIS SOCIO-ECONOMIC & SEX-DISAGGREGATED REPORT — ${sheetTitle.toUpperCase()} (${query.surveyYear})`,
    `Legal Compliance: RA 11315 (CBMS Act), RA 10173 (Data Privacy Act — Strict Filter Minimization) & RA 9710 (Magna Carta of Women — SDD) • Role: ${role} • Barangay Scope: ${query.barangayGeoCode} • Sex Filter: ${activeSexFilter}`,
    `Active CBMS Filter Criteria (${query.matchMode.toUpperCase()}): ${criteriaLabels}${query.waiverOnly ? ' • [Form 3 Waiver Consented Only]' : ''}`,
  ];
}

function buildBarangayTotalsFooter(
  columns: readonly ExportColumnDef[],
  rows: ReadonlyArray<Record<string, string | number>>,
): Record<string, string | number> {
  const sumCol = (key: string) =>
    rows.reduce((acc, r) => acc + (typeof r[key] === 'number' ? Number(r[key]) : 0), 0);

  const totalHh = sumCol('totalHouseholds');
  const totalMatch = sumCol('matchingHouseholds');
  const totalMales = sumCol('totalMales');
  const totalFemales = sumCol('totalFemales');
  const munSexRatio = computeSexRatio(totalMales, totalFemales);

  const footerObj: Record<string, string | number> = {};
  for (const col of columns) {
    if (col.key === 'barangayGeoCode') footerObj[col.key] = '1608506';
    else if (col.key === 'barangayName') footerObj[col.key] = 'MUNICIPAL TOTAL (SAN JOSE)';
    else if (col.key === 'matchingRate') {
      footerObj[col.key] = totalHh > 0 ? Number(((totalMatch / totalHh) * 100).toFixed(1)) : 0;
    } else if (col.key === 'sexRatio') {
      footerObj[col.key] = munSexRatio !== null ? munSexRatio : 'N/A';
    } else {
      footerObj[col.key] = sumCol(col.key);
    }
  }
  return footerObj;
}

const SDD_SHEET_NAME = 'SDD & Gender Parity Summary';
const COLOR_MALE_HEX = '0284C7';
const COLOR_FEMALE_HEX = 'DB2777';
const COLOR_UNSPEC_HEX = 'D97706';

/**
 * Writes the filter-scoped RA 9710 "SDD & Gender Parity Summary" 2nd worksheet and returns
 * exact cell-range metadata (`SddChartLayout`) for injecting native editable OOXML Excel charts
 * stacked cleanly below the SDD tables for easy printing.
 */
function populateSddSummarySheet(
  sddSheet: ExcelJS.Worksheet,
  summary: ReportPreviewSummary,
  query: ReportFilterQuery,
  role: UserRole,
  options: {
    barangayRows?: readonly BarangayAggregatedReportRow[];
    streaming?: boolean;
  } = {},
): SddChartLayout {
  const isStreaming = Boolean(options.streaming);
  const commitRow = (row: ExcelJS.Row) => {
    if (isStreaming) row.commit();
  };
  const addAndStyle = (
    values: Array<string | number>,
    style?: { bold?: boolean; italic?: boolean; size?: number; header?: boolean },
  ) => {
    const row = sddSheet.addRow(values);
    if (style?.header) {
      row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0F172A' },
      };
    } else if (style?.bold || style?.italic || style?.size) {
      row.font = {
        bold: style.bold,
        italic: style.italic,
        size: style.size,
      };
    }
    commitRow(row);
    return row;
  };

  // Landscape print layout fitting tables & stacked charts to 1 page wide
  sddSheet.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };

  const sddTotals = summary.sddTotals;
  const pop = sddTotals?.population ?? createSddCount(0, 0, 0);
  const showUnspec = Boolean(sddTotals?.hasUnspecifiedSex);
  const activeIndicators = query.criteria
    .map((id) => REPORT_INDICATOR_MAP.get(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  sddSheet.columns = [
    { width: 38 },
    { width: 16 },
    { width: 16 },
    ...(showUnspec ? [{ width: 16 }] : []),
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
    { width: 14 },
  ];

  addAndStyle(
    [
      'MUNICIPALITY OF SAN JOSE, DINAGAT ISLANDS (PSGC 1608506) — SEX-DISAGGREGATED DATA (SDD) & GENDER PARITY SUMMARY',
    ],
    { bold: true, size: 11 },
  );
  addAndStyle(
    [
      `Survey Year: ${query.surveyYear} • Report Mode: ${query.reportType} • Barangay Scope: ${query.barangayGeoCode} • Sex Filter: ${query.sexFilter ?? 'ALL'} • Legal Basis: RA 9710 & RA 10173`,
    ],
    { italic: true, size: 10 },
  );
  commitRow(sddSheet.addRow([]));

  const charts: SddExcelChartSpec[] = [];

  if (query.reportType === 'BARANGAY_SUMMARY' || query.reportType === 'MEMBER_ROSTER') {
    const activeMemberIndicators = activeIndicators.filter((ind) => ind.level === 'MEMBER');
    const activeHouseholdIndicators = activeIndicators.filter(
      (ind) => ind.level === 'HOUSEHOLD',
    );
    const resolvedScope: AgeCohortScope =
      sddTotals?.ageCohortScope ??
      (activeIndicators.length === 0
        ? 'ALL_POPULATION'
        : activeMemberIndicators.length > 0
          ? 'PER_MEMBER_INDICATOR'
          : 'MATCHING_HOUSEHOLDS');

    const writeAgeCohortBlock = (
      heading: string,
      totalLabel: string,
      cohorts: Record<AgeSexCohortId, SexDisaggregatedCount>,
      totalSdd: SexDisaggregatedCount,
      indicatorIdForFiltering?: ReportIndicatorId,
      chartTitle?: string,
      shouldEmitChart = true,
    ) => {
      addAndStyle([heading], { bold: true, size: 10 });
      const headerRowNum = addAndStyle(
        [
          'Age Cohort',
          'Male',
          'Female',
          ...(showUnspec ? ['Unspecified'] : []),
          'Total',
          '% Male',
          '% Female',
          'Sex Ratio (M/100F)',
          'GPI (F/M)',
        ],
        { header: true },
      ).number;

      const displayEntries = getDisplayAgeCohorts(cohorts, indicatorIdForFiltering);
      const categories: string[] = [];
      const males: number[] = [];
      const females: number[] = [];
      const unspecs: number[] = [];
      let startRow = 0;
      let endRow = 0;

      for (const entry of displayEntries) {
        const c = entry.sdd;
        const sr = computeSexRatio(c.male, c.female);
        const gpi = computeGenderParityIndex(c.male, c.female);
        const rowNum = addAndStyle([
          entry.meta.label,
          c.male,
          c.female,
          ...(showUnspec ? [c.unspecified] : []),
          c.total,
          computeSexSharePct(c.male, c.total),
          computeSexSharePct(c.female, c.total),
          sr !== null ? sr : 'N/A',
          gpi !== null ? gpi : 'N/A',
        ]).number;
        if (startRow === 0) startRow = rowNum;
        endRow = rowNum;
        categories.push(entry.meta.label);
        males.push(c.male);
        females.push(c.female);
        unspecs.push(c.unspecified);
      }

      const totSr = computeSexRatio(totalSdd.male, totalSdd.female);
      const totGpi = computeGenderParityIndex(totalSdd.male, totalSdd.female);
      addAndStyle(
        [
          totalLabel,
          totalSdd.male,
          totalSdd.female,
          ...(showUnspec ? [totalSdd.unspecified] : []),
          totalSdd.total,
          computeSexSharePct(totalSdd.male, totalSdd.total),
          computeSexSharePct(totalSdd.female, totalSdd.total),
          totSr !== null ? totSr : 'N/A',
          totGpi !== null ? totGpi : 'N/A',
        ],
        { bold: true },
      );

      if (shouldEmitChart && chartTitle && startRow > 0 && endRow >= startRow) {
        const series: SddChartSeriesSpec[] = [
          {
            name: 'Male',
            headerCell: `$B$${headerRowNum}`,
            valueRange: `$B$${startRow}:$B$${endRow}`,
            values: males,
            colorHex: COLOR_MALE_HEX,
          },
          {
            name: 'Female',
            headerCell: `$C$${headerRowNum}`,
            valueRange: `$C$${startRow}:$C$${endRow}`,
            values: females,
            colorHex: COLOR_FEMALE_HEX,
          },
        ];
        if (showUnspec) {
          series.push({
            name: 'Unspecified',
            headerCell: `$D$${headerRowNum}`,
            valueRange: `$D$${startRow}:$D$${endRow}`,
            values: unspecs,
            colorHex: COLOR_UNSPEC_HEX,
          });
        }
        charts.push({
          kind: 'bar',
          title: chartTitle,
          barDir: 'col',
          categoryRange: `$A$${startRow}:$A$${endRow}`,
          categories,
          series,
        });
      }
    };

    if (resolvedScope === 'PER_MEMBER_INDICATOR' && activeMemberIndicators.length > 0) {
      // Per-indicator Age-Sex Cohort tables (zero-count brackets omitted for age-bounded indicators)
      activeMemberIndicators.forEach((ind, idx) => {
        if (idx > 0) commitRow(sddSheet.addRow([]));
        const indCohorts: Record<AgeSexCohortId, SexDisaggregatedCount> =
          sddTotals?.indicatorAgeCohorts?.[ind.id] ??
          (options.barangayRows?.some((b) => Boolean(b.memberSdd?.indicatorAgeCohorts?.[ind.id]))
            ? sumAgeCohorts(
                options.barangayRows.map((b) => b.memberSdd?.indicatorAgeCohorts?.[ind.id]),
              )
            : activeMemberIndicators.length === 1
              ? (sddTotals?.ageCohorts ?? createEmptyAgeCohorts())
              : createEmptyAgeCohorts());

        const indTotalSdd =
          sddTotals?.indicatorSdd?.[ind.id] ??
          sumSddCounts(Object.values(indCohorts));
        const displayCount = getDisplayAgeCohorts(indCohorts, ind.id).length;
        const secPrefix =
          activeMemberIndicators.length > 1 ? `SECTION A${idx + 1}` : 'SECTION A';

        writeAgeCohortBlock(
          `${secPrefix}: AGE-SEX COHORT — ${ind.label.toUpperCase()}`,
          `TOTAL ${ind.shortLabel.toUpperCase()}`,
          indCohorts,
          indTotalSdd,
          ind.id,
          `${ind.shortLabel} — Age-Sex Distribution (${query.surveyYear})`,
          displayCount >= 2 || activeMemberIndicators.length === 1,
        );
      });
    } else if (resolvedScope === 'MATCHING_HOUSEHOLDS') {
      // Option A: Age-Sex structure of residents living inside matching households
      const matchCohorts = sddTotals?.ageCohorts ?? createEmptyAgeCohorts();
      const matchResidentsSdd =
        sddTotals?.matchingHouseholdResidents ??
        sumSddCounts(AGE_SEX_COHORTS.map((c) => matchCohorts[c.id]));

      writeAgeCohortBlock(
        'SECTION A: MATCHING HOUSEHOLDS — RESIDENT AGE-SEX STRUCTURE (SECTION A)',
        'TOTAL RESIDENTS IN MATCHING HOUSEHOLDS',
        matchCohorts,
        matchResidentsSdd,
        undefined,
        `Matching Households — Resident Age-Sex Distribution (${query.surveyYear})`,
        true,
      );
    } else {
      // Baseline (0 criteria): Full enumerated Population Age-Sex Structure
      const ageCohorts = sddTotals?.ageCohorts ?? createEmptyAgeCohorts();
      const sectionATitle =
        query.reportType === 'BARANGAY_SUMMARY'
          ? 'SECTION A: AGE-SEX POPULATION STRUCTURE (SECTION A)'
          : 'SECTION A: MATCHING MEMBERS — AGE-SEX STRUCTURE (SECTION A)';
      writeAgeCohortBlock(
        sectionATitle,
        query.reportType === 'BARANGAY_SUMMARY'
          ? 'TOTAL POPULATION'
          : 'TOTAL MATCHING MEMBERS',
        ageCohorts,
        pop,
        undefined,
        query.reportType === 'BARANGAY_SUMMARY'
          ? `Age-Sex Population Distribution (${query.surveyYear})`
          : `Matching Members — Age-Sex Distribution (${query.surveyYear})`,
        true,
      );
    }

    // Section B: STRICTLY scoped to active filter criteria only!
    const sectionBMemberIndicators =
      query.reportType === 'BARANGAY_SUMMARY'
        ? activeMemberIndicators
        : activeIndicators;

    if (sectionBMemberIndicators.length > 0) {
      commitRow(sddSheet.addRow([]));
      addAndStyle(
        ['SECTION B: ACTIVE FILTER CRITERIA — SEX-DISAGGREGATED BREAKDOWN & GENDER PARITY INDEX'],
        { bold: true, size: 10 },
      );
      const secBHeaderRow = addAndStyle(
        [
          'Active Filter Indicator',
          'Male',
          'Female',
          ...(showUnspec ? ['Unspecified'] : []),
          'Total',
          '% Female',
          'Sex Ratio (M/100F)',
          'GPI (F/M)',
        ],
        { header: true },
      ).number;

      const secBCategories: string[] = [];
      const secBMales: number[] = [];
      const secBFemales: number[] = [];
      const secBUnspec: number[] = [];
      let secBStartRow = 0;
      let secBEndRow = 0;

      for (const ind of sectionBMemberIndicators) {
        let indSdd: SexDisaggregatedCount | undefined = sddTotals?.indicatorSdd?.[ind.id];
        if (!indSdd && options.barangayRows) {
          indSdd = sumSddCounts(
            options.barangayRows.map((b) => b.memberSdd?.indicatorSdd[ind.id]),
          );
        }
        const safeSdd = indSdd ?? createSddCount(0, 0, 0);
        const sr = computeSexRatio(safeSdd.male, safeSdd.female);
        const gpi = computeGenderParityIndex(safeSdd.male, safeSdd.female);
        const rowNum = addAndStyle([
          ind.label,
          safeSdd.male,
          safeSdd.female,
          ...(showUnspec ? [safeSdd.unspecified] : []),
          safeSdd.total,
          computeSexSharePct(safeSdd.female, safeSdd.total),
          sr !== null ? sr : 'N/A',
          gpi !== null ? gpi : 'N/A',
        ]).number;
        if (secBStartRow === 0) secBStartRow = rowNum;
        secBEndRow = rowNum;
        secBCategories.push(ind.label);
        secBMales.push(safeSdd.male);
        secBFemales.push(safeSdd.female);
        secBUnspec.push(safeSdd.unspecified);
      }

      if (secBStartRow > 0 && secBEndRow >= secBStartRow) {
        const critSeries: SddChartSeriesSpec[] = [
          {
            name: 'Male',
            headerCell: `$B$${secBHeaderRow}`,
            valueRange: `$B$${secBStartRow}:$B$${secBEndRow}`,
            values: secBMales,
            colorHex: COLOR_MALE_HEX,
          },
          {
            name: 'Female',
            headerCell: `$C$${secBHeaderRow}`,
            valueRange: `$C$${secBStartRow}:$C$${secBEndRow}`,
            values: secBFemales,
            colorHex: COLOR_FEMALE_HEX,
          },
        ];
        if (showUnspec) {
          critSeries.push({
            name: 'Unspecified',
            headerCell: `$D$${secBHeaderRow}`,
            valueRange: `$D$${secBStartRow}:$D$${secBEndRow}`,
            values: secBUnspec,
            colorHex: COLOR_UNSPEC_HEX,
          });
        }
        charts.push({
          kind: 'bar',
          title: `Active Filter Criteria — Sex-Disaggregated Comparison (${query.surveyYear})`,
          barDir: 'bar',
          categoryRange: `$A$${secBStartRow}:$A$${secBEndRow}`,
          categories: secBCategories,
          series: critSeries,
        });
      }
    } else if (
      query.reportType === 'BARANGAY_SUMMARY' &&
      activeHouseholdIndicators.length > 0
    ) {
      // HOUSEHOLD-only criteria on BARANGAY_SUMMARY: Section B shows matching HH counts + native bar chart
      commitRow(sddSheet.addRow([]));
      addAndStyle(['SECTION B: ACTIVE FILTER CRITERIA — MATCHING HOUSEHOLD COUNTS'], {
        bold: true,
        size: 10,
      });
      const hhSecBHeaderRow = addAndStyle(
        ['Active Filter Indicator', 'Matching Households', '% of Reference Households'],
        { header: true },
      ).number;

      const totalRefHh =
        options.barangayRows?.reduce((sum, b) => sum + b.totalHouseholds, 0) ??
        summary.totalHouseholdsCovered;
      const hhCritCategories: string[] = [];
      const hhCritCounts: number[] = [];
      let hhSecBStartRow = 0;
      let hhSecBEndRow = 0;

      for (const ind of activeHouseholdIndicators) {
        const count =
          summary.criteriaMatchCounts?.[ind.id] ??
          options.barangayRows?.reduce((s, b) => s + (b.indicatorCounts[ind.id] ?? 0), 0) ??
          0;
        const pct = totalRefHh > 0 ? Number(((count / totalRefHh) * 100).toFixed(1)) : 0;
        const rowNum = addAndStyle([ind.label, count, pct]).number;
        if (hhSecBStartRow === 0) hhSecBStartRow = rowNum;
        hhSecBEndRow = rowNum;
        hhCritCategories.push(ind.label);
        hhCritCounts.push(count);
      }

      if (hhSecBStartRow > 0 && hhSecBEndRow >= hhSecBStartRow) {
        charts.push({
          kind: 'bar',
          title: `Active Filter Criteria — Matching Households (${query.surveyYear})`,
          barDir: 'bar',
          categoryRange: `$A$${hhSecBStartRow}:$A$${hhSecBEndRow}`,
          categories: hhCritCategories,
          series: [
            {
              name: 'Matching Households',
              headerCell: `$B$${hhSecBHeaderRow}`,
              valueRange: `$B$${hhSecBStartRow}:$B$${hhSecBEndRow}`,
              values: hhCritCounts,
              colorHex: COLOR_MALE_HEX,
            },
          ],
        });
      }
    }

    return {
      sheetName: SDD_SHEET_NAME,
      sheetIndex: 2,
      anchorStartRowZeroBased: sddSheet.rowCount + 1,
      charts,
    };
  }

  // HOUSEHOLD_ROSTER Sheet 2: Household Resident Sex Distribution + Active Filter Household Counts
  const includeMemberData = canAccessMemberData(role);
  const visibleIndicators = includeMemberData
    ? activeIndicators
    : activeIndicators.filter((ind) => ind.level === 'HOUSEHOLD');

  addAndStyle(['SECTION A: MATCHING HOUSEHOLDS — RESIDENT SEX BREAKDOWN'], {
    bold: true,
    size: 10,
  });
  const hhSecAHeaderRow = addAndStyle(
    [
      'Scope',
      'Matching Households',
      'Male Residents',
      'Female Residents',
      ...(showUnspec ? ['Unspecified'] : []),
      'Total Residents',
      '% Male',
      '% Female',
      'Sex Ratio (M/100F)',
    ],
    { header: true },
  ).number;
  const hhSr = computeSexRatio(pop.male, pop.female);
  const hhSecAValRow = addAndStyle(
    [
      'Filtered Household Roster',
      summary.totalMatchingRows,
      pop.male,
      pop.female,
      ...(showUnspec ? [pop.unspecified] : []),
      pop.total,
      computeSexSharePct(pop.male, pop.total),
      computeSexSharePct(pop.female, pop.total),
      hhSr !== null ? hhSr : 'N/A',
    ],
    { bold: true },
  ).number;

  const lastSexCol = showUnspec ? 'E' : 'D';
  charts.push({
    kind: 'pie',
    title: `Matching Households — Resident Sex Distribution (${query.surveyYear})`,
    categoryRange: `$C$${hhSecAHeaderRow}:$${lastSexCol}$${hhSecAHeaderRow}`,
    categories: showUnspec
      ? ['Male Residents', 'Female Residents', 'Unspecified']
      : ['Male Residents', 'Female Residents'],
    seriesTitle: 'Residents by Sex',
    valueRange: `$C$${hhSecAValRow}:$${lastSexCol}$${hhSecAValRow}`,
    values: showUnspec ? [pop.male, pop.female, pop.unspecified] : [pop.male, pop.female],
    sliceColorsHex: showUnspec
      ? [COLOR_MALE_HEX, COLOR_FEMALE_HEX, COLOR_UNSPEC_HEX]
      : [COLOR_MALE_HEX, COLOR_FEMALE_HEX],
  });

  if (visibleIndicators.length > 0) {
    commitRow(sddSheet.addRow([]));
    addAndStyle(['SECTION B: ACTIVE FILTER CRITERIA — MATCHING HOUSEHOLD COUNTS'], {
      bold: true,
      size: 10,
    });
    const hhSecBHeaderRow = addAndStyle(
      ['Active Filter Indicator', 'Matching Households', '% of Filtered Households'],
      { header: true },
    ).number;

    const hhCritCategories: string[] = [];
    const hhCritCounts: number[] = [];
    let hhSecBStartRow = 0;
    let hhSecBEndRow = 0;

    for (const ind of visibleIndicators) {
      const count = summary.criteriaMatchCounts?.[ind.id] ?? 0;
      const pct =
        summary.totalMatchingRows > 0
          ? Number(((count / summary.totalMatchingRows) * 100).toFixed(1))
          : 0;
      const rowNum = addAndStyle([ind.label, count, pct]).number;
      if (hhSecBStartRow === 0) hhSecBStartRow = rowNum;
      hhSecBEndRow = rowNum;
      hhCritCategories.push(ind.label);
      hhCritCounts.push(count);
    }

    if (hhSecBStartRow > 0 && hhSecBEndRow >= hhSecBStartRow) {
      charts.push({
        kind: 'bar',
        title: `Active Filter Criteria — Matching Households (${query.surveyYear})`,
        barDir: 'bar',
        categoryRange: `$A$${hhSecBStartRow}:$A$${hhSecBEndRow}`,
        categories: hhCritCategories,
        series: [
          {
            name: 'Matching Households',
            headerCell: `$B$${hhSecBHeaderRow}`,
            valueRange: `$B$${hhSecBStartRow}:$B$${hhSecBEndRow}`,
            values: hhCritCounts,
            colorHex: COLOR_MALE_HEX,
          },
        ],
      });
    }
  }

  return {
    sheetName: SDD_SHEET_NAME,
    sheetIndex: 2,
    anchorStartRowZeroBased: sddSheet.rowCount + 1,
    charts,
  };
}

/**
 * Generates an official formatted LGU Excel (.xlsx) Buffer using ExcelJS.
 * Includes strict filter-scoped columns on Sheet 1 and a filter-scoped RA 9710
 * "SDD & Gender Parity Summary" 2nd worksheet across all 3 report modes.
 */
export async function generateExcelReportBuffer(
  data: ReportPreviewResponse,
  query: ReportFilterQuery,
  role: UserRole,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CBMS Web-GIS Decision Support Platform — LGU San Jose, Dinagat Islands';
  workbook.created = new Date();

  const sheetTitle = getSheetTitle(query.reportType);
  const sheet = workbook.addWorksheet(sheetTitle);
  const { columns, rows } = buildExportTabularRows(data, query, role);
  const metaLines = buildMetadataHeaderLines(query, role, sheetTitle);

  for (const line of metaLines) {
    sheet.addRow([line]);
  }
  sheet.addRow([]);

  sheet.getRow(1).font = { bold: true, size: 11 };
  sheet.getRow(2).font = { bold: true, size: 12 };
  sheet.getRow(3).font = { italic: true, size: 10 };
  sheet.getRow(4).font = { bold: true, size: 10 };

  const headerRow = sheet.addRow(columns.map((c) => c.header));
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };

  columns.forEach((col, idx) => {
    sheet.getColumn(idx + 1).width = col.width;
  });

  for (const rowObj of rows) {
    sheet.addRow(columns.map((c) => rowObj[c.key] ?? ''));
  }

  if (query.reportType === 'BARANGAY_SUMMARY' && (data.barangayRows?.length ?? 0) > 0) {
    const footerObj = buildBarangayTotalsFooter(columns, rows);
    const totalRow = sheet.addRow(columns.map((c) => footerObj[c.key] ?? ''));
    totalRow.font = { bold: true };
  }

  // Dedicated Worksheet 2: Filter-Scoped SDD & Gender Parity Summary + Native Stacked Excel Charts
  const sddSheet = workbook.addWorksheet(SDD_SHEET_NAME);
  const chartLayout = populateSddSummarySheet(sddSheet, data.summary, query, role, {
    barangayRows: data.barangayRows,
    streaming: false,
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return injectSddChartsIntoXlsxBuffer(Buffer.from(arrayBuffer), chartLayout);
}

/**
 * Generates a UTF-8 BOM CSV string using fast-csv with formula-injection protection
 * and strict filter-scoped columns.
 */
export async function generateCsvReportString(
  data: ReportPreviewResponse,
  query: ReportFilterQuery,
  role: UserRole = 'ADMIN',
): Promise<string> {
  const { columns, rows } = buildExportTabularRows(data, query, role);
  const formattedRows = rows.map((rowObj) => {
    const out: Record<string, string | number> = {};
    for (const col of columns) {
      out[col.header] = rowObj[col.key] ?? '';
    }
    return out;
  });

  const csvBody = await writeToString(formattedRows, {
    headers: columns.map((c) => c.header),
    writeHeaders: true,
  });

  return `\uFEFF${csvBody}`;
}

export interface StreamExportInput {
  summary: ReportPreviewSummary;
  query: ReportFilterQuery;
  role: UserRole;
  barangayRows?: readonly BarangayAggregatedReportRow[];
  rowChunks: AsyncIterable<Array<Record<string, string | number>>>;
}

/**
 * Streams a UTF-8 BOM CSV directly to an HTTP Response / Writable stream with bounded O(1) memory.
 */
export async function streamCsvReportToStream(
  input: StreamExportInput,
  writable: Writable,
): Promise<void> {
  const showUnspecified = detectShowUnspecified(
    { summary: input.summary, barangayRows: input.barangayRows as BarangayAggregatedReportRow[] | undefined },
    input.query,
  );
  const columns = getExportColumns(input.query, input.role, { showUnspecified });

  // Write UTF-8 BOM first so Microsoft Excel opens Philippine characters cleanly
  writable.write('\uFEFF');

  const csvStream = csvFormat({
    headers: columns.map((c) => c.header),
    writeHeaders: true,
  });

  const done = new Promise<void>((resolve, reject) => {
    writable.on('finish', resolve);
    writable.on('error', reject);
    csvStream.on('error', reject);
  });

  csvStream.pipe(writable);

  for await (const chunk of input.rowChunks) {
    for (const rowObj of chunk) {
      const out: Record<string, string | number> = {};
      for (const col of columns) {
        out[col.header] = rowObj[col.key] ?? '';
      }
      if (!csvStream.write(out)) {
        await new Promise<void>((resolve) => csvStream.once('drain', resolve));
      }
    }
  }

  csvStream.end();
  await done;
}

/**
 * Streams a 2-sheet formatted Excel (.xlsx) workbook directly to an HTTP Response / Writable stream
 * using `ExcelJS.Workbook` + `workbook.xlsx.write(writable)`.
 * Note: Uses `Workbook.xlsx.write()` rather than `exceljs@3.4.0`'s `WorkbookWriter`, which has upstream
 * bugs (leading `/` in ZIP entry names like `/xl/workbook.xml` that Microsoft Excel rejects as corrupt,
 * and a Node 20+ StreamBuf/archiver deadlock).
 */
export async function streamExcelReportToStream(
  input: StreamExportInput,
  writable: Writable,
): Promise<void> {
  const showUnspecified = detectShowUnspecified(
    {
      summary: input.summary,
      barangayRows: input.barangayRows as BarangayAggregatedReportRow[] | undefined,
    },
    input.query,
  );
  const columns = getExportColumns(input.query, input.role, { showUnspecified });
  const sheetTitle = getSheetTitle(input.query.reportType);
  const metaLines = buildMetadataHeaderLines(input.query, input.role, sheetTitle);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CBMS Web-GIS Decision Support Platform — LGU San Jose, Dinagat Islands';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetTitle);
  for (const line of metaLines) {
    sheet.addRow([line]);
  }
  sheet.addRow([]);

  sheet.getRow(1).font = { bold: true, size: 11 };
  sheet.getRow(2).font = { bold: true, size: 12 };
  sheet.getRow(3).font = { italic: true, size: 10 };
  sheet.getRow(4).font = { bold: true, size: 10 };

  const headerRow = sheet.addRow(columns.map((c) => c.header));
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };

  columns.forEach((col, idx) => {
    sheet.getColumn(idx + 1).width = col.width;
  });

  const brgyCollectedForTotals: Array<Record<string, string | number>> = [];

  for await (const chunk of input.rowChunks) {
    for (const rowObj of chunk) {
      if (input.query.reportType === 'BARANGAY_SUMMARY') {
        brgyCollectedForTotals.push(rowObj);
      }
      sheet.addRow(columns.map((c) => rowObj[c.key] ?? ''));
    }
  }

  if (input.query.reportType === 'BARANGAY_SUMMARY' && brgyCollectedForTotals.length > 0) {
    const footerObj = buildBarangayTotalsFooter(columns, brgyCollectedForTotals);
    const totalRow = sheet.addRow(columns.map((c) => footerObj[c.key] ?? ''));
    totalRow.font = { bold: true };
  }

  const sddSheet = workbook.addWorksheet(SDD_SHEET_NAME);
  const chartLayout = populateSddSummarySheet(sddSheet, input.summary, input.query, input.role, {
    barangayRows: input.barangayRows,
    streaming: false,
  });

  // Finalize into a complete OOXML ZIP buffer and inject native editable charts stacked below SDD tables
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  const xlsxBuffer = await injectSddChartsIntoXlsxBuffer(Buffer.from(arrayBuffer), chartLayout);

  await new Promise<void>((resolve, reject) => {
    writable.once('finish', resolve);
    writable.once('error', reject);
    writable.end(xlsxBuffer);
  });
}
