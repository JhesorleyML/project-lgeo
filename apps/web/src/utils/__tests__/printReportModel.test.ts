import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyAgeCohorts,
  createSddCount,
  type AgeSexCohortId,
  type BarangayAggregatedReportRow,
  type ReportIndicatorId,
  type ReportPreviewResponse,
} from '@cbms/shared';
import {
  buildPrintReportModel,
  resolveReportSignatories,
  shouldIncludeSearchInBarangayPrint,
  type ReportSignatoryAccountLike,
} from '../printReportModel.js';

function makeBarangayRow(
  code: string,
  name: string,
  opts: {
    hh: number;
    families: number;
    males: number;
    females: number;
    unspec?: number;
    matchingHh?: number;
    indicatorCounts?: Record<string, number>;
    indicatorSdd?: Partial<
      Record<ReportIndicatorId, ReturnType<typeof createSddCount>>
    >;
    indicatorAgeCohorts?: Partial<
      Record<
        ReportIndicatorId,
        Record<AgeSexCohortId, ReturnType<typeof createSddCount>>
      >
    >;
    matchingHouseholdResidents?: ReturnType<typeof createSddCount>;
  },
): BarangayAggregatedReportRow {
  const pop = createSddCount(opts.males, opts.females, opts.unspec ?? 0);
  const ageCohorts = createEmptyAgeCohorts();
  ageCohorts['0_4'] = createSddCount(Math.round(opts.males * 0.1), Math.round(opts.females * 0.1));
  ageCohorts['5_14'] = createSddCount(Math.round(opts.males * 0.2), Math.round(opts.females * 0.2));
  ageCohorts['15_24'] = createSddCount(Math.round(opts.males * 0.2), Math.round(opts.females * 0.2));
  ageCohorts['25_59'] = createSddCount(Math.round(opts.males * 0.4), Math.round(opts.females * 0.4));
  ageCohorts['60_plus'] = createSddCount(
    opts.males - ageCohorts['0_4'].male - ageCohorts['5_14'].male - ageCohorts['15_24'].male - ageCohorts['25_59'].male,
    opts.females - ageCohorts['0_4'].female - ageCohorts['5_14'].female - ageCohorts['15_24'].female - ageCohorts['25_59'].female,
    opts.unspec ?? 0,
  );
  const matchingHh = opts.matchingHh ?? opts.hh;
  const zero = createSddCount(0, 0, 0);

  return {
    barangayGeoCode: code,
    barangayName: name,
    totalHouseholds: opts.hh,
    totalFamilies: opts.families,
    multiFamilyHouseholds: Math.max(0, opts.families - opts.hh),
    totalPopulation: pop.total,
    totalMales: pop.male,
    totalFemales: pop.female,
    totalUnspecifiedSex: pop.unspecified,
    sexRatio: pop.female > 0 ? Number(((pop.male / pop.female) * 100).toFixed(1)) : null,
    memberSdd: {
      population: pop,
      ...(opts.matchingHouseholdResidents
        ? { matchingHouseholdResidents: opts.matchingHouseholdResidents }
        : {}),
      ageCohorts,
      outOfSchoolYouth: opts.indicatorSdd?.out_of_school_youth ?? zero,
      attendingSchool: zero,
      nonLiterate: zero,
      tvet: zero,
      seniorCitizens: opts.indicatorSdd?.senior_citizen ?? zero,
      pwd: opts.indicatorSdd?.pwd ?? zero,
      soloParents: opts.indicatorSdd?.solo_parent ?? zero,
      pregnantOrLactating: zero,
      fisherfolk: zero,
      farmer: zero,
      unemployed: zero,
      underemployed: zero,
      ofw: zero,
      indicatorSdd: opts.indicatorSdd ?? {},
      ...(opts.indicatorAgeCohorts
        ? { indicatorAgeCohorts: opts.indicatorAgeCohorts }
        : {}),
    },
    matchingHouseholds: matchingHh,
    matchingRate: opts.hh > 0 ? Number(((matchingHh / opts.hh) * 100).toFixed(1)) : 0,
    poorHouseholds: opts.indicatorCounts?.poor ?? 0,
    poorRate: 0,
    nearPoor5Households: 0,
    fourPsHouseholds: 0,
    fourPsRate: 0,
    no4psPoorHouseholds: opts.indicatorCounts?.no_4ps_poor ?? 0,
    outOfSchoolYouthCount: opts.indicatorSdd?.out_of_school_youth?.total ?? 0,
    householdsWithOsy: 0,
    seniorCitizensCount: opts.indicatorSdd?.senior_citizen?.total ?? 0,
    householdsWithSenior: 0,
    pwdCount: opts.indicatorSdd?.pwd?.total ?? 0,
    householdsWithPwd: 0,
    soloParentCount: opts.indicatorSdd?.solo_parent?.total ?? 0,
    fisherfolkCount: 0,
    farmerCount: 0,
    unemployedCount: 0,
    foodInsecureHouseholds: 0,
    unimprovedWaterHouseholds: 0,
    unimprovedSanitationHouseholds: 0,
    makeshiftHousingHouseholds: 0,
    noElectricityHouseholds: 0,
    noInternetHouseholds: 0,
    disasterShockHouseholds: 0,
    indicatorCounts: opts.indicatorCounts ?? {},
  };
}

