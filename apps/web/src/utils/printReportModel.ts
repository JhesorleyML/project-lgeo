import {
  AGE_SEX_COHORTS,
  REPORT_INDICATOR_MAP,
  computeGenderParityIndex,
  computeSexRatio,
  computeSexSharePct,
  createEmptyAgeCohorts,
  createSddCount,
  getDisplayAgeCohorts,
  hasUnspecifiedSex,
  isAgeBoundedIndicator,
  sumAgeCohorts,
  sumSddCounts,
  type AgeCohortScope,
  type AgeSexCohortId,
  type BarangayAggregatedReportRow,
  type ReportCriteriaMatchMode,
  type ReportIndicatorId,
  type ReportPreviewResponse,
  type ReportTypeId,
  type SexDisaggregatedCount,
  type SexFilterMode,
  type UserRole,
} from '@cbms/shared';

export interface ReportSignatoryAccountLike {
  fullName?: string | null;
  role: UserRole;
  designation?: string | null;
}

export interface ReportSignatoryEntry {
  heading: 'Prepared by:' | 'Noted by:';
  name: string;
  position: string;
  isBlankName: boolean;
}

export interface ReportSignatories {
  preparedBy: ReportSignatoryEntry;
  notedBy: ReportSignatoryEntry;
}

export interface BarangayOptionLike {
  code: string;
  name: string;
}

export interface PrintReferenceTotals {
  totalHouseholds: number;
  totalFamilies: number;
  population: SexDisaggregatedCount;
  sexRatio: number | null;
  matchingHouseholds: number;
  matchingRate: number;
  showUnspecified: boolean;
}

export interface PrintAgeCohortRow {
  id: AgeSexCohortId;
  label: string;
  shortLabel: string;
  sdd: SexDisaggregatedCount;
  malePct: number;
  femalePct: number;
  sexRatio: number | null;
  gpi: number | null;
}

export interface PrintIndicatorAgeCohortGroup {
  indicatorId: ReportIndicatorId;
  label: string;
  shortLabel: string;
  isAgeBounded: boolean;
  totalSdd: SexDisaggregatedCount;
  cohorts: PrintAgeCohortRow[];
}

export interface PrintSddParityRow {
  id: ReportIndicatorId;
  label: string;
  shortLabel: string;
  sectionCode: string;
  sdd: SexDisaggregatedCount;
  malePct: number;
  femalePct: number;
  sexRatio: number | null;
  gpi: number | null;
}

export interface PrintBarangayTableRow {
  barangayGeoCode: string;
  barangayName: string;
  totalHouseholds: number;
  totalFamilies: number;
  population: SexDisaggregatedCount;
  sexRatio: number | null;
  matchingHouseholds: number;
  matchingRate: number;
  memberCriteriaSdd: Partial<Record<ReportIndicatorId, SexDisaggregatedCount>>;
  householdCriteriaCounts: Partial<Record<ReportIndicatorId, number>>;
}

export interface PrintStackedSddBarDatum {
  label: string;
  subLabel?: string;
  male: number;
  female: number;
  unspecified: number;
  total: number;
}

export interface PrintSingleBarDatum {
  label: string;
  value: number;
  ratePct?: number;
  referenceTotal?: number;
}

export type PrintChartSpec =
  | {
      kind: 'barangay_stacked_sdd';
      title: string;
      subtitle: string;
      unitLabel: string;
      showUnspecified: boolean;
      data: PrintStackedSddBarDatum[];
    }
  | {
      kind: 'barangay_single_bar';
      title: string;
      subtitle: string;
      unitLabel: string;
      accentHex: string;
      municipalMean: number;
      data: PrintSingleBarDatum[];
    }
  | {
      kind: 'age_sex_clustered';
      title: string;
      subtitle: string;
      showUnspecified: boolean;
      data: Array<{
        label: string;
        male: number;
        female: number;
        unspecified: number;
        total: number;
      }>;
    }
  | {
      kind: 'criteria_horizontal_sdd';
      title: string;
      subtitle: string;
      showUnspecified: boolean;
      data: Array<{
        label: string;
        male: number;
        female: number;
        unspecified: number;
        total: number;
      }>;
    }
  | {
      kind: 'criteria_horizontal_hh';
      title: string;
      subtitle: string;
      data: Array<{
        label: string;
        count: number;
        pctOfTotalHh: number;
      }>;
    };

