/**
 * Sex-Disaggregated Data (SDD) Types & Pure Calculation Helpers
 * Compliant with RA 9710 (Magna Carta of Women), PCW-DILG-DBM-NEDA JMC, and RA 11315 (CBMS Act).
 *
 * Canonical CBMS Section A encoding (`member_demographics_core.a03_sex`):
 * - 1 = Male
 * - 2 = Female
 * - NULL or any other value = Unspecified (tracked explicitly so male + female + unspecified === total)
 */

export type SexFilterMode = 'ALL' | 'MALE' | 'FEMALE';

export type MemberSexLabel = 'Male' | 'Female' | 'Unspecified';

export interface SexDisaggregatedCount {
  male: number;
  female: number;
  unspecified: number;
  total: number;
}

export type AgeSexCohortId = '0_4' | '5_14' | '15_24' | '25_59' | '60_plus';

export type AgeCohortScope =
  | 'ALL_POPULATION'
  | 'MATCHING_HOUSEHOLDS'
  | 'PER_MEMBER_INDICATOR';

export interface AgeSexCohortMeta {
  id: AgeSexCohortId;
  label: string;
  shortLabel: string;
  minAge: number;
  maxAge: number | null;
}

export const AGE_SEX_COHORTS: readonly AgeSexCohortMeta[] = [
  { id: '0_4', label: '0–4 (Early Childhood)', shortLabel: '0–4', minAge: 0, maxAge: 4 },
  { id: '5_14', label: '5–14 (School Children)', shortLabel: '5–14', minAge: 5, maxAge: 14 },
  { id: '15_24', label: '15–24 (Youth)', shortLabel: '15–24', minAge: 15, maxAge: 24 },
  { id: '25_59', label: '25–59 (Working Age)', shortLabel: '25–59', minAge: 25, maxAge: 59 },
  { id: '60_plus', label: '60+ (Senior Citizens)', shortLabel: '60+', minAge: 60, maxAge: null },
] as const;

/**
 * Canonical map of CBMS indicators whose official PSA definition is strictly age-bounded.
 * For these indicators, zero-count / out-of-range age brackets are omitted in Age-Sex tables & graphs.
 */
export const AGE_BOUNDED_COHORT_MAP: Readonly<Record<string, readonly AgeSexCohortId[]>> = {
  senior_citizen: ['60_plus'],
  adult_18_plus: ['15_24', '25_59', '60_plus'],
  children_under_5: ['0_4'],
  youth_school_age: ['5_14', '15_24'],
  out_of_school_youth: ['5_14', '15_24'],
  non_literate: ['5_14', '15_24', '25_59', '60_plus'],
};

export function isAgeBoundedIndicator(indicatorId?: string | null): boolean {
  if (!indicatorId) return false;
  return Object.prototype.hasOwnProperty.call(AGE_BOUNDED_COHORT_MAP, indicatorId);
}

/**
 * Returns the displayable age cohorts for a given indicator or scope.
 * - For age-bounded indicators (e.g., Senior Citizen 60+, OSY 6–24, Children <5):
 *   omits zero-count / out-of-range age brackets, falling back to the indicator's applicable
 *   bracket(s) if all counts are zero so empty-data tables still render cleanly.
 * - For non-age-bounded indicators (e.g., PWD, Solo Parent, Fisherfolk) or full/household scopes:
 *   returns all 5 standard PSA age brackets (0–4 through 60+).
 */
export function getDisplayAgeCohorts(
  cohorts: Record<AgeSexCohortId, SexDisaggregatedCount>,
  indicatorId?: string | null,
): Array<{ meta: AgeSexCohortMeta; sdd: SexDisaggregatedCount }> {
  const allEntries = AGE_SEX_COHORTS.map((meta) => ({
    meta,
    sdd: cohorts[meta.id] ?? createSddCount(0, 0, 0),
  }));

  if (!indicatorId || !isAgeBoundedIndicator(indicatorId)) {
    return allEntries;
  }

  const allowedSet = new Set<AgeSexCohortId>(AGE_BOUNDED_COHORT_MAP[indicatorId] ?? []);
  const applicable = allEntries.filter((e) => allowedSet.has(e.meta.id));
  const nonZero = applicable.filter((e) => e.sdd.total > 0);
  return nonZero.length > 0 ? nonZero : applicable;
}

