import {
  CBMS_REPORT_INDICATORS,
  REPORT_INDICATOR_MAP,
  canAccessMemberData,
  computeSexRatio,
  createEmptyAgeCohorts,
  createSddCount,
  getRequiredTablesForIndicators,
  hasUnspecifiedSex,
  type AgeSexCohortId,
  type BarangayAggregatedReportRow,
  type BarangayMemberSddBreakdown,
  type HouseholdReportRosterRow,
  type MemberReportRosterRow,
  type MemberSexLabel,
  type ReportFilterQuery,
  type ReportIndicatorId,
  type ReportPreviewResponse,
  type ReportPreviewSummary,
  type SexDisaggregatedCount,
  type SexFilterMode,
  type UserRole,
} from '@cbms/shared';
import { pool } from '../../db/kysely.js';
import {
  buildBarangaySummarySql,
  buildHouseholdRosterSql,
  buildMemberRosterSql,
  getHouseholdIndicatorSqlPredicate,
  getMemberIndicatorSqlPredicate,
  getSexFilterSqlCode,
  type HouseholdCursor,
  type MemberCursor,
} from './reports-sql.builder.js';
import {
  buildExportTabularRows,
  generateCsvReportString,
  generateExcelReportBuffer,
  getExportColumns,
  mapBarangayRowToExportRecord,
  mapHouseholdRowToExportRecord,
  mapMemberRowToExportRecord,
  sanitizeSpreadsheetCell,
  streamCsvReportToStream,
  streamExcelReportToStream,
  type StreamExportInput,
} from './reports-export.service.js';
import {
  buildBarangaySummarySddTotals,
  buildSampleReportData,
  countHouseholdFamiliesFromB02,
  evaluateHouseholdRowIndicator,
  sanitizeHouseholdRowForRole,
  splitCountBySexRatio,
} from './reports-sample.service.js';

export {
  CBMS_REPORT_INDICATORS,
  buildBarangaySummarySddTotals,
  buildBarangaySummarySql,
  buildExportTabularRows,
  buildHouseholdRosterSql,
  buildMemberRosterSql,
  buildSampleReportData,
  countHouseholdFamiliesFromB02,
  evaluateHouseholdRowIndicator,
  generateCsvReportString,
  generateExcelReportBuffer,
  getExportColumns,
  getHouseholdIndicatorSqlPredicate,
  getMemberIndicatorSqlPredicate,
  getSexFilterSqlCode,
  sanitizeHouseholdRowForRole,
  sanitizeSpreadsheetCell,
  splitCountBySexRatio,
  streamCsvReportToStream,
  streamExcelReportToStream,
};

const STREAM_CHUNK_SIZE = 1000;

function readSddFromRow(
  row: Record<string, unknown> | undefined,
  prefix: string,
): SexDisaggregatedCount {
  return createSddCount(
    Number(row?.[`${prefix}_m`] ?? 0),
    Number(row?.[`${prefix}_f`] ?? 0),
    Number(row?.[`${prefix}_u`] ?? 0),
  );
}

