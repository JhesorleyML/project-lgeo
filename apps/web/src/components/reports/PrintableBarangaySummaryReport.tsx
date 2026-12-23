import React from 'react';
import {
  REPORT_INDICATOR_MAP,
  computeGenderParityIndex,
  computeSexRatio,
  computeSexSharePct,
  createSddCount,
  type ReportIndicatorId,
  type SexDisaggregatedCount,
} from '@cbms/shared';
import type {
  PrintAgeCohortRow,
  PrintBarangayReportModel,
} from '../../utils/printReportModel';
import { LguReportFooter, LguReportHeader } from './LguReportChrome';
import { PrintSummaryChartCard } from './PrintSummaryCharts';

export interface PrintableBarangaySummaryReportProps {
  model: PrintBarangayReportModel;
  generatedAtLabel?: string;
}

const CELL_BORDER = '1px solid #CBD5E1';
const HEADER_BG = '#0F172A';
const SUBHEADER_BG = '#F1F5F9';
const FOOTER_BG = '#F8FAFC';

function renderSddCells(
  keyPrefix: string,
  sdd: SexDisaggregatedCount,
  showUnspec: boolean,
  emphasizeTotal = false,
) {
  return (
    <React.Fragment key={keyPrefix}>
      <td
        style={{
          border: CELL_BORDER,
          padding: '3px 4px',
          textAlign: 'right',
          fontWeight: emphasizeTotal ? 700 : 600,
          color: '#0F172A',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {sdd.total.toLocaleString()}
      </td>
      <td
        style={{
          border: CELL_BORDER,
          padding: '3px 4px',
          textAlign: 'right',
          color: '#0369A1',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {sdd.male.toLocaleString()}
      </td>
      <td
        style={{
          border: CELL_BORDER,
          padding: '3px 4px',
          textAlign: 'right',
          color: '#BE185D',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {sdd.female.toLocaleString()}
      </td>
      {showUnspec && (
        <td
          style={{
            border: CELL_BORDER,
            padding: '3px 4px',
            textAlign: 'right',
            color: '#B45309',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {sdd.unspecified.toLocaleString()}
        </td>
      )}
    </React.Fragment>
  );
}

/**
 * Official A4 Portrait Printable Aggregated Barangay Summary Report.
 * Uses a repeating `<table className="cbms-print-shell">` so the Municipality of San Jose
 * MPDC Header (`thead`) and "LIG-ON NGA SAN JOSE" Footer (`tfoot`) appear on every PDF page.
 */
export const PrintableBarangaySummaryReport: React.FC<
  PrintableBarangaySummaryReportProps
> = ({ model, generatedAtLabel }) => {
  const {
    surveyYear,
    barangayScopeLabel,
    sourceReportType,
    activeRole,
    sexFilter,
    matchMode,
    waiverOnly,
    omittedRosterSearch,
    selectedCriteria,
    activeMemberCriteria,
    activeHouseholdCriteria,
    sddApplicable,
    referenceTotals,
    barangayRows,
    ageCohortScope,
    matchingHouseholdResidents,
    ageCohortRows,
    indicatorAgeCohortGroups,
    sddParityRows,
    charts,
    signatories,
  } = model;

  const showUnspec = referenceTotals.showUnspecified;
  const sddColsPerMetric = showUnspec ? 4 : 3;

  // Estimate column count so A4 Portrait tables never clip horizontally:
  // Base columns = Barangay (1) + Total HH (1) + Families (1) + Pop SDD (sddColsPerMetric + 1 ratio) + Matching HH (0 or 1)
  const baseColCount =
    3 + (sddColsPerMetric + 1) + (selectedCriteria.length > 0 ? 1 : 0);
  const criteriaColCount =
    activeMemberCriteria.length * sddColsPerMetric +
    activeHouseholdCriteria.length;
  const shouldSplitCriteriaTable =
    selectedCriteria.length > 0 && baseColCount + criteriaColCount > 12;

  const activeCriteriaLabels = selectedCriteria.map(
    (id) => REPORT_INDICATOR_MAP.get(id)?.label ?? id,
  );

  const pop = referenceTotals.population;
  const popMalePct = computeSexSharePct(pop.male, pop.total);
  const popFemalePct = computeSexSharePct(pop.female, pop.total);
  const popGpi = computeGenderParityIndex(pop.male, pop.female);

  const timestampText =
    generatedAtLabel ??
    new Date().toLocaleString('en-PH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  const sumCriteriaSdd = (cId: ReportIndicatorId): SexDisaggregatedCount => {
    let m = 0;
    let f = 0;
    let u = 0;
    for (const r of barangayRows) {
      const s = r.memberCriteriaSdd[cId];
      if (!s) continue;
      m += s.male;
      f += s.female;
      u += s.unspecified;
    }
    return createSddCount(m, f, u);
  };

  const sumCriteriaHh = (cId: ReportIndicatorId): number =>
    barangayRows.reduce((s, r) => s + (r.householdCriteriaCounts[cId] ?? 0), 0);

  return (
    <div
      className="hidden print:block cbms-print-report"
      data-testid="printable-barangay-summary-report"
      style={{
        backgroundColor: '#FFFFFF',
        color: '#0F172A',
        fontFamily: '"Calibri", "Segoe UI", Arial, sans-serif',
        fontSize: '8.5pt',
        lineHeight: 1.35,
      }}
    >
      {/* Semantic Print Shell: Repeating MPDC Header (thead) + Bottom Reservation Spacer (tfoot) */}
      <table
        className="cbms-print-shell"
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          border: 'none',
        }}
      >
        <thead className="cbms-print-shell-head">
          <tr>
            <td style={{ border: 'none', padding: 0 }}>
              <LguReportHeader />
            </td>
          </tr>
        </thead>

        <tfoot className="cbms-print-shell-foot">
          <tr>
            <td style={{ border: 'none', padding: 0 }}>
              <div className="cbms-print-footer-spacer" aria-hidden="true" />
            </td>
          </tr>
        </tfoot>

        <tbody>
          <tr>
            <td style={{ border: 'none', padding: '2px 0 8px 0' }}>
              {/* Report Title & Filter Scope Metadata */}
              <section
                className="cbms-print-avoid-break"
                style={{ marginBottom: '10px' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-end',
                    gap: '12px',
                    borderBottom: '1px solid #CBD5E1',
                    paddingBottom: '6px',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: '7.5pt',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        color: '#0369A1',
                      }}
                    >
                      CBMS Web-GIS Decision Support &amp; Socio-Economic Analytics
                    </div>
                    <h1
                      style={{
                        margin: '2px 0 0 0',
                        fontSize: '12pt',
                        fontWeight: 800,
                        color: '#0F172A',
                      }}
                    >
                      Aggregated Barangay Summary Report ({surveyYear} CBMS)
                    </h1>
                  </div>
                  <div
                    style={{
                      textAlign: 'right',
                      fontSize: '7.2pt',
                      color: '#475569',
                      lineHeight: 1.35,
                    }}
                  >
                    <div>
                      <strong>Generated:</strong> {timestampText}
                    </div>
                    <div>
                      <strong>PSGC:</strong> 1608506 · <strong>Role:</strong>{' '}
                      {activeRole}
                    </div>
                  </div>
                </div>

                {/* Filter Scope Metadata Strip */}
                <div
                  style={{
                    marginTop: '6px',
                    padding: '6px 8px',
                    backgroundColor: '#F8FAFC',
                    border: '1px solid #CBD5E1',
                    borderRadius: '4px',
                    fontSize: '7.5pt',
                    color: '#334155',
                  }}
                >
                  <div>
                    <strong>Scope:</strong> {barangayScopeLabel} ·{' '}
                    <strong>Survey Year:</strong> {surveyYear} ·{' '}
                    <strong>Sex Filter:</strong> {sexFilter} ·{' '}
                    <strong>Match Logic:</strong> {matchMode.toUpperCase()}
                    {waiverOnly ? ' · Form 3 Waiver Consented Only' : ''}
                  </div>
                  <div style={{ marginTop: '2px' }}>
                    <strong>Active CBMS Criteria:</strong>{' '}
                    {activeCriteriaLabels.length > 0
                      ? activeCriteriaLabels.join(
                          matchMode === 'all' ? ' AND ' : ' OR ',
                        )
                      : 'All Enumerated Households & Population (Default Demographic Reference)'}
                  </div>
                  <div
                    style={{
                      marginTop: '2px',
                      fontSize: '7pt',
                      color: '#64748B',
                    }}
                  >
                    <strong>Compliance:</strong> RA 11315 (CBMS Act) · RA 10173
                    (Zero-PII Aggregated Summary) · RA 9710 (Sex-Disaggregated
                    Data)
                    {sourceReportType !== 'BARANGAY_SUMMARY'
                      ? ` · Printed as Aggregated Barangay Summary from ${sourceReportType.replace('_', ' ')} view.`
                      : ''}
                    {omittedRosterSearch
                      ? ` · Roster keyword "${omittedRosterSearch}" applies to individual rosters only and was omitted from barangay-level aggregation.`
                      : ''}
                  </div>
                </div>
              </section>

              {/* Default Reference KPI Summary Strip (Total Households & Population ALWAYS Included) */}
              <section
                className="cbms-print-avoid-break"
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    selectedCriteria.length > 0
                      ? 'repeat(4, minmax(0, 1fr))'
                      : 'repeat(3, minmax(0, 1fr))',
                  gap: '8px',
                  marginBottom: '12px',
                }}
              >
                {/* Reference Card 1: Total Households */}
                <div
                  style={{
                    border: '1px solid #CBD5E1',
                    borderTop: '3px solid #0F172A',
                    borderRadius: '4px',
                    padding: '6px 8px',
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  <div
                    style={{
                      fontSize: '7pt',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      color: '#475569',
                    }}
                  >
                    Total Households (Ref)
                  </div>
                  <div
                    style={{
                      fontSize: '13pt',
                      fontWeight: 800,
                      color: '#0F172A',
                      marginTop: '2px',
                    }}
                  >
                    {referenceTotals.totalHouseholds.toLocaleString()}
                  </div>
                  <div style={{ fontSize: '7pt', color: '#475569' }}>
                    Families: {referenceTotals.totalFamilies.toLocaleString()}
                  </div>
                </div>

                {/* Reference Card 2: Total Population (SDD) */}
                <div
                  style={{
                    border: '1px solid #CBD5E1',
                    borderTop: '3px solid #0284C7',
                    borderRadius: '4px',
                    padding: '6px 8px',
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  <div
                    style={{
                      fontSize: '7pt',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      color: '#475569',
                    }}
                  >
                    Total Population (Ref SDD)
                  </div>
                  <div
                    style={{
                      fontSize: '13pt',
                      fontWeight: 800,
                      color: '#0F172A',
                      marginTop: '2px',
                    }}
                  >
                    {pop.total.toLocaleString()}
                  </div>
                  <div style={{ fontSize: '7pt', color: '#334155' }}>
                    <span style={{ color: '#0369A1', fontWeight: 700 }}>
                      {pop.male.toLocaleString()}M ({popMalePct}%)
                    </span>{' '}
                    /{' '}
                    <span style={{ color: '#BE185D', fontWeight: 700 }}>
                      {pop.female.toLocaleString()}F ({popFemalePct}%)
                    </span>
                    {showUnspec && (
                      <>
                        {' '}
                        /{' '}
                        <span style={{ color: '#B45309', fontWeight: 700 }}>
                          {pop.unspecified.toLocaleString()}U
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Card 3: Matching Households OR Reference Sex Ratio */}
                {selectedCriteria.length > 0 ? (
                  <>
                    <div
                      style={{
                        border: '1px solid #CBD5E1',
                        borderTop: '3px solid #059669',
                        borderRadius: '4px',
                        padding: '6px 8px',
                        backgroundColor: '#FFFFFF',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '7pt',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          color: '#475569',
                        }}
                      >
                        Matching Households
                      </div>
                      <div
                        style={{
                          fontSize: '13pt',
                          fontWeight: 800,
                          color: '#047857',
                          marginTop: '2px',
                        }}
                      >
                        {referenceTotals.matchingHouseholds.toLocaleString()}
                      </div>
                      <div style={{ fontSize: '7pt', color: '#475569' }}>
                        {referenceTotals.matchingRate}% of Reference HH (
                        {matchMode.toUpperCase()})
                      </div>
                    </div>

                    <div
                      style={{
                        border: '1px solid #CBD5E1',
                        borderTop: '3px solid #DB2777',
                        borderRadius: '4px',
                        padding: '6px 8px',
                        backgroundColor: '#FFFFFF',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '7pt',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          color: '#475569',
                        }}
                      >
                        {sddApplicable ? 'SDD Criteria Active' : 'HH Criteria Active'}
                      </div>
                      <div
                        style={{
                          fontSize: '13pt',
                          fontWeight: 800,
                          color: '#0F172A',
                          marginTop: '2px',
                        }}
                      >
                        {selectedCriteria.length} Indicator
                        {selectedCriteria.length === 1 ? '' : 's'}
                      </div>
                      <div style={{ fontSize: '7pt', color: '#475569' }}>
                        Ref Sex Ratio:{' '}
                        {referenceTotals.sexRatio !== null
                          ? `${referenceTotals.sexRatio.toFixed(1)} M/100F`
                          : 'N/A'}
                      </div>
                    </div>
                  </>
                ) : (
                  <div
                    style={{
                      border: '1px solid #CBD5E1',
                      borderTop: '3px solid #DB2777',
                      borderRadius: '4px',
                      padding: '6px 8px',
                      backgroundColor: '#FFFFFF',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '7pt',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: '#475569',
                      }}
                    >
                      Sex Ratio &amp; Parity (Ref)
                    </div>
                    <div
                      style={{
                        fontSize: '13pt',
                        fontWeight: 800,
                        color: '#0F172A',
                        marginTop: '2px',
                      }}
                    >
                      {referenceTotals.sexRatio !== null
                        ? `${referenceTotals.sexRatio.toFixed(1)}:100`
                        : 'N/A'}
                    </div>
                    <div style={{ fontSize: '7pt', color: '#475569' }}>
                      PSA M/100F · GPI (F/M):{' '}
                      {popGpi !== null ? popGpi.toFixed(2) : 'N/A'}
                    </div>
                  </div>
                )}
              </section>

              {/* Conditional RA 9710 Unspecified Sex Reconciliation Notice */}
              {showUnspec && (
                <div
                  className="cbms-print-avoid-break"
                  style={{
                    marginBottom: '10px',
                    padding: '5px 8px',
                    border: '1px solid #F59E0B',
                    backgroundColor: '#FFFBEB',
                    borderRadius: '4px',
                    fontSize: '7.3pt',
                    color: '#92400E',
                  }}
                >
                  <strong>SDD Reconciliation Notice:</strong>{' '}
                  {pop.unspecified.toLocaleString()} record(s) have missing/unmapped{' '}
                  <code>a03_sex</code> and are shown in dedicated{' '}
                  <strong>U (Unspecified)</strong> columns so{' '}
                  <code>Male + Female + Unspecified = Total</code> always
                  reconciles.
                </div>
              )}

              {/* SECTION 1: AGGREGATED BARANGAY SUMMARY TABLE */}
              <section style={{ marginBottom: '12px' }}>
                <h2
                  style={{
                    margin: '0 0 5px 0',
                    fontSize: '9.5pt',
                    fontWeight: 800,
                    color: '#0F172A',
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em',
                  }}
                >
                  1.{' '}
                  {shouldSplitCriteriaTable
                    ? 'Barangay Reference Totals & Matching Households'
                    : 'Aggregated Barangay Summary Table'}
                </h2>

                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: shouldSplitCriteriaTable ? '7.8pt' : '7.4pt',
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        backgroundColor: HEADER_BG,
                        color: '#FFFFFF',
                      }}
                    >
                      <th
                        rowSpan={2}
                        style={{
                          border: CELL_BORDER,
                          padding: '4px 5px',
                          textAlign: 'left',
                          color: '#FFFFFF',
                        }}
                      >
                        Barangay
                      </th>
                      <th
                        rowSpan={2}
                        style={{
                          border: CELL_BORDER,
                          padding: '4px 4px',
                          textAlign: 'right',
                          color: '#FFFFFF',
                        }}
                      >
                        Total HH
                      </th>
                      <th
                        rowSpan={2}
                        style={{
                          border: CELL_BORDER,
                          padding: '4px 4px',
                          textAlign: 'right',
                          color: '#FFFFFF',
                        }}
                      >
                        Families
                      </th>
                      <th
                        colSpan={sddColsPerMetric + 1}
                        style={{
                          border: CELL_BORDER,
                          padding: '3px 4px',
                          textAlign: 'center',
                          color: '#FFFFFF',
                        }}
                      >
                        Total Population (Ref SDD)
                      </th>
                      {selectedCriteria.length > 0 && (
                        <th
                          rowSpan={2}
                          style={{
                            border: CELL_BORDER,
                            padding: '4px 4px',
                            textAlign: 'right',
                            color: '#FFFFFF',
                          }}
                        >
                          Matching HH (%)
                        </th>
                      )}
                      {!shouldSplitCriteriaTable &&
                        selectedCriteria.map((cId) => {
                          const meta = REPORT_INDICATOR_MAP.get(cId);
                          if (meta?.level === 'MEMBER') {
                            return (
                              <th
                                key={cId}
                                colSpan={sddColsPerMetric}
                                style={{
                                  border: CELL_BORDER,
                                  padding: '3px 4px',
                                  textAlign: 'center',
                                  color: '#FFFFFF',
                                }}
                              >
                                {meta.shortLabel} (SDD)
                              </th>
                            );
                          }
                          return (
                            <th
                              key={cId}
                              rowSpan={2}
                              style={{
                                border: CELL_BORDER,
                                padding: '4px 4px',
                                textAlign: 'right',
                                color: '#FFFFFF',
                              }}
                            >
                              {meta?.shortLabel ?? cId} (HH)
                            </th>
                          );
                        })}
                    </tr>
                    <tr
                      style={{
                        backgroundColor: SUBHEADER_BG,
                        color: '#0F172A',
                        fontSize: '7pt',
                      }}
                    >
                      <th
                        style={{
                          border: CELL_BORDER,
                          padding: '2px 4px',
                          textAlign: 'right',
                        }}
                      >
                        Tot
                      </th>
                      <th
                        style={{
                          border: CELL_BORDER,
                          padding: '2px 4px',
                          textAlign: 'right',
                          color: '#0369A1',
                        }}
                      >
                        M
                      </th>
                      <th
                        style={{
                          border: CELL_BORDER,
                          padding: '2px 4px',
                          textAlign: 'right',
                          color: '#BE185D',
                        }}
                      >
                        F
                      </th>
                      {showUnspec && (
                        <th
                          style={{
                            border: CELL_BORDER,
                            padding: '2px 4px',
                            textAlign: 'right',
                            color: '#B45309',
                          }}
                        >
                          U
                        </th>
                      )}
                      <th
                        style={{
                          border: CELL_BORDER,
                          padding: '2px 4px',
                          textAlign: 'right',
                        }}
                      >
                        Ratio
                      </th>
                      {!shouldSplitCriteriaTable &&
                        selectedCriteria.map((cId) => {
                          const meta = REPORT_INDICATOR_MAP.get(cId);
                          if (meta?.level !== 'MEMBER') return null;
                          return (
                            <React.Fragment key={`sub-${cId}`}>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '2px 4px',
                                  textAlign: 'right',
                                }}
                              >
                                Tot
                              </th>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '2px 4px',
                                  textAlign: 'right',
                                  color: '#0369A1',
                                }}
                              >
                                M
                              </th>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '2px 4px',
                                  textAlign: 'right',
                                  color: '#BE185D',
                                }}
                              >
                                F
                              </th>
                              {showUnspec && (
                                <th
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '2px 4px',
                                    textAlign: 'right',
                                    color: '#B45309',
                                  }}
                                >
                                  U
                                </th>
                              )}
                            </React.Fragment>
                          );
                        })}
                    </tr>
                  </thead>

                  <tbody>
                    {barangayRows.map((r, rowIdx) => (
                      <tr
                        key={r.barangayGeoCode}
                        style={{
                          backgroundColor:
                            rowIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF',
                        }}
                      >
                        <td
                          style={{
                            border: CELL_BORDER,
                            padding: '3px 5px',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Brgy. {r.barangayName}
                        </td>
                        <td
                          style={{
                            border: CELL_BORDER,
                            padding: '3px 4px',
                            textAlign: 'right',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {r.totalHouseholds.toLocaleString()}
                        </td>
                        <td
                          style={{
                            border: CELL_BORDER,
                            padding: '3px 4px',
                            textAlign: 'right',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {r.totalFamilies.toLocaleString()}
                        </td>
                        {renderSddCells(`${r.barangayGeoCode}-pop`, r.population, showUnspec)}
                        <td
                          style={{
                            border: CELL_BORDER,
                            padding: '3px 4px',
                            textAlign: 'right',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {r.sexRatio !== null ? r.sexRatio.toFixed(1) : 'N/A'}
                        </td>
                        {selectedCriteria.length > 0 && (
                          <td
                            style={{
                              border: CELL_BORDER,
                              padding: '3px 4px',
                              textAlign: 'right',
                              fontWeight: 700,
                              color: '#047857',
                              whiteSpace: 'nowrap',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {r.matchingHouseholds.toLocaleString()} ({r.matchingRate}
                            %)
                          </td>
                        )}
                        {!shouldSplitCriteriaTable &&
                          selectedCriteria.map((cId) => {
                            const meta = REPORT_INDICATOR_MAP.get(cId);
                            if (meta?.level === 'MEMBER') {
                              const indSdd =
                                r.memberCriteriaSdd[cId] ??
                                createSddCount(0, 0, 0);
                              return renderSddCells(
                                `${r.barangayGeoCode}-c-${cId}`,
                                indSdd,
                                showUnspec,
                                true,
                              );
                            }
                            return (
                              <td
                                key={cId}
                                style={{
                                  border: CELL_BORDER,
                                  padding: '3px 4px',
                                  textAlign: 'right',
                                  fontWeight: 700,
                                  color: '#047857',
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                {(
                                  r.householdCriteriaCounts[cId] ?? 0
                                ).toLocaleString()}
                              </td>
                            );
                          })}
                      </tr>
                    ))}
                  </tbody>

                  {barangayRows.length > 0 && (
                    <tfoot>
                      <tr
                        style={{
                          backgroundColor: FOOTER_BG,
                          fontWeight: 800,
                          borderTop: '2px solid #0F172A',
                        }}
                      >
                        <td
                          style={{
                            border: CELL_BORDER,
                            padding: '4px 5px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          MUNICIPAL TOTAL (SAN JOSE)
                        </td>
                        <td
                          style={{
                            border: CELL_BORDER,
                            padding: '4px 4px',
                            textAlign: 'right',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {referenceTotals.totalHouseholds.toLocaleString()}
                        </td>
                        <td
                          style={{
                            border: CELL_BORDER,
                            padding: '4px 4px',
                            textAlign: 'right',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {referenceTotals.totalFamilies.toLocaleString()}
                        </td>
                        {renderSddCells('foot-pop', pop, showUnspec, true)}
                        <td
                          style={{
                            border: CELL_BORDER,
                            padding: '4px 4px',
                            textAlign: 'right',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {referenceTotals.sexRatio !== null
                            ? referenceTotals.sexRatio.toFixed(1)
                            : 'N/A'}
                        </td>
                        {selectedCriteria.length > 0 && (
                          <td
                            style={{
                              border: CELL_BORDER,
                              padding: '4px 4px',
                              textAlign: 'right',
                              color: '#047857',
                              whiteSpace: 'nowrap',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {referenceTotals.matchingHouseholds.toLocaleString()}{' '}
                            ({referenceTotals.matchingRate}%)
                          </td>
                        )}
                        {!shouldSplitCriteriaTable &&
                          selectedCriteria.map((cId) => {
                            const meta = REPORT_INDICATOR_MAP.get(cId);
                            if (meta?.level === 'MEMBER') {
                              return renderSddCells(
                                `foot-c-${cId}`,
                                sumCriteriaSdd(cId),
                                showUnspec,
                                true,
                              );
                            }
                            return (
                              <td
                                key={`foot-hh-${cId}`}
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#047857',
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                {sumCriteriaHh(cId).toLocaleString()}
                              </td>
                            );
                          })}
                      </tr>
                    </tfoot>
                  )}
                </table>

                {/* Table 1B: Overflow-safe Active Criteria Breakdown by Barangay for wide multi-SDD selections in A4 Portrait */}
                {shouldSplitCriteriaTable && (
                  <div style={{ marginTop: '10px' }}>
                    <h3
                      style={{
                        margin: '0 0 4px 0',
                        fontSize: '8.8pt',
                        fontWeight: 800,
                        color: '#0F172A',
                        textTransform: 'uppercase',
                      }}
                    >
                      1B. Active Filtered Criteria by Barangay{' '}
                      {sddApplicable ? '(With SDD Aggregation)' : '(Household Counts)'}
                    </h3>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        fontSize: '7pt',
                      }}
                    >
                      <thead>
                        <tr style={{ backgroundColor: HEADER_BG, color: '#FFFFFF' }}>
                          <th
                            rowSpan={2}
                            style={{
                              border: CELL_BORDER,
                              padding: '3px 4px',
                              textAlign: 'left',
                              color: '#FFFFFF',
                            }}
                          >
                            Barangay
                          </th>
                          {selectedCriteria.map((cId) => {
                            const meta = REPORT_INDICATOR_MAP.get(cId);
                            if (meta?.level === 'MEMBER') {
                              return (
                                <th
                                  key={`b-${cId}`}
                                  colSpan={sddColsPerMetric}
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 3px',
                                    textAlign: 'center',
                                    color: '#FFFFFF',
                                  }}
                                >
                                  {meta.shortLabel}
                                </th>
                              );
                            }
                            return (
                              <th
                                key={`b-${cId}`}
                                rowSpan={2}
                                style={{
                                  border: CELL_BORDER,
                                  padding: '3px 4px',
                                  textAlign: 'right',
                                  color: '#FFFFFF',
                                }}
                              >
                                {meta?.shortLabel ?? cId} (HH)
                              </th>
                            );
                          })}
                        </tr>
                        <tr style={{ backgroundColor: SUBHEADER_BG, fontSize: '6.8pt' }}>
                          {selectedCriteria.map((cId) => {
                            const meta = REPORT_INDICATOR_MAP.get(cId);
                            if (meta?.level !== 'MEMBER') return null;
                            return (
                              <React.Fragment key={`bsub-${cId}`}>
                                <th style={{ border: CELL_BORDER, padding: '2px 3px', textAlign: 'right' }}>
                                  Tot
                                </th>
                                <th style={{ border: CELL_BORDER, padding: '2px 3px', textAlign: 'right', color: '#0369A1' }}>
                                  M
                                </th>
                                <th style={{ border: CELL_BORDER, padding: '2px 3px', textAlign: 'right', color: '#BE185D' }}>
                                  F
                                </th>
                                {showUnspec && (
                                  <th style={{ border: CELL_BORDER, padding: '2px 3px', textAlign: 'right', color: '#B45309' }}>
                                    U
                                  </th>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {barangayRows.map((r, rowIdx) => (
                          <tr
                            key={`b-row-${r.barangayGeoCode}`}
                            style={{
                              backgroundColor:
                                rowIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF',
                            }}
                          >
                            <td
                              style={{
                                border: CELL_BORDER,
                                padding: '3px 4px',
                                fontWeight: 600,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              Brgy. {r.barangayName}
                            </td>
                            {selectedCriteria.map((cId) => {
                              const meta = REPORT_INDICATOR_MAP.get(cId);
                              if (meta?.level === 'MEMBER') {
                                return renderSddCells(
                                  `b-${r.barangayGeoCode}-${cId}`,
                                  r.memberCriteriaSdd[cId] ??
                                    createSddCount(0, 0, 0),
                                  showUnspec,
                                  true,
                                );
                              }
                              return (
                                <td
                                  key={`b-hh-${cId}`}
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                    fontWeight: 700,
                                    color: '#047857',
                                  }}
                                >
                                  {(
                                    r.householdCriteriaCounts[cId] ?? 0
                                  ).toLocaleString()}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                      {barangayRows.length > 0 && (
                        <tfoot>
                          <tr
                            style={{
                              backgroundColor: FOOTER_BG,
                              fontWeight: 800,
                              borderTop: '2px solid #0F172A',
                            }}
                          >
                            <td style={{ border: CELL_BORDER, padding: '3px 4px' }}>
                              MUNICIPAL TOTAL
                            </td>
                            {selectedCriteria.map((cId) => {
                              const meta = REPORT_INDICATOR_MAP.get(cId);
                              if (meta?.level === 'MEMBER') {
                                return renderSddCells(
                                  `bfoot-${cId}`,
                                  sumCriteriaSdd(cId),
                                  showUnspec,
                                  true,
                                );
                              }
                              return (
                                <td
                                  key={`bfoot-hh-${cId}`}
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                    color: '#047857',
                                  }}
                                >
                                  {sumCriteriaHh(cId).toLocaleString()}
                                </td>
                              );
                            })}
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}
              </section>

              {/* SECTION 2: VISUAL ANALYTICS (CRISP VECTOR SVG GRAPHS) */}
              {charts.length > 0 && (
                <section style={{ marginBottom: '12px' }}>
                  <h2
                    style={{
                      margin: '0 0 6px 0',
                      fontSize: '9.5pt',
                      fontWeight: 800,
                      color: '#0F172A',
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                    }}
                  >
                    2. Visual Summary &amp; Analytical Graphs
                  </h2>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    {charts.map((spec, idx) => (
                      <PrintSummaryChartCard
                        key={`${spec.kind}-${idx}`}
                        spec={spec}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* SECTION 3: RA 9710 SDD & GENDER PARITY SUMMARY */}
              <section
                className="cbms-print-avoid-break"
                style={{ marginBottom: '14px' }}
              >
                <h2
                  style={{
                    margin: '0 0 6px 0',
                    fontSize: '9.5pt',
                    fontWeight: 800,
                    color: '#0F172A',
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em',
                  }}
                >
                  3. RA 9710 Sex-Disaggregated Data (SDD) &amp; Gender Parity
                  Summary
                </h2>

                {/* 3A: Active Member Criteria SDD & Parity (Only when MEMBER-level criteria are selected) */}
                {sddApplicable && sddParityRows.length > 0 && (
                  <div style={{ marginBottom: '10px' }}>
                    <div
                      style={{
                        fontSize: '8pt',
                        fontWeight: 700,
                        color: '#334155',
                        marginBottom: '4px',
                      }}
                    >
                      3A. Active Filtered Member Indicators — Gender Parity Index
                    </div>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        fontSize: '7.6pt',
                      }}
                    >
                      <thead>
                        <tr style={{ backgroundColor: HEADER_BG, color: '#FFFFFF' }}>
                          <th style={{ border: CELL_BORDER, padding: '4px 5px', textAlign: 'left', color: '#FFFFFF' }}>
                            Active Member Indicator
                          </th>
                          <th style={{ border: CELL_BORDER, padding: '4px 4px', textAlign: 'right', color: '#FFFFFF' }}>
                            Male
                          </th>
                          <th style={{ border: CELL_BORDER, padding: '4px 4px', textAlign: 'right', color: '#FFFFFF' }}>
                            Female
                          </th>
                          {showUnspec && (
                            <th style={{ border: CELL_BORDER, padding: '4px 4px', textAlign: 'right', color: '#FFFFFF' }}>
                              Unspec.
                            </th>
                          )}
                          <th style={{ border: CELL_BORDER, padding: '4px 4px', textAlign: 'right', color: '#FFFFFF' }}>
                            Total
                          </th>
                          <th style={{ border: CELL_BORDER, padding: '4px 4px', textAlign: 'right', color: '#FFFFFF' }}>
                            % Female
                          </th>
                          <th style={{ border: CELL_BORDER, padding: '4px 4px', textAlign: 'right', color: '#FFFFFF' }}>
                            Sex Ratio (M/100F)
                          </th>
                          <th style={{ border: CELL_BORDER, padding: '4px 4px', textAlign: 'right', color: '#FFFFFF' }}>
                            GPI (F/M)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sddParityRows.map((p, idx) => (
                          <tr
                            key={p.id}
                            style={{
                              backgroundColor:
                                idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF',
                            }}
                          >
                            <td style={{ border: CELL_BORDER, padding: '3px 5px', fontWeight: 600 }}>
                              {p.label}
                            </td>
                            <td style={{ border: CELL_BORDER, padding: '3px 4px', textAlign: 'right', color: '#0369A1' }}>
                              {p.sdd.male.toLocaleString()}
                            </td>
                            <td style={{ border: CELL_BORDER, padding: '3px 4px', textAlign: 'right', color: '#BE185D' }}>
                              {p.sdd.female.toLocaleString()}
                            </td>
                            {showUnspec && (
                              <td style={{ border: CELL_BORDER, padding: '3px 4px', textAlign: 'right', color: '#B45309' }}>
                                {p.sdd.unspecified.toLocaleString()}
                              </td>
                            )}
                            <td style={{ border: CELL_BORDER, padding: '3px 4px', textAlign: 'right', fontWeight: 700 }}>
                              {p.sdd.total.toLocaleString()}
                            </td>
                            <td style={{ border: CELL_BORDER, padding: '3px 4px', textAlign: 'right' }}>
                              {p.femalePct.toFixed(1)}%
                            </td>
                            <td style={{ border: CELL_BORDER, padding: '3px 4px', textAlign: 'right' }}>
                              {p.sexRatio !== null ? p.sexRatio.toFixed(1) : 'N/A'}
                            </td>
                            <td style={{ border: CELL_BORDER, padding: '3px 4px', textAlign: 'right', fontWeight: 700 }}>
                              {p.gpi !== null ? p.gpi.toFixed(2) : 'N/A'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 3B / Filtered Age-Sex Cohort Table(s) */}
                {(() => {
                  const renderAgeCohortTable = (
                    key: string,
                    heading: string,
                    totalRowLabel: string,
                    rows: readonly PrintAgeCohortRow[],
                    totalSdd: SexDisaggregatedCount,
                  ) => {
                    const totMalePct = computeSexSharePct(
                      totalSdd.male,
                      totalSdd.total,
                    );
                    const totFemalePct = computeSexSharePct(
                      totalSdd.female,
                      totalSdd.total,
                    );
                    const totSr = computeSexRatio(
                      totalSdd.male,
                      totalSdd.female,
                    );
                    const totGpi = computeGenderParityIndex(
                      totalSdd.male,
                      totalSdd.female,
                    );

                    return (
                      <div
                        key={key}
                        className="cbms-print-avoid-break"
                        style={{ marginBottom: '10px' }}
                      >
                        <div
                          style={{
                            fontSize: '8pt',
                            fontWeight: 700,
                            color: '#334155',
                            marginBottom: '4px',
                          }}
                        >
                          {heading}
                        </div>
                        <table
                          style={{
                            width: '100%',
                            borderCollapse: 'collapse',
                            fontSize: '7.6pt',
                          }}
                        >
                          <thead>
                            <tr
                              style={{
                                backgroundColor: HEADER_BG,
                                color: '#FFFFFF',
                              }}
                            >
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 5px',
                                  textAlign: 'left',
                                  color: '#FFFFFF',
                                }}
                              >
                                Age Cohort
                              </th>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#FFFFFF',
                                }}
                              >
                                Male
                              </th>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#FFFFFF',
                                }}
                              >
                                Female
                              </th>
                              {showUnspec && (
                                <th
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '4px 4px',
                                    textAlign: 'right',
                                    color: '#FFFFFF',
                                  }}
                                >
                                  Unspec.
                                </th>
                              )}
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#FFFFFF',
                                }}
                              >
                                Total
                              </th>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#FFFFFF',
                                }}
                              >
                                % Male
                              </th>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#FFFFFF',
                                }}
                              >
                                % Female
                              </th>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#FFFFFF',
                                }}
                              >
                                Sex Ratio
                              </th>
                              <th
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#FFFFFF',
                                }}
                              >
                                GPI (F/M)
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((c, idx) => (
                              <tr
                                key={c.id}
                                style={{
                                  backgroundColor:
                                    idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF',
                                }}
                              >
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 5px',
                                    fontWeight: 600,
                                  }}
                                >
                                  {c.label}
                                </td>
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                    color: '#0369A1',
                                  }}
                                >
                                  {c.sdd.male.toLocaleString()}
                                </td>
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                    color: '#BE185D',
                                  }}
                                >
                                  {c.sdd.female.toLocaleString()}
                                </td>
                                {showUnspec && (
                                  <td
                                    style={{
                                      border: CELL_BORDER,
                                      padding: '3px 4px',
                                      textAlign: 'right',
                                      color: '#B45309',
                                    }}
                                  >
                                    {c.sdd.unspecified.toLocaleString()}
                                  </td>
                                )}
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                    fontWeight: 700,
                                  }}
                                >
                                  {c.sdd.total.toLocaleString()}
                                </td>
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                  }}
                                >
                                  {c.malePct.toFixed(1)}%
                                </td>
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                  }}
                                >
                                  {c.femalePct.toFixed(1)}%
                                </td>
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                  }}
                                >
                                  {c.sexRatio !== null
                                    ? c.sexRatio.toFixed(1)
                                    : 'N/A'}
                                </td>
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '3px 4px',
                                    textAlign: 'right',
                                  }}
                                >
                                  {c.gpi !== null ? c.gpi.toFixed(2) : 'N/A'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr
                              style={{
                                backgroundColor: FOOTER_BG,
                                fontWeight: 800,
                                borderTop: '2px solid #0F172A',
                              }}
                            >
                              <td
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 5px',
                                }}
                              >
                                {totalRowLabel}
                              </td>
                              <td
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#0369A1',
                                }}
                              >
                                {totalSdd.male.toLocaleString()}
                              </td>
                              <td
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                  color: '#BE185D',
                                }}
                              >
                                {totalSdd.female.toLocaleString()}
                              </td>
                              {showUnspec && (
                                <td
                                  style={{
                                    border: CELL_BORDER,
                                    padding: '4px 4px',
                                    textAlign: 'right',
                                    color: '#B45309',
                                  }}
                                >
                                  {totalSdd.unspecified.toLocaleString()}
                                </td>
                              )}
                              <td
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                }}
                              >
                                {totalSdd.total.toLocaleString()}
                              </td>
                              <td
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                }}
                              >
                                {totMalePct.toFixed(1)}%
                              </td>
                              <td
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                }}
                              >
                                {totFemalePct.toFixed(1)}%
                              </td>
                              <td
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                }}
                              >
                                {totSr !== null ? totSr.toFixed(1) : 'N/A'}
                              </td>
                              <td
                                style={{
                                  border: CELL_BORDER,
                                  padding: '4px 4px',
                                  textAlign: 'right',
                                }}
                              >
                                {totGpi !== null ? totGpi.toFixed(2) : 'N/A'}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    );
                  };

                  if (
                    ageCohortScope === 'PER_MEMBER_INDICATOR' &&
                    indicatorAgeCohortGroups.length > 0
                  ) {
                    return indicatorAgeCohortGroups.map((group, idx) =>
                      renderAgeCohortTable(
                        `ind-age-${group.indicatorId}`,
                        `3B${indicatorAgeCohortGroups.length > 1 ? `.${idx + 1}` : ''}. Age-Sex Cohort — ${group.label}${group.isAgeBounded ? ' (Age-Bounded Brackets)' : ''}`,
                        `TOTAL ${group.shortLabel.toUpperCase()}`,
                        group.cohorts,
                        group.totalSdd,
                      ),
                    );
                  }

                  if (ageCohortScope === 'MATCHING_HOUSEHOLDS') {
                    const matchTotal =
                      matchingHouseholdResidents ??
                      createSddCount(0, 0, 0);
                    return renderAgeCohortTable(
                      'match-hh-age',
                      'Matching Households — Resident Age-Sex Structure (Section A)',
                      'TOTAL RESIDENTS IN MATCHING HOUSEHOLDS',
                      ageCohortRows,
                      matchTotal,
                    );
                  }

                  return renderAgeCohortTable(
                    'ref-pop-age',
                    'Reference Population Age-Sex Structure (Section A)',
                    'TOTAL REFERENCE POPULATION',
                    ageCohortRows,
                    pop,
                  );
                })()}
              </section>

              {/* DYNAMIC LGU SIGNATORY BLOCK (Reads Statistician + MPDC from Accounts Directory) */}
              <section
                className="cbms-print-avoid-break"
                data-testid="printable-signatories"
                style={{
                  marginTop: '20px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '36px',
                  paddingTop: '6px',
                }}
              >
                {[signatories.preparedBy, signatories.notedBy].map((sig) => (
                  <div key={sig.heading} style={{ fontSize: '8.5pt' }}>
                    <div style={{ color: '#334155', marginBottom: '28px' }}>
                      {sig.heading}
                    </div>
                    <div
                      style={{
                        borderBottom: '1px solid #0F172A',
                        paddingBottom: '2px',
                        minHeight: '16px',
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        color: '#0F172A',
                        letterSpacing: '0.02em',
                      }}
                    >
                      {sig.isBlankName ? '\u00A0' : sig.name}
                    </div>
                    <div
                      style={{
                        marginTop: '3px',
                        fontSize: '8pt',
                        color: '#334155',
                      }}
                    >
                      {sig.position}
                    </div>
                  </div>
                ))}
              </section>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Pinned Official LGU Footer: repeats flush at the physical bottom edge of EVERY page (including last page) */}
      <div className="cbms-print-fixed-footer" data-testid="printable-fixed-footer">
        <LguReportFooter />
      </div>
    </div>
  );
};
