import {
  AGE_SEX_COHORTS,
  HEADLINE_CHOROPLETH_METRICS,
  LANDMARK_SECTORS,
  computeGenderParityIndex,
  computeSexRatio,
  computeSexSharePct,
  createSddCount,
  sumAgeCohorts,
  sumSddCounts,
  type AgeSexCohortId,
  type BarangayAggregatedReportRow,
  type BarangayMemberSddBreakdown,
  type HeadlineChoroplethMetricId,
  type SexDisaggregatedCount,
  type VulnerabilityCriterionId,
} from "@cbms/shared";

export type DashboardTabId =
  | "poverty_mpi"
  | "gender_sdd"
  | "education_livelihood"
  | "social_protection_wash"
  | "gis_infrastructure";

export type DashboardUnitMode = "rate" | "count";

export type DashboardSddMode = "combined" | "sdd_split";

export type SddMemberIndicatorKey =
  | "outOfSchoolYouth"
  | "nonLiterate"
  | "tvet"
  | "fisherfolk"
  | "farmer"
  | "unemployed"
  | "underemployed"
  | "ofw"
  | "seniorCitizens"
  | "pwd"
  | "soloParents";

export interface DashboardChoroplethRow {
  barangayGeoCode: string;
  barangayName: string;
  totalHouseholds: number;
  totalPopulation: number;
  totalMales: number;
  totalFemales: number;
  totalUnspecifiedSex: number;
  sexRatio: number | null;
  poorHouseholds: number;
  poor_rate: number;
  near_poor_5_rate: number;
  near_poor_10_rate: number;
  near_poor_15_rate: number;
  near_poor_20_rate: number;
  near_poor_25_rate: number;
  electricity_rate: number;
  internet_rate: number;
  beneficiary_4ps_rate: number;
}

export interface AgeSexPyramidDatum {
  cohortId: AgeSexCohortId;
  label: string;
  shortLabel: string;
  maleNegative: number;
  maleValue: number;
  femaleValue: number;
  maleCount: number;
  femaleCount: number;
  unspecifiedCount: number;
  totalCount: number;
  malePct: number;
  femalePct: number;
  sexRatio: number | null;
}

export interface SectoralSddParityDatum {
  id: string;
  label: string;
  sectionRef: string;
  maleValue: number;
  femaleValue: number;
  unspecifiedValue: number;
  maleCount: number;
  femaleCount: number;
  unspecifiedCount: number;
  totalCount: number;
  maleSharePct: number;
  femaleSharePct: number;
  sexRatio: number | null;
  gpi: number | null;
}

export interface BarangaySddIndicatorBarDatum {
  barangayGeoCode: string;
  barangayName: string;
  maleValue: number;
  femaleValue: number;
  unspecifiedValue: number;
  maleCount: number;
  femaleCount: number;
  unspecifiedCount: number;
  totalCount: number;
  maleSharePct: number;
  femaleSharePct: number;
  sexRatio: number | null;
  gpi: number | null;
}

export interface MpiRadarDatum {
  axis: string;
  shortAxis: string;
  scopeRate: number;
  municipalRate: number;
  scopeCount: number;
  municipalCount: number;
}

export interface PovertyBufferStepDatum {
  threshold: string;
  shortLabel: string;
  rate: number;
  households: number;
  municipalRate: number;
}

export interface EducationChartDatum {
  barangayGeoCode: string;
  barangayName: string;
  osyValue: number;
  nonLiterateValue: number;
  tvetValue: number;
  attendingValue: number;
  osyCount: number;
  nonLiterateCount: number;
  tvetCount: number;
  attendingCount: number;
  osySdd?: SexDisaggregatedCount;
  nonLiterateSdd?: SexDisaggregatedCount;
  tvetSdd?: SexDisaggregatedCount;
  attendingSdd?: SexDisaggregatedCount;
}

export interface LivelihoodChartDatum {
  barangayGeoCode: string;
  barangayName: string;
  fisherfolkValue: number;
  farmerValue: number;
  unemployedValue: number;
  underemployedValue: number;
  ofwValue: number;
  fisherfolkCount: number;
  farmerCount: number;
  unemployedCount: number;
  underemployedCount: number;
  ofwCount: number;
  fisherfolkSdd?: SexDisaggregatedCount;
  farmerSdd?: SexDisaggregatedCount;
  unemployedSdd?: SexDisaggregatedCount;
  underemployedSdd?: SexDisaggregatedCount;
  ofwSdd?: SexDisaggregatedCount;
}

export interface FourPsGapChartDatum {
  barangayGeoCode: string;
  barangayName: string;
  coveredPoorValue: number;
  unreachedPoorGapValue: number;
  coveredPoorCount: number;
  unreachedPoorGapCount: number;
  totalPoorCount: number;
}

export interface VulnerableSectorBarDatum {
  id: string;
  label: string;
  sectionRef: string;
  level: "MEMBER" | "HOUSEHOLD";
  value: number;
  count: number;
  rate: number;
  color: string;
  mapCriterion?: VulnerabilityCriterionId;
  sdd?: SexDisaggregatedCount;
  maleValue?: number;
  femaleValue?: number;
  unspecifiedValue?: number;
}

export interface YoYMetricComparisonDatum {
  code: string;
  name: string;
  hh2022: number;
  hh2024: number;
  val2022: number;
  val2024: number;
  delta: number;
  isPositiveOutcome: boolean;
  poor2022: number;
  poor2024: number;
  poorDelta: number;
  net2022: number;
  net2024: number;
  netDelta: number;
}

export function toPct(count: number, total: number): number {
  if (total <= 0) return 0;
  return Number(((count / total) * 100).toFixed(1));
}

