import {
  AGE_SEX_COHORTS,
  REPORT_INDICATOR_MAP,
  canAccessMemberData,
  computeSexRatio,
  createEmptyAgeCohorts,
  createSddCount,
  getRequiredTablesForIndicators,
  hasUnspecifiedSex,
  sumAgeCohorts,
  sumSddCounts,
  type AgeCohortScope,
  type AgeSexCohortId,
  type BarangayAggregatedReportRow,
  type BarangayMemberSddBreakdown,
  type HouseholdReportRosterRow,
  type MemberReportRosterRow,
  type ReportFilterQuery,
  type ReportIndicatorId,
  type ReportPreviewResponse,
  type ReportSummarySddTotals,
  type SexDisaggregatedCount,
  type SexFilterMode,
  type UserRole,
} from '@cbms/shared';

/**
 * Strips member-level data from a HouseholdReportRosterRow when the requesting role
 * is restricted from member-level data (e.g., STAFF under RA 10173):
 * - Masks `headName` (derived from `member_demographics_core` Section A)
 * - Zeroes member-derived boolean flags so preview JSON never leaks Section A–E attributes
 * - Keeps all 8 dimensions filterable at the household grain via EXISTS semijoins,
 *   while ensuring the returned row payload exposes strictly household-level data.
 */
export function sanitizeHouseholdRowForRole(
  row: HouseholdReportRosterRow,
  role: UserRole = 'ADMIN',
): HouseholdReportRosterRow {
  if (canAccessMemberData(role)) {
    return row;
  }
  const householdOnlyIndicators = row.matchedIndicators.filter(
    (id) => REPORT_INDICATOR_MAP.get(id)?.level === 'HOUSEHOLD',
  );
  return {
    ...row,
    headName: 'Restricted (Member Data)',
    hasSeniorCitizen: false,
    hasPwd: false,
    hasSoloParent: false,
    hasOutOfSchoolYouth: false,
    hasFisherfolk: false,
    hasFarmer: false,
    matchedIndicators: householdOnlyIndicators,
  };
}

interface SanJoseBarangaySeed {
  barangayGeoCode: string;
  barangayName: string;
  totalHouseholds2024: number;
  totalPopulation2024: number;
  poorRate2024: number;
  nearPoor5Rate2024: number;
  electricityRate2024: number;
  internetRate2024: number;
  fourPsRate2024: number;
  coords: readonly [number, number];
}

const SAN_JOSE_BARANGAYS: readonly SanJoseBarangaySeed[] = [
  {
    barangayGeoCode: '1608506001',
    barangayName: 'Aurelio',
    totalHouseholds2024: 612,
    totalPopulation2024: 2685,
    poorRate2024: 28.4,
    nearPoor5Rate2024: 36.2,
    electricityRate2024: 94.1,
    internetRate2024: 52.8,
    fourPsRate2024: 24.5,
    coords: [125.57744, 10.00727],
  },
  {
    barangayGeoCode: '1608506002',
    barangayName: 'Cuarinta',
    totalHouseholds2024: 384,
    totalPopulation2024: 1710,
    poorRate2024: 46.8,
    nearPoor5Rate2024: 55.4,
    electricityRate2024: 82.6,
    internetRate2024: 27.3,
    fourPsRate2024: 41.9,
    coords: [125.61166, 10.0171],
  },
  {
    barangayGeoCode: '1608506003',
    barangayName: 'Don Ruben',
    totalHouseholds2024: 745,
    totalPopulation2024: 3210,
    poorRate2024: 24.6,
    nearPoor5Rate2024: 31.8,
    electricityRate2024: 95.8,
    internetRate2024: 58.4,
    fourPsRate2024: 21.2,
    coords: [125.58447, 10.01266],
  },
  {
    barangayGeoCode: '1608506004',
    barangayName: 'Jacquez',
    totalHouseholds2024: 428,
    totalPopulation2024: 1840,
    poorRate2024: 21.5,
    nearPoor5Rate2024: 28.9,
    electricityRate2024: 96.7,
    internetRate2024: 64.2,
    fourPsRate2024: 18.7,
    coords: [125.57396, 10.00572],
  },
  {
    barangayGeoCode: '1608506005',
    barangayName: 'Justiniana Edera',
    totalHouseholds2024: 590,
    totalPopulation2024: 2540,
    poorRate2024: 25.9,
    nearPoor5Rate2024: 33.4,
    electricityRate2024: 95.2,
    internetRate2024: 56.1,
    fourPsRate2024: 23.1,
    coords: [125.57789, 10.01218],
  },
  {
    barangayGeoCode: '1608506006',
    barangayName: 'Luna',
    totalHouseholds2024: 518,
    totalPopulation2024: 2295,
    poorRate2024: 38.6,
    nearPoor5Rate2024: 47.1,
    electricityRate2024: 88.9,
    internetRate2024: 36.8,
    fourPsRate2024: 34.0,
    coords: [125.59942, 9.99996],
  },
  {
    barangayGeoCode: '1608506007',
    barangayName: 'Mahayahay',
    totalHouseholds2024: 564,
    totalPopulation2024: 2475,
    poorRate2024: 32.8,
    nearPoor5Rate2024: 41.0,
    electricityRate2024: 91.4,
    internetRate2024: 45.6,
    fourPsRate2024: 28.9,
    coords: [125.58786, 10.00568],
  },
  {
    barangayGeoCode: '1608506008',
    barangayName: 'Matingbe',
    totalHouseholds2024: 492,
    totalPopulation2024: 2180,
    poorRate2024: 35.2,
    nearPoor5Rate2024: 43.8,
    electricityRate2024: 90.1,
    internetRate2024: 42.3,
    fourPsRate2024: 30.5,
    coords: [125.58421, 9.99822],
  },
  {
    barangayGeoCode: '1608506009',
    barangayName: 'Poblacion',
    totalHouseholds2024: 860,
    totalPopulation2024: 3640,
    poorRate2024: 13.8,
    nearPoor5Rate2024: 19.5,
    electricityRate2024: 98.6,
    internetRate2024: 76.4,
    fourPsRate2024: 13.2,
    coords: [125.57154, 10.00892],
  },
  {
    barangayGeoCode: '1608506010',
    barangayName: 'San Juan',
    totalHouseholds2024: 640,
    totalPopulation2024: 2730,
    poorRate2024: 17.9,
    nearPoor5Rate2024: 24.6,
    electricityRate2024: 97.4,
    internetRate2024: 69.5,
    fourPsRate2024: 16.4,
    coords: [125.57044, 10.01155],
  },
  {
    barangayGeoCode: '1608506011',
    barangayName: 'Sta Cruz',
    totalHouseholds2024: 790,
    totalPopulation2024: 3420,
    poorRate2024: 19.8,
    nearPoor5Rate2024: 27.2,
    electricityRate2024: 96.3,
    internetRate2024: 63.8,
    fourPsRate2024: 18.1,
    coords: [125.57586, 10.01756],
  },
  {
    barangayGeoCode: '1608506012',
    barangayName: 'Wilson',
    totalHouseholds2024: 445,
    totalPopulation2024: 1985,
    poorRate2024: 42.9,
    nearPoor5Rate2024: 51.6,
    electricityRate2024: 84.5,
    internetRate2024: 30.8,
    fourPsRate2024: 38.2,
    coords: [125.59331, 10.03089],
  },
];