export interface PrintBarangayReportModel {
  surveyYear: number;
  barangayScopeLabel: string;
  sourceReportType: ReportTypeId;
  activeRole: UserRole;
  sexFilter: SexFilterMode;
  matchMode: ReportCriteriaMatchMode;
  waiverOnly: boolean;
  omittedRosterSearch: string | null;
  selectedCriteria: readonly ReportIndicatorId[];
  activeMemberCriteria: readonly ReportIndicatorId[];
  activeHouseholdCriteria: readonly ReportIndicatorId[];
  sddApplicable: boolean;
  referenceTotals: PrintReferenceTotals;
  barangayRows: PrintBarangayTableRow[];
  ageCohortScope: AgeCohortScope;
  matchingHouseholdResidents: SexDisaggregatedCount | null;
  ageCohortRows: PrintAgeCohortRow[];
  indicatorAgeCohortGroups: PrintIndicatorAgeCohortGroup[];
  sddParityRows: PrintSddParityRow[];
  charts: PrintChartSpec[];
  signatories: ReportSignatories;
}

const DEFAULT_STATISTICIAN_POSITION = 'Statistician II';
const DEFAULT_MPDC_POSITION = 'Municipal Planning and Development Coordinator';

/**
 * Dynamically resolves official LGU signatories from the active accounts directory.
 * - Prepared by: MUNICIPAL_STATISTICIAN account (name + position from account; fallback blank name + 'Statistician II').
 * - Noted by: MPDC account (name + position from account; fallback blank name + 'Municipal Planning and Development Coordinator').
 */
export function resolveReportSignatories(
  accounts: readonly ReportSignatoryAccountLike[],
): ReportSignatories {
  const statAccount = accounts.find((a) => a.role === 'MUNICIPAL_STATISTICIAN');
  const mpdcAccount = accounts.find((a) => a.role === 'MPDC');

  const statName = statAccount?.fullName?.trim() ?? '';
  const statPosition =
    statAccount?.designation?.trim() || DEFAULT_STATISTICIAN_POSITION;

  const mpdcName = mpdcAccount?.fullName?.trim() ?? '';
  const mpdcPosition =
    mpdcAccount?.designation?.trim() || DEFAULT_MPDC_POSITION;

  return {
    preparedBy: {
      heading: 'Prepared by:',
      name: statName,
      position: statPosition,
      isBlankName: statName.length === 0,
    },
    notedBy: {
      heading: 'Noted by:',
      name: mpdcName,
      position: mpdcPosition,
      isBlankName: mpdcName.length === 0,
    },
  };
}

/**
 * Determines whether the current search keyword should be passed to the BARANGAY_SUMMARY query.
 * When printing from HOUSEHOLD_ROSTER or MEMBER_ROSTER, person-name or sitio/HUSN keywords
 * do not match barangay names and would yield 0 rows unless omitted cleanly.
 */
export function shouldIncludeSearchInBarangayPrint(
  sourceReportType: ReportTypeId,
  searchKeyword: string,
  barangayOptions: readonly BarangayOptionLike[],
): {
  effectiveSearch: string;
  omittedRosterSearch: string | null;
} {
  const trimmed = searchKeyword.trim();
  if (!trimmed) {
    return { effectiveSearch: '', omittedRosterSearch: null };
  }
  if (sourceReportType === 'BARANGAY_SUMMARY') {
    return { effectiveSearch: trimmed, omittedRosterSearch: null };
  }
  const needle = trimmed.toLowerCase();
  const matchesBarangay = barangayOptions.some(
    (b) =>
      b.code !== 'ALL' &&
      (b.name.toLowerCase().includes(needle) ||
        b.code.toLowerCase().includes(needle)),
  );
  if (matchesBarangay) {
    return { effectiveSearch: trimmed, omittedRosterSearch: null };
  }
  return {
    effectiveSearch: '',
    omittedRosterSearch: trimmed,
  };
}

export interface BuildPrintReportModelInput {
  data: ReportPreviewResponse;
  sourceReportType: ReportTypeId;
  activeRole: UserRole;
  barangayScopeLabel: string;
  selectedCriteria: readonly ReportIndicatorId[];
  matchMode: ReportCriteriaMatchMode;
  sexFilter: SexFilterMode;
  waiverOnly: boolean;
  omittedRosterSearch?: string | null;
  accounts: readonly ReportSignatoryAccountLike[];
}