function mapRawBarangayRows(
  rows: Array<Record<string, unknown>>,
  query: ReportFilterQuery,
): BarangayAggregatedReportRow[] {
  const hasCriteria = query.criteria.length > 0;
  const activeSexFilter: SexFilterMode = query.sexFilter ?? 'ALL';
  const memberCriteriaIds = query.criteria.filter(
    (c) => REPORT_INDICATOR_MAP.get(c)?.level === 'MEMBER',
  );

  return rows.map((r) => {
    const totalHh = Number(r.total_households ?? 0);
    const poorHh = Number(r.poor_households ?? 0);
    const fourPsHh = Number(r.four_ps_households ?? 0);
    const matchingHh = Number(r.matching_households ?? 0);
    const hhOsy = Number(r.households_with_osy ?? 0);
    const hhSenior = Number(r.households_with_senior ?? 0);
    const hhPwd = Number(r.households_with_pwd ?? 0);

    const rawMemberPop = readSddFromRow(r, 'sdd_pop');
    const hasMemberRows = rawMemberPop.total > 0;
    const hhPopFallback = Number(r.total_population ?? 0);
    const hhMalesFallback = Number(r.total_males ?? 0);
    const hhFemalesFallback = Number(r.total_females ?? 0);
    const popSdd = hasMemberRows
      ? rawMemberPop
      : createSddCount(
          hhMalesFallback,
          hhFemalesFallback,
          Math.max(0, hhPopFallback - hhMalesFallback - hhFemalesFallback),
        );

    const ageCohorts: Record<AgeSexCohortId, SexDisaggregatedCount> = {
      '0_4': readSddFromRow(r, 'sdd_age_0_4'),
      '5_14': readSddFromRow(r, 'sdd_age_5_14'),
      '15_24': readSddFromRow(r, 'sdd_age_15_24'),
      '25_59': readSddFromRow(r, 'sdd_age_25_59'),
      '60_plus': readSddFromRow(r, 'sdd_age_60_plus'),
    };

    const osySdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_osy');
    const attendingSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_attending');
    const nonLitSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_non_lit');
    const tvetSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_tvet');
    const seniorSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_senior');
    const pwdSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_pwd');
    const soloParentSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_solo');
    const pregnantLactatingSdd = hasCriteria
      ? createSddCount(0, 0, 0)
      : readSddFromRow(r, 'sdd_preg_lact');
    const fisherfolkSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_fish');
    const farmerSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_farm');
    const unemployedSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_unemp');
    const underemployedSdd = hasCriteria
      ? createSddCount(0, 0, 0)
      : readSddFromRow(r, 'sdd_underemp');
    const ofwSdd = hasCriteria ? createSddCount(0, 0, 0) : readSddFromRow(r, 'sdd_ofw');

    const indicatorSdd: Partial<Record<ReportIndicatorId, SexDisaggregatedCount>> = hasCriteria
      ? {}
      : {
          out_of_school_youth: osySdd,
          attending_school: attendingSdd,
          non_literate: nonLitSdd,
          tvet_graduate_or_attending: tvetSdd,
          senior_citizen: seniorSdd,
          pwd: pwdSdd,
          solo_parent: soloParentSdd,
          pregnant_or_lactating: pregnantLactatingSdd,
          fisherfolk: fisherfolkSdd,
          farmer: farmerSdd,
          unemployed: unemployedSdd,
          underemployed: underemployedSdd,
          ofw_member: ofwSdd,
          children_under_5: ageCohorts['0_4'],
        };

    const indicatorAgeCohorts: Partial<
      Record<ReportIndicatorId, Record<AgeSexCohortId, SexDisaggregatedCount>>
    > = {};

    for (const c of memberCriteriaIds) {
      indicatorSdd[c] = readSddFromRow(r, `sdd_crit_${c}`);
      indicatorAgeCohorts[c] = {
        '0_4': readSddFromRow(r, `sdd_crit_age_${c}_0_4`),
        '5_14': readSddFromRow(r, `sdd_crit_age_${c}_5_14`),
        '15_24': readSddFromRow(r, `sdd_crit_age_${c}_15_24`),
        '25_59': readSddFromRow(r, `sdd_crit_age_${c}_25_59`),
        '60_plus': readSddFromRow(r, `sdd_crit_age_${c}_60_plus`),
      };
    }

    const isHouseholdOnlyCriteria = hasCriteria && memberCriteriaIds.length === 0;
    const matchingHouseholdResidents = isHouseholdOnlyCriteria
      ? readSddFromRow(r, 'sdd_match_hh_pop')
      : undefined;

    const memberSdd: BarangayMemberSddBreakdown = {
      population: popSdd,
      ...(matchingHouseholdResidents ? { matchingHouseholdResidents } : {}),
      ageCohorts,
      outOfSchoolYouth: indicatorSdd.out_of_school_youth ?? osySdd,
      attendingSchool: indicatorSdd.attending_school ?? attendingSdd,
      nonLiterate: indicatorSdd.non_literate ?? nonLitSdd,
      tvet: indicatorSdd.tvet_graduate_or_attending ?? tvetSdd,
      seniorCitizens: indicatorSdd.senior_citizen ?? seniorSdd,
      pwd: indicatorSdd.pwd ?? pwdSdd,
      soloParents: indicatorSdd.solo_parent ?? soloParentSdd,
      pregnantOrLactating: indicatorSdd.pregnant_or_lactating ?? pregnantLactatingSdd,
      fisherfolk: indicatorSdd.fisherfolk ?? fisherfolkSdd,
      farmer: indicatorSdd.farmer ?? farmerSdd,
      unemployed: indicatorSdd.unemployed ?? unemployedSdd,
      underemployed: indicatorSdd.underemployed ?? underemployedSdd,
      ofw: indicatorSdd.ofw_member ?? ofwSdd,
      indicatorSdd,
      ...(memberCriteriaIds.length > 0 ? { indicatorAgeCohorts } : {}),
    };

    const toRate = (n: number) => (totalHh > 0 ? Number(((n / totalHh) * 100).toFixed(1)) : 0);

    const osyCount = hasMemberRows ? memberSdd.outOfSchoolYouth.total : hhOsy;
    const seniorCount = hasMemberRows ? memberSdd.seniorCitizens.total : hhSenior;
    const pwdCount = hasMemberRows ? memberSdd.pwd.total : hhPwd;
    const soloParentCount = hasMemberRows
      ? memberSdd.soloParents.total
      : Number(r.solo_parent_count ?? 0);
    const fisherfolkCount = hasMemberRows
      ? memberSdd.fisherfolk.total
      : Number(r.fisherfolk_count ?? 0);
    const farmerCount = hasMemberRows ? memberSdd.farmer.total : Number(r.farmer_count ?? 0);
    const unemployedCount = hasMemberRows
      ? memberSdd.unemployed.total
      : Number(r.unemployed_count ?? 0);
    const attendingSchoolCount = hasMemberRows
      ? memberSdd.attendingSchool.total
      : Number(r.attending_school_count ?? 0);
    const nonLiterateCount = hasMemberRows
      ? memberSdd.nonLiterate.total
      : Number(r.non_literate_count ?? 0);
    const tvetCount = hasMemberRows ? memberSdd.tvet.total : Number(r.tvet_count ?? 0);
    const underemployedCount = hasMemberRows
      ? memberSdd.underemployed.total
      : Number(r.underemployed_count ?? 0);
    const ofwCount = hasMemberRows ? memberSdd.ofw.total : Number(r.ofw_count ?? 0);

    const indicatorCounts: Record<string, number> = hasCriteria
      ? {}
      : {
          poor: poorHh,
          near_poor_5: Number(r.near_poor_5_households ?? 0),
          beneficiary_4ps: fourPsHh,
          no_4ps_poor: Number(r.no_4ps_poor_households ?? 0),
          out_of_school_youth: osyCount,
          attending_school: attendingSchoolCount,
          non_literate: nonLiterateCount,
          tvet_graduate_or_attending: tvetCount,
          senior_citizen: seniorCount,
          pwd: pwdCount,
          solo_parent: soloParentCount,
          fisherfolk: fisherfolkCount,
          farmer: farmerCount,
          unemployed: unemployedCount,
          underemployed: underemployedCount,
          ofw_member: ofwCount,
          food_insecure: Number(r.food_insecure_households ?? 0),
          unimproved_water: Number(r.unimproved_water_households ?? 0),
          unimproved_sanitation: Number(r.unimproved_sanitation_households ?? 0),
          makeshift_housing: Number(r.makeshift_housing_households ?? 0),
          no_electricity: Number(r.no_electricity_households ?? 0),
          no_internet: Number(r.no_internet_households ?? 0),
          disaster_shock: Number(r.disaster_shock_households ?? 0),
        };

    for (const c of query.criteria) {
      const meta = REPORT_INDICATOR_MAP.get(c);
      if (meta?.level === 'MEMBER' && hasMemberRows && indicatorSdd[c]) {
        const sdd = indicatorSdd[c]!;
        indicatorCounts[c] =
          activeSexFilter === 'MALE'
            ? sdd.male
            : activeSexFilter === 'FEMALE'
              ? sdd.female
              : sdd.total;
      } else {
        indicatorCounts[c] = Number(r[`crit_${c}`] ?? 0);
      }
    }

    return {
      barangayGeoCode: String(r.barangay_geo_code),
      barangayName: String(r.barangay_name),
      totalHouseholds: totalHh,
      totalFamilies: Number(r.total_families ?? 0),
      multiFamilyHouseholds: Number(r.multi_family_households ?? 0),
      totalPopulation: popSdd.total,
      totalMales: popSdd.male,
      totalFemales: popSdd.female,
      totalUnspecifiedSex: popSdd.unspecified,
      sexRatio: computeSexRatio(popSdd.male, popSdd.female),
      memberSdd,
      matchingHouseholds: matchingHh,
      matchingRate: toRate(matchingHh),
      poorHouseholds: hasCriteria ? (indicatorCounts.poor ?? 0) : poorHh,
      poorRate: toRate(hasCriteria ? (indicatorCounts.poor ?? 0) : poorHh),
      nearPoor5Households: hasCriteria
        ? (indicatorCounts.near_poor_5 ?? 0)
        : Number(r.near_poor_5_households ?? 0),
      fourPsHouseholds: hasCriteria ? (indicatorCounts.beneficiary_4ps ?? 0) : fourPsHh,
      fourPsRate: toRate(hasCriteria ? (indicatorCounts.beneficiary_4ps ?? 0) : fourPsHh),
      no4psPoorHouseholds: hasCriteria
        ? (indicatorCounts.no_4ps_poor ?? 0)
        : Number(r.no_4ps_poor_households ?? 0),
      outOfSchoolYouthCount: osyCount,
      householdsWithOsy: hhOsy,
      attendingSchoolCount,
      nonLiterateCount,
      tvetCount,
      seniorCitizensCount: seniorCount,
      householdsWithSenior: hhSenior,
      pwdCount,
      householdsWithPwd: hhPwd,
      soloParentCount,
      fisherfolkCount,
      farmerCount,
      unemployedCount,
      underemployedCount,
      ofwCount,
      foodInsecureHouseholds: Number(r.food_insecure_households ?? 0),
      unimprovedWaterHouseholds: Number(r.unimproved_water_households ?? 0),
      unimprovedSanitationHouseholds: Number(r.unimproved_sanitation_households ?? 0),
      makeshiftHousingHouseholds: Number(r.makeshift_housing_households ?? 0),
      noElectricityHouseholds: Number(r.no_electricity_households ?? 0),
      noInternetHouseholds: Number(r.no_internet_households ?? 0),
      disasterShockHouseholds: Number(r.disaster_shock_households ?? 0),
      indicatorCounts,
    };
  });
}