export function parseChoroplethFeatures(
  rawFeatures: Array<{ properties?: Record<string, unknown> }>,
): DashboardChoroplethRow[] {
  return rawFeatures.map((f) => {
    const p = f.properties ?? {};
    const totalPopulation = Number(p.totalPopulation ?? 0);
    const totalMales = Number(p.totalMales ?? 0);
    const totalFemales = Number(p.totalFemales ?? 0);
    const totalUnspecifiedSex =
      p.totalUnspecifiedSex !== undefined
        ? Number(p.totalUnspecifiedSex)
        : totalMales > 0 || totalFemales > 0
          ? Math.max(0, totalPopulation - totalMales - totalFemales)
          : 0;
    const sexRatio =
      p.sexRatio !== undefined && p.sexRatio !== null
        ? Number(p.sexRatio)
        : computeSexRatio(totalMales, totalFemales);

    return {
      barangayGeoCode: String(p.barangayGeoCode ?? ""),
      barangayName: String(p.barangayName ?? ""),
      totalHouseholds: Number(p.totalHouseholds ?? 0),
      totalPopulation,
      totalMales,
      totalFemales,
      totalUnspecifiedSex,
      sexRatio,
      poorHouseholds: Number(p.poorHouseholds ?? 0),
      poor_rate: Number(p.poor_rate ?? 0),
      near_poor_5_rate: Number(p.near_poor_5_rate ?? 0),
      near_poor_10_rate: Number(p.near_poor_10_rate ?? 0),
      near_poor_15_rate: Number(p.near_poor_15_rate ?? 0),
      near_poor_20_rate: Number(p.near_poor_20_rate ?? 0),
      near_poor_25_rate: Number(p.near_poor_25_rate ?? 0),
      electricity_rate: Number(p.electricity_rate ?? 0),
      internet_rate: Number(p.internet_rate ?? 0),
      beneficiary_4ps_rate: Number(p.beneficiary_4ps_rate ?? 0),
    };
  });
}

export function getMetricValueFromChoroplethRow(
  row: DashboardChoroplethRow,
  metric: HeadlineChoroplethMetricId,
  unitMode: DashboardUnitMode,
): number {
  const rate = Number(row[metric] ?? 0);
  if (unitMode === "rate") {
    return Number(rate.toFixed(1));
  }
  return Math.round((rate / 100) * row.totalHouseholds);
}

/**
 * Builds the 10-Axis Multidimensional Deprivation Radar dataset (OPHI MPI pattern)
 * explicitly including Education (Out-of-School Youth) and Employment (Unemployment)
 * alongside Income Poverty, Hunger, Water, Sanitation, Housing, Electricity, Internet, and Disaster Shocks.
 */
export function build10AxisMpiRadarData(
  reportRows: readonly BarangayAggregatedReportRow[],
  selectedBarangayCode: string,
): MpiRadarDatum[] {
  const totalMunHh = reportRows.reduce((s, r) => s + r.totalHouseholds, 0);

  const scopeRows =
    selectedBarangayCode !== "ALL"
      ? reportRows.filter((r) => r.barangayGeoCode === selectedBarangayCode)
      : reportRows;
  const totalScopeHh = scopeRows.reduce((s, r) => s + r.totalHouseholds, 0);

  const axes: Array<{
    axis: string;
    shortAxis: string;
    getter: (r: BarangayAggregatedReportRow) => number;
  }> = [
    {
      axis: "1. Income Poverty (Poor HH)",
      shortAxis: "Poverty",
      getter: (r) => r.poorHouseholds,
    },
    {
      axis: "2. Education: Out-of-School Youth (Sec D)",
      shortAxis: "OSY (Edu)",
      getter: (r) => r.householdsWithOsy ?? r.outOfSchoolYouthCount,
    },
    {
      axis: "3. Employment: Unemployed (Sec E)",
      shortAxis: "Unemployed",
      getter: (r) => r.unemployedCount,
    },
    {
      axis: "4. Food Insecurity / Hunger (Sec G)",
      shortAxis: "Hunger",
      getter: (r) => r.foodInsecureHouseholds,
    },
    {
      axis: "5. Unimproved Drinking Water (Sec N)",
      shortAxis: "Water Gap",
      getter: (r) => r.unimprovedWaterHouseholds,
    },
    {
      axis: "6. Unsanitary Toilet Facility (Sec N)",
      shortAxis: "Sanitation",
      getter: (r) => r.unimprovedSanitationHouseholds,
    },
    {
      axis: "7. Light / Makeshift Housing (Sec O)",
      shortAxis: "Housing",
      getter: (r) => r.makeshiftHousingHouseholds,
    },
    {
      axis: "8. Without Electricity (Sec O)",
      shortAxis: "No Power",
      getter: (r) => r.noElectricityHouseholds,
    },
    {
      axis: "9. Without Home Internet (Sec K)",
      shortAxis: "No Internet",
      getter: (r) => r.noInternetHouseholds,
    },
    {
      axis: "10. Climate / Disaster Shock (Sec J)",
      shortAxis: "Disaster",
      getter: (r) => r.disasterShockHouseholds,
    },
  ];

  return axes.map((a) => {
    const munCount = reportRows.reduce((s, r) => s + a.getter(r), 0);
    const scopeCount = scopeRows.reduce((s, r) => s + a.getter(r), 0);
    return {
      axis: a.axis,
      shortAxis: a.shortAxis,
      scopeRate: toPct(scopeCount, totalScopeHh),
      municipalRate: toPct(munCount, totalMunHh),
      scopeCount,
      municipalCount: munCount,
    };
  });
}

/**
 * Builds the 6-tier Graduated Poverty & Shock-Vulnerability Buffer Curve
 * (Official Poor -> Near-Poor +5%, +10%, +15%, +20%, +25%)
 */
