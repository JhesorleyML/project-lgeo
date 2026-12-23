import {
  REPORT_INDICATOR_MAP,
  canAccessMemberData,
  getRequiredTablesForIndicators,
  type AgeSexCohortId,
  type ReportFilterQuery,
  type ReportIndicatorId,
  type SexFilterMode,
  type UserRole,
} from '@cbms/shared';

const AGE_COHORT_SQL_SPECS: ReadonlyArray<{ id: AgeSexCohortId; pred: string }> = [
  { id: '0_4', pred: 'mdc.a05_age >= 0 AND mdc.a05_age <= 4' },
  { id: '5_14', pred: 'mdc.a05_age BETWEEN 5 AND 14' },
  { id: '15_24', pred: 'mdc.a05_age BETWEEN 15 AND 24' },
  { id: '25_59', pred: 'mdc.a05_age BETWEEN 25 AND 59' },
  { id: '60_plus', pred: 'mdc.a05_age >= 60' },
];

export function buildHouseholdTableJoins(
  tables: ReadonlySet<string>,
  householdAlias = 'h',
): string {
  const joinMap: Readonly<Record<string, string>> = {
    household_poverty: `LEFT JOIN public.household_poverty hp ON hp.household_id = ${householdAlias}.id`,
    household_social_protection: `LEFT JOIN public.household_social_protection hsp ON hsp.household_id = ${householdAlias}.id`,
    household_food_security: `LEFT JOIN public.household_food_security hfs ON hfs.household_id = ${householdAlias}.id`,
    household_financial_accounts: `LEFT JOIN public.household_financial_accounts hfa ON hfa.household_id = ${householdAlias}.id`,
    household_health: `LEFT JOIN public.household_health hh_health ON hh_health.household_id = ${householdAlias}.id`,
    household_wash: `LEFT JOIN public.household_wash hw ON hw.household_id = ${householdAlias}.id`,
    household_housing: `LEFT JOIN public.household_housing hho ON hho.household_id = ${householdAlias}.id`,
    household_assets: `LEFT JOIN public.household_assets ha ON ha.household_id = ${householdAlias}.id`,
    household_connectivity_safety: `LEFT JOIN public.household_connectivity_safety hcs ON hcs.household_id = ${householdAlias}.id`,
    household_disaster_shocks: `LEFT JOIN public.household_disaster_shocks hds ON hds.household_id = ${householdAlias}.id`,
  };
  const order = [
    'household_poverty',
    'household_social_protection',
    'household_food_security',
    'household_financial_accounts',
    'household_health',
    'household_wash',
    'household_housing',
    'household_assets',
    'household_connectivity_safety',
    'household_disaster_shocks',
  ];
  return order
    .filter((tbl) => tables.has(tbl))
    .map((tbl) => joinMap[tbl]!)
    .join('\n        ');
}

export function buildMemberTableJoins(
  tables: ReadonlySet<string>,
  memberAlias = 'hm',
): string {
  const joinMap: Record<string, string> = {
    member_demographics_core: `LEFT JOIN public.member_demographics_core mdc ON mdc.member_id = ${memberAlias}.id`,
    member_demographics_other: `LEFT JOIN public.member_demographics_other mdo ON mdo.member_id = ${memberAlias}.id`,
    member_migration: `LEFT JOIN public.member_migration mm ON mm.member_id = ${memberAlias}.id`,
    member_education: `LEFT JOIN public.member_education med ON med.member_id = ${memberAlias}.id`,
    member_economics: `LEFT JOIN public.member_economics mec ON mec.member_id = ${memberAlias}.id`,
  };
  const order = [
    'member_demographics_core',
    'member_demographics_other',
    'member_migration',
    'member_education',
    'member_economics',
  ];
  return order
    .filter((tbl) => tables.has(tbl))
    .map((tbl) => joinMap[tbl]!)
    .join('\n      ');
}

/**
 * Maps an API SexFilterMode to the canonical CBMS Section A `a03_sex` code (`1=Male`, `2=Female`).
 */
export function getSexFilterSqlCode(sexFilter?: SexFilterMode): 1 | 2 | null {
  if (sexFilter === 'MALE') return 1;
  if (sexFilter === 'FEMALE') return 2;
  return null;
}

/**
 * Returns a parameterized-safe SQL boolean predicate for a given ReportIndicatorId
 * when evaluated at the HOUSEHOLD grain (using EXISTS semijoins for member-level tables
 * per AGENTS.md §5).
 */