/**
 * Computes the number of nuclear families inside a single household using PSA CBMS Section B:
 * each member with `b02_relation_to_nuclear_family_head IN (0, 1)` counts as 1 family unit
 * (`1` = Head of nuclear family, `0` = Single/independent nuclear unit).
 * Falls back to Col 120 (`number_of_nuclear_families`) only if no member `b02` responses exist.
 */
export function countHouseholdFamiliesFromB02(
  b02Values: readonly (number | null | undefined)[],
  fallbackCol120?: number | null,
): number {
  const fromB02 = b02Values.reduce<number>(
    (count, code) => (code === 0 || code === 1 ? count + 1 : count),
    0,
  );
  if (fromB02 > 0) return fromB02;
  return fallbackCol120 !== null && fallbackCol120 !== undefined && fallbackCol120 > 0
    ? fallbackCol120
    : 0;
}

/**
/**
 * Deterministic helper to partition a total count into Male/Female/Unspecified while guaranteeing
 * exact reconciliation (`male + female + unspecified === total`).
 */
export function splitCountBySexRatio(
  total: number,
  maleRatio: number,
  unspecified = 0,
): SexDisaggregatedCount {
  const safeTotal = Math.max(0, Math.round(total));
  const safeUnspec = Math.min(safeTotal, Math.max(0, Math.round(unspecified)));
  const known = safeTotal - safeUnspec;
  const clampedRatio = Math.min(1, Math.max(0, maleRatio));
  const male = Math.round(known * clampedRatio);
  const female = Math.max(0, known - male);
  return createSddCount(male, female, safeUnspec);
}

/**
 * Aggregates ReportSummarySddTotals across a list of BarangayAggregatedReportRow entries.
 */
export function buildBarangaySummarySddTotals(
  rows: readonly BarangayAggregatedReportRow[],
  criteria: readonly ReportIndicatorId[] = [],
): ReportSummarySddTotals {
  const population = sumSddCounts(
    rows.map((r) =>
      r.memberSdd?.population ??
      createSddCount(
        r.totalMales,
        r.totalFemales,
        r.totalUnspecifiedSex ?? Math.max(0, r.totalPopulation - r.totalMales - r.totalFemales),
      ),
    ),
  );
  const outOfSchoolYouth = sumSddCounts(rows.map((r) => r.memberSdd?.outOfSchoolYouth));
  const seniorCitizens = sumSddCounts(rows.map((r) => r.memberSdd?.seniorCitizens));
  const pwd = sumSddCounts(rows.map((r) => r.memberSdd?.pwd));
  const soloParents = sumSddCounts(rows.map((r) => r.memberSdd?.soloParents));
  const fisherfolk = sumSddCounts(rows.map((r) => r.memberSdd?.fisherfolk));
  const farmer = sumSddCounts(rows.map((r) => r.memberSdd?.farmer));
  const unemployed = sumSddCounts(rows.map((r) => r.memberSdd?.unemployed));
  const ageCohorts = sumAgeCohorts(rows.map((r) => r.memberSdd?.ageCohorts));

  const indicatorSdd: Partial<Record<ReportIndicatorId, SexDisaggregatedCount>> = {};
  const indicatorAgeCohorts: Partial<
    Record<ReportIndicatorId, Record<AgeSexCohortId, SexDisaggregatedCount>>
  > = {};
  const memberCriteria = criteria.filter(
    (cId) => REPORT_INDICATOR_MAP.get(cId)?.level === 'MEMBER',
  );

  for (const cId of memberCriteria) {
    indicatorSdd[cId] = sumSddCounts(rows.map((r) => r.memberSdd?.indicatorSdd[cId]));
    const hasRowCohorts = rows.some((r) => Boolean(r.memberSdd?.indicatorAgeCohorts?.[cId]));
    if (hasRowCohorts) {
      indicatorAgeCohorts[cId] = sumAgeCohorts(
        rows.map((r) => r.memberSdd?.indicatorAgeCohorts?.[cId]),
      );
    }
  }

  const ageCohortScope: AgeCohortScope =
    criteria.length === 0
      ? 'ALL_POPULATION'
      : memberCriteria.length > 0
        ? 'PER_MEMBER_INDICATOR'
        : 'MATCHING_HOUSEHOLDS';

  const matchingHouseholdResidents =
    ageCohortScope === 'MATCHING_HOUSEHOLDS'
      ? rows.some((r) => Boolean(r.memberSdd?.matchingHouseholdResidents))
        ? sumSddCounts(rows.map((r) => r.memberSdd?.matchingHouseholdResidents))
        : sumSddCounts(AGE_SEX_COHORTS.map((c) => ageCohorts[c.id]))
      : undefined;

  const allDynamicCounts: Array<SexDisaggregatedCount | undefined> = [
    population,
    ...(matchingHouseholdResidents ? [matchingHouseholdResidents] : []),
    ...AGE_SEX_COHORTS.map((c) => ageCohorts[c.id]),
  ];
  if (criteria.length > 0) {
    allDynamicCounts.push(...Object.values(indicatorSdd));
    for (const cohortMap of Object.values(indicatorAgeCohorts)) {
      if (cohortMap) {
        allDynamicCounts.push(...Object.values(cohortMap));
      }
    }
  } else {
    allDynamicCounts.push(
      outOfSchoolYouth,
      seniorCitizens,
      pwd,
      soloParents,
      fisherfolk,
      farmer,
      unemployed,
    );
    for (const r of rows) {
      if (r.memberSdd?.indicatorSdd) {
        allDynamicCounts.push(...Object.values(r.memberSdd.indicatorSdd));
      }
    }
  }

  return {
    population,
    ...(matchingHouseholdResidents ? { matchingHouseholdResidents } : {}),
    sexRatio: computeSexRatio(population.male, population.female),
    hasUnspecifiedSex: hasUnspecifiedSex(allDynamicCounts),
    outOfSchoolYouth,
    seniorCitizens,
    pwd,
    soloParents,
    fisherfolk,
    farmer,
    unemployed,
    ageCohortScope,
    ageCohorts,
    indicatorSdd,
    ...(Object.keys(indicatorAgeCohorts).length > 0 ? { indicatorAgeCohorts } : {}),
  };
}

function countMembersBySex(
  members: readonly MemberReportRosterRow[],
  predicate?: (m: MemberReportRosterRow) => boolean,
): SexDisaggregatedCount {
  let male = 0;
  let female = 0;
  let unspecified = 0;
  for (const m of members) {
    if (predicate && !predicate(m)) continue;
    if (m.sex === 'Male') male += 1;
    else if (m.sex === 'Female') female += 1;
    else unspecified += 1;
  }
  return createSddCount(male, female, unspecified);
}