export function buildGraduatedPovertyCurveData(
  choroplethRows: readonly DashboardChoroplethRow[],
  selectedBarangayCode: string,
): PovertyBufferStepDatum[] {
  const totalMunHh = choroplethRows.reduce((s, r) => s + r.totalHouseholds, 0);
  const scopeRows =
    selectedBarangayCode !== "ALL"
      ? choroplethRows.filter((r) => r.barangayGeoCode === selectedBarangayCode)
      : choroplethRows;
  const totalScopeHh = scopeRows.reduce((s, r) => s + r.totalHouseholds, 0);

  const tiers: Array<{
    threshold: string;
    shortLabel: string;
    key: keyof Pick<
      DashboardChoroplethRow,
      | "poor_rate"
      | "near_poor_5_rate"
      | "near_poor_10_rate"
      | "near_poor_15_rate"
      | "near_poor_20_rate"
      | "near_poor_25_rate"
    >;
  }> = [
    { threshold: "Official Poor (0%)", shortLabel: "Poor", key: "poor_rate" },
    {
      threshold: "Near-Poor (+5% Buffer)",
      shortLabel: "+5%",
      key: "near_poor_5_rate",
    },
    {
      threshold: "Near-Poor (+10% Buffer)",
      shortLabel: "+10%",
      key: "near_poor_10_rate",
    },
    {
      threshold: "Near-Poor (+15% Buffer)",
      shortLabel: "+15%",
      key: "near_poor_15_rate",
    },
    {
      threshold: "Near-Poor (+20% Buffer)",
      shortLabel: "+20%",
      key: "near_poor_20_rate",
    },
    {
      threshold: "Near-Poor (+25% Buffer)",
      shortLabel: "+25%",
      key: "near_poor_25_rate",
    },
  ];

  return tiers.map((t) => {
    const scopeHh = scopeRows.reduce(
      (s, r) => s + Math.round(((r[t.key] ?? 0) / 100) * r.totalHouseholds),
      0,
    );
    const munHh = choroplethRows.reduce(
      (s, r) => s + Math.round(((r[t.key] ?? 0) / 100) * r.totalHouseholds),
      0,
    );
    return {
      threshold: t.threshold,
      shortLabel: t.shortLabel,
      rate: toPct(scopeHh, totalScopeHh),
      households: scopeHh,
      municipalRate: toPct(munHh, totalMunHh),
    };
  });
}

/**
 * Builds Tab 2 Left Chart: Age-Sex Population Pyramid (RA 9710 / PSA Demographic Standard).
 * Ordered top-to-bottom from 60+ down to 0-4, with maleNegative negated for diverging bars.
 */
export function buildAgeSexPyramidData(
  reportRows: readonly BarangayAggregatedReportRow[],
  selectedBarangayCode: string,
  unitMode: DashboardUnitMode,
): AgeSexPyramidDatum[] {
  const scopeRows =
    selectedBarangayCode !== "ALL"
      ? reportRows.filter((r) => r.barangayGeoCode === selectedBarangayCode)
      : reportRows;

  const cohorts = sumAgeCohorts(scopeRows.map((r) => r.memberSdd?.ageCohorts));
  const totalPop = sumSddCounts(
    scopeRows.map(
      (r) =>
        r.memberSdd?.population ??
        createSddCount(
          r.totalMales,
          r.totalFemales,
          r.totalUnspecifiedSex ??
            Math.max(0, r.totalPopulation - r.totalMales - r.totalFemales),
        ),
    ),
  ).total;

  // Demographic pyramid renders oldest bracket (60+) at the top and youngest (0-4) at the bottom
  return [...AGE_SEX_COHORTS].reverse().map((cohort) => {
    const c = cohorts[cohort.id];
    const malePct = computeSexSharePct(c.male, totalPop);
    const femalePct = computeSexSharePct(c.female, totalPop);
    const maleValue = unitMode === "rate" ? malePct : c.male;
    const femaleValue = unitMode === "rate" ? femalePct : c.female;

    return {
      cohortId: cohort.id,
      label: cohort.label,
      shortLabel: cohort.shortLabel,
      maleNegative: -maleValue,
      maleValue,
      femaleValue,
      maleCount: c.male,
      femaleCount: c.female,
      unspecifiedCount: c.unspecified,
      totalCount: c.total,
      malePct,
      femalePct,
      sexRatio: computeSexRatio(c.male, c.female),
    };
  });
}

/**
 * Builds Tab 2 Right Chart: Sectoral Sex-Disaggregated Distribution & Gender Parity Index (GPI)
 * across all core member-level CBMS indicators (Sections A-E).
 */
export function buildSectoralSddParityData(
  reportRows: readonly BarangayAggregatedReportRow[],
  selectedBarangayCode: string,
  unitMode: DashboardUnitMode,
): SectoralSddParityDatum[] {
  const scopeRows =
    selectedBarangayCode !== "ALL"
      ? reportRows.filter((r) => r.barangayGeoCode === selectedBarangayCode)
      : reportRows;

  const specs: ReadonlyArray<{
    id: string;
    label: string;
    sectionRef: string;
    getter: (sdd: BarangayMemberSddBreakdown) => SexDisaggregatedCount;
  }> = [
    {
      id: "senior_citizen",
      label: "Senior Citizens (60+)",
      sectionRef: "Sec A",
      getter: (s) => s.seniorCitizens,
    },
    {
      id: "fisherfolk",
      label: "Fisherfolk",
      sectionRef: "Sec E18",
      getter: (s) => s.fisherfolk,
    },
    {
      id: "farmer",
      label: "Farmers",
      sectionRef: "Sec E17",
      getter: (s) => s.farmer,
    },
    {
      id: "out_of_school_youth",
      label: "Out-of-School Youth",
      sectionRef: "Sec D",
      getter: (s) => s.outOfSchoolYouth,
    },
    {
      id: "underemployed",
      label: "Underemployed",
      sectionRef: "Sec E",
      getter: (s) => s.underemployed,
    },
    {
      id: "tvet",
      label: "TVET / TESDA",
      sectionRef: "Sec D",
      getter: (s) => s.tvet,
    },
    {
      id: "unemployed",
      label: "Unemployed",
      sectionRef: "Sec E",
      getter: (s) => s.unemployed,
    },
    {
      id: "solo_parent",
      label: "Solo Parents",
      sectionRef: "Sec B",
      getter: (s) => s.soloParents,
    },
    {
      id: "pwd",
      label: "Persons w/ Disability",
      sectionRef: "Sec B",
      getter: (s) => s.pwd,
    },
    {
      id: "ofw",
      label: "OFW Members",
      sectionRef: "Sec C",
      getter: (s) => s.ofw,
    },
    {
      id: "non_literate",
      label: "Non-Literate (10+)",
      sectionRef: "Sec A",
      getter: (s) => s.nonLiterate,
    },
  ];

  return specs.map((spec) => {
    const sdd = sumSddCounts(
      scopeRows.map((r) => (r.memberSdd ? spec.getter(r.memberSdd) : undefined)),
    );
    const maleSharePct = computeSexSharePct(sdd.male, sdd.total);
    const femaleSharePct = computeSexSharePct(sdd.female, sdd.total);
    const unspecSharePct = computeSexSharePct(sdd.unspecified, sdd.total);

    return {
      id: spec.id,
      label: spec.label,
      sectionRef: spec.sectionRef,
      maleValue: unitMode === "rate" ? maleSharePct : sdd.male,
      femaleValue: unitMode === "rate" ? femaleSharePct : sdd.female,
      unspecifiedValue: unitMode === "rate" ? unspecSharePct : sdd.unspecified,
      maleCount: sdd.male,
      femaleCount: sdd.female,
      unspecifiedCount: sdd.unspecified,
      totalCount: sdd.total,
      maleSharePct,
      femaleSharePct,
      sexRatio: computeSexRatio(sdd.male, sdd.female),
      gpi: computeGenderParityIndex(sdd.male, sdd.female),
    };
  });
}