export function getHouseholdIndicatorSqlPredicate(
  indicatorId: ReportIndicatorId,
  sexFilter: SexFilterMode = 'ALL',
): string {
  const sexCode = getSexFilterSqlCode(sexFilter);
  const sexCond = sexCode !== null ? ` AND mdc.a03_sex = ${sexCode}` : '';
  const mdcJoinForSex =
    sexCode !== null
      ? ` JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id`
      : '';

  switch (indicatorId) {
    // 1. DEMOGRAPHICS & CIVIL REGISTRY
    case 'senior_citizen':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id WHERE hm.household_id = h.id AND mdc.a05_age >= 60${sexCond})`;
    case 'adult_18_plus':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id WHERE hm.household_id = h.id AND mdc.a05_age >= 18${sexCond})`;
    case 'children_under_5':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id WHERE hm.household_id = h.id AND mdc.a05_age < 5${sexCond})`;
    case 'youth_school_age':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id WHERE hm.household_id = h.id AND mdc.a05_age BETWEEN 6 AND 24${sexCond})`;
    case 'solo_parent':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_other mdo ON mdo.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND mdo.b05_solo_parent = 1${sexCond})`;
    case 'pregnant_or_lactating':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_other mdo ON mdo.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND (mdo.b08_currently_pregnant = 1 OR mdo.b09_lactating_mother = 1)${sexCond})`;
    case 'unregistered_birth_lcr':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id WHERE hm.household_id = h.id AND mdc.a06_lcr_reg_status = 2${sexCond})`;
    case 'no_philsys_id':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_other mdo ON mdo.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND mdo.b03_phil_id = 2${sexCond})`;

    // 2. EDUCATION, LITERACY & TVET
    case 'out_of_school_youth':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id LEFT JOIN public.member_education med ON med.member_id = hm.id WHERE hm.household_id = h.id AND mdc.a05_age BETWEEN 6 AND 24 AND COALESCE(med.d01_currently_attending_school, 2) = 2${sexCond})`;
    case 'attending_school':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_education med ON med.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND med.d01_currently_attending_school = 1${sexCond})`;
    case 'non_literate':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id WHERE hm.household_id = h.id AND mdc.a05_age >= 10 AND mdc.a10_simple_literacy = 2${sexCond})`;
    case 'tvet_graduate_or_attending':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_education med ON med.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND (med.d07_tvet_graduate = 1 OR med.d08_tvet_currently_attending = 1)${sexCond})`;

    // 3. HEALTH, NUTRITION & DISABILITY
    case 'pwd':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_other mdo ON mdo.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND mdo.b10_pwd = 1${sexCond})`;
    case 'sick_without_treatment':
      return `(COALESCE(hh_health.f01_with_member_who_has_been_sick, 0) = 1 AND COALESCE(hh_health.f02_availed_medical_treatment, 2) = 2)`;
    case 'under5_mortality':
      return `COALESCE(hh_health.f06_with_child_died, 0) = 1`;

    // 4. EMPLOYMENT, LIVELIHOOD & MIGRATION
    case 'fisherfolk':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_economics mec ON mec.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND mec.e18_fisherfolk = 1${sexCond})`;
    case 'farmer':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_economics mec ON mec.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND mec.e17_farmer = 1${sexCond})`;
    case 'unemployed':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_economics mec ON mec.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND (mec.e01_employment_status = 2 OR mec.e13_try_look_for_work = 1)${sexCond})`;
    case 'underemployed':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_economics mec ON mec.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND (mec.e01_underemployment_status = 1 OR mec.e12_want_more_hours = 1)${sexCond})`;
    case 'ofw_member':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_migration mm ON mm.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND mm.c02_ofi IN (1, 2, 3)${sexCond})`;
    case 'calamity_displaced':
      return `EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_migration mm ON mm.member_id = hm.id${mdcJoinForSex} WHERE hm.household_id = h.id AND mm.c06_internal_displacement = 2${sexCond})`;

    // 5. POVERTY, INCOME, FOOD SECURITY & FINANCE
    case 'poor':
      return `COALESCE(hp.poor, 0) = 1`;
    case 'near_poor_5':
      return `COALESCE(hp.near_poor_5_pct, 0) = 1`;
    case 'near_poor_10':
      return `COALESCE(hp.near_poor_10_pct, 0) = 1`;
    case 'near_poor_15':
      return `COALESCE(hp.near_poor_15_pct, 0) = 1`;
    case 'near_poor_20':
      return `COALESCE(hp.near_poor_20_pct, 0) = 1`;
    case 'near_poor_25':
      return `COALESCE(hp.near_poor_25_pct, 0) = 1`;
    case 'food_insecure':
      return `(COALESCE(hfs.g04_skipped_meal, 0) = 1 OR COALESCE(hfs.g06_ran_out_of_food, 0) = 1 OR COALESCE(hfs.g07_hungry, 0) = 1 OR COALESCE(hfs.g08_not_eaten_whole_day, 0) = 1)`;
    case 'unbanked_household':
      return `(COALESCE(hfa.i01_a_bank_account, 2) != 1 AND COALESCE(hfa.i01_b_digital_bank_account, 2) != 1 AND COALESCE(hfa.i01_c_emoney_or_cash_card, 2) != 1 AND COALESCE(hfa.i01_e_account_with_coop, 2) != 1)`;

    // 6. SOCIAL PROTECTION & ASSISTANCE
    case 'beneficiary_4ps':
      return `COALESCE(hsp.m05_a_4ps, 0) = 1`;
    case 'no_4ps_poor':
      return `(COALESCE(hp.poor, 0) = 1 AND COALESCE(hsp.m05_a_4ps, 0) != 1)`;
    case 'socpen_beneficiary':
      return `COALESCE(hsp.m05_b_socpen, 0) = 1`;
    case 'aics_or_lgu_assistance':
      return `(COALESCE(hsp.m05_c_aics, 0) = 1 OR COALESCE(hsp.m05_g_lgu_assistance, 0) = 1)`;
    case 'no_philhealth':
      return `COALESCE(hsp.m01_c_philhealth, 2) != 1`;

    // 7. WASH, HOUSING, UTILITIES & ASSETS
    case 'unimproved_water':
      return `COALESCE(hw.n03_service_level_drinking_water, hw.n02_drinking_water, 1) > 1`;
    case 'unimproved_sanitation':
      return `COALESCE(hw.n08_service_level_toilet_facility, 1) > 2`;
    case 'makeshift_housing':
      return `(COALESCE(hho.o03_roof, 1) >= 3 OR COALESCE(hho.o04_outer_walls, 1) >= 3)`;
    case 'informal_settler':
      return `COALESCE(hho.o09_tenure, 1) IN (5, 6)`;
    case 'no_electricity':
      return `COALESCE(hho.o11_electricity, 2) != 1`;
    case 'banca_owner':
      return `(COALESCE(ha.o14_v_banca_motorized, 0) > 0 OR COALESCE(ha.o14_w_banca_nonmotorized, 0) > 0)`;

    // 8. CONNECTIVITY, TRANSPORT & CLIMATE SHOCKS
    case 'no_internet':
      return `COALESCE(hcs.k02_internet_at_home, 2) != 1`;
    case 'with_internet':
      return `COALESCE(hcs.k02_internet_at_home, 0) = 1`;
    case 'no_puv_access':
      return `COALESCE(hcs.h01_puv_access, 1) = 2`;
    case 'disaster_shock':
      return `(COALESCE(hds.j01_a_typhoon, 0) = 1 OR COALESCE(hds.j01_d_rain_or_flood, 0) = 1 OR COALESCE(hds.j01_e_erosion_landslide, 0) = 1)`;
    case 'unaware_evacuation_center':
      return `COALESCE(hds.j02_location_of_evacuation, 1) = 2`;
  }
}

