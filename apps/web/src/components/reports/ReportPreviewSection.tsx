import React from 'react';
import {
  REPORT_INDICATOR_MAP,
  computeSexRatio,
  createSddCount,
  type BarangayAggregatedReportRow,
  type HouseholdReportRosterRow,
  type MemberReportRosterRow,
  type ReportCriteriaMatchMode,
  type ReportIndicatorId,
  type ReportPreviewSummary,
  type ReportTypeId,
  type SexDisaggregatedCount,
} from '@cbms/shared';
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import { SddInlineSplit } from '../dashboard/SddInlineSplit';

interface ReportPreviewSectionProps {
  reportType: ReportTypeId;
  selectedCriteria: readonly ReportIndicatorId[];
  matchMode: ReportCriteriaMatchMode;
  waiverOnly: boolean;
  canViewMembers: boolean;
  summary?: ReportPreviewSummary;
  barangayRows: readonly BarangayAggregatedReportRow[];
  householdRows: readonly HouseholdReportRosterRow[];
  memberRows: readonly MemberReportRosterRow[];
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  isFetching: boolean;
}

export const ReportPreviewSection: React.FC<ReportPreviewSectionProps> = ({
  reportType,
  selectedCriteria,
  matchMode,
  waiverOnly,
  canViewMembers,
  summary,
  barangayRows,
  householdRows,
  memberRows,
  page,
  pageSize,
  onPageChange,
  isFetching,
}) => {
  const sddTotals = summary?.sddTotals;
  const showUnspecCol = Boolean(sddTotals?.hasUnspecifiedSex);

  const visibleCriteria =
    reportType === 'HOUSEHOLD_ROSTER' && !canViewMembers
      ? selectedCriteria.filter(
          (id) => REPORT_INDICATOR_MAP.get(id)?.level === 'HOUSEHOLD',
        )
      : selectedCriteria;

  const totalMatchingRows = summary?.totalMatchingRows ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalMatchingRows / pageSize));
  const currentRowCount =
    reportType === 'BARANGAY_SUMMARY'
      ? barangayRows.length
      : reportType === 'HOUSEHOLD_ROSTER'
        ? householdRows.length
        : memberRows.length;
  const rangeStart = currentRowCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = (page - 1) * pageSize + currentRowCount;

  const renderSddCells = (
    keyPrefix: string,
    sdd: SexDisaggregatedCount,
    totalColor = 'text-slate-200',
  ) => (
    <React.Fragment key={keyPrefix}>
      <td
        className={`py-2 px-1.5 text-right font-mono font-semibold ${totalColor}`}
      >
        {sdd.total.toLocaleString()}
      </td>
      <td className="py-2 px-1.5 text-right font-mono text-sky-300">
        {sdd.male.toLocaleString()}
      </td>
      <td className="py-2 px-1.5 text-right font-mono text-pink-300">
        {sdd.female.toLocaleString()}
      </td>
      {showUnspecCol && (
        <td className="py-2 px-1.5 text-right font-mono text-amber-300">
          {sdd.unspecified.toLocaleString()}
        </td>
      )}
    </React.Fragment>
  );

  const renderMatchBadge = (matched: boolean) => (
    <span
      className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${
        matched
          ? 'bg-emerald-500/20 text-emerald-300'
          : 'bg-slate-800/80 text-slate-500'
      }`}
    >
      {matched ? 'Yes' : 'No'}
    </span>
  );

  return (
    <>
      {/* Step 4: Filter-Scoped Summary KPI Cards (SDD-Compliant, Zero Unrelated Leakage) */}
      {showUnspecCol && sddTotals && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <strong>SDD Reconciliation Notice:</strong>{' '}
            <strong>{sddTotals.population.unspecified.toLocaleString()}</strong>{' '}
            record(s) have missing/unmapped <code className="font-mono">a03_sex</code>{' '}
            and are shown in dedicated <strong>Unspecified (U)</strong> columns so{' '}
            <code className="font-mono">Male + Female + Unspecified = Total</code> always
            reconciles.
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {/* Primary Scope Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <div className="text-[11px] text-slate-400">
            {reportType === 'BARANGAY_SUMMARY'
              ? selectedCriteria.length > 0
                ? 'Matching Households Across Barangays'
                : 'Enumerated Households Across Barangays'
              : reportType === 'HOUSEHOLD_ROSTER'
                ? 'Matching Households'
                : 'Matching Individual Members'}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-white">
            {(reportType === 'BARANGAY_SUMMARY'
              ? (summary?.totalHouseholdsCovered ?? 0)
              : totalMatchingRows
            ).toLocaleString()}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-sky-400">
            {sddTotals && sddTotals.population.total > 0 ? (
              <>
                <SddInlineSplit sdd={sddTotals.population} showPercentages compact />
                <span className="text-slate-400">
                  · Ratio {sddTotals.sexRatio !== null ? `${sddTotals.sexRatio}:100` : 'N/A'}
                </span>
              </>
            ) : selectedCriteria.length === 0 ? (
              'Core Demographic Scope'
            ) : (
              `${selectedCriteria.length} Active Filter${selectedCriteria.length > 1 ? 's' : ''} (${matchMode.toUpperCase()})`
            )}
          </div>
        </div>

        {/* Dynamic Filter-Scoped KPI Cards when criteria are selected, or Demographic Baseline Cards */}
        {visibleCriteria.length > 0 ? (
          visibleCriteria.slice(0, 4).map((cId) => {
            const meta = REPORT_INDICATOR_MAP.get(cId);
            const count = summary?.criteriaMatchCounts?.[cId] ?? 0;
            const indSdd = sddTotals?.indicatorSdd?.[cId];
            return (
              <div
                key={cId}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4"
              >
                <div className="truncate text-[11px] text-slate-400" title={meta?.label}>
                  {meta?.shortLabel ?? cId}
                </div>
                <div className="mt-1.5 text-2xl font-bold text-sky-400">
                  {count.toLocaleString()}
                </div>
                <div className="mt-1 text-[10px] text-slate-400">
                  {indSdd && indSdd.total > 0 ? (
                    <SddInlineSplit sdd={indSdd} showPercentages compact />
                  ) : (
                    <span>
                      {meta?.level === 'MEMBER' ? 'Member-Level' : 'Household-Level'} · Sec{' '}
                      {meta?.sectionCode ?? ''}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <div className="text-[11px] text-slate-400">Population Covered</div>
              <div className="mt-1.5 text-2xl font-bold text-emerald-400">
                {(summary?.totalPopulationCovered ?? 0).toLocaleString()}
              </div>
              <div className="mt-1 text-[10px] text-slate-400">
                Section A Enumerated Residents
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <div className="text-[11px] text-slate-400">Male Residents</div>
              <div className="mt-1.5 text-2xl font-bold text-sky-400">
                {(sddTotals?.population.male ?? 0).toLocaleString()}
              </div>
              <div className="mt-1 text-[10px] text-slate-400">
                RA 9710 SDD · a03_sex = 1
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <div className="text-[11px] text-slate-400">Female Residents</div>
              <div className="mt-1.5 text-2xl font-bold text-pink-400">
                {(sddTotals?.population.female ?? 0).toLocaleString()}
              </div>
              <div className="mt-1 text-[10px] text-slate-400">
                RA 9710 SDD · a03_sex = 2
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <div className="text-[11px] text-slate-400">Sex Ratio (M/100F)</div>
              <div className="mt-1.5 text-2xl font-bold text-indigo-400">
                {sddTotals?.sexRatio !== null && sddTotals?.sexRatio !== undefined
                  ? sddTotals.sexRatio.toFixed(1)
                  : 'N/A'}
              </div>
              <div className="mt-1 text-[10px] text-slate-400">
                PSA Standard Males per 100 Females
              </div>
            </div>
          </>
        )}
      </div>

      {/* Step 5: Live Report Preview Table (Exact 1:1 Mirror of Exported Columns) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">
              Live Report Preview —{' '}
              {reportType === 'BARANGAY_SUMMARY'
                ? 'Aggregated Barangay Summary (Filter-Scoped SDD)'
                : reportType === 'HOUSEHOLD_ROSTER'
                  ? 'Filtered Household Roster (Filter-Scoped)'
                  : 'Filtered Individual Member Roster (Filter-Scoped)'}
            </h2>
            <p className="text-xs text-slate-400">
              Strict RA 10173 data minimization: only core demographic fields and your{' '}
              <strong>{visibleCriteria.length}</strong> active filter column
              {visibleCriteria.length === 1 ? '' : 's'} appear below and in your Excel (
              <code className="text-emerald-300">.xlsx</code>, + SDD Sheet 2) or CSV (
              <code className="text-sky-300">.csv</code>) download.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-lg bg-slate-800 px-2.5 py-1 font-mono text-[11px] text-slate-300">
              {reportType === 'BARANGAY_SUMMARY'
                ? `${barangayRows.length} Barangay Rows`
                : reportType === 'HOUSEHOLD_ROSTER'
                  ? `Showing ${rangeStart}–${rangeEnd} of ${totalMatchingRows.toLocaleString()} Households`
                  : `Showing ${rangeStart}–${rangeEnd} of ${totalMatchingRows.toLocaleString()} Members`}
            </span>
          </div>
        </div>

        {/* Table 1: BARANGAY_SUMMARY (Filter-Scoped SDD) */}
        {reportType === 'BARANGAY_SUMMARY' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-400">
                  <th rowSpan={2} className="pb-2 pr-3 align-bottom">
                    Barangay (PSGC)
                  </th>
                  <th rowSpan={2} className="pb-2 px-2 text-right align-bottom">
                    Total HH
                  </th>
                  <th rowSpan={2} className="pb-2 px-2 text-right align-bottom">
                    Families
                  </th>
                  <th
                    colSpan={showUnspecCol ? 5 : 4}
                    className="border-b border-slate-800 pb-1.5 px-2 text-center text-sky-300"
                  >
                    Population (SDD · Sec A)
                  </th>
                  {selectedCriteria.length > 0 && (
                    <th rowSpan={2} className="pb-2 px-2 text-right align-bottom text-sky-300">
                      Matching HH (%)
                    </th>
                  )}
                  {selectedCriteria.map((cId) => {
                    const meta = REPORT_INDICATOR_MAP.get(cId);
                    if (meta?.level === 'MEMBER') {
                      return (
                        <th
                          key={cId}
                          colSpan={showUnspecCol ? 4 : 3}
                          className="border-b border-slate-800 pb-1.5 px-2 text-center text-emerald-300"
                        >
                          {meta.shortLabel}
                        </th>
                      );
                    }
                    return (
                      <th
                        key={cId}
                        rowSpan={2}
                        className="pb-2 pl-2 text-right align-bottom text-emerald-300"
                      >
                        {meta?.shortLabel ?? cId} (HH)
                      </th>
                    );
                  })}
                </tr>
                <tr className="border-b border-slate-800 text-[10px] text-slate-400">
                  <th className="py-1.5 px-1.5 text-right">Tot</th>
                  <th className="py-1.5 px-1.5 text-right text-sky-400">M</th>
                  <th className="py-1.5 px-1.5 text-right text-pink-400">F</th>
                  {showUnspecCol && (
                    <th className="py-1.5 px-1.5 text-right text-amber-300">U</th>
                  )}
                  <th className="py-1.5 px-1.5 text-right">Ratio</th>
                  {selectedCriteria.map((cId) => {
                    const meta = REPORT_INDICATOR_MAP.get(cId);
                    if (meta?.level !== 'MEMBER') return null;
                    return (
                      <React.Fragment key={`sub-${cId}`}>
                        <th className="py-1.5 px-1.5 text-right">Tot</th>
                        <th className="py-1.5 px-1.5 text-right text-sky-400">M</th>
                        <th className="py-1.5 px-1.5 text-right text-pink-400">F</th>
                        {showUnspecCol && (
                          <th className="py-1.5 px-1.5 text-right text-amber-300">U</th>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {barangayRows.map((r) => {
                  const pop =
                    r.memberSdd?.population ??
                    createSddCount(
                      r.totalMales,
                      r.totalFemales,
                      r.totalUnspecifiedSex ?? 0,
                    );
                  const sr = r.sexRatio ?? computeSexRatio(pop.male, pop.female);

                  return (
                    <tr key={r.barangayGeoCode} className="hover:bg-slate-800/40">
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <span className="font-semibold text-white">
                          Brgy. {r.barangayName}
                        </span>
                        <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                          {r.barangayGeoCode}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-slate-200">
                        {r.totalHouseholds.toLocaleString()}
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-slate-300">
                        {(r.totalFamilies ?? 0).toLocaleString()}
                      </td>
                      {renderSddCells(`${r.barangayGeoCode}-pop`, pop)}
                      <td className="py-2 px-1.5 text-right font-mono text-slate-300">
                        {sr !== null ? sr.toFixed(1) : 'N/A'}
                      </td>
                      {selectedCriteria.length > 0 && (
                        <td className="py-2 px-2 text-right font-mono font-bold text-sky-400 whitespace-nowrap">
                          {r.matchingHouseholds.toLocaleString()} ({r.matchingRate}%)
                        </td>
                      )}
                      {selectedCriteria.map((cId) => {
                        const meta = REPORT_INDICATOR_MAP.get(cId);
                        if (meta?.level === 'MEMBER') {
                          const indSdd =
                            r.memberSdd?.indicatorSdd[cId] ??
                            createSddCount(0, 0, r.indicatorCounts[cId] ?? 0);
                          return renderSddCells(
                            `${r.barangayGeoCode}-dyn-${cId}`,
                            indSdd,
                            'text-emerald-300',
                          );
                        }
                        return (
                          <td
                            key={cId}
                            className="py-2 pl-2 text-right font-mono font-bold text-emerald-300"
                          >
                            {(r.indicatorCounts[cId] ?? 0).toLocaleString()}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
              {barangayRows.length > 0 && sddTotals && (
                <tfoot>
                  <tr className="border-t-2 border-slate-700 bg-slate-950/80 font-bold text-white">
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      MUNICIPAL TOTAL (SAN JOSE)
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {barangayRows
                        .reduce((s, r) => s + r.totalHouseholds, 0)
                        .toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono">
                      {barangayRows
                        .reduce((s, r) => s + (r.totalFamilies ?? 0), 0)
                        .toLocaleString()}
                    </td>
                    <td className="py-2.5 px-1.5 text-right font-mono">
                      {sddTotals.population.total.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-1.5 text-right font-mono text-sky-300">
                      {sddTotals.population.male.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-1.5 text-right font-mono text-pink-300">
                      {sddTotals.population.female.toLocaleString()}
                    </td>
                    {showUnspecCol && (
                      <td className="py-2.5 px-1.5 text-right font-mono text-amber-300">
                        {sddTotals.population.unspecified.toLocaleString()}
                      </td>
                    )}
                    <td className="py-2.5 px-1.5 text-right font-mono">
                      {sddTotals.sexRatio !== null
                        ? sddTotals.sexRatio.toFixed(1)
                        : 'N/A'}
                    </td>
                    {selectedCriteria.length > 0 && (
                      <td className="py-2.5 px-2 text-right font-mono text-sky-300">
                        {barangayRows
                          .reduce((s, r) => s + r.matchingHouseholds, 0)
                          .toLocaleString()}
                      </td>
                    )}
                    {selectedCriteria.map((cId) => {
                      const meta = REPORT_INDICATOR_MAP.get(cId);
                      if (meta?.level === 'MEMBER') {
                        const totM = barangayRows.reduce(
                          (s, r) => s + (r.memberSdd?.indicatorSdd[cId]?.male ?? 0),
                          0,
                        );
                        const totF = barangayRows.reduce(
                          (s, r) =>
                            s + (r.memberSdd?.indicatorSdd[cId]?.female ?? 0),
                          0,
                        );
                        const totU = barangayRows.reduce(
                          (s, r) =>
                            s + (r.memberSdd?.indicatorSdd[cId]?.unspecified ?? 0),
                          0,
                        );
                        return (
                          <React.Fragment key={`foot-dyn-${cId}`}>
                            <td className="py-2.5 px-1.5 text-right font-mono text-emerald-300">
                              {(totM + totF + totU).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-1.5 text-right font-mono text-sky-300">
                              {totM.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-1.5 text-right font-mono text-pink-300">
                              {totF.toLocaleString()}
                            </td>
                            {showUnspecCol && (
                              <td className="py-2.5 px-1.5 text-right font-mono text-amber-300">
                                {totU.toLocaleString()}
                              </td>
                            )}
                          </React.Fragment>
                        );
                      }
                      return (
                        <td
                          key={`foot-dyn-${cId}`}
                          className="py-2.5 pl-2 text-right font-mono text-emerald-300"
                        >
                          {barangayRows
                            .reduce((s, r) => s + (r.indicatorCounts[cId] ?? 0), 0)
                            .toLocaleString()}
                        </td>
                      );
                    })}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* Table 2: HOUSEHOLD_ROSTER (Core Household Base + Active Filter Columns ONLY) */}
        {reportType === 'HOUSEHOLD_ROSTER' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="pb-2.5 pr-3">Barangay & Sitio/Purok</th>
                  <th className="pb-2.5 px-2">HUSN / HSN</th>
                  {canViewMembers && (
                    <th className="pb-2.5 px-2">Household Head</th>
                  )}
                  <th className="pb-2.5 px-2 text-right">HH Size (M/F)</th>
                  {waiverOnly && (
                    <th className="pb-2.5 px-2">Waiver (Col 122)</th>
                  )}
                  {visibleCriteria.map((cId) => (
                    <th key={cId} className="pb-2.5 px-2 text-center text-sky-300">
                      {REPORT_INDICATOR_MAP.get(cId)?.shortLabel ?? cId}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {householdRows.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-white">
                        Brgy. {h.barangayName}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {h.sitioPurok}
                        {h.houseNumber ? ` • ${h.houseNumber}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                      {h.husn} / {h.hsn}
                    </td>
                    {canViewMembers && (
                      <td className="py-2.5 px-2 font-semibold text-slate-100">
                        {h.headName}
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-right font-mono text-slate-200 whitespace-nowrap">
                      {h.hhSize} ({h.males}M / {h.females}F)
                    </td>
                    {waiverOnly && (
                      <td className="py-2.5 px-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            h.waiverConsented
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {h.waiverConsented ? 'Signed' : 'No Waiver'}
                        </span>
                      </td>
                    )}
                    {visibleCriteria.map((cId) => (
                      <td key={cId} className="py-2.5 px-2 text-center">
                        {renderMatchBadge(h.matchedIndicators.includes(cId))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Table 3: MEMBER_ROSTER (Standard LGU Roster Base + Active Filter Columns ONLY) */}
        {reportType === 'MEMBER_ROSTER' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="pb-2.5 pr-3">Member Name (Line No.)</th>
                  <th className="pb-2.5 px-2">Barangay & Sitio</th>
                  <th className="pb-2.5 px-2">HUSN / HSN</th>
                  <th className="pb-2.5 px-2">Sex / Age</th>
                  <th className="pb-2.5 px-2">Relation</th>
                  {waiverOnly && (
                    <th className="pb-2.5 px-2">Waiver (Col 122)</th>
                  )}
                  {selectedCriteria.map((cId) => (
                    <th key={cId} className="pb-2.5 px-2 text-center text-sky-300">
                      {REPORT_INDICATOR_MAP.get(cId)?.shortLabel ?? cId}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {memberRows.map((m) => (
                  <tr key={m.memberId} className="hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className="font-semibold text-white">
                        {m.lastName}, {m.firstName}
                        {m.middleName ? ` ${m.middleName}` : ''}
                      </span>
                      <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                        #{m.lineNumber}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-300">
                      Brgy. {m.barangayName}
                      {m.sitioPurok ? (
                        <span className="text-[10px] text-slate-400">
                          {' '}• {m.sitioPurok}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {m.husn} / {m.hsn}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-200 whitespace-nowrap">
                      <span
                        className={`mr-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          m.sex === 'Male'
                            ? 'bg-sky-500/20 text-sky-300'
                            : m.sex === 'Female'
                              ? 'bg-pink-500/20 text-pink-300'
                              : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {m.sex}
                      </span>
                      {m.age} yrs
                    </td>
                    <td className="py-2.5 px-2 text-slate-300">
                      {m.relationToHead}
                    </td>
                    {waiverOnly && (
                      <td className="py-2.5 px-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            m.waiverConsented
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {m.waiverConsented ? 'Signed' : 'No Waiver'}
                        </span>
                      </td>
                    )}
                    {selectedCriteria.map((cId) => (
                      <td key={cId} className="py-2.5 px-2 text-center">
                        {renderMatchBadge(m.matchedIndicators.includes(cId))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls for Roster Modes */}
        {reportType !== 'BARANGAY_SUMMARY' && totalMatchingRows > pageSize && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3 text-xs print:hidden">
            <div className="text-slate-400">
              Page <strong className="text-white">{page}</strong> of{' '}
              <strong className="text-white">{totalPages.toLocaleString()}</strong> ·{' '}
              {totalMatchingRows.toLocaleString()} total matching records (exports include all pages)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPageChange(Math.max(1, page - 1))}
                disabled={page <= 1 || isFetching}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => onPageChange(Math.min(totalPages, page + 1))}
                disabled={page >= totalPages || isFetching}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
};