function mapRawHouseholdRow(
  r: Record<string, unknown>,
  query: ReportFilterQuery,
  role: UserRole,
): HouseholdReportRosterRow {
  const includeMemberData = canAccessMemberData(role);
  const visibleCriteria = includeMemberData
    ? query.criteria
    : query.criteria.filter((c) => REPORT_INDICATOR_MAP.get(c)?.level === 'HOUSEHOLD');

  const matched: ReportIndicatorId[] = [];
  for (const c of visibleCriteria) {
    if (Boolean(r[`crit_match_${c}`])) {
      matched.push(c);
    }
  }
  const has = (id: ReportIndicatorId) => matched.includes(id);

  const row: HouseholdReportRosterRow = {
    id: String(r.id),
    cbmsUuid: String(r.cbms_uuid),
    husn: String(r.husn),
    hsn: String(r.hsn),
    barangayGeoCode: String(r.barangay_geo_code),
    barangayName: String(r.barangay_name),
    sitioPurok: String(r.sitio_purok),
    houseNumber: String(r.house_number),
    headName: String(r.head_name ?? '').trim() || 'Household Head',
    hhSize: Number(r.hh_size ?? 1),
    males: Number(r.males ?? 0),
    females: Number(r.females ?? 0),
    longitude: r.longitude !== null && r.longitude !== undefined ? Number(r.longitude) : null,
    latitude: r.latitude !== null && r.latitude !== undefined ? Number(r.latitude) : null,
    waiverConsented: Boolean(r.waiver_consented),
    poor: has('poor'),
    nearPoor5: has('near_poor_5'),
    fourPsBeneficiary: has('beneficiary_4ps'),
    electricity: !has('no_electricity'),
    internetAtHome: has('with_internet'),
    hasSeniorCitizen: has('senior_citizen'),
    hasPwd: has('pwd'),
    hasSoloParent: has('solo_parent'),
    hasOutOfSchoolYouth: has('out_of_school_youth'),
    hasFisherfolk: has('fisherfolk'),
    hasFarmer: has('farmer'),
    foodInsecure: has('food_insecure'),
    unimprovedWater: has('unimproved_water'),
    makeshiftHousing: has('makeshift_housing'),
    disasterShock: has('disaster_shock'),
    matchedIndicators: matched,
  };

  return sanitizeHouseholdRowForRole(row, role);
}

