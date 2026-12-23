import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createEmptyAgeCohorts,
  createSddCount,
  type BarangayAggregatedReportRow,
  type ReportIndicatorId,
  type ReportPreviewResponse,
} from '@cbms/shared';
import {
  buildPrintReportModel,
  type ReportSignatoryAccountLike,
} from '../../../utils/printReportModel.js';
import { PrintableBarangaySummaryReport } from '../PrintableBarangaySummaryReport.js';

function createFixtureRows(): BarangayAggregatedReportRow[] {
  const zero = createSddCount(0, 0, 0);
  const makeRow = (
    code: string,
    name: string,
    hh: number,
    fam: number,
    m: number,
    f: number,
    osy: [number, number],
    pwd: [number, number],
    sen: [number, number],
    solo: [number, number],
  ): BarangayAggregatedReportRow => {
    const cohorts = createEmptyAgeCohorts();
    cohorts['0_4'] = createSddCount(50, 48);
    cohorts['5_14'] = createSddCount(110, 105);
    cohorts['15_24'] = createSddCount(120, 115);
    cohorts['25_59'] = createSddCount(m - 340, f - 333);
    cohorts['60_plus'] = createSddCount(60, 65);
    const pop = createSddCount(m, f);
    const osySdd = createSddCount(osy[0], osy[1]);
    const pwdSdd = createSddCount(pwd[0], pwd[1]);
    const senSdd = createSddCount(sen[0], sen[1]);
    const soloSdd = createSddCount(solo[0], solo[1]);
    const osyCohorts = createEmptyAgeCohorts();
    osyCohorts['5_14'] = createSddCount(Math.round(osy[0] * 0.4), Math.round(osy[1] * 0.4));
    osyCohorts['15_24'] = createSddCount(
      osy[0] - osyCohorts['5_14'].male,
      osy[1] - osyCohorts['5_14'].female,
    );
    const senCohorts = createEmptyAgeCohorts();
    senCohorts['60_plus'] = senSdd;
    const pwdCohorts = createEmptyAgeCohorts();
    pwdCohorts['0_4'] = createSddCount(1, 0);
    pwdCohorts['5_14'] = createSddCount(2, 1);
    pwdCohorts['15_24'] = createSddCount(2, 2);
    pwdCohorts['25_59'] = createSddCount(Math.max(0, pwd[0] - 8), Math.max(0, pwd[1] - 5));
    pwdCohorts['60_plus'] = createSddCount(3, 2);

    return {
      barangayGeoCode: code,
      barangayName: name,
      totalHouseholds: hh,
      totalFamilies: fam,
      multiFamilyHouseholds: fam - hh,
      totalPopulation: pop.total,
      totalMales: m,
      totalFemales: f,
      totalUnspecifiedSex: 0,
      sexRatio: Number(((m / f) * 100).toFixed(1)),
      memberSdd: {
        population: pop,
        matchingHouseholdResidents: createSddCount(Math.round(m * 0.25), Math.round(f * 0.25)),
        ageCohorts: cohorts,
        outOfSchoolYouth: osySdd,
        attendingSchool: zero,
        nonLiterate: zero,
        tvet: zero,
        seniorCitizens: senSdd,
        pwd: pwdSdd,
        soloParents: soloSdd,
        pregnantOrLactating: zero,
        fisherfolk: zero,
        farmer: zero,
        unemployed: zero,
        underemployed: zero,
        ofw: zero,
        indicatorSdd: {
          out_of_school_youth: osySdd,
          pwd: pwdSdd,
          senior_citizen: senSdd,
          solo_parent: soloSdd,
        },
        indicatorAgeCohorts: {
          out_of_school_youth: osyCohorts,
          senior_citizen: senCohorts,
          pwd: pwdCohorts,
          solo_parent: pwdCohorts,
        },
      },
      matchingHouseholds: Math.round(hh * 0.25),
      matchingRate: 25,
      poorHouseholds: Math.round(hh * 0.2),
      poorRate: 20,
      nearPoor5Households: 0,
      fourPsHouseholds: 0,
      fourPsRate: 0,
      no4psPoorHouseholds: 35,
      outOfSchoolYouthCount: osySdd.total,
      householdsWithOsy: 0,
      seniorCitizensCount: senSdd.total,
      householdsWithSenior: 0,
      pwdCount: pwdSdd.total,
      householdsWithPwd: 0,
      soloParentCount: soloSdd.total,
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
      indicatorCounts: {
        poor: Math.round(hh * 0.2),
        no_4ps_poor: 35,
        out_of_school_youth: osySdd.total,
        pwd: pwdSdd.total,
        senior_citizen: senSdd.total,
        solo_parent: soloSdd.total,
      },
    };
  };

  return [
    makeRow('1608506001', 'Aurelio', 600, 720, 1100, 1050, [24, 19], [15, 11], [70, 82], [9, 28]),
    makeRow('1608506009', 'Poblacion', 400, 480, 750, 790, [16, 14], [10, 9], [52, 61], [5, 18]),
  ];
}