/**
 * Returns a parameterized-safe SQL boolean predicate for a given ReportIndicatorId
 * when evaluated at the INDIVIDUAL MEMBER grain (`MEMBER_ROSTER`).
 */
export function getMemberIndicatorSqlPredicate(indicatorId: ReportIndicatorId): string {
  switch (indicatorId) {
    case 'senior_citizen':
      return `COALESCE(mdc.a05_age, 0) >= 60`;
    case 'adult_18_plus':
      return `COALESCE(mdc.a05_age, 0) >= 18`;
    case 'children_under_5':
      return `COALESCE(mdc.a05_age, 99) < 5`;
    case 'youth_school_age':
      return `COALESCE(mdc.a05_age, 0) BETWEEN 6 AND 24`;
    case 'solo_parent':
      return `COALESCE(mdo.b05_solo_parent, 0) = 1`;
    case 'pregnant_or_lactating':
      return `(COALESCE(mdo.b08_currently_pregnant, 0) = 1 OR COALESCE(mdo.b09_lactating_mother, 0) = 1)`;
    case 'unregistered_birth_lcr':
      return `COALESCE(mdc.a06_lcr_reg_status, 1) = 2`;
    case 'no_philsys_id':
      return `COALESCE(mdo.b03_phil_id, 1) = 2`;

    case 'out_of_school_youth':
      return `(COALESCE(mdc.a05_age, 0) BETWEEN 6 AND 24 AND COALESCE(med.d01_currently_attending_school, 2) = 2)`;
    case 'attending_school':
      return `COALESCE(med.d01_currently_attending_school, 0) = 1`;
    case 'non_literate':
      return `(COALESCE(mdc.a05_age, 0) >= 10 AND COALESCE(mdc.a10_simple_literacy, 1) = 2)`;
    case 'tvet_graduate_or_attending':
      return `(COALESCE(med.d07_tvet_graduate, 0) = 1 OR COALESCE(med.d08_tvet_currently_attending, 0) = 1)`;

    case 'pwd':
      return `COALESCE(mdo.b10_pwd, 0) = 1`;

    case 'fisherfolk':
      return `COALESCE(mec.e18_fisherfolk, 0) = 1`;
    case 'farmer':
      return `COALESCE(mec.e17_farmer, 0) = 1`;
    case 'unemployed':
      return `(COALESCE(mec.e01_employment_status, 0) = 2 OR COALESCE(mec.e13_try_look_for_work, 0) = 1)`;
    case 'underemployed':
      return `(COALESCE(mec.e01_underemployment_status, 0) = 1 OR COALESCE(mec.e12_want_more_hours, 0) = 1)`;
    case 'ofw_member':
      return `COALESCE(mm.c02_ofi, 6) IN (1, 2, 3)`;
    case 'calamity_displaced':
      return `COALESCE(mm.c06_internal_displacement, 1) = 2`;

    default:
      return getHouseholdIndicatorSqlPredicate(indicatorId);
  }
}

export interface BuiltReportSql {
  sql: string;
  params: unknown[];
  joinedHouseholdTables: string[];
  joinedMemberTables: string[];
}

export interface HouseholdCursor {
  barangayGeoCode: string;
  husn: string;
  id: string;
}

export interface MemberCursor {
  barangayGeoCode: string;
  husn: string;
  lineNumber: string;
  memberId: string;
}

function sddFilterTriple(
  idExpr: string,
  prefix: string,
  pred: string,
): string {
  return `
            COUNT(${idExpr}) FILTER (WHERE (${pred}) AND mdc.a03_sex = 1)::int AS "${prefix}_m",
            COUNT(${idExpr}) FILTER (WHERE (${pred}) AND mdc.a03_sex = 2)::int AS "${prefix}_f",
            COUNT(${idExpr}) FILTER (WHERE (${pred}) AND (mdc.a03_sex IS NULL OR mdc.a03_sex NOT IN (1, 2)))::int AS "${prefix}_u"`;
}

function outerSddTriple(prefix: string): string {
  return `
          COALESCE(MAX(member_sdd_agg."${prefix}_m"), 0)::int AS "${prefix}_m",
          COALESCE(MAX(member_sdd_agg."${prefix}_f"), 0)::int AS "${prefix}_f",
          COALESCE(MAX(member_sdd_agg."${prefix}_u"), 0)::int AS "${prefix}_u"`;
}

/**
 * Pure SQL builder for BARANGAY_SUMMARY with true selective section join pruning.
 * - When `query.criteria.length > 0`: joins ONLY the exact `household_*` and `member_*` tables
 *   required by active criteria (+ `member_demographics_core` for population & age cohorts).
 * - When `query.criteria.length === 0`: serves the Executive Dashboard / baseline Barangay summary
 *   joining only the 7 household tables actually referenced (pruning unused `household_financial_accounts`,
 *   `household_health`, `household_assets`).
 * - Applies `waiverOnly` consistently across both core SDD aggregates and dynamic filter aggregates.
 */