function buildMemberRosterSddTotals(
  members: readonly MemberReportRosterRow[],
  criteria: readonly ReportIndicatorId[] = [],
): ReportSummarySddTotals {
  const population = countMembersBySex(members);
  const outOfSchoolYouth = countMembersBySex(members, (m) => m.isOutOfSchoolYouth);
  const seniorCitizens = countMembersBySex(members, (m) => m.isSeniorCitizen);
  const pwd = countMembersBySex(members, (m) => m.isPwd);
  const soloParents = countMembersBySex(members, (m) => m.isSoloParent);
  const fisherfolk = countMembersBySex(members, (m) => m.isFisherfolk);
  const farmer = countMembersBySex(members, (m) => m.isFarmer);
  const unemployed = countMembersBySex(members, (m) => m.isUnemployed);

  const indicatorSdd: Partial<Record<ReportIndicatorId, SexDisaggregatedCount>> = {};
  const indicatorAgeCohorts: Partial<
    Record<ReportIndicatorId, Record<AgeSexCohortId, SexDisaggregatedCount>>
  > = {};
  const memberCriteria = criteria.filter(
    (cId) => REPORT_INDICATOR_MAP.get(cId)?.level === 'MEMBER',
  );

  for (const cId of criteria) {
    indicatorSdd[cId] = countMembersBySex(members, (m) =>
      m.matchedIndicators.includes(cId),
    );
    if (REPORT_INDICATOR_MAP.get(cId)?.level === 'MEMBER') {
      const indCohorts = createEmptyAgeCohorts();
      for (const cohort of AGE_SEX_COHORTS) {
        indCohorts[cohort.id] = countMembersBySex(members, (m) => {
          if (!m.matchedIndicators.includes(cId)) return false;
          if (cohort.maxAge === null) return m.age >= cohort.minAge;
          return m.age >= cohort.minAge && m.age <= cohort.maxAge;
        });
      }
      indicatorAgeCohorts[cId] = indCohorts;
    }
  }

  const ageCohortScope: AgeCohortScope =
    criteria.length === 0
      ? 'ALL_POPULATION'
      : memberCriteria.length > 0
        ? 'PER_MEMBER_INDICATOR'
        : 'MATCHING_HOUSEHOLDS';

  const ageCohorts = createEmptyAgeCohorts();
  for (const cohort of AGE_SEX_COHORTS) {
    ageCohorts[cohort.id] = countMembersBySex(members, (m) => {
      if (cohort.maxAge === null) return m.age >= cohort.minAge;
      return m.age >= cohort.minAge && m.age <= cohort.maxAge;
    });
  }

  return {
    population,
    ...(ageCohortScope === 'MATCHING_HOUSEHOLDS'
      ? { matchingHouseholdResidents: population }
      : {}),
    sexRatio: computeSexRatio(population.male, population.female),
    hasUnspecifiedSex: hasUnspecifiedSex([
      population,
      ...AGE_SEX_COHORTS.map((c) => ageCohorts[c.id]),
      ...Object.values(indicatorSdd),
    ]),
    outOfSchoolYouth,
    seniorCitizens,
    pwd,
    soloParents,
    fisherfolk,
    farmer,
    unemployed,
    ageCohortScope,
    ageCohorts,
    indicatorSdd,
    ...(Object.keys(indicatorAgeCohorts).length > 0 ? { indicatorAgeCohorts } : {}),
  };
}

/**
 * Evaluates whether a HouseholdReportRosterRow matches a specific ReportIndicatorId.
 */
export function evaluateHouseholdRowIndicator(
  row: HouseholdReportRosterRow,
  indicatorId: ReportIndicatorId,
): boolean {
  if (row.matchedIndicators.includes(indicatorId)) {
    return true;
  }
  switch (indicatorId) {
    case 'poor':
      return row.poor;
    case 'near_poor_5':
      return row.nearPoor5;
    case 'beneficiary_4ps':
      return row.fourPsBeneficiary;
    case 'no_4ps_poor':
      return row.poor && !row.fourPsBeneficiary;
    case 'no_electricity':
      return !row.electricity;
    case 'no_internet':
      return !row.internetAtHome;
    case 'with_internet':
      return row.internetAtHome;
    case 'senior_citizen':
      return row.hasSeniorCitizen;
    case 'pwd':
      return row.hasPwd;
    case 'solo_parent':
      return row.hasSoloParent;
    case 'out_of_school_youth':
      return row.hasOutOfSchoolYouth;
    case 'fisherfolk':
      return row.hasFisherfolk;
    case 'farmer':
      return row.hasFarmer;
    case 'food_insecure':
      return row.foodInsecure;
    case 'unimproved_water':
      return row.unimprovedWater;
    case 'makeshift_housing':
      return row.makeshiftHousing;
    case 'disaster_shock':
      return row.disasterShock;
    default:
      return false;
  }
}

/**
 * Generates deterministic, realistic San Jose dataset across all 12 Barangays and 8 CBMS Dimensions
 * when PostgreSQL `households` is at 0 rows (sample fallback mode) or for unit testing.
 */