export function buildPrintReportModel(
  input: BuildPrintReportModelInput,
): PrintBarangayReportModel {
  const {
    data,
    sourceReportType,
    activeRole,
    barangayScopeLabel,
    selectedCriteria,
    matchMode,
    sexFilter,
    waiverOnly,
    omittedRosterSearch = null,
    accounts,
  } = input;

  const rawRows: readonly BarangayAggregatedReportRow[] = data.barangayRows ?? [];
  const activeMemberCriteria = selectedCriteria.filter(
    (id) => REPORT_INDICATOR_MAP.get(id)?.level === 'MEMBER',
  );
  const activeHouseholdCriteria = selectedCriteria.filter(
    (id) => REPORT_INDICATOR_MAP.get(id)?.level === 'HOUSEHOLD',
  );
  const sddApplicable = activeMemberCriteria.length > 0;

  const barangayRows: PrintBarangayTableRow[] = rawRows.map((r) => {
    const pop =
      r.memberSdd?.population ??
      createSddCount(
        r.totalMales,
        r.totalFemales,
        r.totalUnspecifiedSex ??
          Math.max(0, r.totalPopulation - r.totalMales - r.totalFemales),
      );
    const memberCriteriaSdd: Partial<
      Record<ReportIndicatorId, SexDisaggregatedCount>
    > = {};
    for (const cId of activeMemberCriteria) {
      memberCriteriaSdd[cId] =
        r.memberSdd?.indicatorSdd[cId] ??
        createSddCount(0, 0, r.indicatorCounts[cId] ?? 0);
    }

    const householdCriteriaCounts: Partial<Record<ReportIndicatorId, number>> =
      {};
    for (const cId of activeHouseholdCriteria) {
      householdCriteriaCounts[cId] = r.indicatorCounts[cId] ?? 0;
    }

    return {
      barangayGeoCode: r.barangayGeoCode,
      barangayName: r.barangayName,
      totalHouseholds: r.totalHouseholds,
      totalFamilies: r.totalFamilies ?? 0,
      population: pop,
      sexRatio: r.sexRatio ?? computeSexRatio(pop.male, pop.female),
      matchingHouseholds: r.matchingHouseholds,
      matchingRate: r.matchingRate,
      memberCriteriaSdd,
      householdCriteriaCounts,
    };
  });

  const totalHouseholds = barangayRows.reduce(
    (sum, r) => sum + r.totalHouseholds,
    0,
  );
  const totalFamilies = barangayRows.reduce(
    (sum, r) => sum + r.totalFamilies,
    0,
  );
  const totalPopulationSdd =
    data.summary.sddTotals?.population ??
    sumSddCounts(barangayRows.map((r) => r.population));
  const matchingHouseholds = barangayRows.reduce(
    (sum, r) => sum + r.matchingHouseholds,
    0,
  );
  const matchingRate =
    totalHouseholds > 0
      ? Number(((matchingHouseholds / totalHouseholds) * 100).toFixed(1))
      : 0;

  const ageCohortScope: AgeCohortScope =
    data.summary.sddTotals?.ageCohortScope ??
    (selectedCriteria.length === 0
      ? 'ALL_POPULATION'
      : activeMemberCriteria.length > 0
        ? 'PER_MEMBER_INDICATOR'
        : 'MATCHING_HOUSEHOLDS');

  const summedAgeCohorts =
    data.summary.sddTotals?.ageCohorts ??
    (rawRows.length > 0
      ? sumAgeCohorts(rawRows.map((r) => r.memberSdd?.ageCohorts))
      : createEmptyAgeCohorts());

  const toPrintCohortRows = (
    cohortMap: Record<AgeSexCohortId, SexDisaggregatedCount>,
    indicatorId?: ReportIndicatorId,
  ): PrintAgeCohortRow[] =>
    getDisplayAgeCohorts(cohortMap, indicatorId).map(({ meta, sdd }) => ({
      id: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      sdd,
      malePct: computeSexSharePct(sdd.male, sdd.total),
      femalePct: computeSexSharePct(sdd.female, sdd.total),
      sexRatio: computeSexRatio(sdd.male, sdd.female),
      gpi: computeGenderParityIndex(sdd.male, sdd.female),
    }));

  const sddParityRows: PrintSddParityRow[] = activeMemberCriteria.map((cId) => {
    const meta = REPORT_INDICATOR_MAP.get(cId);
    const sdd =
      data.summary.sddTotals?.indicatorSdd?.[cId] ??
      sumSddCounts(barangayRows.map((r) => r.memberCriteriaSdd[cId]));
    return {
      id: cId,
      label: meta?.label ?? cId,
      shortLabel: meta?.shortLabel ?? cId,
      sectionCode: meta?.sectionCode ?? '',
      sdd,
      malePct: computeSexSharePct(sdd.male, sdd.total),
      femalePct: computeSexSharePct(sdd.female, sdd.total),
      sexRatio: computeSexRatio(sdd.male, sdd.female),
      gpi: computeGenderParityIndex(sdd.male, sdd.female),
    };
  });

  const indicatorAgeCohortGroups: PrintIndicatorAgeCohortGroup[] =
    ageCohortScope === 'PER_MEMBER_INDICATOR'
      ? activeMemberCriteria.map((cId) => {
          const meta = REPORT_INDICATOR_MAP.get(cId);
          const indCohorts: Record<AgeSexCohortId, SexDisaggregatedCount> =
            data.summary.sddTotals?.indicatorAgeCohorts?.[cId] ??
            (rawRows.some((r) => Boolean(r.memberSdd?.indicatorAgeCohorts?.[cId]))
              ? sumAgeCohorts(
                  rawRows.map((r) => r.memberSdd?.indicatorAgeCohorts?.[cId]),
                )
              : activeMemberCriteria.length === 1
                ? summedAgeCohorts
                : createEmptyAgeCohorts());
          const cohorts = toPrintCohortRows(indCohorts, cId);
          const totalSdd =
            data.summary.sddTotals?.indicatorSdd?.[cId] ??
            sumSddCounts(cohorts.map((c) => c.sdd));
          return {
            indicatorId: cId,
            label: meta?.label ?? cId,
            shortLabel: meta?.shortLabel ?? cId,
            isAgeBounded: isAgeBoundedIndicator(cId),
            totalSdd,
            cohorts,
          };
        })
      : [];

  const ageCohortRows: PrintAgeCohortRow[] =
    ageCohortScope === 'PER_MEMBER_INDICATOR'
      ? []
      : toPrintCohortRows(summedAgeCohorts);

  const matchingHouseholdResidents: SexDisaggregatedCount | null =
    ageCohortScope === 'MATCHING_HOUSEHOLDS'
      ? (data.summary.sddTotals?.matchingHouseholdResidents ??
          (rawRows.some((r) => Boolean(r.memberSdd?.matchingHouseholdResidents))
            ? sumSddCounts(rawRows.map((r) => r.memberSdd?.matchingHouseholdResidents))
            : sumSddCounts(ageCohortRows.map((c) => c.sdd))))
      : null;

  const showUnspecified =
    Boolean(data.summary.sddTotals?.hasUnspecifiedSex) ||
    hasUnspecifiedSex([
      totalPopulationSdd,
      ...(matchingHouseholdResidents ? [matchingHouseholdResidents] : []),
      ...ageCohortRows.map((c) => c.sdd),
      ...sddParityRows.map((p) => p.sdd),
      ...indicatorAgeCohortGroups.flatMap((g) => g.cohorts.map((c) => c.sdd)),
    ]);

  const referenceTotals: PrintReferenceTotals = {
    totalHouseholds,
    totalFamilies,
    population: totalPopulationSdd,
    sexRatio: computeSexRatio(
      totalPopulationSdd.male,
      totalPopulationSdd.female,
    ),
    matchingHouseholds,
    matchingRate,
    showUnspecified,
  };

  const buildAgeSexChart = (
    title: string,
    subtitle: string,
    rowsForChart: readonly PrintAgeCohortRow[],
  ): PrintChartSpec => ({
    kind: 'age_sex_clustered',
    title,
    subtitle,
    showUnspecified,
    data: rowsForChart.map((c) => ({
      label: c.shortLabel,
      male: c.sdd.male,
      female: c.sdd.female,
      unspecified: c.sdd.unspecified,
      total: c.sdd.total,
    })),
  });

  const referencePopulationAgeSexChart = buildAgeSexChart(
    `Reference Population Age-Sex Distribution (${data.summary.surveyYear})`,
    `${barangayScopeLabel} · Enumerated Population by Age Cohort & Sex (RA 9710 SDD)`,
    ageCohortRows,
  );

  const matchingHouseholdsAgeSexChart = buildAgeSexChart(
    `Matching Households — Resident Age-Sex Distribution (${data.summary.surveyYear})`,
    `${barangayScopeLabel} · Residents living inside ${matchingHouseholds.toLocaleString()} matching households${sexFilter !== 'ALL' ? ` · Sex Filter: ${sexFilter}` : ''}`,
    ageCohortRows,
  );

  const buildIndicatorAgeChart = (
    group: PrintIndicatorAgeCohortGroup,
  ): PrintChartSpec =>
    buildAgeSexChart(
      `${group.shortLabel} — Age-Sex Cohort Distribution (${data.summary.surveyYear})`,
      `${barangayScopeLabel} · Filtered ${group.label}${group.isAgeBounded ? ' (age-bounded brackets only)' : ''}${sexFilter !== 'ALL' ? ` · Sex Filter: ${sexFilter}` : ''}`,
      group.cohorts,
    );

  const buildActiveMemberCriteriaChart = (): PrintChartSpec => ({
    kind: 'criteria_horizontal_sdd',
    title: `Active Member Criteria — Sex-Disaggregated Comparison (${data.summary.surveyYear})`,
    subtitle: `Male vs. Female member counts across selected CBMS indicators${sexFilter !== 'ALL' ? ` · Sex Filter: ${sexFilter}` : ''}`,
    showUnspecified,
    data: sddParityRows.map((p) => ({
      label: p.shortLabel,
      male: p.sdd.male,
      female: p.sdd.female,
      unspecified: p.sdd.unspecified,
      total: p.sdd.total,
    })),
  });

  const buildActiveHouseholdCriteriaChart = (): PrintChartSpec => ({
    kind: 'criteria_horizontal_hh',
    title: `Active Household Criteria — Matching Households (${data.summary.surveyYear})`,
    subtitle: `Household counts & share of ${totalHouseholds.toLocaleString()} total reference households`,
    data: activeHouseholdCriteria.map((cId) => {
      const meta = REPORT_INDICATOR_MAP.get(cId);
      const count = barangayRows.reduce(
        (sum, r) => sum + (r.householdCriteriaCounts[cId] ?? 0),
        0,
      );
      return {
        label: meta?.shortLabel ?? cId,
        count,
        pctOfTotalHh:
          totalHouseholds > 0
            ? Number(((count / totalHouseholds) * 100).toFixed(1))
            : 0,
      };
    }),
  });

  const charts: PrintChartSpec[] = [];
  const isSingleBarangay = barangayRows.length === 1;

  if (isSingleBarangay) {
    if (ageCohortScope === 'ALL_POPULATION') {
      charts.push(referencePopulationAgeSexChart);
    } else if (ageCohortScope === 'MATCHING_HOUSEHOLDS') {
      charts.push(matchingHouseholdsAgeSexChart);
      if (activeHouseholdCriteria.length > 0) {
        charts.push(buildActiveHouseholdCriteriaChart());
      }
    } else {
      if (activeMemberCriteria.length > 0) {
        charts.push(buildActiveMemberCriteriaChart());
      }
      for (const group of indicatorAgeCohortGroups) {
        if (group.cohorts.length >= 2 || indicatorAgeCohortGroups.length === 1) {
          charts.push(buildIndicatorAgeChart(group));
        }
      }
    }
  } else if (selectedCriteria.length === 0) {
    // Baseline reference: Barangay Population (M/F Stacked) with Total HH subtitle + Age-Sex Distribution
    charts.push({
      kind: 'barangay_stacked_sdd',
      title: `Enumerated Population by Barangay (Sex-Disaggregated) — ${data.summary.surveyYear}`,
      subtitle: `Reference totals across ${barangayRows.length} barangays · Total HH: ${totalHouseholds.toLocaleString()} · Total Pop: ${totalPopulationSdd.total.toLocaleString()}`,
      unitLabel: 'Residents',
      showUnspecified,
      data: barangayRows.map((r) => ({
        label: r.barangayName,
        subLabel: `${r.totalHouseholds.toLocaleString()} HH`,
        male: r.population.male,
        female: r.population.female,
        unspecified: r.population.unspecified,
        total: r.population.total,
      })),
    });
    charts.push(referencePopulationAgeSexChart);
  } else if (
    selectedCriteria.length === 1 &&
    activeMemberCriteria.length === 1
  ) {
    // Single MEMBER criterion: Barangay SDD Stacked Bar Chart + Per-Indicator Age-Sex Distribution
    const onlyId = activeMemberCriteria[0]!;
    const meta = REPORT_INDICATOR_MAP.get(onlyId);
    charts.push({
      kind: 'barangay_stacked_sdd',
      title: `${meta?.shortLabel ?? onlyId} by Barangay (Sex-Disaggregated) — ${data.summary.surveyYear}`,
      subtitle: `RA 9710 Male/Female member breakdown per barangay${sexFilter !== 'ALL' ? ` · Sex Filter: ${sexFilter}` : ''}`,
      unitLabel: 'Members',
      showUnspecified,
      data: barangayRows.map((r) => {
        const sdd = r.memberCriteriaSdd[onlyId] ?? createSddCount(0, 0, 0);
        return {
          label: r.barangayName,
          male: sdd.male,
          female: sdd.female,
          unspecified: sdd.unspecified,
          total: sdd.total,
        };
      }),
    });
    const soleGroup = indicatorAgeCohortGroups[0];
    if (soleGroup && soleGroup.cohorts.length > 0) {
      charts.push(buildIndicatorAgeChart(soleGroup));
    }
  } else if (
    selectedCriteria.length === 1 &&
    activeHouseholdCriteria.length === 1
  ) {
    // Single HOUSEHOLD criterion (Option A): Barangay Filtered HH Bar Chart + Matching HH Resident Age-Sex Distribution
    const onlyId = activeHouseholdCriteria[0]!;
    const meta = REPORT_INDICATOR_MAP.get(onlyId);
    const counts = barangayRows.map(
      (r) => r.householdCriteriaCounts[onlyId] ?? 0,
    );
    const mean =
      counts.length > 0
        ? Math.round(counts.reduce((a, b) => a + b, 0) / counts.length)
        : 0;
    charts.push({
      kind: 'barangay_single_bar',
      title: `${meta?.shortLabel ?? onlyId} by Barangay (Households) — ${data.summary.surveyYear}`,
      subtitle: `Filtered household counts & % share of each barangay's total reference households`,
      unitLabel: 'Households',
      accentHex: '#059669',
      municipalMean: mean,
      data: barangayRows.map((r) => {
        const val = r.householdCriteriaCounts[onlyId] ?? 0;
        return {
          label: r.barangayName,
          value: val,
          ratePct:
            r.totalHouseholds > 0
              ? Number(((val / r.totalHouseholds) * 100).toFixed(1))
              : 0,
          referenceTotal: r.totalHouseholds,
        };
      }),
    });
    charts.push(matchingHouseholdsAgeSexChart);
  } else {
    // Multiple criteria (>= 2)
    const mean =
      barangayRows.length > 0
        ? Math.round(matchingHouseholds / barangayRows.length)
        : 0;
    charts.push({
      kind: 'barangay_single_bar',
      title: `Matching Households by Barangay (${matchMode.toUpperCase()} — ${selectedCriteria.length} Criteria) — ${data.summary.surveyYear}`,
      subtitle: `${matchingHouseholds.toLocaleString()} matching HH (${matchingRate}% of ${totalHouseholds.toLocaleString()} total reference HH)`,
      unitLabel: 'Households',
      accentHex: '#0284C7',
      municipalMean: mean,
      data: barangayRows.map((r) => ({
        label: r.barangayName,
        value: r.matchingHouseholds,
        ratePct: r.matchingRate,
        referenceTotal: r.totalHouseholds,
      })),
    });

    if (activeMemberCriteria.length > 0) {
      charts.push(buildActiveMemberCriteriaChart());
      for (const group of indicatorAgeCohortGroups) {
        if (group.cohorts.length >= 2) {
          charts.push(buildIndicatorAgeChart(group));
        }
      }
    } else {
      charts.push(buildActiveHouseholdCriteriaChart());
      charts.push(matchingHouseholdsAgeSexChart);
    }
  }

  return {
    surveyYear: data.summary.surveyYear,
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
    signatories: resolveReportSignatories(accounts),
  };
}