export const ZERO_SDD_COUNT: Readonly<SexDisaggregatedCount> = Object.freeze({
  male: 0,
  female: 0,
  unspecified: 0,
  total: 0,
});

export function mapSexCodeToLabel(code: number | null | undefined): MemberSexLabel {
  if (code === 1) return 'Male';
  if (code === 2) return 'Female';
  return 'Unspecified';
}

export function createSddCount(
  male: number,
  female: number,
  unspecified = 0,
): SexDisaggregatedCount {
  const m = Number.isFinite(male) ? Math.max(0, Math.round(male)) : 0;
  const f = Number.isFinite(female) ? Math.max(0, Math.round(female)) : 0;
  const u = Number.isFinite(unspecified) ? Math.max(0, Math.round(unspecified)) : 0;
  return {
    male: m,
    female: f,
    unspecified: u,
    total: m + f + u,
  };
}

export function sumSddCounts(
  items: readonly (SexDisaggregatedCount | undefined | null)[],
): SexDisaggregatedCount {
  let male = 0;
  let female = 0;
  let unspecified = 0;
  for (const item of items) {
    if (!item) continue;
    male += Number.isFinite(item.male) ? Math.max(0, Math.round(item.male)) : 0;
    female += Number.isFinite(item.female) ? Math.max(0, Math.round(item.female)) : 0;
    unspecified += Number.isFinite(item.unspecified)
      ? Math.max(0, Math.round(item.unspecified))
      : 0;
  }
  return {
    male,
    female,
    unspecified,
    total: male + female + unspecified,
  };
}

export function hasUnspecifiedSex(
  items: readonly (SexDisaggregatedCount | undefined | null)[],
): boolean {
  return items.some((item) => Boolean(item && item.unspecified > 0));
}

export function createEmptyAgeCohorts(): Record<AgeSexCohortId, SexDisaggregatedCount> {
  return {
    '0_4': createSddCount(0, 0, 0),
    '5_14': createSddCount(0, 0, 0),
    '15_24': createSddCount(0, 0, 0),
    '25_59': createSddCount(0, 0, 0),
    '60_plus': createSddCount(0, 0, 0),
  };
}

export function sumAgeCohorts(
  records: readonly (Record<AgeSexCohortId, SexDisaggregatedCount> | undefined | null)[],
): Record<AgeSexCohortId, SexDisaggregatedCount> {
  const out = createEmptyAgeCohorts();
  for (const cohort of AGE_SEX_COHORTS) {
    out[cohort.id] = sumSddCounts(records.map((rec) => rec?.[cohort.id]));
  }
  return out;
}

/**
 * PSA standard Sex Ratio: Males per 100 Females.
 * Returns null when female === 0 to avoid division by zero.
 */
export function computeSexRatio(male: number, female: number): number | null {
  if (!Number.isFinite(male) || !Number.isFinite(female) || female <= 0) {
    return null;
  }
  return Number(((Math.max(0, male) / female) * 100).toFixed(1));
}

/**
 * UNESCO / PCW Gender Parity Index (GPI = Female / Male).
 * Values between 0.97 and 1.03 indicate parity; < 1 favors males; > 1 favors females.
 * Returns null when male === 0.
 */
export function computeGenderParityIndex(male: number, female: number): number | null {
  if (!Number.isFinite(male) || !Number.isFinite(female) || male <= 0) {
    return null;
  }
  return Number((Math.max(0, female) / male).toFixed(2));
}

export function computeSexSharePct(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  return Number(((Math.max(0, part) / total) * 100).toFixed(1));
}