function mapRawMemberRow(
  r: Record<string, unknown>,
  query: ReportFilterQuery,
): MemberReportRosterRow {
  const matched: ReportIndicatorId[] = [];
  for (const c of query.criteria) {
    if (Boolean(r[`crit_match_${c}`])) {
      matched.push(c);
    }
  }
  const has = (id: ReportIndicatorId) => matched.includes(id);
  const normalizedSex: MemberSexLabel =
    r.sex === 'Male' ? 'Male' : r.sex === 'Female' ? 'Female' : 'Unspecified';

  return {
    memberId: String(r.member_id),
    householdId: String(r.household_id),
    cbmsUuid: String(r.cbms_uuid),
    barangayGeoCode: String(r.barangay_geo_code),
    barangayName: String(r.barangay_name),
    sitioPurok: String(r.sitio_purok),
    husn: String(r.husn),
    hsn: String(r.hsn),
    lineNumber: String(r.line_number),
    lastName: String(r.last_name),
    firstName: String(r.first_name),
    middleName: String(r.middle_name),
    suffix: String(r.suffix),
    sex: normalizedSex,
    age: Number(r.age ?? 0),
    relationToHead: String(r.relation_to_head),
    isSeniorCitizen: has('senior_citizen'),
    isPwd: has('pwd'),
    isSoloParent: has('solo_parent'),
    isOutOfSchoolYouth: has('out_of_school_youth'),
    attendingSchool: has('attending_school'),
    isFisherfolk: has('fisherfolk'),
    isFarmer: has('farmer'),
    isUnemployed: has('unemployed'),
    occupation: has('fisherfolk')
      ? 'Fisherfolk'
      : has('farmer')
        ? 'Farmer'
        : has('unemployed')
          ? 'Unemployed'
          : '',
    householdPoor: has('poor'),
    fourPsBeneficiary: has('beneficiary_4ps'),
    waiverConsented: Boolean(r.waiver_consented),
    longitude: null,
    latitude: null,
    matchedIndicators: matched,
  };
}