export function buildSampleReportData(
  query: ReportFilterQuery,
  exportAll = false,
  role: UserRole = 'ADMIN',
): ReportPreviewResponse {
  const is2022 = query.surveyYear === 2022;
  const { householdTables, memberTables } = getRequiredTablesForIndicators(query.criteria);

  const SURNAMES = [
    'Dela Cruz',
    'Ecleo',
    'Reyes',
    'Santos',
    'Mendoza',
    'Villanueva',
    'Bautista',
    'Fernandez',
    'Ramos',
    'Navarro',
    'Castillo',
    'Aquino',
  ];
  const FIRST_M = ['Ricardo', 'Roberto', 'Eduardo', 'Marlon', 'Arnel', 'Danilo', 'Reynaldo', 'Jerome'];
  const FIRST_F = ['Maria', 'Elena', 'Rosario', 'Evelyn', 'Marites', 'Lorna', 'Grace', 'Teresita'];
  const PUROKS = ['Purok 1 (Centro)', 'Purok 2 (Seaside)', 'Purok 3 (Hilltop)', 'Purok 4 (Bagong Silang)'];

  const allHouseholds: HouseholdReportRosterRow[] = [];
  const allMembers: MemberReportRosterRow[] = [];

  for (let bIdx = 0; bIdx < SAN_JOSE_BARANGAYS.length; bIdx++) {
    const brgy = SAN_JOSE_BARANGAYS[bIdx]!;
    if (query.barangayGeoCode !== 'ALL' && query.barangayGeoCode !== brgy.barangayGeoCode) {
      continue;
    }

    for (let pIdx = 0; pIdx < 4; pIdx++) {
      const globalIdx = bIdx * 4 + pIdx + 1;
      const poor = pIdx === 0 || (pIdx === 1 && brgy.poorRate2024 >= 32);
      const nearPoor5 = poor || pIdx === 2;
      const electricity = !(poor && pIdx === 0 && brgy.electricityRate2024 < 92);
      const internetAtHome = !poor && pIdx >= 2;
      const fourPsBeneficiary = poor && pIdx === 0; // pIdx === 1 when poor represents 4Ps Undercoverage Gap!
      const waiverConsented = globalIdx % 9 !== 0;
      const hhSize = 3 + ((globalIdx + pIdx) % 4);
      const males = Math.ceil(hhSize / 2);
      const females = hhSize - males;
      const lastName = SURNAMES[(bIdx + pIdx) % SURNAMES.length]!;
      const headFirstName = FIRST_M[(globalIdx) % FIRST_M.length]!;
      const husn = `${brgy.barangayGeoCode.slice(-3)}-00${pIdx + 1}`;
      const hsn = `${brgy.barangayGeoCode.slice(-3)}-00${pIdx + 1}-01`;
      const sitioPurok = PUROKS[pIdx % PUROKS.length]!;
      const houseNumber = `Blk ${pIdx + 1} Lot ${(globalIdx % 12) + 1}`;
      const lng = Number((brgy.coords[0] + (pIdx - 1.5) * 0.0008).toFixed(5));
      const lat = Number((brgy.coords[1] + (pIdx - 1.5) * 0.0006).toFixed(5));

      const hhIndicators = new Set<ReportIndicatorId>();
      if (poor) {
        hhIndicators.add('poor');
        hhIndicators.add('near_poor_5');
        hhIndicators.add('near_poor_10');
        hhIndicators.add('near_poor_15');
        hhIndicators.add('near_poor_20');
        hhIndicators.add('near_poor_25');
      } else if (nearPoor5) {
        hhIndicators.add('near_poor_5');
        hhIndicators.add('near_poor_10');
        hhIndicators.add('near_poor_15');
        hhIndicators.add('near_poor_20');
        hhIndicators.add('near_poor_25');
      }
      if (fourPsBeneficiary) hhIndicators.add('beneficiary_4ps');
      if (poor && !fourPsBeneficiary) hhIndicators.add('no_4ps_poor');
      if (!electricity) hhIndicators.add('no_electricity');
      if (!internetAtHome) hhIndicators.add('no_internet');
      if (internetAtHome) hhIndicators.add('with_internet');
      if (poor && pIdx === 0) {
        hhIndicators.add('food_insecure');
        hhIndicators.add('unimproved_water');
        hhIndicators.add('makeshift_housing');
        hhIndicators.add('unbanked_household');
      }
      if (bIdx % 2 === 0 && pIdx <= 1) {
        hhIndicators.add('disaster_shock');
      }
      if (pIdx === 1) {
        hhIndicators.add('aics_or_lgu_assistance');
      }
      if (pIdx === 0 && bIdx % 3 === 0) {
        hhIndicators.add('sick_without_treatment');
        hhIndicators.add('unimproved_sanitation');
      }
      if (pIdx === 1 && (bIdx === 0 || bIdx === 1 || bIdx === 5 || bIdx === 7 || bIdx === 11)) {
        hhIndicators.add('banca_owner');
      }
      if (pIdx === 3 && poor) {
        hhIndicators.add('informal_settler');
        hhIndicators.add('no_philhealth');
      }
      if (bIdx === 1 || bIdx === 5 || bIdx === 11) {
        if (pIdx === 0) hhIndicators.add('no_puv_access');
        if (pIdx === 2) hhIndicators.add('unaware_evacuation_center');
      }

      const hhOnlyIndicators = new Set<ReportIndicatorId>(hhIndicators);

      let hasSeniorCitizen = false;
      let hasPwd = false;
      let hasSoloParent = false;
      let hasOutOfSchoolYouth = false;
      let hasFisherfolk = false;
      let hasFarmer = false;

      const hhId = `hh-${brgy.barangayGeoCode}-${pIdx + 1}`;
      const cbmsUuid = `cb00${query.surveyYear}-${brgy.barangayGeoCode.slice(-3)}0-4000-8000-${String(globalIdx).padStart(12, '0')}`;

      for (let mIdx = 0; mIdx < hhSize; mIdx++) {
        const isMale = mIdx === 0 ? true : mIdx === 1 ? false : mIdx % 2 === 0;
        const age =
          mIdx === 0
            ? 38 + ((bIdx * 3 + pIdx * 7) % 30)
            : mIdx === 1
              ? 34 + ((bIdx * 3 + pIdx * 5) % 26)
              : mIdx === 2
                ? 14 + ((bIdx + pIdx * 2) % 8)
                : 3 + ((mIdx * 3 + bIdx) % 12);

        const isSenior = age >= 60;
        const isAdult18Plus = age >= 18;
        const isUnder5 = age < 5;
        const isYouth = age >= 6 && age <= 24;
        const isPwd = (mIdx === 0 && globalIdx % 5 === 0) || (mIdx === 2 && globalIdx % 11 === 0);
        const isSoloParent = mIdx === 0 && pIdx === 1 && hhSize <= 4;
        const isOsy = isYouth && poor && mIdx === 2;
        const attendingSchool = isYouth && !isOsy;
        const isFisherfolk = mIdx === 0 && poor && (bIdx % 2 === 0);
        const isFarmer = mIdx === 0 && (bIdx % 2 === 1) && pIdx <= 1;
        const isUnemployed = mIdx === 1 && poor && pIdx === 0;

        // Start member indicators ONLY with the household-grain indicators (never leaking another member's flags)
        const memIndicators = new Set<ReportIndicatorId>(hhOnlyIndicators);

        if (isSenior) {
          hasSeniorCitizen = true;
          hhIndicators.add('senior_citizen');
          memIndicators.add('senior_citizen');
          if (poor) {
            hhIndicators.add('socpen_beneficiary');
            memIndicators.add('socpen_beneficiary');
          }
        }
        if (isUnder5) {
          hhIndicators.add('children_under_5');
          memIndicators.add('children_under_5');
        }
        if (isAdult18Plus) {
          hhIndicators.add('adult_18_plus');
          memIndicators.add('adult_18_plus');
        }
        if (isYouth) {
          hhIndicators.add('youth_school_age');
          memIndicators.add('youth_school_age');
        }
        if (isPwd) {
          hasPwd = true;
          hhIndicators.add('pwd');
          memIndicators.add('pwd');
        }
        if (isSoloParent) {
          hasSoloParent = true;
          hhIndicators.add('solo_parent');
          memIndicators.add('solo_parent');
        }
        if (isOsy) {
          hasOutOfSchoolYouth = true;
          hhIndicators.add('out_of_school_youth');
          memIndicators.add('out_of_school_youth');
        }
        if (attendingSchool) {
          hhIndicators.add('attending_school');
          memIndicators.add('attending_school');
        }
        if (isFisherfolk) {
          hasFisherfolk = true;
          hhIndicators.add('fisherfolk');
          memIndicators.add('fisherfolk');
        }
        if (isFarmer) {
          hasFarmer = true;
          hhIndicators.add('farmer');
          memIndicators.add('farmer');
        }
        if (isUnemployed) {
          hhIndicators.add('unemployed');
          memIndicators.add('unemployed');
        }

        if (!isMale && mIdx === 1 && age <= 42 && pIdx === 0) {
          memIndicators.add('pregnant_or_lactating');
          hhIndicators.add('pregnant_or_lactating');
        }
        if (isUnder5 && poor) {
          memIndicators.add('unregistered_birth_lcr');
          hhIndicators.add('unregistered_birth_lcr');
        }
        if (poor && mIdx >= 2) {
          memIndicators.add('no_philsys_id');
          hhIndicators.add('no_philsys_id');
        }
        if (mIdx === 0 && !poor && pIdx === 2) {
          memIndicators.add('tvet_graduate_or_attending');
          hhIndicators.add('tvet_graduate_or_attending');
        }
        if (mIdx === 1 && !poor && pIdx === 3) {
          memIndicators.add('ofw_member');
          hhIndicators.add('ofw_member');
        }
        if (isSenior && poor && bIdx % 3 === 0) {
          memIndicators.add('non_literate');
          hhIndicators.add('non_literate');
        }
        if (isFisherfolk && poor) {
          memIndicators.add('underemployed');
          hhIndicators.add('underemployed');
        }
        if (hhIndicators.has('disaster_shock') && poor) {
          memIndicators.add('calamity_displaced');
          hhIndicators.add('calamity_displaced');
        }

        const firstName =
          mIdx === 0
            ? headFirstName
            : isMale
              ? FIRST_M[(globalIdx + mIdx) % FIRST_M.length]!
              : FIRST_F[(globalIdx + mIdx) % FIRST_F.length]!;

        const occupation = isFisherfolk
          ? 'Fisherfolk'
          : isFarmer
            ? 'Farmer'
            : isOsy
              ? 'Out-of-School Youth'
              : attendingSchool
                ? 'Student'
                : isUnemployed
                  ? 'Unemployed'
                  : mIdx === 0
                    ? 'Retail / Municipal Employee'
                    : 'Homemaker / Dependent';

        allMembers.push({
          memberId: `${hhId}-m${mIdx + 1}`,
          householdId: hhId,
          cbmsUuid,
          barangayGeoCode: brgy.barangayGeoCode,
          barangayName: brgy.barangayName,
          sitioPurok,
          husn,
          hsn,
          lineNumber: String(mIdx + 1).padStart(2, '0'),
          lastName,
          firstName,
          middleName: SURNAMES[(bIdx + mIdx + 3) % SURNAMES.length]!,
          suffix: '',
          sex: isMale ? 'Male' : 'Female',
          age,
          relationToHead: mIdx === 0 ? 'Head' : mIdx === 1 ? 'Spouse' : 'Child',
          isSeniorCitizen: isSenior,
          isPwd,
          isSoloParent,
          isOutOfSchoolYouth: isOsy,
          attendingSchool,
          isFisherfolk,
          isFarmer,
          isUnemployed,
          occupation,
          householdPoor: poor,
          fourPsBeneficiary,
          waiverConsented,
          longitude: lng,
          latitude: lat,
          matchedIndicators: Array.from(memIndicators),
        });
      }

      allHouseholds.push({
        id: hhId,
        cbmsUuid,
        husn,
        hsn,
        barangayGeoCode: brgy.barangayGeoCode,
        barangayName: brgy.barangayName,
        sitioPurok,
        houseNumber,
        headName: `${headFirstName} ${lastName}`,
        hhSize,
        males,
        females,
        longitude: lng,
        latitude: lat,
        waiverConsented,
        poor,
        nearPoor5,
        fourPsBeneficiary,
        electricity,
        internetAtHome,
        hasSeniorCitizen,
        hasPwd,
        hasSoloParent,
        hasOutOfSchoolYouth,
        hasFisherfolk,
        hasFarmer,
        foodInsecure: hhIndicators.has('food_insecure'),
        unimprovedWater: hhIndicators.has('unimproved_water'),
        makeshiftHousing: hhIndicators.has('makeshift_housing'),
        disasterShock: hhIndicators.has('disaster_shock'),
        matchedIndicators: Array.from(hhIndicators),
      });
    }
  }

  const searchClean = (query.search ?? '').trim().toLowerCase();
  const activeSexFilter: SexFilterMode = query.sexFilter ?? 'ALL';

  const matchesCriteria = (rowIndicators: readonly ReportIndicatorId[]): boolean => {
    if (query.criteria.length === 0) return true;
    const set = new Set(rowIndicators);
    if (query.matchMode === 'all') {
      return query.criteria.every((c) => set.has(c));
    }
    return query.criteria.some((c) => set.has(c));
  };

  const filteredMembers = allMembers.filter((mem) => {
    if (query.waiverOnly && !mem.waiverConsented) return false;
    if (activeSexFilter === 'MALE' && mem.sex !== 'Male') return false;
    if (activeSexFilter === 'FEMALE' && mem.sex !== 'Female') return false;
    if (!matchesCriteria(mem.matchedIndicators)) return false;
    if (searchClean) {
      const hay = `${mem.firstName} ${mem.lastName} ${mem.barangayName} ${mem.sitioPurok} ${mem.occupation} ${mem.husn}`.toLowerCase();
      if (!hay.includes(searchClean)) return false;
    }
    return true;
  });

  const hhIdsWithMatchingSex = new Set(
    allMembers
      .filter((m) =>
        activeSexFilter === 'MALE'
          ? m.sex === 'Male'
          : activeSexFilter === 'FEMALE'
            ? m.sex === 'Female'
            : true,
      )
      .map((m) => m.householdId),
  );

  const filteredHouseholds = allHouseholds.filter((hh) => {
    if (query.waiverOnly && !hh.waiverConsented) return false;
    if (activeSexFilter !== 'ALL' && !hhIdsWithMatchingSex.has(hh.id)) return false;
    if (!matchesCriteria(hh.matchedIndicators)) return false;
    if (searchClean) {
      const hay = `${hh.headName} ${hh.barangayName} ${hh.sitioPurok} ${hh.husn} ${hh.hsn}`.toLowerCase();
      if (!hay.includes(searchClean)) return false;
    }
    return true;
  });

  // Build Barangay Aggregated Summary Rows (Scaled to Municipal CBMS Totals)
  const barangayRows: BarangayAggregatedReportRow[] = SAN_JOSE_BARANGAYS.filter(
    (b) => query.barangayGeoCode === 'ALL' || b.barangayGeoCode === query.barangayGeoCode,
  )
    .map((b) => {
      const totalHouseholds = is2022
        ? Math.round(b.totalHouseholds2024 * 0.94)
        : b.totalHouseholds2024;
      const totalPopulation = is2022
        ? Math.round(b.totalPopulation2024 * 0.95)
        : b.totalPopulation2024;
      const totalMales = Math.round(totalPopulation * 0.512);
      const totalFemales = totalPopulation - totalMales;
      const poorRate = Number(
        (is2022 ? Math.min(62, b.poorRate2024 + 4.3) : b.poorRate2024).toFixed(1),
      );
      const nearPoor5Rate = Number(
        (is2022 ? Math.min(70, b.nearPoor5Rate2024 + 4.5) : b.nearPoor5Rate2024).toFixed(1),
      );
      const fourPsRate = Number(
        (is2022 ? b.fourPsRate2024 + 1.8 : b.fourPsRate2024).toFixed(1),
      );
      const electricityRate = Number(
        (is2022 ? Math.max(72, b.electricityRate2024 - 3.6) : b.electricityRate2024).toFixed(1),
      );
      const internetRate = Number(
        (is2022 ? Math.max(18, b.internetRate2024 - 9.4) : b.internetRate2024).toFixed(1),
      );

      const poorHouseholds = Math.round((poorRate / 100) * totalHouseholds);
      const nearPoor5Households = Math.round((nearPoor5Rate / 100) * totalHouseholds);
      const fourPsHouseholds = Math.round((fourPsRate / 100) * totalHouseholds);
      const no4psPoorHouseholds = Math.max(0, poorHouseholds - fourPsHouseholds);
      const noElectricityHouseholds = Math.max(
        0,
        totalHouseholds - Math.round((electricityRate / 100) * totalHouseholds),
      );
      const noInternetHouseholds = Math.max(
        0,
        totalHouseholds - Math.round((internetRate / 100) * totalHouseholds),
      );

      // Realistic sectoral counts derived from Barangay demographics & poverty profile
      const outOfSchoolYouthCount = Math.round(totalPopulation * (0.022 + (poorRate / 100) * 0.038));
      const householdsWithOsy = Math.round(outOfSchoolYouthCount * 0.84);
      const seniorCitizensCount = Math.round(totalPopulation * 0.088);
      const householdsWithSenior = Math.round(seniorCitizensCount * 0.78);
      const pwdCount = Math.round(totalPopulation * 0.024);
      const householdsWithPwd = Math.round(pwdCount * 0.91);
      const soloParentCount = Math.round(totalHouseholds * 0.064);
      const fisherfolkCount = Math.round(totalHouseholds * (0.14 + (poorRate / 100) * 0.18));
      const farmerCount = Math.round(totalHouseholds * (0.11 + (poorRate / 100) * 0.12));
      const unemployedCount = Math.round(totalPopulation * 0.036);
      const foodInsecureHouseholds = Math.round(poorHouseholds * 0.54);
      const unimprovedWaterHouseholds = Math.round(poorHouseholds * 0.38);
      const unimprovedSanitationHouseholds = Math.round(poorHouseholds * 0.21);
      const makeshiftHousingHouseholds = Math.round(poorHouseholds * 0.34);
      const disasterShockHouseholds = Math.round(totalHouseholds * 0.29);

      const attendingSchoolCount = Math.round(totalPopulation * 0.29);
      const nonLiterateCount = Math.round(totalPopulation * 0.015);
      const tvetCount = Math.round(totalPopulation * 0.048);
      const underemployedCount = Math.round(totalPopulation * 0.074);
      const ofwCount = Math.round(totalHouseholds * 0.055);
      const pregnantOrLactatingCount = Math.round(totalHouseholds * 0.052);
      const adult18PlusCount = Math.round(totalPopulation * 0.63);
      const childrenUnder5Count = Math.round(totalPopulation * 0.092);
      const youthSchoolAgeCount = Math.round(totalPopulation * 0.33);
      const unregisteredBirthCount = Math.round(totalPopulation * 0.012);
      const noPhilsysCount = Math.round(totalPopulation * 0.068);
      const calamityDisplacedCount = Math.round(disasterShockHouseholds * 0.22);

      // Exact Age-Sex Population Pyramid cohorts guaranteed to sum to totalMales / totalFemales
      const seniorSdd = splitCountBySexRatio(seniorCitizensCount, 0.45);
      const cohort04 = createSddCount(
        Math.round(totalMales * 0.094),
        Math.round(totalFemales * 0.09),
      );
      const cohort514 = createSddCount(
        Math.round(totalMales * 0.201),
        Math.round(totalFemales * 0.195),
      );
      const cohort1524 = createSddCount(
        Math.round(totalMales * 0.188),
        Math.round(totalFemales * 0.182),
      );
      const cohort2559 = createSddCount(
        Math.max(0, totalMales - cohort04.male - cohort514.male - cohort1524.male - seniorSdd.male),
        Math.max(
          0,
          totalFemales - cohort04.female - cohort514.female - cohort1524.female - seniorSdd.female,
        ),
      );

      const osySdd = splitCountBySexRatio(outOfSchoolYouthCount, 0.56);
      const attendingSdd = splitCountBySexRatio(attendingSchoolCount, 0.505);
      const nonLitSdd = splitCountBySexRatio(nonLiterateCount, 0.52);
      const tvetSdd = splitCountBySexRatio(tvetCount, 0.54);
      const pwdSdd = splitCountBySexRatio(pwdCount, 0.52);
      const soloParentSdd = splitCountBySexRatio(soloParentCount, 0.22);
      const pregnantLactatingSdd = createSddCount(0, pregnantOrLactatingCount, 0);
      const fisherfolkSdd = splitCountBySexRatio(fisherfolkCount, 0.82);
      const farmerSdd = splitCountBySexRatio(farmerCount, 0.68);
      const unemployedSdd = splitCountBySexRatio(unemployedCount, 0.54);
      const underemployedSdd = splitCountBySexRatio(underemployedCount, 0.58);
      const ofwSdd = splitCountBySexRatio(ofwCount, 0.46);

      const indicatorSdd: Partial<Record<ReportIndicatorId, SexDisaggregatedCount>> = {
        senior_citizen: seniorSdd,
        adult_18_plus: splitCountBySexRatio(adult18PlusCount, 0.508),
        children_under_5: cohort04,
        youth_school_age: splitCountBySexRatio(youthSchoolAgeCount, 0.515),
        solo_parent: soloParentSdd,
        pregnant_or_lactating: pregnantLactatingSdd,
        unregistered_birth_lcr: splitCountBySexRatio(unregisteredBirthCount, 0.51),
        no_philsys_id: splitCountBySexRatio(noPhilsysCount, 0.51),
        out_of_school_youth: osySdd,
        attending_school: attendingSdd,
        non_literate: nonLitSdd,
        tvet_graduate_or_attending: tvetSdd,
        pwd: pwdSdd,
        fisherfolk: fisherfolkSdd,
        farmer: farmerSdd,
        unemployed: unemployedSdd,
        underemployed: underemployedSdd,
        ofw_member: ofwSdd,
        calamity_displaced: splitCountBySexRatio(calamityDisplacedCount, 0.51),
      };

      const memberSdd: BarangayMemberSddBreakdown = {
        population: createSddCount(totalMales, totalFemales, 0),
        ageCohorts: {
          '0_4': cohort04,
          '5_14': cohort514,
          '15_24': cohort1524,
          '25_59': cohort2559,
          '60_plus': seniorSdd,
        },
        outOfSchoolYouth: osySdd,
        attendingSchool: attendingSdd,
        nonLiterate: nonLitSdd,
        tvet: tvetSdd,
        seniorCitizens: seniorSdd,
        pwd: pwdSdd,
        soloParents: soloParentSdd,
        pregnantOrLactating: pregnantLactatingSdd,
        fisherfolk: fisherfolkSdd,
        farmer: farmerSdd,
        unemployed: unemployedSdd,
        underemployed: underemployedSdd,
        ofw: ofwSdd,
        indicatorSdd,
      };

      const indicatorCounts: Record<string, number> = {
        poor: poorHouseholds,
        near_poor_5: nearPoor5Households,
        near_poor_10: Math.round(nearPoor5Households * 1.12),
        near_poor_15: Math.round(nearPoor5Households * 1.22),
        near_poor_20: Math.round(nearPoor5Households * 1.31),
        near_poor_25: Math.round(nearPoor5Households * 1.39),
        beneficiary_4ps: fourPsHouseholds,
        no_4ps_poor: no4psPoorHouseholds,
        socpen_beneficiary: Math.round(seniorCitizensCount * 0.58),
        aics_or_lgu_assistance: Math.round(poorHouseholds * 0.42),
        no_philhealth: Math.round(poorHouseholds * 0.19),
        out_of_school_youth: outOfSchoolYouthCount,
        attending_school: attendingSchoolCount,
        non_literate: nonLiterateCount,
        tvet_graduate_or_attending: tvetCount,
        senior_citizen: seniorCitizensCount,
        adult_18_plus: adult18PlusCount,
        children_under_5: childrenUnder5Count,
        youth_school_age: youthSchoolAgeCount,
        solo_parent: soloParentCount,
        pregnant_or_lactating: pregnantOrLactatingCount,
        unregistered_birth_lcr: unregisteredBirthCount,
        no_philsys_id: noPhilsysCount,
        pwd: pwdCount,
        sick_without_treatment: Math.round(poorHouseholds * 0.24),
        under5_mortality: Math.max(0, Math.round(poorHouseholds * 0.012)),
        fisherfolk: fisherfolkCount,
        farmer: farmerCount,
        unemployed: unemployedCount,
        underemployed: underemployedCount,
        ofw_member: ofwCount,
        calamity_displaced: calamityDisplacedCount,
        food_insecure: foodInsecureHouseholds,
        unbanked_household: Math.round(poorHouseholds * 0.68),
        unimproved_water: unimprovedWaterHouseholds,
        unimproved_sanitation: unimprovedSanitationHouseholds,
        makeshift_housing: makeshiftHousingHouseholds,
        informal_settler: Math.round(poorHouseholds * 0.14),
        no_electricity: noElectricityHouseholds,
        banca_owner: Math.round(fisherfolkCount * 0.62),
        no_internet: noInternetHouseholds,
        with_internet: totalHouseholds - noInternetHouseholds,
        no_puv_access: Math.round(totalHouseholds * 0.16),
        disaster_shock: disasterShockHouseholds,
        unaware_evacuation_center: Math.round(totalHouseholds * 0.08),
      };

      if (activeSexFilter !== 'ALL') {
        for (const c of query.criteria) {
          const orig = indicatorSdd[c];
          if (orig) {
            const scoped =
              activeSexFilter === 'MALE'
                ? createSddCount(orig.male, 0, 0)
                : createSddCount(0, orig.female, 0);
            indicatorSdd[c] = scoped;
            indicatorCounts[c] = scoped.total;
          }
        }
      }

      let matchingHouseholds = totalHouseholds;
      if (query.criteria.length > 0) {
        const counts = query.criteria.map((c) => {
          const sdd = indicatorSdd[c];
          if (sdd && activeSexFilter === 'MALE') return Math.min(totalHouseholds, sdd.male);
          if (sdd && activeSexFilter === 'FEMALE') return Math.min(totalHouseholds, sdd.female);
          return Math.min(totalHouseholds, indicatorCounts[c] ?? 0);
        });
        if (query.matchMode === 'all') {
          const minCount = Math.min(...counts);
          matchingHouseholds =
            query.criteria.length === 1
              ? minCount
              : Math.max(1, Math.round(minCount * Math.pow(0.72, query.criteria.length - 1)));
        } else {
          const sumCounts = counts.reduce((a, v) => a + v, 0);
          matchingHouseholds = Math.min(totalHouseholds, Math.round(sumCounts * 0.85));
        }
      }
      if (query.waiverOnly) {
        matchingHouseholds = Math.round(matchingHouseholds * 0.94);
      }

      const matchingRate =
        totalHouseholds > 0
          ? Number(((matchingHouseholds / totalHouseholds) * 100).toFixed(1))
          : 0;

      // Populate filter-scoped age cohorts on sample barangay rows so sample tests mirror live PostGIS
      const sampleMemberCriteria = query.criteria.filter(
        (c) => REPORT_INDICATOR_MAP.get(c)?.level === 'MEMBER',
      );
      if (query.criteria.length > 0 && sampleMemberCriteria.length === 0) {
        const hhRatio = totalHouseholds > 0 ? matchingHouseholds / totalHouseholds : 0;
        const scaleSdd = (src: SexDisaggregatedCount): SexDisaggregatedCount => {
          const m = activeSexFilter === 'FEMALE' ? 0 : Math.round(src.male * hhRatio);
          const f = activeSexFilter === 'MALE' ? 0 : Math.round(src.female * hhRatio);
          return createSddCount(m, f, 0);
        };
        const matchCohorts: Record<AgeSexCohortId, SexDisaggregatedCount> = {
          '0_4': scaleSdd(cohort04),
          '5_14': scaleSdd(cohort514),
          '15_24': scaleSdd(cohort1524),
          '25_59': scaleSdd(cohort2559),
          '60_plus': scaleSdd(seniorSdd),
        };
        memberSdd.ageCohorts = matchCohorts;
        memberSdd.matchingHouseholdResidents = sumSddCounts(Object.values(matchCohorts));
      } else if (sampleMemberCriteria.length > 0) {
        const buildIndicatorAgeCohorts = (
          cId: ReportIndicatorId,
          totalSdd: SexDisaggregatedCount,
        ): Record<AgeSexCohortId, SexDisaggregatedCount> => {
          const out = createEmptyAgeCohorts();
          const splitByWeights = (weights: Partial<Record<AgeSexCohortId, number>>) => {
            const keys = Object.keys(weights) as AgeSexCohortId[];
            let remM = totalSdd.male;
            let remF = totalSdd.female;
            keys.forEach((k, idx) => {
              if (idx === keys.length - 1) {
                out[k] = createSddCount(remM, remF, 0);
              } else {
                const w = weights[k] ?? 0;
                const m = Math.min(remM, Math.round(totalSdd.male * w));
                const f = Math.min(remF, Math.round(totalSdd.female * w));
                remM -= m;
                remF -= f;
                out[k] = createSddCount(m, f, 0);
              }
            });
          };
          if (cId === 'senior_citizen') {
            out['60_plus'] = totalSdd;
          } else if (cId === 'children_under_5') {
            out['0_4'] = totalSdd;
          } else if (cId === 'out_of_school_youth' || cId === 'youth_school_age') {
            splitByWeights({ '5_14': 0.35, '15_24': 0.65 });
          } else if (cId === 'adult_18_plus') {
            splitByWeights({ '15_24': 0.18, '25_59': 0.68, '60_plus': 0.14 });
          } else if (cId === 'non_literate') {
            splitByWeights({ '5_14': 0.15, '15_24': 0.15, '25_59': 0.4, '60_plus': 0.3 });
          } else {
            splitByWeights({
              '0_4': 0.05,
              '5_14': 0.14,
              '15_24': 0.16,
              '25_59': 0.47,
              '60_plus': 0.18,
            });
          }
          return out;
        };

        const indAgeMap: Partial<
          Record<ReportIndicatorId, Record<AgeSexCohortId, SexDisaggregatedCount>>
        > = {};
        for (const cId of sampleMemberCriteria) {
          indAgeMap[cId] = buildIndicatorAgeCohorts(
            cId,
            indicatorSdd[cId] ?? createSddCount(0, 0, 0),
          );
        }
        memberSdd.indicatorAgeCohorts = indAgeMap;
        memberSdd.ageCohorts = sumAgeCohorts(Object.values(indAgeMap));
      }

      const multiFamilyHouseholds = Math.round(totalHouseholds * 0.154);
      const totalFamilies = totalHouseholds + Math.round(multiFamilyHouseholds * 1.25);

      return {
        barangayGeoCode: b.barangayGeoCode,
        barangayName: b.barangayName,
        totalHouseholds,
        totalFamilies,
        multiFamilyHouseholds,
        totalPopulation,
        totalMales,
        totalFemales,
        totalUnspecifiedSex: 0,
        sexRatio: computeSexRatio(totalMales, totalFemales),
        memberSdd,
        matchingHouseholds,
        matchingRate,
        poorHouseholds,
        poorRate,
        nearPoor5Households,
        fourPsHouseholds,
        fourPsRate,
        no4psPoorHouseholds,
        outOfSchoolYouthCount,
        householdsWithOsy,
        attendingSchoolCount,
        nonLiterateCount,
        tvetCount,
        seniorCitizensCount,
        householdsWithSenior,
        pwdCount,
        householdsWithPwd,
        soloParentCount,
        fisherfolkCount,
        farmerCount,
        unemployedCount,
        underemployedCount,
        ofwCount,
        foodInsecureHouseholds,
        unimprovedWaterHouseholds,
        unimprovedSanitationHouseholds,
        makeshiftHousingHouseholds,
        noElectricityHouseholds,
        noInternetHouseholds,
        disasterShockHouseholds,
        indicatorCounts,
      };
    })
    .filter((r) => {
      if (!searchClean) return true;
      return (
        r.barangayName.toLowerCase().includes(searchClean) ||
        r.barangayGeoCode.toLowerCase().includes(searchClean)
      );
    });

  const limit = exportAll ? 50000 : (query.limit ?? 50);
  const offset = exportAll ? 0 : (query.offset ?? 0);

  const totalMatchingRows =
    query.reportType === 'BARANGAY_SUMMARY'
      ? barangayRows.length
      : query.reportType === 'HOUSEHOLD_ROSTER'
        ? filteredHouseholds.length
        : filteredMembers.length;

  const hhRosterPopSdd = createSddCount(
    filteredHouseholds.reduce((s, h) => s + h.males, 0),
    filteredHouseholds.reduce((s, h) => s + h.females, 0),
    filteredHouseholds.reduce(
      (s, h) => s + Math.max(0, h.hhSize - h.males - h.females),
      0,
    ),
  );

  const criteriaMatchCounts: Partial<Record<ReportIndicatorId, number>> = {};
  for (const cId of query.criteria) {
    if (query.reportType === 'BARANGAY_SUMMARY') {
      criteriaMatchCounts[cId] = barangayRows.reduce(
        (s, r) => s + (r.indicatorCounts[cId] ?? 0),
        0,
      );
    } else if (query.reportType === 'HOUSEHOLD_ROSTER') {
      if (canAccessMemberData(role) || REPORT_INDICATOR_MAP.get(cId)?.level === 'HOUSEHOLD') {
        criteriaMatchCounts[cId] = filteredHouseholds.filter((h) =>
          h.matchedIndicators.includes(cId),
        ).length;
      }
    } else {
      criteriaMatchCounts[cId] = filteredMembers.filter((m) =>
        m.matchedIndicators.includes(cId),
      ).length;
    }
  }

  const sddTotals: ReportSummarySddTotals =
    query.reportType === 'BARANGAY_SUMMARY'
      ? buildBarangaySummarySddTotals(barangayRows, query.criteria)
      : query.reportType === 'MEMBER_ROSTER'
        ? buildMemberRosterSddTotals(filteredMembers, query.criteria)
        : {
            population: hhRosterPopSdd,
            sexRatio: computeSexRatio(hhRosterPopSdd.male, hhRosterPopSdd.female),
            hasUnspecifiedSex: hhRosterPopSdd.unspecified > 0,
            outOfSchoolYouth: createSddCount(0, 0, 0),
            seniorCitizens: createSddCount(0, 0, 0),
            pwd: createSddCount(0, 0, 0),
            soloParents: createSddCount(0, 0, 0),
            fisherfolk: createSddCount(0, 0, 0),
            farmer: createSddCount(0, 0, 0),
            unemployed: createSddCount(0, 0, 0),
          };

  return {
    summary: {
      surveyYear: query.surveyYear,
      reportType: query.reportType,
      barangayGeoCode: query.barangayGeoCode,
      criteria: query.criteria,
      matchMode: query.matchMode,
      sexFilter: activeSexFilter,
      waiverOnly: Boolean(query.waiverOnly),
      usingSampleFallback: true,
      totalMatchingRows,
      totalHouseholdsCovered:
        query.reportType === 'BARANGAY_SUMMARY'
          ? barangayRows.reduce((s, r) => s + r.matchingHouseholds, 0)
          : query.reportType === 'MEMBER_ROSTER'
            ? new Set(filteredMembers.map((m) => m.householdId)).size
            : filteredHouseholds.length,
      totalPopulationCovered:
        query.reportType === 'BARANGAY_SUMMARY'
          ? barangayRows.reduce((s, r) => s + r.totalPopulation, 0)
          : query.reportType === 'MEMBER_ROSTER'
            ? filteredMembers.length
            : filteredHouseholds.reduce((s, r) => s + r.hhSize, 0),
      totalPoorHouseholds:
        query.reportType === 'BARANGAY_SUMMARY'
          ? barangayRows.reduce((s, r) => s + r.poorHouseholds, 0)
          : filteredHouseholds.filter((h) => h.poor).length,
      totalFourPsHouseholds:
        query.reportType === 'BARANGAY_SUMMARY'
          ? barangayRows.reduce((s, r) => s + r.fourPsHouseholds, 0)
          : filteredHouseholds.filter((h) => h.fourPsBeneficiary).length,
      totalOutOfSchoolYouth:
        query.reportType === 'BARANGAY_SUMMARY'
          ? barangayRows.reduce((s, r) => s + r.outOfSchoolYouthCount, 0)
          : filteredMembers.filter((m) => m.isOutOfSchoolYouth).length,
      totalSeniorCitizens:
        query.reportType === 'BARANGAY_SUMMARY'
          ? barangayRows.reduce((s, r) => s + r.seniorCitizensCount, 0)
          : filteredMembers.filter((m) => m.isSeniorCitizen).length,
      totalPwdMembers:
        query.reportType === 'BARANGAY_SUMMARY'
          ? barangayRows.reduce((s, r) => s + r.pwdCount, 0)
          : filteredMembers.filter((m) => m.isPwd).length,
      criteriaMatchCounts,
      sddTotals,
      prunedHouseholdTablesJoined: Array.from(householdTables),
      prunedMemberTablesJoined: Array.from(memberTables),
    },
    barangayRows:
      query.reportType === 'BARANGAY_SUMMARY'
        ? barangayRows.slice(offset, offset + limit)
        : undefined,
    householdRows:
      query.reportType === 'HOUSEHOLD_ROSTER'
        ? filteredHouseholds
            .slice(offset, offset + limit)
            .map((h) => sanitizeHouseholdRowForRole(h, role))
        : undefined,
    memberRows:
      query.reportType === 'MEMBER_ROSTER'
        ? filteredMembers.slice(offset, offset + limit)
        : undefined,
  };
}