/**
 * Builds Barangay-level stacked Male vs. Female horizontal bars for a single member-level indicator
 * (used when SDD Display Mode = 'sdd_split' on Education & Livelihood charts).
 * In '% Rate' mode, normalizes against Barangay Total Population so Male% + Female% = Indicator Population %.
 */
export function buildBarangaySddIndicatorBars(
  reportRows: readonly BarangayAggregatedReportRow[],
  indicatorKey: SddMemberIndicatorKey,
  unitMode: DashboardUnitMode,
): BarangaySddIndicatorBarDatum[] {
  return reportRows
    .map((r) => {
      const sdd = r.memberSdd?.[indicatorKey] ?? createSddCount(0, 0, 0);
      const pop = r.memberSdd?.population.total || r.totalPopulation || 0;
      const maleValue =
        unitMode === "rate" ? computeSexSharePct(sdd.male, pop) : sdd.male;
      const femaleValue =
        unitMode === "rate" ? computeSexSharePct(sdd.female, pop) : sdd.female;
      const unspecifiedValue =
        unitMode === "rate"
          ? computeSexSharePct(sdd.unspecified, pop)
          : sdd.unspecified;

      return {
        barangayGeoCode: r.barangayGeoCode,
        barangayName: r.barangayName,
        maleValue,
        femaleValue,
        unspecifiedValue,
        maleCount: sdd.male,
        femaleCount: sdd.female,
        unspecifiedCount: sdd.unspecified,
        totalCount: sdd.total,
        maleSharePct: computeSexSharePct(sdd.male, sdd.total),
        femaleSharePct: computeSexSharePct(sdd.female, sdd.total),
        sexRatio: computeSexRatio(sdd.male, sdd.female),
        gpi: computeGenderParityIndex(sdd.male, sdd.female),
      };
    })
    .sort(
      (a, b) =>
        b.maleValue +
        b.femaleValue +
        b.unspecifiedValue -
        (a.maleValue + a.femaleValue + a.unspecifiedValue),
    );
}

/**
 * Builds Tab 3 Left Chart: Education, Out-of-School Youth (OSY), Basic Literacy Gap & TVET (Sections A & D)
 */
export function buildEducationChartData(
  reportRows: readonly BarangayAggregatedReportRow[],
  unitMode: DashboardUnitMode,
): EducationChartDatum[] {
  return reportRows
    .map((r) => {
      const osyCount = r.householdsWithOsy ?? r.outOfSchoolYouthCount ?? 0;
      const nonLitCount =
        r.nonLiterateCount ?? r.indicatorCounts?.non_literate ?? 0;
      const tvetCount =
        r.tvetCount ?? r.indicatorCounts?.tvet_graduate_or_attending ?? 0;
      const attendingCount =
        r.attendingSchoolCount ?? r.indicatorCounts?.attending_school ?? 0;
      const hh = r.totalHouseholds;

      return {
        barangayGeoCode: r.barangayGeoCode,
        barangayName: r.barangayName,
        osyValue: unitMode === "rate" ? toPct(osyCount, hh) : osyCount,
        nonLiterateValue:
          unitMode === "rate" ? toPct(nonLitCount, hh) : nonLitCount,
        tvetValue: unitMode === "rate" ? toPct(tvetCount, hh) : tvetCount,
        attendingValue:
          unitMode === "rate" ? toPct(attendingCount, hh) : attendingCount,
        osyCount,
        nonLiterateCount: nonLitCount,
        tvetCount,
        attendingCount,
        osySdd: r.memberSdd?.outOfSchoolYouth,
        nonLiterateSdd: r.memberSdd?.nonLiterate,
        tvetSdd: r.memberSdd?.tvet,
        attendingSdd: r.memberSdd?.attendingSchool,
      };
    })
    .sort((a, b) => b.osyValue - a.osyValue);
}

/**
 * Builds Tab 3 Right Chart: Employment, Livelihood (Fisherfolk vs. Farmers) & Labor Force (Sections C & E)
 */