async function fetchHouseholdSummary(
  query: ReportFilterQuery,
  role: UserRole,
): Promise<ReportPreviewSummary> {
  const { householdTables, memberTables } = getRequiredTablesForIndicators(query.criteria);
  const includeMemberData = canAccessMemberData(role);
  const visibleCriteria = includeMemberData
    ? query.criteria
    : query.criteria.filter((c) => REPORT_INDICATOR_MAP.get(c)?.level === 'HOUSEHOLD');

  const summaryBuilt = buildHouseholdRosterSql(query, role, { summaryOnly: true });
  const res = await pool.query(summaryBuilt.sql, summaryBuilt.params);
  const row = (res.rows[0] ?? {}) as Record<string, unknown>;

  const totalMatching = Number(row.total_matching ?? 0);
  const totalMatchPop = Number(row.total_match_pop ?? 0);
  const totalMatchMales = Number(row.total_match_males ?? 0);
  const totalMatchFemales = Number(row.total_match_females ?? 0);
  const hhRosterPopSdd = createSddCount(
    totalMatchMales,
    totalMatchFemales,
    Math.max(0, totalMatchPop - totalMatchMales - totalMatchFemales),
  );

  const criteriaMatchCounts: Partial<Record<ReportIndicatorId, number>> = {};
  for (const c of visibleCriteria) {
    criteriaMatchCounts[c] = Number(row[`crit_cnt_${c}`] ?? 0);
  }

  return {
    surveyYear: query.surveyYear,
    reportType: 'HOUSEHOLD_ROSTER',
    barangayGeoCode: query.barangayGeoCode,
    criteria: query.criteria,
    matchMode: query.matchMode,
    sexFilter: query.sexFilter ?? 'ALL',
    waiverOnly: Boolean(query.waiverOnly),
    usingSampleFallback: false,
    totalMatchingRows: totalMatching,
    totalHouseholdsCovered: totalMatching,
    totalPopulationCovered: totalMatchPop,
    totalPoorHouseholds: criteriaMatchCounts.poor ?? 0,
    totalFourPsHouseholds: criteriaMatchCounts.beneficiary_4ps ?? 0,
    totalOutOfSchoolYouth: criteriaMatchCounts.out_of_school_youth ?? 0,
    totalSeniorCitizens: criteriaMatchCounts.senior_citizen ?? 0,
    totalPwdMembers: criteriaMatchCounts.pwd ?? 0,
    criteriaMatchCounts,
    sddTotals: {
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
    },
    prunedHouseholdTablesJoined: Array.from(householdTables),
    prunedMemberTablesJoined: Array.from(memberTables),
  };
}