export function buildBarangaySummarySql(query: ReportFilterQuery): BuiltReportSql {
  const { householdTables: criteriaHhTables, memberTables: criteriaMemTables } =
    getRequiredTablesForIndicators(query.criteria);
  const activeSexFilter: SexFilterMode = query.sexFilter ?? 'ALL';
  const sexCode = getSexFilterSqlCode(activeSexFilter);
  const hasCriteria = query.criteria.length > 0;

  const params: unknown[] = [query.surveyYear];
  let brgyClause = '';
  if (query.barangayGeoCode && query.barangayGeoCode !== 'ALL') {
    params.push(query.barangayGeoCode);
    brgyClause = `AND b.barangay_geo_code = $${params.length}`;
  }

  let hhSexClause = '';
  let memSexPred = '';
  if (sexCode !== null) {
    params.push(sexCode);
    const sexParamIdx = params.length;
    hhSexClause = `AND EXISTS (
      SELECT 1
      FROM public.household_members hm_sx
      JOIN public.member_demographics_core mdc_sx ON mdc_sx.member_id = hm_sx.id
      WHERE hm_sx.household_id = h.id AND mdc_sx.a03_sex = $${sexParamIdx}
    )`;
    memSexPred = ` AND mdc.a03_sex = $${sexParamIdx}`;
  }

  const waiverClause = query.waiverOnly
    ? `AND COALESCE(h.agree_to_sign_the_waiver, 1) = 1`
    : '';
  const memberWaiverWhere = query.waiverOnly
    ? `WHERE COALESCE(h_m.agree_to_sign_the_waiver, 1) = 1`
    : '';

  let brgySearchClause = '';
  if (query.search && query.search.trim().length > 0) {
    params.push(`%${query.search.trim()}%`);
    const pIdx = params.length;
    brgySearchClause = `AND (
      COALESCE(b.name, '') ILIKE $${pIdx}
      OR COALESCE(b.barangay_geo_code, '') ILIKE $${pIdx}
    )`;
  }

  const joinOp = query.matchMode === 'any' ? ' OR ' : ' AND ';
  const hhCriteriaPredicates = query.criteria.map((c) =>
    getHouseholdIndicatorSqlPredicate(c, activeSexFilter),
  );
  const criteriaWhereClause =
    hhCriteriaPredicates.length > 0 ? `(${hhCriteriaPredicates.join(joinOp)})` : 'TRUE';

  const memberCriteriaIds = query.criteria.filter(
    (c) => REPORT_INDICATOR_MAP.get(c)?.level === 'MEMBER',
  );

  // Determine exact tables to join
  const hhTablesToJoin = hasCriteria
    ? new Set<string>(criteriaHhTables)
    : new Set<string>([
        'household_poverty',
        'household_social_protection',
        'household_food_security',
        'household_wash',
        'household_housing',
        'household_connectivity_safety',
        'household_disaster_shocks',
      ]);

  const memTablesToJoin = hasCriteria
    ? new Set<string>(['member_demographics_core', ...criteriaMemTables])
    : new Set<string>([
        'member_demographics_core',
        'member_demographics_other',
        'member_migration',
        'member_education',
        'member_economics',
      ]);

  const dynamicCriteriaSelects = query.criteria
    .map(
      (c) =>
        `, COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate(c, activeSexFilter)} ${waiverClause})::int AS "crit_${c}"`,
    )
    .join('\n          ');

  const isHouseholdOnlyCriteria = hasCriteria && memberCriteriaIds.length === 0;
  const isMemberCriteriaActive = memberCriteriaIds.length > 0;

  // Scope age cohorts strictly to the active filter while keeping `sdd_pop` as reference total population:
  // - 0 criteria -> full enumerated population (`TRUE`)
  // - HOUSEHOLD-only criteria (Option A) -> residents living inside matching households (`criteriaWhereClause`)
  // - MEMBER criteria active -> combined active member criteria (+ per-indicator age cohorts below)
  const ageCohortScopePred = isHouseholdOnlyCriteria
    ? `(${criteriaWhereClause})${memSexPred}`
    : isMemberCriteriaActive
      ? `(${memberCriteriaIds.map((c) => getMemberIndicatorSqlPredicate(c)).join(joinOp)})${memSexPred}`
      : `TRUE${memSexPred}`;

  const ageCohortSddSpecs: ReadonlyArray<{ prefix: string; pred: string }> = [
    { prefix: 'sdd_pop', pred: 'TRUE' },
    ...(isHouseholdOnlyCriteria
      ? [{ prefix: 'sdd_match_hh_pop', pred: `(${criteriaWhereClause})${memSexPred}` }]
      : []),
    ...AGE_COHORT_SQL_SPECS.map((c) => ({
      prefix: `sdd_age_${c.id}`,
      pred: `(${ageCohortScopePred}) AND (${c.pred})`,
    })),
  ];

  const baselineCoreSddSpecs: ReadonlyArray<{ prefix: string; pred: string }> = hasCriteria
    ? ageCohortSddSpecs
    : [
        ...ageCohortSddSpecs,
        { prefix: 'sdd_osy', pred: getMemberIndicatorSqlPredicate('out_of_school_youth') },
        { prefix: 'sdd_attending', pred: getMemberIndicatorSqlPredicate('attending_school') },
        { prefix: 'sdd_non_lit', pred: getMemberIndicatorSqlPredicate('non_literate') },
        { prefix: 'sdd_tvet', pred: getMemberIndicatorSqlPredicate('tvet_graduate_or_attending') },
        { prefix: 'sdd_senior', pred: getMemberIndicatorSqlPredicate('senior_citizen') },
        { prefix: 'sdd_pwd', pred: getMemberIndicatorSqlPredicate('pwd') },
        { prefix: 'sdd_solo', pred: getMemberIndicatorSqlPredicate('solo_parent') },
        { prefix: 'sdd_preg_lact', pred: getMemberIndicatorSqlPredicate('pregnant_or_lactating') },
        { prefix: 'sdd_fish', pred: getMemberIndicatorSqlPredicate('fisherfolk') },
        { prefix: 'sdd_farm', pred: getMemberIndicatorSqlPredicate('farmer') },
        { prefix: 'sdd_unemp', pred: getMemberIndicatorSqlPredicate('unemployed') },
        { prefix: 'sdd_underemp', pred: getMemberIndicatorSqlPredicate('underemployed') },
        { prefix: 'sdd_ofw', pred: getMemberIndicatorSqlPredicate('ofw_member') },
      ];

  const coreSddInner = baselineCoreSddSpecs
    .map((s) => sddFilterTriple('hm_m.id', s.prefix, s.pred))
    .join(',');
  const coreSddOuter = baselineCoreSddSpecs.map((s) => outerSddTriple(s.prefix)).join(',');

  // Per-indicator SDD totals AND per-indicator Age-Sex cohorts for every active MEMBER criterion
  const dynamicSddInner = memberCriteriaIds
    .flatMap((c) => {
      const indPred = `${getMemberIndicatorSqlPredicate(c)}${memSexPred}`;
      return [
        `,${sddFilterTriple('hm_m.id', `sdd_crit_${c}`, indPred)}`,
        ...AGE_COHORT_SQL_SPECS.map(
          (cohort) =>
            `,${sddFilterTriple('hm_m.id', `sdd_crit_age_${c}_${cohort.id}`, `(${indPred}) AND (${cohort.pred})`)}`,
        ),
      ];
    })
    .join('');
  const dynamicSddOuter = memberCriteriaIds
    .flatMap((c) => [
      `,${outerSddTriple(`sdd_crit_${c}`)}`,
      ...AGE_COHORT_SQL_SPECS.map(
        (cohort) => `,${outerSddTriple(`sdd_crit_age_${c}_${cohort.id}`)}`,
      ),
    ])
    .join('');

  const baselineHhSelects = hasCriteria
    ? ''
    : `,
          COUNT(DISTINCT h.id) FILTER (WHERE COALESCE(hp.poor, 0) = 1 ${waiverClause})::int AS poor_households,
          COUNT(DISTINCT h.id) FILTER (WHERE COALESCE(hp.near_poor_5_pct, 0) = 1 ${waiverClause})::int AS near_poor_5_households,
          COUNT(DISTINCT h.id) FILTER (WHERE COALESCE(hsp.m05_a_4ps, 0) = 1 ${waiverClause})::int AS four_ps_households,
          COUNT(DISTINCT h.id) FILTER (WHERE COALESCE(hp.poor, 0) = 1 AND COALESCE(hsp.m05_a_4ps, 0) != 1 ${waiverClause})::int AS no_4ps_poor_households,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('out_of_school_youth')} ${waiverClause})::int AS households_with_osy,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('attending_school')} ${waiverClause})::int AS attending_school_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('non_literate')} ${waiverClause})::int AS non_literate_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('tvet_graduate_or_attending')} ${waiverClause})::int AS tvet_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('senior_citizen')} ${waiverClause})::int AS households_with_senior,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('pwd')} ${waiverClause})::int AS households_with_pwd,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('solo_parent')} ${waiverClause})::int AS solo_parent_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('fisherfolk')} ${waiverClause})::int AS fisherfolk_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('farmer')} ${waiverClause})::int AS farmer_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('unemployed')} ${waiverClause})::int AS unemployed_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('underemployed')} ${waiverClause})::int AS underemployed_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('ofw_member')} ${waiverClause})::int AS ofw_count,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('food_insecure')} ${waiverClause})::int AS food_insecure_households,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('unimproved_water')} ${waiverClause})::int AS unimproved_water_households,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('unimproved_sanitation')} ${waiverClause})::int AS unimproved_sanitation_households,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('makeshift_housing')} ${waiverClause})::int AS makeshift_housing_households,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('no_electricity')} ${waiverClause})::int AS no_electricity_households,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('no_internet')} ${waiverClause})::int AS no_internet_households,
          COUNT(DISTINCT h.id) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate('disaster_shock')} ${waiverClause})::int AS disaster_shock_households`;

  const hhJoinsSql = buildHouseholdTableJoins(hhTablesToJoin, 'h');
  const memHhJoinsSql = isHouseholdOnlyCriteria
    ? buildHouseholdTableJoins(hhTablesToJoin, 'h_m')
    : '';
  const memJoinsSql = buildMemberTableJoins(memTablesToJoin, 'hm_m');

  const sql = `
        SELECT
          b.barangay_geo_code,
          b.name AS barangay_name,
          COUNT(DISTINCT h.id) FILTER (WHERE h.id IS NOT NULL ${waiverClause})::int AS total_households,
          COALESCE(MAX(fam_agg.total_families), 0)::int AS total_families,
          COALESCE(MAX(fam_agg.multi_family_households), 0)::int AS multi_family_households,
          COALESCE(SUM(h.hh_size) FILTER (WHERE h.id IS NOT NULL ${waiverClause}), 0)::int AS total_population,
          COALESCE(SUM(h.number_of_males) FILTER (WHERE h.id IS NOT NULL ${waiverClause}), 0)::int AS total_males,
          COALESCE(SUM(h.number_of_females) FILTER (WHERE h.id IS NOT NULL ${waiverClause}), 0)::int AS total_females,
          COUNT(DISTINCT h.id) FILTER (WHERE h.id IS NOT NULL AND ${criteriaWhereClause} ${waiverClause} ${hhSexClause})::int AS matching_households${baselineHhSelects},
          ${coreSddOuter}
          ${dynamicSddOuter}
          ${dynamicCriteriaSelects}
        FROM public.barangays b
        LEFT JOIN public.survey_years sy ON sy.survey_year = $1
        LEFT JOIN public.households h ON h.survey_year_id = sy.id AND h.barangay_geo_code = b.barangay_geo_code
        ${hhJoinsSql}
        LEFT JOIN (
          SELECT
            h_fam.barangay_geo_code,
            COALESCE(SUM(h_fam.fam_count), 0)::int AS total_families,
            COUNT(*) FILTER (WHERE h_fam.fam_count > 1)::int AS multi_family_households
          FROM (
            SELECT
              h2.id,
              h2.barangay_geo_code,
              COALESCE(
                NULLIF(
                  COUNT(mdo_f.member_id) FILTER (
                    WHERE mdo_f.b02_relation_to_nuclear_family_head IN (0, 1)
                  ),
                  0
                ),
                COALESCE(h2.number_of_nuclear_families, 0)
              )::int AS fam_count
            FROM public.households h2
            JOIN public.survey_years sy2
              ON sy2.id = h2.survey_year_id
             AND sy2.survey_year = $1
            LEFT JOIN public.household_members hm2 ON hm2.household_id = h2.id
            LEFT JOIN public.member_demographics_other mdo_f ON mdo_f.member_id = hm2.id
            ${query.waiverOnly ? 'WHERE COALESCE(h2.agree_to_sign_the_waiver, 1) = 1' : ''}
            GROUP BY h2.id, h2.barangay_geo_code, h2.number_of_nuclear_families
          ) h_fam
          GROUP BY h_fam.barangay_geo_code
        ) fam_agg ON fam_agg.barangay_geo_code = b.barangay_geo_code
        LEFT JOIN (
          SELECT
            h_m.barangay_geo_code,
            ${coreSddInner}
            ${dynamicSddInner}
          FROM public.household_members hm_m
          JOIN public.households h_m ON h_m.id = hm_m.household_id
          JOIN public.survey_years sy_m
            ON sy_m.id = h_m.survey_year_id
           AND sy_m.survey_year = $1
          ${memHhJoinsSql}
          ${memJoinsSql}
          ${memberWaiverWhere}
          GROUP BY h_m.barangay_geo_code
        ) member_sdd_agg ON member_sdd_agg.barangay_geo_code = b.barangay_geo_code
        WHERE 1=1 ${brgyClause} ${brgySearchClause}
        GROUP BY b.barangay_geo_code, b.name
        ORDER BY b.barangay_geo_code ASC;
      `;

  return {
    sql,
    params,
    joinedHouseholdTables: Array.from(hhTablesToJoin),
    joinedMemberTables: Array.from(memTablesToJoin),
  };
}