function makeResponse(criteria: ReportIndicatorId[]): ReportPreviewResponse {
  const rows = createFixtureRows();
  return {
    summary: {
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      barangayGeoCode: 'ALL',
      criteria,
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      usingSampleFallback: false,
      totalMatchingRows: rows.length,
      totalHouseholdsCovered: rows.reduce((s, r) => s + r.matchingHouseholds, 0),
      totalPopulationCovered: rows.reduce((s, r) => s + r.totalPopulation, 0),
      totalPoorHouseholds: 0,
      totalFourPsHouseholds: 0,
      totalOutOfSchoolYouth: 0,
      totalSeniorCitizens: 0,
      totalPwdMembers: 0,
      prunedHouseholdTablesJoined: [],
      prunedMemberTablesJoined: [],
    },
    barangayRows: rows,
  };
}

const ACCOUNTS: readonly ReportSignatoryAccountLike[] = [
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

describe('PrintableBarangaySummaryReport SSR Rendering', () => {
  it('renders repeating official LGU MPDC header/footer, reference HH & Population, SDD tables, SVG graphs, and dynamic signatories', () => {
    const criteria: ReportIndicatorId[] = ['out_of_school_youth'];
    const model = buildPrintReportModel({
      data: makeResponse(criteria),
      sourceReportType: 'MEMBER_ROSTER',
      activeRole: 'MUNICIPAL_STATISTICIAN',
      barangayScopeLabel: 'All 12 Barangays (Municipality of San Jose)',
      selectedCriteria: criteria,
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      omittedRosterSearch: 'Dela Cruz',
      accounts: ACCOUNTS,
    });

    const html = renderToStaticMarkup(
      React.createElement(PrintableBarangaySummaryReport, {
        model,
        generatedAtLabel: 'December 22, 2026',
      }),
    );

    // Repeating LGU print shell (thead header + tfoot spacer + pinned bottom footer)
    assert.match(html, /class="cbms-print-shell"/);
    assert.match(html, /class="cbms-print-shell-head"/);
    assert.match(html, /class="cbms-print-shell-foot"/);
    assert.match(html, /class="cbms-print-footer-spacer"/);
    assert.match(html, /class="cbms-print-fixed-footer"/);
    assert.match(html, /\/report-assets\/san-jose-seal\.png/);
    assert.match(html, /\/report-assets\/san-jose-footer\.jpg/);
    assert.match(html, /OFFICE OF THE MUNICIPAL PLANNING AND DEVELOPMENT COORDINATOR/);
    assert.match(html, /P-4 Brgy\. Sta Cruz, San Jose, Province of Dinagat Islands/);

    // Reference Total Households & Population always present
    assert.match(html, /Total Households \(Ref\)/);
    assert.match(html, /Total Population \(Ref SDD\)/);
    assert.match(html, /1,000/);
    assert.match(html, /3,690/);
    assert.match(html, /MUNICIPAL TOTAL \(SAN JOSE\)/);

    // Roster mode & omitted search transparency notice
    assert.match(html, /Printed as Aggregated Barangay Summary from MEMBER ROSTER view/);
    assert.match(html, /Roster keyword &quot;Dela Cruz&quot;/);

    // Vector SVG Graphs with SDD colors
    const svgMatches = html.match(/<svg\b/g) ?? [];
    assert.equal(svgMatches.length, 2);
    assert.match(html, /#0284C7/);
    assert.match(html, /#DB2777/);

    // Section 3A Active Member SDD Parity Table + 3B Per-Indicator Age-Bounded OSY Cohort Table (omits 0-4, 25-59, 60+)
    assert.match(html, /3A\. Active Filtered Member Indicators/);
    assert.match(html, /3B\. Age-Sex Cohort — Out-of-School Youth/);
    assert.doesNotMatch(html, /Reference Population Age-Sex Structure/);
    assert.doesNotMatch(html, /0–4 \(Early Childhood\)/);
    assert.match(html, /5–14 \(School Children\)/);
    assert.match(html, /15–24 \(Youth\)/);

    // Dynamic account signatories
    assert.match(html, /Prepared by:/);
    assert.match(html, /Doncie M\. Paquibot, LPT/);
    assert.match(html, /Statistician I/);
    assert.match(html, /Noted by:/);
    assert.match(html, /Engr Froilyn T\. Fuentes, EnP/);
    assert.match(html, /Municipal Planning &amp; Development Coordinator/);
  });

  it('renders separate per-indicator Age-Sex tables for Senior Citizen (60+ only) + PWD (5 brackets) and supports blank signatory fallback', () => {
    const senPwdCriteria: ReportIndicatorId[] = ['senior_citizen', 'pwd'];
    const model = buildPrintReportModel({
      data: makeResponse(senPwdCriteria),
      sourceReportType: 'BARANGAY_SUMMARY',
      activeRole: 'STAFF',
      barangayScopeLabel: 'All 12 Barangays (Municipality of San Jose)',
      selectedCriteria: senPwdCriteria,
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: [],
    });

    const html = renderToStaticMarkup(
      React.createElement(PrintableBarangaySummaryReport, {
        model,
        generatedAtLabel: 'December 22, 2026',
      }),
    );

    assert.match(html, /3B\.1\. Age-Sex Cohort — Senior Citizen Member \(Age ≥ 60\)/);
    assert.match(html, /3B\.2\. Age-Sex Cohort — Person with Disability \(PWD\)/);
    const senBlock = html.slice(
      html.indexOf('3B.1. Age-Sex Cohort'),
      html.indexOf('3B.2. Age-Sex Cohort'),
    );
    assert.match(senBlock, /60\+ \(Senior Citizens\)/);
    assert.doesNotMatch(senBlock, /0–4 \(Early Childhood\)/);

    const pwdBlock = html.slice(html.indexOf('3B.2. Age-Sex Cohort'));
    assert.match(pwdBlock, /0–4 \(Early Childhood\)/);
    assert.match(pwdBlock, /25–59 \(Working Age\)/);

    assert.match(html, /Statistician II/);
    assert.match(html, /Municipal Planning and Development Coordinator/);
  });

  it('splits wide multi-SDD selections into Table 1A + Table 1B for crisp A4 Portrait fit', () => {
    const gadCriteria: ReportIndicatorId[] = [
      'out_of_school_youth',
      'senior_citizen',
      'pwd',
      'solo_parent',
    ];
    const model = buildPrintReportModel({
      data: makeResponse(gadCriteria),
      sourceReportType: 'BARANGAY_SUMMARY',
      activeRole: 'STAFF',
      barangayScopeLabel: 'All 12 Barangays (Municipality of San Jose)',
      selectedCriteria: gadCriteria,
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: ACCOUNTS,
    });

    const html = renderToStaticMarkup(
      React.createElement(PrintableBarangaySummaryReport, {
        model,
        generatedAtLabel: 'December 22, 2026',
      }),
    );

    assert.match(html, /1\. Barangay Reference Totals &amp; Matching Households/);
    assert.match(html, /1B\. Active Filtered Criteria by Barangay/);
  });

  it('uses Option A (Matching Households — Resident Age-Sex Structure) for HOUSEHOLD-only filters and keeps full Reference Population Age-Sex Structure when 0 criteria are selected', () => {
    const hhCriteria: ReportIndicatorId[] = ['poor', 'no_4ps_poor'];
    const hhModel = buildPrintReportModel({
      data: makeResponse(hhCriteria),
      sourceReportType: 'HOUSEHOLD_ROSTER',
      activeRole: 'STAFF',
      barangayScopeLabel: 'All 12 Barangays (Municipality of San Jose)',
      selectedCriteria: hhCriteria,
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: ACCOUNTS,
    });

    const hhHtml = renderToStaticMarkup(
      React.createElement(PrintableBarangaySummaryReport, {
        model: hhModel,
        generatedAtLabel: 'December 22, 2026',
      }),
    );

    assert.doesNotMatch(hhHtml, /3A\. Active Filtered Member Indicators/);
    assert.match(hhHtml, /Matching Households — Resident Age-Sex Structure \(Section A\)/);
    assert.match(hhHtml, /TOTAL RESIDENTS IN MATCHING HOUSEHOLDS/);
    assert.match(hhHtml, /\(HH\)/);

    const baseModel = buildPrintReportModel({
      data: makeResponse([]),
      sourceReportType: 'BARANGAY_SUMMARY',
      activeRole: 'STAFF',
      barangayScopeLabel: 'All 12 Barangays (Municipality of San Jose)',
      selectedCriteria: [],
      matchMode: 'any',
      sexFilter: 'ALL',
      waiverOnly: false,
      accounts: ACCOUNTS,
    });

    const baseHtml = renderToStaticMarkup(
      React.createElement(PrintableBarangaySummaryReport, {
        model: baseModel,
        generatedAtLabel: 'December 22, 2026',
      }),
    );

    assert.match(baseHtml, /Reference Population Age-Sex Structure \(Section A\)/);
    assert.match(baseHtml, /TOTAL REFERENCE POPULATION/);
  });
});