async function fetchMemberSummary(query: ReportFilterQuery): Promise<ReportPreviewSummary> {
  const { householdTables, memberTables } = getRequiredTablesForIndicators(query.criteria);
  const summaryBuilt = buildMemberRosterSql(query, { summaryOnly: true });
  const res = await pool.query(summaryBuilt.sql, summaryBuilt.params);
  const row = (res.rows[0] ?? {}) as Record<string, unknown>;

  const totalMatching = Number(row.total_matching ?? 0);
  const totalHouseholdsCovered = Number(row.total_households_covered ?? 0);
  const memPopSdd = createSddCount(
    Number(row.total_match_male ?? 0),
    Number(row.total_match_female ?? 0),
    Number(row.total_match_unspec ?? 0),
  );

  const ageCohorts: Record<AgeSexCohortId, SexDisaggregatedCount> = {
    '0_4': readSddFromRow(row, 'age_0_4'),
    '5_14': readSddFromRow(row, 'age_5_14'),
    '15_24': readSddFromRow(row, 'age_15_24'),
    '25_59': readSddFromRow(row, 'age_25_59'),
    '60_plus': readSddFromRow(row, 'age_60_plus'),
  };

  const indicatorSdd: Partial<Record<ReportIndicatorId, SexDisaggregatedCount>> = {};
  const indicatorAgeCohorts: Partial<
    Record<ReportIndicatorId, Record<AgeSexCohortId, SexDisaggregatedCount>>
  > = {};
  const criteriaMatchCounts: Partial<Record<ReportIndicatorId, number>> = {};
  const memberCriteriaIds = query.criteria.filter(
    (c) => REPORT_INDICATOR_MAP.get(c)?.level === 'MEMBER',
  );

  for (const c of query.criteria) {
    const sdd = readSddFromRow(row, `crit_sdd_${c}`);
    indicatorSdd[c] = sdd;
    criteriaMatchCounts[c] = sdd.total;
    if (REPORT_INDICATOR_MAP.get(c)?.level === 'MEMBER') {
      indicatorAgeCohorts[c] = {
        '0_4': readSddFromRow(row, `crit_age_${c}_0_4`),
        '5_14': readSddFromRow(row, `crit_age_${c}_5_14`),
        '15_24': readSddFromRow(row, `crit_age_${c}_15_24`),
        '25_59': readSddFromRow(row, `crit_age_${c}_25_59`),
        '60_plus': readSddFromRow(row, `crit_age_${c}_60_plus`),
      };
    }
  }

  const ageCohortScope =
    query.criteria.length === 0
      ? 'ALL_POPULATION'
      : memberCriteriaIds.length > 0
        ? 'PER_MEMBER_INDICATOR'
        : 'MATCHING_HOUSEHOLDS';

  const zero = createSddCount(0, 0, 0);
  const osySdd = indicatorSdd.out_of_school_youth ?? zero;
  const seniorSdd = indicatorSdd.senior_citizen ?? zero;
  const pwdSdd = indicatorSdd.pwd ?? zero;
  const soloSdd = indicatorSdd.solo_parent ?? zero;
  const fishSdd = indicatorSdd.fisherfolk ?? zero;
  const farmSdd = indicatorSdd.farmer ?? zero;
  const unempSdd = indicatorSdd.unemployed ?? zero;

  return {
    surveyYear: query.surveyYear,
    reportType: 'MEMBER_ROSTER',
    barangayGeoCode: query.barangayGeoCode,
    criteria: query.criteria,
    matchMode: query.matchMode,
    sexFilter: query.sexFilter ?? 'ALL',
    waiverOnly: Boolean(query.waiverOnly),
    usingSampleFallback: false,
    totalMatchingRows: totalMatching,
    totalHouseholdsCovered,
    totalPopulationCovered: totalMatching,
    totalPoorHouseholds: criteriaMatchCounts.poor ?? 0,
    totalFourPsHouseholds: criteriaMatchCounts.beneficiary_4ps ?? 0,
    totalOutOfSchoolYouth: osySdd.total,
    totalSeniorCitizens: seniorSdd.total,
    totalPwdMembers: pwdSdd.total,
    criteriaMatchCounts,
    sddTotals: {
      population: memPopSdd,
      ...(ageCohortScope === 'MATCHING_HOUSEHOLDS'
        ? { matchingHouseholdResidents: memPopSdd }
        : {}),
      sexRatio: computeSexRatio(memPopSdd.male, memPopSdd.female),
      hasUnspecifiedSex: hasUnspecifiedSex([
        memPopSdd,
        ...Object.values(ageCohorts),
        ...Object.values(indicatorSdd),
      ]),
      outOfSchoolYouth: osySdd,
      seniorCitizens: seniorSdd,
      pwd: pwdSdd,
      soloParents: soloSdd,
      fisherfolk: fishSdd,
      farmer: farmSdd,
      unemployed: unempSdd,
      ageCohortScope,
      ageCohorts,
      indicatorSdd,
      ...(memberCriteriaIds.length > 0 ? { indicatorAgeCohorts } : {}),
    },
    prunedHouseholdTablesJoined: Array.from(householdTables),
    prunedMemberTablesJoined: Array.from(memberTables),
  };
}