/**
 * Pure SQL builder for HOUSEHOLD_ROSTER with true selective section join pruning:
 * - Joins ONLY the `household_*` tables required by `query.criteria`.
 * - Omits `LEFT JOIN LATERAL (...) head_mem` completely when `!canAccessMemberData(role)` (STAFF).
 * - Evaluates ONLY visible active criteria as `"crit_match_<id>"` booleans (eliminating false positives
 *   under `matchMode = 'any'` and preventing exposure of unrelated indicators).
 * - Supports `summaryOnly: true` (exact full-dataset totals, zero page-1 truncation) and keyset cursor
 *   streaming (`afterCursor`).
 */
export function buildHouseholdRosterSql(
  query: ReportFilterQuery,
  role: UserRole = 'ADMIN',
  options: {
    limit?: number;
    offset?: number;
    afterCursor?: HouseholdCursor;
    summaryOnly?: boolean;
  } = {},
): BuiltReportSql {
  const { householdTables, memberTables } = getRequiredTablesForIndicators(query.criteria);
  const includeMemberData = canAccessMemberData(role);
  const activeSexFilter: SexFilterMode = query.sexFilter ?? 'ALL';
  const sexCode = getSexFilterSqlCode(activeSexFilter);

  const visibleCriteria = includeMemberData
    ? query.criteria
    : query.criteria.filter((c) => REPORT_INDICATOR_MAP.get(c)?.level === 'HOUSEHOLD');

  const joinOp = query.matchMode === 'any' ? ' OR ' : ' AND ';
  const hhCriteriaPredicates = query.criteria.map((c) =>
    getHouseholdIndicatorSqlPredicate(c, activeSexFilter),
  );
  const criteriaWhereClause =
    hhCriteriaPredicates.length > 0 ? `(${hhCriteriaPredicates.join(joinOp)})` : 'TRUE';

  const params: unknown[] = [query.surveyYear];
  let brgyClause = '';
  if (query.barangayGeoCode && query.barangayGeoCode !== 'ALL') {
    params.push(query.barangayGeoCode);
    brgyClause = `AND b.barangay_geo_code = $${params.length}`;
  }

  let hhSexClause = '';
  if (sexCode !== null) {
    params.push(sexCode);
    const sexParamIdx = params.length;
    hhSexClause = `AND EXISTS (
      SELECT 1
      FROM public.household_members hm_sx
      JOIN public.member_demographics_core mdc_sx ON mdc_sx.member_id = hm_sx.id
      WHERE hm_sx.household_id = h.id AND mdc_sx.a03_sex = $${sexParamIdx}
    )`;
  }

  const waiverClause = query.waiverOnly
    ? `AND COALESCE(h.agree_to_sign_the_waiver, 1) = 1`
    : '';

  let hhSearchClause = '';
  if (query.search && query.search.trim().length > 0) {
    params.push(`%${query.search.trim()}%`);
    const pIdx = params.length;
    hhSearchClause = includeMemberData
      ? `AND (
      COALESCE(b.name, '') ILIKE $${pIdx}
      OR COALESCE(h.address_sitio_purok, '') ILIKE $${pIdx}
      OR COALESCE(h.husn, '') ILIKE $${pIdx}
      OR COALESCE(h.hsn, '') ILIKE $${pIdx}
      OR COALESCE(head_mem.head_name, '') ILIKE $${pIdx}
    )`
      : `AND (
      COALESCE(b.name, '') ILIKE $${pIdx}
      OR COALESCE(h.address_sitio_purok, '') ILIKE $${pIdx}
      OR COALESCE(h.husn, '') ILIKE $${pIdx}
      OR COALESCE(h.hsn, '') ILIKE $${pIdx}
    )`;
  }

  const hhJoinsSql = buildHouseholdTableJoins(householdTables);
  const headMemJoinSql = includeMemberData
    ? `LEFT JOIN LATERAL (
          SELECT CONCAT(COALESCE(mdc.a01_first_name, ''), ' ', COALESCE(mdc.a01_last_name, '')) AS head_name
          FROM public.household_members hm
          JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id
          WHERE hm.household_id = h.id
          ORDER BY hm.line_number ASC
          LIMIT 1
        ) head_mem ON true`
    : '';

  const fromWhereSql = `
        FROM public.households h
        JOIN public.survey_years sy ON sy.id = h.survey_year_id
        JOIN public.barangays b ON b.barangay_geo_code = h.barangay_geo_code
        ${hhJoinsSql}
        ${headMemJoinSql}
        WHERE sy.survey_year = $1
          ${brgyClause}
          ${waiverClause}
          ${hhSexClause}
          ${hhSearchClause}
          AND ${criteriaWhereClause}`;

  if (options.summaryOnly) {
    const critCountSelects = visibleCriteria
      .map(
        (c) =>
          `, COUNT(*) FILTER (WHERE ${getHouseholdIndicatorSqlPredicate(c, activeSexFilter)})::int AS "crit_cnt_${c}"`,
      )
      .join('\n          ');

    const sql = `
        SELECT
          COUNT(*)::int AS total_matching,
          COALESCE(SUM(COALESCE(h.hh_size, 0)), 0)::int AS total_match_pop,
          COALESCE(SUM(COALESCE(h.number_of_males, 0)), 0)::int AS total_match_males,
          COALESCE(SUM(COALESCE(h.number_of_females, 0)), 0)::int AS total_match_females
          ${critCountSelects}
        ${fromWhereSql};
      `;

    return {
      sql,
      params,
      joinedHouseholdTables: Array.from(householdTables),
      joinedMemberTables: Array.from(memberTables),
    };
  }

  let cursorClause = '';
  if (options.afterCursor) {
    params.push(
      options.afterCursor.barangayGeoCode,
      options.afterCursor.husn,
      options.afterCursor.id,
    );
    const c1 = params.length - 2;
    const c2 = params.length - 1;
    const c3 = params.length;
    cursorClause = `AND (h.barangay_geo_code, COALESCE(h.husn, ''), h.id) > ($${c1}, $${c2}, $${c3}::uuid)`;
  }

  const limit = Math.max(1, Math.floor(options.limit ?? query.limit ?? 50));
  const offset = options.afterCursor ? 0 : Math.max(0, Math.floor(options.offset ?? query.offset ?? 0));

  const critMatchSelects = visibleCriteria
    .map(
      (c) =>
        `, (${getHouseholdIndicatorSqlPredicate(c, activeSexFilter)}) AS "crit_match_${c}"`,
    )
    .join('\n          ');

  const headNameSelect = includeMemberData
    ? `COALESCE(head_mem.head_name, 'Household Head') AS head_name,`
    : `'Restricted (Member Data)' AS head_name,`;

  const sql = `
        SELECT
          h.id::text AS id,
          h.cbms_uuid::text AS cbms_uuid,
          COALESCE(h.husn, '') AS husn,
          COALESCE(h.hsn, '') AS hsn,
          h.barangay_geo_code,
          COALESCE(b.name, h.barangay_name, '') AS barangay_name,
          COALESCE(h.address_sitio_purok, '') AS sitio_purok,
          COALESCE(h.address_house_number, '') AS house_number,
          ${headNameSelect}
          COALESCE(h.hh_size, 1)::int AS hh_size,
          COALESCE(h.number_of_males, 0)::int AS males,
          COALESCE(h.number_of_females, 0)::int AS females,
          h.longitude,
          h.latitude,
          (COALESCE(h.agree_to_sign_the_waiver, 1) = 1) AS waiver_consented
          ${critMatchSelects}
        ${fromWhereSql}
          ${cursorClause}
        ORDER BY h.barangay_geo_code ASC, COALESCE(h.husn, '') ASC, h.id ASC
        LIMIT ${limit}${options.afterCursor ? '' : ` OFFSET ${offset}`};
      `;

  return {
    sql,
    params,
    joinedHouseholdTables: Array.from(householdTables),
    joinedMemberTables: Array.from(memberTables),
  };
}

