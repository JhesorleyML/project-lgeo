import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSddCount, type BarangayAggregatedReportRow } from "@cbms/shared";
import {
  aggregateGisInfrastructureData,
  build10AxisMpiRadarData,
  buildAgeSexPyramidData,
  buildBarangaySddIndicatorBars,
  buildEducationChartData,
  buildExecutiveKpiSummary,
  buildFourPsGapChartData,
  buildGraduatedPovertyCurveData,
  buildLivelihoodChartData,
  buildSectoralSddParityData,
  buildVulnerableSectorBars,
  buildYoYComparisonRows,
  computeKpiScrollState,
  computeNextKpiScrollLeft,
  getMetricValueFromChoroplethRow,
  parseChoroplethFeatures,
} from "../dashboardAnalytics.js";

const MOCK_BARANGAY_REPORT_ROWS: readonly BarangayAggregatedReportRow[] = [
  {
    barangayGeoCode: "1608506001",
    barangayName: "Aurelio",
    totalHouseholds: 612,
    totalFamilies: 734,
    multiFamilyHouseholds: 98,
    totalPopulation: 2685,
    totalMales: 1375,
    totalFemales: 1310,
    matchingHouseholds: 612,
    matchingRate: 100,
    poorHouseholds: 174,
    poorRate: 28.4,
    nearPoor5Households: 222,
    fourPsHouseholds: 150,
    fourPsRate: 24.5,
    no4psPoorHouseholds: 24,
    outOfSchoolYouthCount: 72,
    householdsWithOsy: 61,
    attendingSchoolCount: 410,
    nonLiterateCount: 28,
    tvetCount: 84,
    seniorCitizensCount: 185,
    householdsWithSenior: 148,
    pwdCount: 54,
    householdsWithPwd: 49,
    soloParentCount: 39,
    fisherfolkCount: 118,
    farmerCount: 88,
    unemployedCount: 64,
    underemployedCount: 112,
    ofwCount: 34,
    foodInsecureHouseholds: 94,
    unimprovedWaterHouseholds: 66,
    unimprovedSanitationHouseholds: 37,
    makeshiftHousingHouseholds: 59,
    noElectricityHouseholds: 36,
    noInternetHouseholds: 289,
    disasterShockHouseholds: 177,
    indicatorCounts: {},
  },
  {
    barangayGeoCode: "1608506002",
    barangayName: "Cuarinta",
    totalHouseholds: 384,
    totalFamilies: 402,
    multiFamilyHouseholds: 16,
    totalPopulation: 1710,
    totalMales: 875,
    totalFemales: 835,
    matchingHouseholds: 384,
    matchingRate: 100,
    poorHouseholds: 180,
    poorRate: 46.8,
    nearPoor5Households: 213,
    fourPsHouseholds: 135,
    fourPsRate: 35.2,
    no4psPoorHouseholds: 45,
    outOfSchoolYouthCount: 68,
    householdsWithOsy: 58,
    attendingSchoolCount: 245,
    nonLiterateCount: 29,
    tvetCount: 42,
    seniorCitizensCount: 120,
    householdsWithSenior: 96,
    pwdCount: 38,
    householdsWithPwd: 35,
    soloParentCount: 28,
    fisherfolkCount: 105,
    farmerCount: 74,
    unemployedCount: 52,
    underemployedCount: 89,
    ofwCount: 18,
    foodInsecureHouseholds: 97,
    unimprovedWaterHouseholds: 68,
    unimprovedSanitationHouseholds: 38,
    makeshiftHousingHouseholds: 61,
    noElectricityHouseholds: 67,
    noInternetHouseholds: 279,
    disasterShockHouseholds: 142,
    indicatorCounts: {},
  },
];