function makePreviewResponse(
  barangayRows: BarangayAggregatedReportRow[],
  criteria: ReportIndicatorId[],
): ReportPreviewResponse {
  return {
    summary: {
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      barangayGeoCode: barangayRows.length === 1 ? barangayRows[0]!.barangayGeoCode : 'ALL',
      criteria,
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      usingSampleFallback: false,
      totalMatchingRows: barangayRows.length,
      totalHouseholdsCovered: barangayRows.reduce((s, r) => s + r.matchingHouseholds, 0),
      totalPopulationCovered: barangayRows.reduce((s, r) => s + r.totalPopulation, 0),
      totalPoorHouseholds: 0,
      totalFourPsHouseholds: 0,
      totalOutOfSchoolYouth: 0,
      totalSeniorCitizens: 0,
      totalPwdMembers: 0,
      prunedHouseholdTablesJoined: [],
      prunedMemberTablesJoined: [],
    },
    barangayRows,
  };
}

const SAMPLE_ACCOUNTS: readonly ReportSignatoryAccountLike[] = [
  {
    role: 'ADMIN',
    fullName: 'Administrator',
    designation: 'System Administrator',
  },
  {
    role: 'MUNICIPAL_STATISTICIAN',
    fullName: 'Doncie M. Paquibot, LPT',
    designation: 'Statistician I',
  },
  {
    role: 'MPDC',
    fullName: 'Engr Froilyn T. Fuentes, EnP',
    designation: 'Municipal Planning & Development Coordinator',
  },
];

describe('resolveReportSignatories', () => {
  it('resolves Statistician and MPDC names and positions dynamically from active accounts', () => {
    const sig = resolveReportSignatories(SAMPLE_ACCOUNTS);
    assert.equal(sig.preparedBy.heading, 'Prepared by:');
    assert.equal(sig.preparedBy.name, 'Doncie M. Paquibot, LPT');
    assert.equal(sig.preparedBy.position, 'Statistician I');
    assert.equal(sig.preparedBy.isBlankName, false);

    assert.equal(sig.notedBy.heading, 'Noted by:');
    assert.equal(sig.notedBy.name, 'Engr Froilyn T. Fuentes, EnP');
    assert.equal(sig.notedBy.position, 'Municipal Planning & Development Coordinator');
    assert.equal(sig.notedBy.isBlankName, false);
  });

  it('automatically reflects newly created production accounts and custom positions', () => {
    const sig = resolveReportSignatories([
      { role: 'MUNICIPAL_STATISTICIAN', fullName: 'Maria Clara Santos', designation: 'Statistician II' },
      { role: 'MPDC', fullName: 'Engr. Juan Dela Cruz, EnP', designation: 'Municipal Planning and Development Coordinator' },
    ]);
    assert.equal(sig.preparedBy.name, 'Maria Clara Santos');
    assert.equal(sig.preparedBy.position, 'Statistician II');
    assert.equal(sig.notedBy.name, 'Engr. Juan Dela Cruz, EnP');
    assert.equal(sig.notedBy.position, 'Municipal Planning and Development Coordinator');
  });

  it('falls back to blank signature lines and default LGU positions when accounts are missing', () => {
    const sig = resolveReportSignatories([]);
    assert.equal(sig.preparedBy.name, '');
    assert.equal(sig.preparedBy.isBlankName, true);
    assert.equal(sig.preparedBy.position, 'Statistician II');

    assert.equal(sig.notedBy.name, '');
    assert.equal(sig.notedBy.isBlankName, true);
    assert.equal(sig.notedBy.position, 'Municipal Planning and Development Coordinator');
  });
});