export function buildLivelihoodChartData(
  reportRows: readonly BarangayAggregatedReportRow[],
  unitMode: DashboardUnitMode,
): LivelihoodChartDatum[] {
  return reportRows
    .map((r) => {
      const fisherfolkCount = r.fisherfolkCount ?? 0;
      const farmerCount = r.farmerCount ?? 0;
      const unemployedCount = r.unemployedCount ?? 0;
      const underemployedCount =
        r.underemployedCount ?? r.indicatorCounts?.underemployed ?? 0;
      const ofwCount = r.ofwCount ?? r.indicatorCounts?.ofw_member ?? 0;
      const hh = r.totalHouseholds;

      return {
        barangayGeoCode: r.barangayGeoCode,
        barangayName: r.barangayName,
        fisherfolkValue:
          unitMode === "rate" ? toPct(fisherfolkCount, hh) : fisherfolkCount,
        farmerValue: unitMode === "rate" ? toPct(farmerCount, hh) : farmerCount,
        unemployedValue:
          unitMode === "rate" ? toPct(unemployedCount, hh) : unemployedCount,
        underemployedValue:
          unitMode === "rate"
            ? toPct(underemployedCount, hh)
            : underemployedCount,
        ofwValue: unitMode === "rate" ? toPct(ofwCount, hh) : ofwCount,
        fisherfolkCount,
        farmerCount,
        unemployedCount,
        underemployedCount,
        ofwCount,
        fisherfolkSdd: r.memberSdd?.fisherfolk,
        farmerSdd: r.memberSdd?.farmer,
        unemployedSdd: r.memberSdd?.unemployed,
        underemployedSdd: r.memberSdd?.underemployed,
        ofwSdd: r.memberSdd?.ofw,
      };
    })
    .sort(
      (a, b) =>
        b.fisherfolkValue + b.farmerValue - (a.fisherfolkValue + a.farmerValue),
    );
}

/**
 * Builds Tab 3 Left Chart: 4Ps Coverage vs. Unreached Poor (no_4ps_poor Gap) per Barangay
 */
export function buildFourPsGapChartData(
  reportRows: readonly BarangayAggregatedReportRow[],
  unitMode: DashboardUnitMode,
): FourPsGapChartDatum[] {
  return reportRows
    .map((r) => {
      const unreached = r.no4psPoorHouseholds ?? 0;
      const coveredPoor = Math.max(0, r.poorHouseholds - unreached);
      const hh = r.totalHouseholds;

      return {
        barangayGeoCode: r.barangayGeoCode,
        barangayName: r.barangayName,
        coveredPoorValue:
          unitMode === "rate" ? toPct(coveredPoor, hh) : coveredPoor,
        unreachedPoorGapValue:
          unitMode === "rate" ? toPct(unreached, hh) : unreached,
        coveredPoorCount: coveredPoor,
        unreachedPoorGapCount: unreached,
        totalPoorCount: r.poorHouseholds,
      };
    })
    .sort(
      (a, b) =>
        b.unreachedPoorGapValue +
        b.coveredPoorValue -
        (a.unreachedPoorGapValue + a.coveredPoorValue),
    );
}

/**
 * Builds Tab 3 Right Chart: Vulnerable Demographic Groups & Basic Service Deprivations
 * with direct MapLibre GPU filter criterion deep links.
 */
export function buildVulnerableSectorBars(
  reportRows: readonly BarangayAggregatedReportRow[],
  selectedBarangayCode: string,
  unitMode: DashboardUnitMode,
): VulnerableSectorBarDatum[] {
  const scopeRows =
    selectedBarangayCode !== "ALL"
      ? reportRows.filter((r) => r.barangayGeoCode === selectedBarangayCode)
      : reportRows;
  const totalHh = scopeRows.reduce((s, r) => s + r.totalHouseholds, 0);
  const totalPop = scopeRows.reduce((s, r) => s + r.totalPopulation, 0);

  const items: Array<{
    id: string;
    label: string;
    sectionRef: string;
    level: "MEMBER" | "HOUSEHOLD";
    getter: (r: BarangayAggregatedReportRow) => number;
    sddGetter?: (r: BarangayAggregatedReportRow) => SexDisaggregatedCount | undefined;
    color: string;
    mapCriterion?: VulnerabilityCriterionId;
  }> = [
    {
      id: "senior_citizen",
      label: "Senior Citizens (Age ≥ 60)",
      sectionRef: "Sec A (a05_age >= 60)",
      level: "MEMBER",
      getter: (r) => r.householdsWithSenior ?? r.seniorCitizensCount,
      sddGetter: (r) => r.memberSdd?.seniorCitizens,
      color: "#f59e0b",
      mapCriterion: "senior_citizen",
    },
    {
      id: "pwd",
      label: "Persons with Disability (PWD)",
      sectionRef: "Sec B (b10_pwd = 1)",
      level: "MEMBER",
      getter: (r) => r.householdsWithPwd ?? r.pwdCount,
      sddGetter: (r) => r.memberSdd?.pwd,
      color: "#a855f7",
      mapCriterion: "pwd",
    },
    {
      id: "solo_parent",
      label: "Solo Parents (RA 11861)",
      sectionRef: "Sec B (b05_solo_parent = 1)",
      level: "MEMBER",
      getter: (r) => r.soloParentCount,
      sddGetter: (r) => r.memberSdd?.soloParents,
      color: "#ec4899",
      mapCriterion: "solo_parent",
    },
    {
      id: "food_insecure",
      label: "Food Insecure / Hunger (FIES)",
      sectionRef: "Sec G (g04/g06/g07 = 1)",
      level: "HOUSEHOLD",
      getter: (r) => r.foodInsecureHouseholds,
      color: "#f43f5e",
      mapCriterion: "food_insecure",
    },
    {
      id: "unimproved_water",
      label: "Unimproved Drinking Water",
      sectionRef: "Sec N (n03_service_level > 1)",
      level: "HOUSEHOLD",
      getter: (r) => r.unimprovedWaterHouseholds,
      color: "#06b6d4",
      mapCriterion: "unimproved_water",
    },
    {
      id: "unimproved_sanitation",
      label: "Unsanitary Toilet Facility",
      sectionRef: "Sec N (n10_sanitation > 2)",
      level: "HOUSEHOLD",
      getter: (r) => r.unimprovedSanitationHouseholds,
      color: "#14b8a6",
    },
    {
      id: "makeshift_housing",
      label: "Light / Salvaged Housing",
      sectionRef: "Sec O (o03_roof/o04_walls >= 3)",
      level: "HOUSEHOLD",
      getter: (r) => r.makeshiftHousingHouseholds,
      color: "#f97316",
      mapCriterion: "makeshift_housing",
    },
    {
      id: "disaster_shock",
      label: "Typhoon / Flood Shock",
      sectionRef: "Sec J (j01_a/j01_d/j01_e = 1)",
      level: "HOUSEHOLD",
      getter: (r) => r.disasterShockHouseholds,
      color: "#eab308",
      mapCriterion: "disaster_shock",
    },
  ];

  return items.map((item) => {
    const count = scopeRows.reduce((s, r) => s + item.getter(r), 0);
    const rate = toPct(count, totalHh);
    const sdd =
      item.level === "MEMBER" && item.sddGetter
        ? sumSddCounts(scopeRows.map((r) => item.sddGetter!(r)))
        : undefined;
    const hasSdd = Boolean(sdd && sdd.total > 0);
    const maleValue = hasSdd
      ? unitMode === "rate"
        ? computeSexSharePct(sdd!.male, totalPop)
        : sdd!.male
      : undefined;
    const femaleValue = hasSdd
      ? unitMode === "rate"
        ? computeSexSharePct(sdd!.female, totalPop)
        : sdd!.female
      : undefined;
    const unspecifiedValue = hasSdd
      ? unitMode === "rate"
        ? computeSexSharePct(sdd!.unspecified, totalPop)
        : sdd!.unspecified
      : undefined;

    return {
      id: item.id,
      label: item.label,
      sectionRef: item.sectionRef,
      level: item.level,
      value: unitMode === "rate" ? rate : count,
      count,
      rate,
      color: item.color,
      mapCriterion: item.mapCriterion,
      sdd: hasSdd ? sdd : undefined,
      maleValue,
      femaleValue,
      unspecifiedValue,
    };
  });
}