/**
 * Executes the live PostGIS / PostgreSQL CBMS Report query directly against the database
 * with true selective section join pruning and full-dataset summary KPIs.
 */
export async function executeReportQuery(
  query: ReportFilterQuery,
  exportAll = false,
  role: UserRole = 'ADMIN',
): Promise<ReportPreviewResponse> {
  if (query.reportType === 'BARANGAY_SUMMARY') {
    const built = buildBarangaySummarySql(query);
    const brgyRes = await pool.query(built.sql, built.params);
    const barangayRows = mapRawBarangayRows(
      brgyRes.rows as Array<Record<string, unknown>>,
      query,
    );
    const sddTotals = buildBarangaySummarySddTotals(barangayRows, query.criteria);

    const criteriaMatchCounts: Partial<Record<ReportIndicatorId, number>> = {};
    for (const c of query.criteria) {
      criteriaMatchCounts[c] = barangayRows.reduce(
        (s, r) => s + (r.indicatorCounts[c] ?? 0),
        0,
      );
    }

    return {
      summary: {
        surveyYear: query.surveyYear,
        reportType: 'BARANGAY_SUMMARY',
        barangayGeoCode: query.barangayGeoCode,
        criteria: query.criteria,
        matchMode: query.matchMode,
        sexFilter: query.sexFilter ?? 'ALL',
        waiverOnly: Boolean(query.waiverOnly),
        usingSampleFallback: false,
        totalMatchingRows: barangayRows.length,
        totalHouseholdsCovered: barangayRows.reduce((s, r) => s + r.matchingHouseholds, 0),
        totalPopulationCovered: barangayRows.reduce((s, r) => s + r.totalPopulation, 0),
        totalPoorHouseholds: barangayRows.reduce((s, r) => s + r.poorHouseholds, 0),
        totalFourPsHouseholds: barangayRows.reduce((s, r) => s + r.fourPsHouseholds, 0),
        totalOutOfSchoolYouth: barangayRows.reduce((s, r) => s + r.outOfSchoolYouthCount, 0),
        totalSeniorCitizens: barangayRows.reduce((s, r) => s + r.seniorCitizensCount, 0),
        totalPwdMembers: barangayRows.reduce((s, r) => s + r.pwdCount, 0),
        criteriaMatchCounts,
        sddTotals,
        prunedHouseholdTablesJoined: built.joinedHouseholdTables,
        prunedMemberTablesJoined: built.joinedMemberTables,
      },
      barangayRows,
    };
  }

  if (query.reportType === 'HOUSEHOLD_ROSTER') {
    const limit = exportAll ? 50000 : (query.limit ?? 50);
    const offset = exportAll ? 0 : (query.offset ?? 0);
    const [summary, hhRes] = await Promise.all([
      fetchHouseholdSummary(query, role),
      (() => {
        const built = buildHouseholdRosterSql(query, role, { limit, offset });
        return pool.query(built.sql, built.params);
      })(),
    ]);

    const householdRows = (hhRes.rows as Array<Record<string, unknown>>).map((r) =>
      mapRawHouseholdRow(r, query, role),
    );

    return { summary, householdRows };
  }

  // MEMBER_ROSTER
  const limit = exportAll ? 50000 : (query.limit ?? 50);
  const offset = exportAll ? 0 : (query.offset ?? 0);
  const [summary, memRes] = await Promise.all([
    fetchMemberSummary(query),
    (() => {
      const built = buildMemberRosterSql(query, { limit, offset });
      return pool.query(built.sql, built.params);
    })(),
  ]);

  const memberRows = (memRes.rows as Array<Record<string, unknown>>).map((r) =>
    mapRawMemberRow(r, query),
  );

  return { summary, memberRows };
}