describe('shouldIncludeSearchInBarangayPrint', () => {
  const options = [
    { code: 'ALL', name: 'All 12 Barangays' },
    { code: '1608506001', name: 'Brgy. Aurelio (1608506001)' },
    { code: '1608506009', name: 'Brgy. Poblacion (1608506009)' },
  ];

  it('preserves search keywords on BARANGAY_SUMMARY and barangay-name searches from roster views', () => {
    assert.deepEqual(
      shouldIncludeSearchInBarangayPrint('BARANGAY_SUMMARY', 'Aurelio', options),
      { effectiveSearch: 'Aurelio', omittedRosterSearch: null },
    );
    assert.deepEqual(
      shouldIncludeSearchInBarangayPrint('MEMBER_ROSTER', 'Poblacion', options),
      { effectiveSearch: 'Poblacion', omittedRosterSearch: null },
    );
  });

  it('omits person-name or sitio searches when printing barangay summaries from roster views', () => {
    assert.deepEqual(
      shouldIncludeSearchInBarangayPrint('MEMBER_ROSTER', 'Dela Cruz', options),
      { effectiveSearch: '', omittedRosterSearch: 'Dela Cruz' },
    );
    assert.deepEqual(
      shouldIncludeSearchInBarangayPrint('HOUSEHOLD_ROSTER', 'Purok 4', options),
      { effectiveSearch: '', omittedRosterSearch: 'Purok 4' },
    );
  });
});