/**
 * Aggregates GIS Reference Layers (CLUP Land Use Hectares, Road Condition km, and Facility Sectors)
 */
export function aggregateGisInfrastructureData(
  landUseFeatures: Array<{ properties?: Record<string, unknown> }>,
  roadFeatures: Array<{ properties?: Record<string, unknown> }>,
  landmarkFeatures: Array<{ properties?: Record<string, unknown> }>,
) {
  const luMap = new Map<string, number>();
  for (const f of landUseFeatures) {
    const cat = String(
      f.properties?.luCategory ?? f.properties?.luName ?? "Unclassified",
    );
    const ha = Number(f.properties?.areaHectares ?? 0);
    luMap.set(cat, (luMap.get(cat) ?? 0) + ha);
  }
  const landUseByCategory = Array.from(luMap.entries())
    .map(([category, hectares]) => ({
      category,
      hectares: Number(hectares.toFixed(2)),
    }))
    .sort((a, b) => b.hectares - a.hectares)
    .slice(0, 8);

  const roadCondMap = new Map<string, number>();
  for (const f of roadFeatures) {
    const cond = String(f.properties?.roadCondition ?? "Unspecified");
    const km = Number(f.properties?.lengthMeters ?? 0) / 1000;
    roadCondMap.set(cond, (roadCondMap.get(cond) ?? 0) + km);
  }
  const roadsByCondition = Array.from(roadCondMap.entries())
    .map(([condition, lengthKm]) => ({
      condition,
      lengthKm: Number(lengthKm.toFixed(2)),
    }))
    .sort((a, b) => b.lengthKm - a.lengthKm);

  const sectorCountMap = new Map<string, number>();
  for (const f of landmarkFeatures) {
    const sec = String(f.properties?.sectorCategory ?? "GOVERNANCE");
    sectorCountMap.set(sec, (sectorCountMap.get(sec) ?? 0) + 1);
  }
  const facilitiesBySector = LANDMARK_SECTORS.map((s) => ({
    id: s.id,
    label: s.label,
    color: s.color,
    count: sectorCountMap.get(s.id) ?? 0,
  })).sort((a, b) => b.count - a.count);

  return {
    landUseByCategory,
    roadsByCondition,
    facilitiesBySector,
  };
}

export function isCoverageMetric(metric: HeadlineChoroplethMetricId): boolean {
  return (
    metric === "electricity_rate" ||
    metric === "internet_rate" ||
    metric === "beneficiary_4ps_rate"
  );
}

/**
 * Builds Longitudinal 2022 vs. 2024 Comparison & Diverging Percentage-Point Delta rows
 */