/**
 * Prepares a bounded-memory streaming export against live PostgreSQL using 1,000-row
 * keyset-paginated chunks (zero silent 50,000-row truncation and O(1) heap footprint).
 */
export async function prepareReportStreamExport(
  query: ReportFilterQuery,
  role: UserRole = 'ADMIN',
): Promise<StreamExportInput> {
  if (query.reportType === 'BARANGAY_SUMMARY') {
    const res = await executeReportQuery(query, true, role);
    const barangayRows = res.barangayRows ?? [];
    const showUnspecified = Boolean(res.summary.sddTotals?.hasUnspecifiedSex);
    const mapped = barangayRows.map((r) =>
      mapBarangayRowToExportRecord(r, query, showUnspecified),
    );

    async function* singleChunk(): AsyncGenerator<Array<Record<string, string | number>>> {
      if (mapped.length > 0) yield mapped;
    }

    return {
      summary: res.summary,
      query,
      role,
      barangayRows,
      rowChunks: singleChunk(),
    };
  }

  if (query.reportType === 'HOUSEHOLD_ROSTER') {
    const summary = await fetchHouseholdSummary(query, role);

    async function* hhChunks(): AsyncGenerator<Array<Record<string, string | number>>> {
      let cursor: HouseholdCursor | undefined;
      while (true) {
        const built = buildHouseholdRosterSql(query, role, {
          limit: STREAM_CHUNK_SIZE,
          afterCursor: cursor,
        });
        const chunkRes = await pool.query(built.sql, built.params);
        if (chunkRes.rows.length === 0) break;

        const mappedRows = (chunkRes.rows as Array<Record<string, unknown>>).map((r) =>
          mapHouseholdRowToExportRecord(mapRawHouseholdRow(r, query, role), query, role),
        );
        yield mappedRows;

        if (chunkRes.rows.length < STREAM_CHUNK_SIZE) break;
        const last = chunkRes.rows[chunkRes.rows.length - 1] as Record<string, unknown>;
        cursor = {
          barangayGeoCode: String(last.barangay_geo_code),
          husn: String(last.husn ?? ''),
          id: String(last.id),
        };
      }
    }

    return {
      summary,
      query,
      role,
      rowChunks: hhChunks(),
    };
  }

  // MEMBER_ROSTER
  const summary = await fetchMemberSummary(query);

  async function* memChunks(): AsyncGenerator<Array<Record<string, string | number>>> {
    let cursor: MemberCursor | undefined;
    while (true) {
      const built = buildMemberRosterSql(query, {
        limit: STREAM_CHUNK_SIZE,
        afterCursor: cursor,
      });
      const chunkRes = await pool.query(built.sql, built.params);
      if (chunkRes.rows.length === 0) break;

      const mappedRows = (chunkRes.rows as Array<Record<string, unknown>>).map((r) =>
        mapMemberRowToExportRecord(mapRawMemberRow(r, query), query),
      );
      yield mappedRows;

      if (chunkRes.rows.length < STREAM_CHUNK_SIZE) break;
      const last = chunkRes.rows[chunkRes.rows.length - 1] as Record<string, unknown>;
      cursor = {
        barangayGeoCode: String(last.barangay_geo_code),
        husn: String(last.husn ?? ''),
        lineNumber: String(last.line_number),
        memberId: String(last.member_id),
      };
    }
  }

  return {
    summary,
    query,
    role,
    rowChunks: memChunks(),
  };
}