describe("Web-GIS Dashboard Visualizations & Anti-Clutter Analytics Transformations", () => {
  const mockChoroplethFeatures = MOCK_BARANGAY_REPORT_ROWS.map((r) => ({
    properties: {
      barangayGeoCode: r.barangayGeoCode,
      barangayName: r.barangayName,
      totalHouseholds: r.totalHouseholds,
      totalPopulation: r.totalPopulation,
      poorHouseholds: r.poorHouseholds,
      poor_rate: r.poorRate,
      near_poor_5_rate: Number((r.poorRate + 6.5).toFixed(1)),
      near_poor_10_rate: Number((r.poorRate + 11.2).toFixed(1)),
      near_poor_15_rate: Number((r.poorRate + 15.8).toFixed(1)),
      near_poor_20_rate: Number((r.poorRate + 19.4).toFixed(1)),
      near_poor_25_rate: Number((r.poorRate + 23.1).toFixed(1)),
      electricity_rate: 92.4,
      internet_rate: 51.2,
      beneficiary_4ps_rate: r.fourPsRate,
    },
  }));

  it("parses Barangay choropleth features and toggles cleanly between Normalized % Rate and Absolute HH Count (MAUP mitigation)", () => {
    const parsed = parseChoroplethFeatures(mockChoroplethFeatures);
    assert.equal(parsed.length, 2);

    const aurelio = parsed.find((b) => b.barangayGeoCode === "1608506001")!;
    assert.ok(aurelio);

    const rateVal = getMetricValueFromChoroplethRow(
      aurelio,
      "poor_rate",
      "rate",
    );
    const countVal = getMetricValueFromChoroplethRow(
      aurelio,
      "poor_rate",
      "count",
    );
    assert.equal(rateVal, aurelio.poor_rate);
    assert.equal(
      countVal,
      Math.round((aurelio.poor_rate / 100) * aurelio.totalHouseholds),
    );
  });

  it("builds the 10-Axis Multidimensional Deprivation Radar including Education (OSY) and Employment (Unemployed)", () => {
    const radarAll = build10AxisMpiRadarData(MOCK_BARANGAY_REPORT_ROWS, "ALL");
    assert.equal(radarAll.length, 10);

    const axisLabels = radarAll.map((d) => d.shortAxis);
    assert.deepEqual(axisLabels, [
      "Poverty",
      "OSY (Edu)",
      "Unemployed",
      "Hunger",
      "Water Gap",
      "Sanitation",
      "Housing",
      "No Power",
      "No Internet",
      "Disaster",
    ]);

    // When scoped to ALL, scopeRate equals municipalRate
    for (const axis of radarAll) {
      assert.equal(axis.scopeRate, axis.municipalRate);
      assert.ok(axis.municipalCount > 0);
    }

    // When cross-filtered to high-poverty Barangay Cuarinta (1608506002), poverty scopeRate exceeds municipalRate
    const radarCuarinta = build10AxisMpiRadarData(
      MOCK_BARANGAY_REPORT_ROWS,
      "1608506002",
    );
    const povertyAxis = radarCuarinta.find((a) => a.shortAxis === "Poverty")!;
    assert.ok(
      povertyAxis.scopeRate > povertyAxis.municipalRate,
      `Expected Cuarinta poverty rate (${povertyAxis.scopeRate}%) to exceed municipal average (${povertyAxis.municipalRate}%)`,
    );
  });

  it("builds monotonically non-decreasing Graduated Poverty & Shock-Vulnerability Buffer (+5% to +25%) curves", () => {
    const parsed = parseChoroplethFeatures(mockChoroplethFeatures);
    const curve = buildGraduatedPovertyCurveData(parsed, "1608506002");
    assert.equal(curve.length, 6);
    for (let i = 1; i < curve.length; i++) {
      assert.ok(
        curve[i]!.rate >= curve[i - 1]!.rate,
        `Expected threshold ${curve[i]!.shortLabel} (${curve[i]!.rate}%) >= ${curve[i - 1]!.shortLabel} (${curve[i - 1]!.rate}%)`,
      );
    }
  });

  it("builds Tab 2 Education (OSY, Literacy Gap, TVET) and Employment/Livelihood (Fisherfolk, Farmers, Unemployed, Underemployed) datasets", () => {
    const eduRates = buildEducationChartData(
      MOCK_BARANGAY_REPORT_ROWS,
      "rate",
    );
    const eduCounts = buildEducationChartData(
      MOCK_BARANGAY_REPORT_ROWS,
      "count",
    );
    assert.equal(eduRates.length, 2);
    assert.equal(eduCounts.length, 2);

    // Sorted descending by OSY value
    assert.ok(eduRates[0]!.osyValue >= eduRates[1]!.osyValue);
    assert.ok(eduCounts[0]!.osyCount > 0);
    assert.ok(eduCounts[0]!.nonLiterateCount > 0);
    assert.ok(eduCounts[0]!.tvetCount > 0);

    const livRates = buildLivelihoodChartData(
      MOCK_BARANGAY_REPORT_ROWS,
      "rate",
    );
    const livCounts = buildLivelihoodChartData(
      MOCK_BARANGAY_REPORT_ROWS,
      "count",
    );
    assert.equal(livRates.length, 2);
    assert.ok(livCounts[0]!.fisherfolkCount > 0);
    assert.ok(livCounts[0]!.farmerCount > 0);
    assert.ok(livCounts[0]!.unemployedCount > 0);
    assert.ok(livCounts[0]!.underemployedCount > 0);
    assert.ok(livCounts[0]!.ofwCount > 0);
  });

  it("builds Tab 3 4Ps Coverage Gap and Vulnerable Sector Bars with direct MapLibre filter deep-link IDs", () => {
    const gapData = buildFourPsGapChartData(
      MOCK_BARANGAY_REPORT_ROWS,
      "count",
    );
    assert.equal(gapData.length, 2);
    for (const row of gapData) {
      assert.equal(
        row.coveredPoorCount + row.unreachedPoorGapCount,
        row.totalPoorCount,
      );
    }

    const sectorBars = buildVulnerableSectorBars(
      MOCK_BARANGAY_REPORT_ROWS,
      "ALL",
      "rate",
    );
    assert.equal(sectorBars.length, 8);
    const seniorBar = sectorBars.find((b) => b.id === "senior_citizen")!;
    assert.equal(seniorBar.mapCriterion, "senior_citizen");
    assert.ok(seniorBar.count > 0);
    assert.ok(seniorBar.rate > 0);
  });

  it("aggregates Tab 4 GIS Reference Layers (CLUP Land Use ha, Road Condition km, Facility Sectors) and Longitudinal YoY Diverging Deltas", () => {
    const gis = aggregateGisInfrastructureData(
      [
        { properties: { luCategory: "Forestland", areaHectares: 1200.5 } },
        { properties: { luCategory: "Residential", areaHectares: 450.25 } },
      ],
      [
        { properties: { roadCondition: "Good", lengthMeters: 25400 } },
        { properties: { roadCondition: "Fair", lengthMeters: 12600 } },
      ],
      [
        { properties: { sectorCategory: "HEALTH_WELFARE" } },
        { properties: { sectorCategory: "HEALTH_WELFARE" } },
        { properties: { sectorCategory: "EDUCATION" } },
      ],
    );

    assert.equal(gis.landUseByCategory[0]!.category, "Forestland");
    assert.equal(gis.landUseByCategory[0]!.hectares, 1200.5);
    assert.equal(gis.roadsByCondition[0]!.condition, "Good");
    assert.equal(gis.roadsByCondition[0]!.lengthKm, 25.4);
    assert.equal(
      gis.facilitiesBySector.find((s) => s.id === "HEALTH_WELFARE")?.count,
      2,
    );

    // YoY Diverging Delta test: poverty reduction (-4.2%) is a positive outcome; internet gain (+10.5%) is a positive outcome
    const features2022 = [
      {
        properties: {
          barangayGeoCode: "1608506001",
          barangayName: "Aurelio",
          totalHouseholds: 580,
          poor_rate: 32.6,
          internet_rate: 42.3,
        },
      },
    ];
    const features2024 = [
      {
        properties: {
          barangayGeoCode: "1608506001",
          barangayName: "Aurelio",
          totalHouseholds: 612,
          poor_rate: 28.4,
          internet_rate: 52.8,
        },
      },
    ];

    const yoyPoor = buildYoYComparisonRows(
      features2022,
      features2024,
      "poor_rate",
    );
    assert.equal(yoyPoor.rows[0]!.delta, -4.2);
    assert.equal(yoyPoor.rows[0]!.isPositiveOutcome, true);

    const yoyNet = buildYoYComparisonRows(
      features2022,
      features2024,
      "internet_rate",
    );
    assert.equal(yoyNet.rows[0]!.delta, 10.5);
    assert.equal(yoyNet.rows[0]!.isPositiveOutcome, true);
  });

  it("computes horizontal KPI carousel overflow and edge affordance states accurately", () => {
    // 4 cards fitting exact desktop container width (1152px): no overflow
    assert.deepEqual(computeKpiScrollState(0, 1152, 1152), {
      hasOverflow: false,
      canScrollLeft: false,
      canScrollRight: false,
    });

    // Sub-pixel rounding within 2px tolerance should not trigger false overflow
    assert.deepEqual(computeKpiScrollState(0, 1152, 1153.5), {
      hasOverflow: false,
      canScrollLeft: false,
      canScrollRight: false,
    });

    // 6 cards overflowing (scrollWidth = 1736, clientWidth = 1152, maxScrollLeft = 584)
    // Start edge (0 and within tolerance)
    assert.deepEqual(computeKpiScrollState(0, 1152, 1736), {
      hasOverflow: true,
      canScrollLeft: false,
      canScrollRight: true,
    });
    assert.deepEqual(computeKpiScrollState(1.5, 1152, 1736), {
      hasOverflow: true,
      canScrollLeft: false,
      canScrollRight: true,
    });

    // Mid-scroll: both left and right arrows active
    assert.deepEqual(computeKpiScrollState(292, 1152, 1736), {
      hasOverflow: true,
      canScrollLeft: true,
      canScrollRight: true,
    });

    // End edge (exact and within 2px tolerance)
    assert.deepEqual(computeKpiScrollState(584, 1152, 1736), {
      hasOverflow: true,
      canScrollLeft: true,
      canScrollRight: false,
    });
    assert.deepEqual(computeKpiScrollState(582.5, 1152, 1736), {
      hasOverflow: true,
      canScrollLeft: true,
      canScrollRight: false,
    });

    // Defensive edge cases: collapsed container, negative rubber-band overscroll, non-finite numbers
    assert.deepEqual(computeKpiScrollState(0, 0, 1736), {
      hasOverflow: false,
      canScrollLeft: false,
      canScrollRight: false,
    });
    assert.deepEqual(computeKpiScrollState(-12, 1152, 1736), {
      hasOverflow: true,
      canScrollLeft: false,
      canScrollRight: true,
    });
    assert.deepEqual(computeKpiScrollState(Number.NaN, 1152, 1736), {
      hasOverflow: true,
      canScrollLeft: false,
      canScrollRight: true,
    });
  });

  it("computes clamped next horizontal scroll positions for Left/Right KPI carousel navigation", () => {
    // Explicit 1-card step (276px card + 16px gap = 292px) across 6 cards (maxScrollLeft = 584)
    assert.equal(computeNextKpiScrollLeft(0, 1152, 1736, "right", 292), 292);
    assert.equal(computeNextKpiScrollLeft(292, 1152, 1736, "right", 292), 584);
    assert.equal(computeNextKpiScrollLeft(450, 1152, 1736, "right", 292), 584);

    // Stepping left and clamping cleanly at 0
    assert.equal(computeNextKpiScrollLeft(584, 1152, 1736, "left", 292), 292);
    assert.equal(computeNextKpiScrollLeft(120, 1152, 1736, "left", 292), 0);

    // Default responsive step (~75% of clientWidth, minimum 240px)
    assert.equal(computeNextKpiScrollLeft(0, 800, 2000, "right"), 600);
    assert.equal(computeNextKpiScrollLeft(0, 280, 1000, "right"), 240);

    // No-overflow or zero-width container always resolves to 0
    assert.equal(computeNextKpiScrollLeft(0, 1152, 1152, "right", 292), 0);
    assert.equal(computeNextKpiScrollLeft(100, 0, 1736, "right", 292), 0);
  });

  it("computes accurate scoped Executive KPI summary for separated Out-of-School Youth and Primary Livelihood cards", () => {
    const parsedChoropleth = parseChoroplethFeatures(mockChoroplethFeatures);

    // Municipal scope (both barangays: 612 + 384 = 996 HH)
    const municipal = buildExecutiveKpiSummary(
      parsedChoropleth,
      MOCK_BARANGAY_REPORT_ROWS,
    );
    assert.equal(municipal.totalHouseholds, 996);
    assert.equal(municipal.totalFamilies, 1136);
    assert.equal(municipal.multiFamilyHouseholds, 114);
    assert.equal(municipal.multiFamilyRate, "11.4");
    assert.equal(municipal.avgFamiliesPerHh, "1.14");
    assert.equal(municipal.totalPopulation, 4395);
    assert.equal(municipal.poorHouseholds, 354);
    assert.equal(municipal.avgPoorRate, "35.5");
    assert.equal(municipal.totalUnreachedPoor, 69);

    // Separated Card 3: Out-of-School Youth (OSY) + Non-Literate HH
    assert.equal(municipal.totalOsyHh, 119);
    assert.equal(municipal.osyRate, "11.9");
    assert.equal(municipal.totalNonLiterateHh, 57);
    assert.equal(municipal.nonLiterateRate, "5.7");

    // Separated Card 4: Primary Livelihood (independent HH counts & rates — no double counting)
    assert.equal(municipal.totalFisherfolk, 223);
    assert.equal(municipal.fisherfolkRate, "22.4");
    assert.equal(municipal.totalFarmer, 162);
    assert.equal(municipal.farmerRate, "16.3");

    // Single-Barangay cross-filter scope (Cuarinta: 384 HH)
    const cuarinta = buildExecutiveKpiSummary(
      parsedChoropleth.filter((r) => r.barangayGeoCode === "1608506002"),
      MOCK_BARANGAY_REPORT_ROWS.filter(
        (r) => r.barangayGeoCode === "1608506002",
      ),
    );
    assert.equal(cuarinta.totalHouseholds, 384);
    assert.equal(cuarinta.totalFamilies, 402);
    assert.equal(cuarinta.multiFamilyHouseholds, 16);
    assert.equal(cuarinta.multiFamilyRate, "4.2");
    assert.equal(cuarinta.avgFamiliesPerHh, "1.05");
    assert.equal(cuarinta.totalOsyHh, 58);
    assert.equal(cuarinta.osyRate, "15.1");
    assert.equal(cuarinta.totalNonLiterateHh, 29);
    assert.equal(cuarinta.nonLiterateRate, "7.6");
    assert.equal(cuarinta.totalFisherfolk, 105);
    assert.equal(cuarinta.fisherfolkRate, "27.3");
    assert.equal(cuarinta.totalFarmer, 74);
    assert.equal(cuarinta.farmerRate, "19.3");

    // Empty dataset guard (0 uploaded households => 0 counts and 0.0% rates, never NaN)
    const empty = buildExecutiveKpiSummary([], []);
    assert.equal(empty.totalHouseholds, 0);
    assert.equal(empty.totalFamilies, 0);
    assert.equal(empty.multiFamilyHouseholds, 0);
    assert.equal(empty.multiFamilyRate, "0.0");
    assert.equal(empty.avgFamiliesPerHh, "0.00");
    assert.equal(empty.osyRate, "0.0");
    assert.equal(empty.nonLiterateRate, "0.0");
    assert.equal(empty.fisherfolkRate, "0.0");
    assert.equal(empty.farmerRate, "0.0");

    // Partial load fallback: reportRows loaded before choroplethRows still computes accurate rates
    const reportOnly = buildExecutiveKpiSummary([], MOCK_BARANGAY_REPORT_ROWS);
    assert.equal(reportOnly.totalHouseholds, 996);
    assert.equal(reportOnly.osyRate, "11.9");
    assert.equal(reportOnly.fisherfolkRate, "22.4");
    assert.equal(reportOnly.farmerRate, "16.3");
  });

  it("builds RA 9710 SDD Age-Sex Pyramid, Sectoral Parity Matrix, Barangay M/F Split Bars, and Choropleth Sex Ratios", () => {
    const sddChoropleth = parseChoroplethFeatures([
      {
        properties: {
          barangayGeoCode: "1608506001",
          barangayName: "Aurelio",
          totalHouseholds: 612,
          totalPopulation: 2685,
          totalMales: 1375,
          totalFemales: 1310,
          poorHouseholds: 174,
          poor_rate: 28.4,
        },
      },
    ]);
    assert.equal(sddChoropleth[0]!.totalMales, 1375);
    assert.equal(sddChoropleth[0]!.totalFemales, 1310);
    assert.equal(sddChoropleth[0]!.totalUnspecifiedSex, 0);
    assert.equal(sddChoropleth[0]!.sexRatio, 105);

    const sddReportRows: BarangayAggregatedReportRow[] = [
      {
        ...MOCK_BARANGAY_REPORT_ROWS[0]!,
        totalUnspecifiedSex: 0,
        sexRatio: 105,
        memberSdd: {
          population: createSddCount(1375, 1310, 0),
          ageCohorts: {
            "0_4": createSddCount(130, 120, 0),
            "5_14": createSddCount(275, 255, 0),
            "15_24": createSddCount(260, 240, 0),
            "25_59": createSddCount(627, 593, 0),
            "60_plus": createSddCount(83, 102, 0),
          },
          outOfSchoolYouth: createSddCount(40, 32, 0),
          attendingSchool: createSddCount(208, 202, 0),
          nonLiterate: createSddCount(15, 13, 0),
          tvet: createSddCount(45, 39, 0),
          seniorCitizens: createSddCount(83, 102, 0),
          pwd: createSddCount(28, 26, 0),
          soloParents: createSddCount(9, 30, 0),
          pregnantOrLactating: createSddCount(0, 31, 0),
          fisherfolk: createSddCount(97, 21, 0),
          farmer: createSddCount(60, 28, 0),
          unemployed: createSddCount(35, 29, 0),
          underemployed: createSddCount(65, 47, 0),
          ofw: createSddCount(16, 18, 0),
          indicatorSdd: {},
        },
      },
    ];

    // Age-Sex Pyramid: ordered 60+ -> 0-4, maleNegative is <= 0
    const pyramid = buildAgeSexPyramidData(sddReportRows, "ALL", "count");
    assert.equal(pyramid.length, 5);
    assert.equal(pyramid[0]!.cohortId, "60_plus");
    assert.equal(pyramid[4]!.cohortId, "0_4");
    assert.equal(pyramid[0]!.maleNegative, -83);
    assert.equal(pyramid[0]!.femaleValue, 102);
    assert.equal(
      pyramid.reduce((s, d) => s + d.totalCount, 0),
      2685,
    );

    // Sectoral SDD Parity Matrix: solo parents GPI > 1 (female majority), fisherfolk GPI < 1 (male majority)
    const parity = buildSectoralSddParityData(sddReportRows, "ALL", "rate");
    const soloRow = parity.find((d) => d.id === "solo_parent")!;
    const fishRow = parity.find((d) => d.id === "fisherfolk")!;
    assert.ok(soloRow.gpi !== null && soloRow.gpi > 3);
    assert.ok(fishRow.gpi !== null && fishRow.gpi < 0.3);
    assert.equal(
      Number((soloRow.maleValue + soloRow.femaleValue).toFixed(1)),
      100,
    );

    // Barangay SDD indicator bars
    const osyBars = buildBarangaySddIndicatorBars(
      sddReportRows,
      "outOfSchoolYouth",
      "count",
    );
    assert.equal(osyBars[0]!.maleCount, 40);
    assert.equal(osyBars[0]!.femaleCount, 32);
    assert.equal(osyBars[0]!.totalCount, 72);

    // Vulnerable sector bars distinguish MEMBER (with sdd) vs HOUSEHOLD (without sdd)
    const vulnBars = buildVulnerableSectorBars(sddReportRows, "ALL", "count");
    const seniorBar = vulnBars.find((b) => b.id === "senior_citizen")!;
    const waterBar = vulnBars.find((b) => b.id === "unimproved_water")!;
    assert.equal(seniorBar.level, "MEMBER");
    assert.equal(seniorBar.maleValue, 83);
    assert.equal(seniorBar.femaleValue, 102);
    assert.equal(waterBar.level, "HOUSEHOLD");
    assert.equal(waterBar.sdd, undefined);

    // Executive KPI summary exposes SDD fields
    const kpi = buildExecutiveKpiSummary(sddChoropleth, sddReportRows);
    assert.equal(kpi.totalMales, 1375);
    assert.equal(kpi.totalFemales, 1310);
    assert.equal(kpi.sexRatio, 105);
    assert.equal(kpi.osySdd.male, 40);
    assert.equal(kpi.osySdd.female, 32);
    assert.equal(kpi.fisherfolkSdd.male, 97);
    assert.equal(kpi.fisherfolkSdd.female, 21);
  });
});