export function buildYoYComparisonRows(
  features2022: Array<{ properties?: Record<string, unknown> }>,
  features2024: Array<{ properties?: Record<string, unknown> }>,
  activeMetric: HeadlineChoroplethMetricId,
): {
  rows: YoYMetricComparisonDatum[];
  totalHh2022: number;
  totalHh2024: number;
  avgVal2022: number;
  avgVal2024: number;
  avgDelta: number;
} {
  const map2022 = new Map<string, Record<string, unknown>>();
  for (const f of features2022) {
    const code = String(f.properties?.barangayGeoCode ?? "");
    if (code) map2022.set(code, f.properties ?? {});
  }

  const map2024 = new Map<string, Record<string, unknown>>();
  for (const f of features2024) {
    const code = String(f.properties?.barangayGeoCode ?? "");
    if (code) map2024.set(code, f.properties ?? {});
  }

  const allCodes = Array.from(
    new Set([...map2024.keys(), ...map2022.keys()]),
  ).sort();

  // For deprivation metrics (poor_rate, near_poor_*), a negative delta (reduction) is a positive outcome.
  // For coverage metrics (electricity_rate, internet_rate, beneficiary_4ps_rate), a positive delta is a positive outcome.
  const lowerIsBetter = !isCoverageMetric(activeMetric);

  let hh2022Sum = 0;
  let hh2024Sum = 0;

  const rows: YoYMetricComparisonDatum[] = allCodes.map((code) => {
    const y2022 = map2022.get(code) ?? {};
    const y2024 = map2024.get(code) ?? {};
    const name = String(y2024.barangayName ?? y2022.barangayName ?? code);
    const hh2022 = Number(y2022.totalHouseholds ?? 0);
    const hh2024 = Number(y2024.totalHouseholds ?? 0);
    hh2022Sum += hh2022;
    hh2024Sum += hh2024;

    const val2022 = Number(Number(y2022[activeMetric] ?? 0).toFixed(1));
    const val2024 = Number(Number(y2024[activeMetric] ?? 0).toFixed(1));
    const delta = Number((val2024 - val2022).toFixed(1));
    const isPositiveOutcome = lowerIsBetter ? delta <= 0 : delta >= 0;

    const poor2022 = Number(Number(y2022.poor_rate ?? 0).toFixed(1));
    const poor2024 = Number(Number(y2024.poor_rate ?? 0).toFixed(1));
    const poorDelta = Number((poor2024 - poor2022).toFixed(1));
    const net2022 = Number(Number(y2022.internet_rate ?? 0).toFixed(1));
    const net2024 = Number(Number(y2024.internet_rate ?? 0).toFixed(1));
    const netDelta = Number((net2024 - net2022).toFixed(1));

    return {
      code,
      name,
      hh2022,
      hh2024,
      val2022,
      val2024,
      delta,
      isPositiveOutcome,
      poor2022,
      poor2024,
      poorDelta,
      net2022,
      net2024,
      netDelta,
    };
  });

  const avgVal2022 =
    rows.length > 0
      ? Number(
          (rows.reduce((s, r) => s + r.val2022, 0) / rows.length).toFixed(1),
        )
      : 0;
  const avgVal2024 =
    rows.length > 0
      ? Number(
          (rows.reduce((s, r) => s + r.val2024, 0) / rows.length).toFixed(1),
        )
      : 0;
  const avgDelta = Number((avgVal2024 - avgVal2022).toFixed(1));

  return {
    rows,
    totalHh2022: hh2022Sum,
    totalHh2024: hh2024Sum,
    avgVal2022,
    avgVal2024,
    avgDelta,
  };
}

export interface KpiScrollState {
  hasOverflow: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
}

/**
 * Computes horizontal overflow and edge-navigation state for the Executive Dashboard KPI strip.
 * Uses a small pixel tolerance (default 2px) to absorb sub-pixel browser layout rounding.
 */
export function computeKpiScrollState(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  tolerancePx = 2,
): KpiScrollState {
  const safeClientWidth = Number.isFinite(clientWidth) ? Math.max(0, clientWidth) : 0;
  const safeScrollWidth = Number.isFinite(scrollWidth) ? Math.max(0, scrollWidth) : 0;
  const safeScrollLeft = Number.isFinite(scrollLeft) ? Math.max(0, scrollLeft) : 0;
  const safeTolerance = Number.isFinite(tolerancePx) ? Math.max(0, tolerancePx) : 2;

  const maxScrollLeft = Math.max(0, safeScrollWidth - safeClientWidth);
  const hasOverflow = safeClientWidth > 0 && maxScrollLeft > safeTolerance;

  if (!hasOverflow) {
    return {
      hasOverflow: false,
      canScrollLeft: false,
      canScrollRight: false,
    };
  }

  return {
    hasOverflow: true,
    canScrollLeft: safeScrollLeft > safeTolerance,
    canScrollRight: safeScrollLeft < maxScrollLeft - safeTolerance,
  };
}

/**
 * Computes the clamped next scrollLeft position when clicking Left/Right KPI carousel buttons.
 */
export function computeNextKpiScrollLeft(
  currentScrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  direction: "left" | "right",
  stepPx?: number,
): number {
  const safeClientWidth = Number.isFinite(clientWidth) ? Math.max(0, clientWidth) : 0;
  const safeScrollWidth = Number.isFinite(scrollWidth) ? Math.max(0, scrollWidth) : 0;
  const safeCurrent = Number.isFinite(currentScrollLeft) ? Math.max(0, currentScrollLeft) : 0;

  const maxScrollLeft = Math.max(0, safeScrollWidth - safeClientWidth);
  if (maxScrollLeft <= 0 || safeClientWidth <= 0) return 0;

  const delta =
    stepPx !== undefined && Number.isFinite(stepPx) && stepPx > 0
      ? stepPx
      : Math.max(240, Math.round(safeClientWidth * 0.75));

  const rawTarget = direction === "right" ? safeCurrent + delta : safeCurrent - delta;
  return Math.min(maxScrollLeft, Math.max(0, rawTarget));
}

export interface ExecutiveKpiSummary {
  totalHouseholds: number;
  totalFamilies: number;
  multiFamilyHouseholds: number;
  multiFamilyRate: string;
  avgFamiliesPerHh: string;
  totalPopulation: number;
  totalMales: number;
  totalFemales: number;
  totalUnspecifiedSex: number;
  malePct: string;
  femalePct: string;
  sexRatio: number | null;
  populationSdd: SexDisaggregatedCount;
  poorHouseholds: number;
  avgPoorRate: string;
  avgElecRate: string;
  avgNetRate: string;
  totalOsyHh: number;
  osyRate: string;
  osySdd: SexDisaggregatedCount;
  totalNonLiterateHh: number;
  nonLiterateRate: string;
  nonLiterateSdd: SexDisaggregatedCount;
  totalUnreachedPoor: number;
  totalFisherfolk: number;
  fisherfolkRate: string;
  fisherfolkSdd: SexDisaggregatedCount;
  totalFarmer: number;
  farmerRate: string;
  farmerSdd: SexDisaggregatedCount;
  seniorSdd: SexDisaggregatedCount;
  pwdSdd: SexDisaggregatedCount;
  soloParentSdd: SexDisaggregatedCount;
}

/**
 * Computes scoped Executive Dashboard headline KPI counts and normalized rates
 * without double-counting overlapping member-derived household indicators
 * (e.g., households with both a Fisherfolk and a Farmer member), while surfacing
 * RA 9710 Sex-Disaggregated Data (SDD) totals for member-level indicators.
 */