describe('buildPrintReportModel', () => {
  const makeOsyCohorts = (m1: number, f1: number, m2: number, f2: number) => {
    const c = createEmptyAgeCohorts();
    c['5_14'] = createSddCount(m1, f1);
    c['15_24'] = createSddCount(m2, f2);
    return c;
  };
  const makeSeniorCohorts = (m: number, f: number) => {
    const c = createEmptyAgeCohorts();
    c['60_plus'] = createSddCount(m, f);
    return c;
  };
  const makePwdCohorts = (m: number, f: number) => {
    const c = createEmptyAgeCohorts();
    c['0_4'] = createSddCount(1, 0);
    c['5_14'] = createSddCount(2, 2);
    c['15_24'] = createSddCount(3, 2);
    c['25_59'] = createSddCount(Math.max(0, m - 9), Math.max(0, f - 6));
    c['60_plus'] = createSddCount(3, 2);
    return c;
  };

  const twoBarangaysBase = [
    makeBarangayRow('1608506001', 'Aurelio', {
      hh: 600,
      families: 710,
      males: 1120,
      females: 1080,
      matchingHh: 120,
      matchingHouseholdResidents: createSddCount(210, 205),
      indicatorCounts: { poor: 100, no_4ps_poor: 40 },
      indicatorSdd: {
        out_of_school_youth: createSddCount(30, 25),
        senior_citizen: createSddCount(65, 80),
        pwd: createSddCount(18, 12),
      },
      indicatorAgeCohorts: {
        out_of_school_youth: makeOsyCohorts(10, 9, 20, 16),
        senior_citizen: makeSeniorCohorts(65, 80),
        pwd: makePwdCohorts(18, 12),
      },
    }),
    makeBarangayRow('1608506009', 'Poblacion', {
      hh: 400,
      families: 490,
      males: 760,
      females: 840,
      matchingHh: 80,
      matchingHouseholdResidents: createSddCount(145, 160),
      indicatorCounts: { poor: 70, no_4ps_poor: 25 },
      indicatorSdd: {
        out_of_school_youth: createSddCount(20, 25),
        senior_citizen: createSddCount(48, 60),
        pwd: createSddCount(10, 10),
      },
      indicatorAgeCohorts: {
        out_of_school_youth: makeOsyCohorts(8, 10, 12, 15),
        senior_citizen: makeSeniorCohorts(48, 60),
        pwd: makePwdCohorts(10, 10),
      },
    }),
  ];

  it('includes default Total Households, Families, and Population SDD with baseline charts when 0 criteria are selected', () => {
    const model = buildPrintReportModel({
      data: makePreviewResponse(twoBarangaysBase, []),
      sourceReportType: 'BARANGAY_SUMMARY',
      activeRole: 'STAFF',
      barangayScopeLabel: 'All 12 Barangays',
      selectedCriteria: [],
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: SAMPLE_ACCOUNTS,
    });

    assert.equal(model.ageCohortScope, 'ALL_POPULATION');
    assert.equal(model.ageCohortRows.length, 5);
    assert.equal(model.indicatorAgeCohortGroups.length, 0);
    assert.equal(model.referenceTotals.totalHouseholds, 1000);
    assert.equal(model.referenceTotals.totalFamilies, 1200);
    assert.equal(model.referenceTotals.population.total, 3800);
    assert.equal(model.referenceTotals.population.male, 1880);
    assert.equal(model.referenceTotals.population.female, 1920);
    assert.equal(model.referenceTotals.showUnspecified, false);
    assert.equal(model.sddApplicable, false);
    assert.deepEqual(
      model.charts.map((c) => c.kind),
      ['barangay_stacked_sdd', 'age_sex_clustered'],
    );
  });

  it('applies per-indicator age-bounded cohorts (omitting zero-count brackets) for a single MEMBER criterion (OSY)', () => {
    const model = buildPrintReportModel({
      data: makePreviewResponse(twoBarangaysBase, ['out_of_school_youth']),
      sourceReportType: 'MEMBER_ROSTER',
      activeRole: 'MUNICIPAL_STATISTICIAN',
      barangayScopeLabel: 'All 12 Barangays',
      selectedCriteria: ['out_of_school_youth'],
      matchMode: 'all',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: SAMPLE_ACCOUNTS,
    });

    assert.equal(model.sddApplicable, true);
    assert.equal(model.ageCohortScope, 'PER_MEMBER_INDICATOR');
    assert.equal(model.ageCohortRows.length, 0);
    assert.equal(model.indicatorAgeCohortGroups.length, 1);
    assert.deepEqual(
      model.indicatorAgeCohortGroups[0]!.cohorts.map((c) => c.id),
      ['5_14', '15_24'],
    );
    assert.equal(model.sddParityRows.length, 1);
    assert.equal(model.sddParityRows[0]!.sdd.male, 50);
    assert.equal(model.sddParityRows[0]!.sdd.female, 50);
    assert.equal(model.sddParityRows[0]!.sexRatio, 100);
    assert.equal(model.sddParityRows[0]!.gpi, 1);
    assert.deepEqual(
      model.charts.map((c) => c.kind),
      ['barangay_stacked_sdd', 'age_sex_clustered'],
    );
    const osyChart = model.charts[1]!;
    assert.equal(osyChart.kind, 'age_sex_clustered');
    assert.equal(osyChart.data.length, 2);
  });

  it('builds per-indicator age cohorts for Senior Citizen (60+ only) + PWD (all 5 brackets) without showing unfiltered municipal population age-sex chart', () => {
    const model = buildPrintReportModel({
      data: makePreviewResponse(twoBarangaysBase, ['senior_citizen', 'pwd']),
      sourceReportType: 'BARANGAY_SUMMARY',
      activeRole: 'ADMIN',
      barangayScopeLabel: 'All 12 Barangays',
      selectedCriteria: ['senior_citizen', 'pwd'],
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: SAMPLE_ACCOUNTS,
    });

    assert.equal(model.sddApplicable, true);
    assert.equal(model.ageCohortScope, 'PER_MEMBER_INDICATOR');
    assert.equal(model.sddParityRows.length, 2);
    assert.equal(model.indicatorAgeCohortGroups.length, 2);
    // Senior Citizen is age-bounded -> only 60+
    assert.deepEqual(
      model.indicatorAgeCohortGroups[0]!.cohorts.map((c) => c.id),
      ['60_plus'],
    );
    // PWD is not age-bounded -> all 5 PSA brackets
    assert.equal(model.indicatorAgeCohortGroups[1]!.cohorts.length, 5);
    assert.deepEqual(
      model.charts.map((c) => c.kind),
      ['barangay_single_bar', 'criteria_horizontal_sdd', 'age_sex_clustered'],
    );
    assert.ok(model.charts[2]!.title.includes('PWD'));
  });

  it('uses Option A (residents inside matching households) for HOUSEHOLD-only criteria while preserving reference Total HH & Population', () => {
    const model = buildPrintReportModel({
      data: makePreviewResponse(twoBarangaysBase, ['poor', 'no_4ps_poor']),
      sourceReportType: 'HOUSEHOLD_ROSTER',
      activeRole: 'STAFF',
      barangayScopeLabel: 'All 12 Barangays',
      selectedCriteria: ['poor', 'no_4ps_poor'],
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: SAMPLE_ACCOUNTS,
    });

    assert.equal(model.sddApplicable, false);
    assert.equal(model.ageCohortScope, 'MATCHING_HOUSEHOLDS');
    assert.equal(model.matchingHouseholdResidents?.total, 720);
    assert.equal(model.activeMemberCriteria.length, 0);
    assert.deepEqual(model.activeHouseholdCriteria, ['poor', 'no_4ps_poor']);
    assert.equal(model.sddParityRows.length, 0);
    assert.equal(model.referenceTotals.totalHouseholds, 1000);
    assert.equal(model.referenceTotals.population.total, 3800);
    assert.deepEqual(
      model.charts.map((c) => c.kind),
      ['barangay_single_bar', 'criteria_horizontal_hh', 'age_sex_clustered'],
    );
    assert.ok(model.charts[2]!.title.includes('Matching Households'));
  });

  it('switches to Active Criteria + Per-Indicator Age-Sex layout when scoped to a single barangay and tracks conditional Unspecified sex', () => {
    const singleOsyCohorts = createEmptyAgeCohorts();
    singleOsyCohorts['5_14'] = createSddCount(4, 5, 0);
    singleOsyCohorts['15_24'] = createSddCount(8, 9, 1);

    const singleRow = [
      makeBarangayRow('1608506009', 'Poblacion', {
        hh: 400,
        families: 490,
        males: 760,
        females: 835,
        unspec: 5,
        matchingHh: 55,
        indicatorSdd: {
          out_of_school_youth: createSddCount(12, 14, 1),
        },
        indicatorAgeCohorts: {
          out_of_school_youth: singleOsyCohorts,
        },
      }),
    ];

    const model = buildPrintReportModel({
      data: makePreviewResponse(singleRow, ['out_of_school_youth']),
      sourceReportType: 'BARANGAY_SUMMARY',
      activeRole: 'MPDC',
      barangayScopeLabel: 'Brgy. Poblacion (1608506009)',
      selectedCriteria: ['out_of_school_youth'],
      matchMode: 'all',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: SAMPLE_ACCOUNTS,
    });

    assert.equal(model.referenceTotals.showUnspecified, true);
    assert.equal(model.referenceTotals.population.unspecified, 5);
    assert.deepEqual(
      model.charts.map((c) => c.kind),
      ['criteria_horizontal_sdd', 'age_sex_clustered'],
    );
  });
});