/**
 * Pure SQL builder for MEMBER_ROSTER with true selective section join pruning:
 * - Joins ONLY `member_demographics_core` + the exact `member_*` and `household_*` tables
 *   required by `query.criteria`.
 * - Fetches ONLY Standard LGU Roster Base fields + exact per-criterion `"crit_match_<id>"` booleans
 *   (zero unsolicited PWD, Solo Parent, Occupation, Poverty, or 4Ps columns fetched from unjoined tables).
 * - Supports `summaryOnly: true` (exact full-dataset SDD totals, age cohorts, distinct households,
 *   and per-criterion SDD triples across all 45 indicators) and keyset cursor streaming (`afterCursor`).
 */
export function buildMemberRosterSql(
  query: ReportFilterQuery,
  options: {
    limit?: number;
    offset?: number;
    afterCursor?: MemberCursor;
    summaryOnly?: boolean;
  } = {},
): BuiltReportSql {
  const { householdTables, memberTables } = getRequiredTablesForIndicators(query.criteria);
  const memTablesToJoin = new Set<string>(['member_demographics_core', ...memberTables]);
  const activeSexFilter: SexFilterMode = query.sexFilter ?? 'ALL';
  const sexCode = getSexFilterSqlCode(activeSexFilter);

  const joinOp = query.matchMode === 'any' ? ' OR ' : ' AND ';
  const memCriteriaPredicates = query.criteria.map((c) => getMemberIndicatorSqlPredicate(c));
  const memberCriteriaWhereClause =
    memCriteriaPredicates.length > 0 ? `(${memCriteriaPredicates.join(joinOp)})` : 'TRUE';

  const params: unknown[] = [query.surveyYear];
  let brgyClause = '';
  if (query.barangayGeoCode && query.barangayGeoCode !== 'ALL') {
    params.push(query.barangayGeoCode);
    brgyClause = `AND b.barangay_geo_code = $${params.length}`;
  }

  let memSexClause = '';
  if (sexCode !== null) {
    params.push(sexCode);
    memSexClause = `AND mdc.a03_sex = $${params.length}`;
  }

  const waiverClause = query.waiverOnly
    ? `AND COALESCE(h.agree_to_sign_the_waiver, 1) = 1`
    : '';

  let memSearchClause = '';
  if (query.search && query.search.trim().length > 0) {
    params.push(`%${query.search.trim()}%`);
    const pIdx = params.length;
    memSearchClause = `AND (
      COALESCE(b.name, '') ILIKE $${pIdx}
      OR COALESCE(h.address_sitio_purok, '') ILIKE $${pIdx}
      OR COALESCE(h.husn, '') ILIKE $${pIdx}
      OR COALESCE(h.hsn, '') ILIKE $${pIdx}
      OR COALESCE(mdc.a01_last_name, '') ILIKE $${pIdx}
      OR COALESCE(mdc.a01_first_name, '') ILIKE $${pIdx}
    )`;
  }

  const memJoinsSql = buildMemberTableJoins(memTablesToJoin, 'hm');
  const hhJoinsSql = buildHouseholdTableJoins(householdTables);

  const fromWhereSql = `
      FROM public.household_members hm
      JOIN public.households h ON h.id = hm.household_id
      JOIN public.survey_years sy ON sy.id = h.survey_year_id
      JOIN public.barangays b ON b.barangay_geo_code = h.barangay_geo_code
      ${memJoinsSql}
      ${hhJoinsSql}
      WHERE sy.survey_year = $1
        ${brgyClause}
        ${waiverClause}
        ${memSexClause}
        ${memSearchClause}
        AND ${memberCriteriaWhereClause}`;

  if (options.summaryOnly) {
    const ageCohortTriples = [
      sddFilterTriple('hm.id', 'age_0_4', 'mdc.a05_age >= 0 AND mdc.a05_age <= 4'),
      sddFilterTriple('hm.id', 'age_5_14', 'mdc.a05_age BETWEEN 5 AND 14'),
      sddFilterTriple('hm.id', 'age_15_24', 'mdc.a05_age BETWEEN 15 AND 24'),
      sddFilterTriple('hm.id', 'age_25_59', 'mdc.a05_age BETWEEN 25 AND 59'),
      sddFilterTriple('hm.id', 'age_60_plus', 'mdc.a05_age >= 60'),
    ].join(',');

    const critSddTriples = query.criteria
      .flatMap((c) => {
        const pred = getMemberIndicatorSqlPredicate(c);
        const isMember = REPORT_INDICATOR_MAP.get(c)?.level === 'MEMBER';
        return [
          `,${sddFilterTriple('hm.id', `crit_sdd_${c}`, pred)}`,
          ...(isMember
            ? AGE_COHORT_SQL_SPECS.map(
                (cohort) =>
                  `,${sddFilterTriple('hm.id', `crit_age_${c}_${cohort.id}`, `(${pred}) AND (${cohort.pred})`)}`,
              )
            : []),
        ];
      })
      .join('');

    const sql = `
      SELECT
        COUNT(*)::int AS total_matching,
        COUNT(DISTINCT h.id)::int AS total_households_covered,
        COUNT(*) FILTER (WHERE mdc.a03_sex = 1)::int AS total_match_male,
        COUNT(*) FILTER (WHERE mdc.a03_sex = 2)::int AS total_match_female,
        COUNT(*) FILTER (WHERE mdc.a03_sex IS NULL OR mdc.a03_sex NOT IN (1, 2))::int AS total_match_unspec,
        ${ageCohortTriples}
        ${critSddTriples}
      ${fromWhereSql};
    `;

    return {
      sql,
      params,
      joinedHouseholdTables: Array.from(householdTables),
      joinedMemberTables: Array.from(memTablesToJoin),
    };
  }

  let cursorClause = '';
  if (options.afterCursor) {
    params.push(
      options.afterCursor.barangayGeoCode,
      options.afterCursor.husn,
      options.afterCursor.lineNumber,
      options.afterCursor.memberId,
    );
    const c1 = params.length - 3;
    const c2 = params.length - 2;
    const c3 = params.length - 1;
    const c4 = params.length;
    cursorClause = `AND (h.barangay_geo_code, COALESCE(h.husn, ''), hm.line_number, hm.id) > ($${c1}, $${c2}, $${c3}, $${c4}::uuid)`;
  }

  const limit = Math.max(1, Math.floor(options.limit ?? query.limit ?? 50));
  const offset = options.afterCursor ? 0 : Math.max(0, Math.floor(options.offset ?? query.offset ?? 0));

  const critMatchSelects = query.criteria
    .map((c) => `, (${getMemberIndicatorSqlPredicate(c)}) AS "crit_match_${c}"`)
    .join('\n        ');

  const sql = `
      SELECT
        hm.id::text AS member_id,
        h.id::text AS household_id,
        h.cbms_uuid::text AS cbms_uuid,
        h.barangay_geo_code,
        COALESCE(b.name, h.barangay_name, '') AS barangay_name,
        COALESCE(h.address_sitio_purok, '') AS sitio_purok,
        COALESCE(h.husn, '') AS husn,
        COALESCE(h.hsn, '') AS hsn,
        hm.line_number,
        COALESCE(mdc.a01_last_name, '') AS last_name,
        COALESCE(mdc.a01_first_name, '') AS first_name,
        COALESCE(mdc.a01_middle_name, '') AS middle_name,
        COALESCE(mdc.a01_suffix, '') AS suffix,
        CASE
          WHEN mdc.a03_sex = 1 THEN 'Male'
          WHEN mdc.a03_sex = 2 THEN 'Female'
          ELSE 'Unspecified'
        END AS sex,
        COALESCE(mdc.a05_age, 0)::int AS age,
        CASE
          WHEN mdc.a02_relation_to_hh_head = 1 THEN 'Head'
          WHEN mdc.a02_relation_to_hh_head = 2 THEN 'Spouse'
          ELSE 'Child / Member'
        END AS relation_to_head,
        (COALESCE(h.agree_to_sign_the_waiver, 1) = 1) AS waiver_consented
        ${critMatchSelects}
      ${fromWhereSql}
        ${cursorClause}
      ORDER BY h.barangay_geo_code ASC, COALESCE(h.husn, '') ASC, hm.line_number ASC, hm.id ASC
      LIMIT ${limit}${options.afterCursor ? '' : ` OFFSET ${offset}`};
    `;

  return {
    sql,
    params,
    joinedHouseholdTables: Array.from(householdTables),
    joinedMemberTables: Array.from(memTablesToJoin),
  };
}