export function buildExecutiveKpiSummary(
  scopeChoropleth: readonly DashboardChoroplethRow[],
  scopeReport: readonly BarangayAggregatedReportRow[],
): ExecutiveKpiSummary {
  const choroplethHouseholds = scopeChoropleth.reduce(
    (s, r) => s + r.totalHouseholds,
    0,
  );
  const reportHouseholds = scopeReport.reduce(
    (s, r) => s + r.totalHouseholds,
    0,
  );
  const totalHouseholds =
    choroplethHouseholds > 0 ? choroplethHouseholds : reportHouseholds;
  const reportDenominator =
    reportHouseholds > 0 ? reportHouseholds : totalHouseholds;

  const totalFamilies = scopeReport.reduce(
    (s, r) => s + (r.totalFamilies ?? 0),
    0,
  );
  const multiFamilyHouseholds = scopeReport.reduce(
    (s, r) => s + (r.multiFamilyHouseholds ?? 0),
    0,
  );
  const avgFamiliesPerHh =
    reportDenominator > 0
      ? (totalFamilies / reportDenominator).toFixed(2)
      : "0.00";

  const totalPopulation =
    choroplethHouseholds > 0
      ? scopeChoropleth.reduce((s, r) => s + r.totalPopulation, 0)
      : scopeReport.reduce((s, r) => s + r.totalPopulation, 0);

  const reportPopSdd = sumSddCounts(
    scopeReport.map(
      (r) =>
        r.memberSdd?.population ??
        createSddCount(
          r.totalMales,
          r.totalFemales,
          r.totalUnspecifiedSex ??
            Math.max(0, r.totalPopulation - r.totalMales - r.totalFemales),
        ),
    ),
  );
  const choroplethPopSdd = createSddCount(
    scopeChoropleth.reduce((s, r) => s + r.totalMales, 0),
    scopeChoropleth.reduce((s, r) => s + r.totalFemales, 0),
    scopeChoropleth.reduce((s, r) => s + r.totalUnspecifiedSex, 0),
  );
  const populationSdd =
    reportPopSdd.total > 0 ? reportPopSdd : choroplethPopSdd;

  const poorHouseholds =
    choroplethHouseholds > 0
      ? scopeChoropleth.reduce((s, r) => s + r.poorHouseholds, 0)
      : scopeReport.reduce((s, r) => s + r.poorHouseholds, 0);

  const totalOsyHh = scopeReport.reduce(
    (s, r) => s + (r.householdsWithOsy ?? r.outOfSchoolYouthCount ?? 0),
    0,
  );
  const totalNonLiterateHh = scopeReport.reduce(
    (s, r) => s + (r.nonLiterateCount ?? 0),
    0,
  );
  const totalUnreachedPoor = scopeReport.reduce(
    (s, r) => s + (r.no4psPoorHouseholds ?? 0),
    0,
  );
  const totalFisherfolk = scopeReport.reduce(
    (s, r) => s + (r.fisherfolkCount ?? 0),
    0,
  );
  const totalFarmer = scopeReport.reduce(
    (s, r) => s + (r.farmerCount ?? 0),
    0,
  );

  const osySdd = sumSddCounts(
    scopeReport.map((r) => r.memberSdd?.outOfSchoolYouth),
  );
  const nonLiterateSdd = sumSddCounts(
    scopeReport.map((r) => r.memberSdd?.nonLiterate),
  );
  const fisherfolkSdd = sumSddCounts(
    scopeReport.map((r) => r.memberSdd?.fisherfolk),
  );
  const farmerSdd = sumSddCounts(scopeReport.map((r) => r.memberSdd?.farmer));
  const seniorSdd = sumSddCounts(
    scopeReport.map((r) => r.memberSdd?.seniorCitizens),
  );
  const pwdSdd = sumSddCounts(scopeReport.map((r) => r.memberSdd?.pwd));
  const soloParentSdd = sumSddCounts(
    scopeReport.map((r) => r.memberSdd?.soloParents),
  );

  const avgPoorRate = toPct(poorHouseholds, totalHouseholds);
  const avgElecRate =
    scopeChoropleth.length > 0
      ? scopeChoropleth.reduce((s, r) => s + r.electricity_rate, 0) /
        scopeChoropleth.length
      : 0;
  const avgNetRate =
    scopeChoropleth.length > 0
      ? scopeChoropleth.reduce((s, r) => s + r.internet_rate, 0) /
        scopeChoropleth.length
      : 0;

  return {
    totalHouseholds,
    totalFamilies,
    multiFamilyHouseholds,
    multiFamilyRate: toPct(multiFamilyHouseholds, reportDenominator).toFixed(1),
    avgFamiliesPerHh,
    totalPopulation,
    totalMales: populationSdd.male,
    totalFemales: populationSdd.female,
    totalUnspecifiedSex: populationSdd.unspecified,
    malePct: computeSexSharePct(populationSdd.male, populationSdd.total).toFixed(1),
    femalePct: computeSexSharePct(
      populationSdd.female,
      populationSdd.total,
    ).toFixed(1),
    sexRatio: computeSexRatio(populationSdd.male, populationSdd.female),
    populationSdd,
    poorHouseholds,
    avgPoorRate: avgPoorRate.toFixed(1),
    avgElecRate: avgElecRate.toFixed(1),
    avgNetRate: avgNetRate.toFixed(1),
    totalOsyHh,
    osyRate: toPct(totalOsyHh, reportDenominator).toFixed(1),
    osySdd,
    totalNonLiterateHh,
    nonLiterateRate: toPct(totalNonLiterateHh, reportDenominator).toFixed(1),
    nonLiterateSdd,
    totalUnreachedPoor,
    totalFisherfolk,
    fisherfolkRate: toPct(totalFisherfolk, reportDenominator).toFixed(1),
    fisherfolkSdd,
    totalFarmer,
    farmerRate: toPct(totalFarmer, reportDenominator).toFixed(1),
    farmerSdd,
    seniorSdd,
    pwdSdd,
    soloParentSdd,
  };
}
