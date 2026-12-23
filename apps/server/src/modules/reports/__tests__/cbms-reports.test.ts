import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  AGE_SEX_COHORTS,
  CBMS_REPORT_DIMENSIONS,
  CBMS_REPORT_INDICATORS,
  CBMS_SECTIONS,
  REPORT_INDICATOR_MAP,
  ReportFilterQuerySchema,
  canAccessHouseholdData,
  canAccessMemberData,
  canExportReportType,
  computeGenderParityIndex,
  computeSexRatio,
  computeSexSharePct,
  createEmptyAgeCohorts,
  createSddCount,
  getDisplayAgeCohorts,
  getRequiredTablesForIndicators,
  hasUnspecifiedSex,
  mapSexCodeToLabel,
  sumSddCounts,
} from '@cbms/shared';
import {
  buildBarangaySummarySql,
  buildExportTabularRows,
  buildHouseholdRosterSql,
  buildMemberRosterSql,
  buildSampleReportData,
  countHouseholdFamiliesFromB02,
  generateCsvReportString,
  generateExcelReportBuffer,
  getHouseholdIndicatorSqlPredicate,
  getMemberIndicatorSqlPredicate,
  getSexFilterSqlCode,
  sanitizeHouseholdRowForRole,
  sanitizeSpreadsheetCell,
  splitCountBySexRatio,
  streamCsvReportToStream,
  streamExcelReportToStream,
} from '../reports.service.js';
import { resolveReportUserRole } from '../reports.routes.js';

describe('CBMS 8-Dimension Report Engine, Selective Section Joins & Tiered RBAC', () => {
  it('covers all 8 CBMS Dimensions and all 15 CBMS Sections (A-O + Poverty) in the indicator catalog', () => {
    assert.equal(CBMS_REPORT_DIMENSIONS.length, 8);
    assert.ok(CBMS_REPORT_INDICATORS.length >= 40);

    // Verify every single CBMS section code (A through O + Poverty) is represented in the report indicators
    const coveredSectionCodes = new Set(
      CBMS_REPORT_INDICATORS.map((ind) => ind.sectionCode),
    );
    for (const sec of CBMS_SECTIONS) {
      assert.equal(
        coveredSectionCodes.has(sec.code),
        true,
        `Expected CBMS Section ${sec.code} (${sec.tableName}) to be covered in CBMS_REPORT_INDICATORS`,
      );
    }

    // Verify every indicator produces a valid non-empty SQL predicate
    for (const ind of CBMS_REPORT_INDICATORS) {
      const sqlPred = getHouseholdIndicatorSqlPredicate(ind.id);
      assert.ok(
        sqlPred.length > 10,
        `Expected valid SQL predicate for indicator ${ind.id}`,
      );
      if (ind.level === 'MEMBER') {
        assert.ok(
          sqlPred.includes('EXISTS (SELECT 1 FROM public.household_members'),
          `Expected MEMBER-level indicator ${ind.id} to use an EXISTS semijoin`,
        );
      }
    }
  });

  it('prunes unused CBMS section joins based on active filter criteria (AGENTS.md §5)', () => {
    // Only Education (Out-of-School Youth) and Social Protection (4Ps) selected
    const pruned1 = getRequiredTablesForIndicators([
      'out_of_school_youth',
      'beneficiary_4ps',
    ]);
    assert.deepEqual(
      Array.from(pruned1.householdTables),
      ['household_social_protection'],
    );
    assert.deepEqual(
      Array.from(pruned1.memberTables).sort(),
      ['member_demographics_core', 'member_education'],
    );
    // Unused tables like household_assets or member_migration are NOT joined
    assert.equal(pruned1.householdTables.has('household_assets'), false);
    assert.equal(pruned1.memberTables.has('member_migration'), false);
  });

  it('enforces tiered RBAC: STAFF allowed on BARANGAY_SUMMARY and HOUSEHOLD_ROSTER (household-level data), blocked on MEMBER_ROSTER (member-level data)', async () => {
    // STAFF has household-level data access, but NOT individual member-level data access
    assert.equal(canAccessHouseholdData('STAFF'), true);
    assert.equal(canAccessMemberData('STAFF'), false);
    assert.equal(canExportReportType('STAFF', 'BARANGAY_SUMMARY'), true);
    assert.equal(canExportReportType('STAFF', 'HOUSEHOLD_ROSTER'), true);
    assert.equal(canExportReportType('STAFF', 'MEMBER_ROSTER'), false);

    // ADMIN, MUNICIPAL_STATISTICIAN, and MPDC have full access to both household and member data
    for (const role of ['ADMIN', 'MUNICIPAL_STATISTICIAN', 'MPDC'] as const) {
      assert.equal(canAccessHouseholdData(role), true);
      assert.equal(canAccessMemberData(role), true);
      assert.equal(canExportReportType(role, 'BARANGAY_SUMMARY'), true);
      assert.equal(canExportReportType(role, 'HOUSEHOLD_ROSTER'), true);
      assert.equal(canExportReportType(role, 'MEMBER_ROSTER'), true);
    }

    // Role resolution: defaults safely to STAFF, ignores unauthenticated ?role= query params,
    // and blocks x-cbms-role header spoofing when allowDevHeader=false (production mode)
    assert.equal(resolveReportUserRole({ headers: {} }, true), 'STAFF');
    assert.equal(
      resolveReportUserRole({ headers: { 'x-cbms-role': 'MPDC' } }, true),
      'MPDC',
    );
    assert.equal(
      resolveReportUserRole({ headers: { 'x-cbms-role': 'ADMIN' } }, false),
      'STAFF',
    );
    assert.equal(
      resolveReportUserRole(
        {
          headers: {},
          query: { role: 'MUNICIPAL_STATISTICIAN' },
        },
        true,
      ),
      'STAFF',
    );
    assert.equal(
      resolveReportUserRole(
        {
          user: { role: 'MUNICIPAL_STATISTICIAN' },
          headers: { 'x-cbms-role': 'STAFF' },
        },
        false,
      ),
      'MUNICIPAL_STATISTICIAN',
    );

    // Option A verification: STAFF can filter across all 8 dimensions at the household grain
    // (e.g., Poor AND Fisherfolk), and the HOUSEHOLD_ROSTER result contains ONLY household-level data
    const staffHhQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'HOUSEHOLD_ROSTER',
      barangayGeoCode: '1608506001',
      criteria: ['poor', 'fisherfolk'],
      matchMode: 'all',
    });

    const staffHhReport = buildSampleReportData(staffHhQuery, true, 'STAFF');
    assert.ok((staffHhReport.householdRows?.length ?? 0) > 0);
    for (const hh of staffHhReport.householdRows ?? []) {
      assert.equal(hh.headName, 'Restricted (Member Data)');
      // Member-derived boolean flags MUST be zeroed in STAFF JSON preview
      assert.equal(hh.hasSeniorCitizen, false);
      assert.equal(hh.hasPwd, false);
      assert.equal(hh.hasSoloParent, false);
      assert.equal(hh.hasOutOfSchoolYouth, false);
      assert.equal(hh.hasFisherfolk, false);
      assert.equal(hh.hasFarmer, false);
      // All returned matchedIndicators for STAFF must strictly be HOUSEHOLD level
      for (const indId of hh.matchedIndicators) {
        assert.equal(
          REPORT_INDICATOR_MAP.get(indId)?.level,
          'HOUSEHOLD',
          `Expected STAFF HOUSEHOLD_ROSTER matchedIndicators to only include HOUSEHOLD-level indicators, found ${indId}`,
        );
      }
    }

    // Verify STAFF CSV export for HOUSEHOLD_ROSTER includes ONLY Core Household Base + active HOUSEHOLD criteria ('Poor HH')
    // and omits Member-level columns (Household Head Name, Fisherfolk) and unrelated columns (4Ps, GPS, UUID)
    const staffHhCsv = await generateCsvReportString(
      staffHhReport,
      staffHhQuery,
      'STAFF',
    );
    assert.equal(staffHhCsv.includes('Barangay'), true);
    assert.equal(staffHhCsv.includes('HUSN'), true);
    assert.equal(staffHhCsv.includes('Poor HH'), true);
    assert.equal(staffHhCsv.includes('Household Head Name'), false);
    assert.equal(staffHhCsv.includes('Fisherfolk'), false);
    assert.equal(staffHhCsv.includes('4Ps Beneficiary'), false);
    assert.equal(staffHhCsv.includes('Longitude (WGS84)'), false);
    assert.equal(staffHhCsv.includes('CBMS Household UUID'), false);

    // By contrast, ADMIN CSV export for HOUSEHOLD_ROSTER includes Household Head Name + both active filter criteria
    const adminHhReport = buildSampleReportData(staffHhQuery, true, 'ADMIN');
    const adminHhCsv = await generateCsvReportString(
      adminHhReport,
      staffHhQuery,
      'ADMIN',
    );
    assert.equal(adminHhCsv.includes('Household Head Name'), true);
    assert.equal(adminHhCsv.includes('Poor HH'), true);
    assert.equal(adminHhCsv.includes('Fisherfolk'), true);
    assert.equal(adminHhCsv.includes('4Ps Beneficiary'), false);
    assert.equal(adminHhCsv.includes('With PWD'), false);
    assert.equal(
      sanitizeHouseholdRowForRole(adminHhReport.householdRows![0]!, 'ADMIN')
        .headName !== 'Restricted (Member Data)',
      true,
    );
  });

  it('computes aggregated Barangay Summary reports including Out-of-School Youth & 4Ps counts', () => {
    const query = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      barangayGeoCode: 'ALL',
      criteria: 'out_of_school_youth,beneficiary_4ps',
      matchMode: 'any',
    });

    assert.deepEqual(query.criteria, ['out_of_school_youth', 'beneficiary_4ps']);

    const report = buildSampleReportData(query, true);
    assert.equal(report.summary.reportType, 'BARANGAY_SUMMARY');
    assert.equal(report.barangayRows?.length, 12);
    assert.ok(report.summary.totalOutOfSchoolYouth > 0);
    assert.ok(report.summary.totalFourPsHouseholds > 0);

    const aurelio = report.barangayRows?.find(
      (b) => b.barangayGeoCode === '1608506001',
    );
    assert.ok(aurelio);
    assert.equal(aurelio.barangayName, 'Aurelio');
    assert.ok(aurelio.outOfSchoolYouthCount > 0);
    assert.ok((aurelio.attendingSchoolCount ?? 0) > 0);
    assert.ok((aurelio.nonLiterateCount ?? 0) > 0);
    assert.ok((aurelio.tvetCount ?? 0) > 0);
    assert.ok(aurelio.fisherfolkCount > 0);
    assert.ok(aurelio.farmerCount > 0);
    assert.ok(aurelio.unemployedCount > 0);
    assert.ok((aurelio.underemployedCount ?? 0) > 0);
    assert.ok((aurelio.ofwCount ?? 0) > 0);
    assert.ok(aurelio.fourPsHouseholds > 0);
  });

  it('filters Household & Member Rosters by Barangay, Match Mode (AND/OR), and Waiver Consent', () => {
    // AND intersection: Poor AND Fisherfolk in Barangay Aurelio (1608506001)
    const hhQueryAll = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'HOUSEHOLD_ROSTER',
      barangayGeoCode: '1608506001',
      criteria: ['poor', 'fisherfolk'],
      matchMode: 'all',
      waiverOnly: 'true',
    });

    const hhResult = buildSampleReportData(hhQueryAll, true);
    assert.ok((hhResult.householdRows?.length ?? 0) > 0);
    for (const row of hhResult.householdRows ?? []) {
      assert.equal(row.barangayGeoCode, '1608506001');
      assert.equal(row.poor, true);
      assert.equal(row.hasFisherfolk, true);
      assert.equal(row.waiverConsented, true);
    }

    // Member Roster filtered to Out-of-School Youth (OSY)
    const memQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'MEMBER_ROSTER',
      barangayGeoCode: 'ALL',
      criteria: 'out_of_school_youth',
      matchMode: 'all',
    });

    const memResult = buildSampleReportData(memQuery, true);
    assert.ok((memResult.memberRows?.length ?? 0) > 0);
    for (const m of memResult.memberRows ?? []) {
      assert.equal(m.isOutOfSchoolYouth, true);
      assert.ok(m.age >= 6 && m.age <= 24);
    }

    // Member Roster filtered to Senior Citizens (senior_citizen) returns ONLY senior citizen individuals (age >= 60),
    // NOT non-senior household members living with a senior citizen
    assert.equal(
      getMemberIndicatorSqlPredicate('senior_citizen'),
      'COALESCE(mdc.a05_age, 0) >= 60',
    );
    assert.equal(
      getMemberIndicatorSqlPredicate('senior_citizen').includes('EXISTS'),
      false,
    );

    const seniorMemQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'MEMBER_ROSTER',
      barangayGeoCode: 'ALL',
      criteria: 'senior_citizen',
      matchMode: 'all',
    });
    const seniorMemResult = buildSampleReportData(seniorMemQuery, true);
    assert.ok((seniorMemResult.memberRows?.length ?? 0) > 0);
    for (const m of seniorMemResult.memberRows ?? []) {
      assert.equal(m.isSeniorCitizen, true);
      assert.ok(
        m.age >= 60,
        `Expected every member in Senior Citizen MEMBER_ROSTER to have age >= 60, got ${m.age}`,
      );
    }

    // Member Roster filtered to Adults Aged 18+ (adult_18_plus) returns ONLY members with age >= 18
    assert.equal(
      getHouseholdIndicatorSqlPredicate('adult_18_plus'),
      'EXISTS (SELECT 1 FROM public.household_members hm JOIN public.member_demographics_core mdc ON mdc.member_id = hm.id WHERE hm.household_id = h.id AND mdc.a05_age >= 18)',
    );
    assert.equal(
      getMemberIndicatorSqlPredicate('adult_18_plus'),
      'COALESCE(mdc.a05_age, 0) >= 18',
    );

    const adultMemQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'MEMBER_ROSTER',
      barangayGeoCode: 'ALL',
      criteria: 'adult_18_plus,poor',
      matchMode: 'all',
    });
    const adultMemResult = buildSampleReportData(adultMemQuery, true);
    assert.ok((adultMemResult.memberRows?.length ?? 0) > 0);
    for (const m of adultMemResult.memberRows ?? []) {
      assert.equal(m.householdPoor, true);
      assert.equal(m.matchedIndicators.includes('adult_18_plus'), true);
      assert.ok(
        m.age >= 18,
        `Expected every member in Adult (Age >= 18) MEMBER_ROSTER to have age >= 18, got ${m.age}`,
      );
    }
  });

  it('generates valid UTF-8 BOM CSV and Excel (.xlsx) Buffers with dynamic indicator columns', async () => {
    const query = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      barangayGeoCode: 'ALL',
      criteria: 'out_of_school_youth,beneficiary_4ps,fisherfolk',
      matchMode: 'any',
      format: 'csv',
    });

    const data = buildSampleReportData(query, true);
    const csvStr = await generateCsvReportString(data, query);

    // Must start with UTF-8 BOM (\uFEFF) and include Barangay, Families, and ONLY active filter indicator headers
    assert.equal(csvStr.startsWith('\uFEFF'), true);
    assert.ok(csvStr.includes('Total Families'));
    assert.ok(csvStr.includes('Out-of-School Youth (OSY) - Total'));
    assert.ok(csvStr.includes('4Ps Beneficiary (HH)'));
    assert.ok(csvStr.includes('Fisherfolk - Total'));
    // Unrelated indicators not in criteria MUST NOT be exposed
    assert.equal(csvStr.includes('Persons with Disability'), false);
    assert.equal(csvStr.includes('Solo Parents'), false);
    assert.equal(csvStr.includes('Poor Households'), false);
    assert.ok(csvStr.includes('Aurelio'));
    assert.ok(csvStr.includes('Wilson'));

    const xlsxBuffer = await generateExcelReportBuffer(data, query, 'STAFF');
    assert.ok(Buffer.isBuffer(xlsxBuffer));
    // PK zip magic bytes for .xlsx (0x50, 0x4b)
    assert.equal(xlsxBuffer[0], 0x50);
    assert.equal(xlsxBuffer[1], 0x4b);
    assert.ok(xlsxBuffer.byteLength > 2000);
  });

  it('counts nuclear families per household using b02_relation_to_nuclear_family_head IN (0, 1) and reports barangay family totals', () => {
    // Single nuclear family: Head (1), Spouse (2), Children (4, 5) => 1 family
    assert.equal(countHouseholdFamiliesFromB02([1, 2, 4, 5]), 1);

    // Single-person / independent nuclear unit: b02 = 0 => 1 family
    assert.equal(countHouseholdFamiliesFromB02([0]), 1);

    // Multi-family household: 2 nuclear heads (1, 1) + 1 independent unit (0) + non-heads (2, 4, 5, 10) => 3 families
    assert.equal(countHouseholdFamiliesFromB02([1, 2, 4, 1, 2, 5, 0, 10]), 3);

    // Fallback to Col 120 (number_of_nuclear_families) only when no b02 IN (0, 1) responses exist
    assert.equal(countHouseholdFamiliesFromB02([2, 4, null, undefined], 2), 2);
    assert.equal(countHouseholdFamiliesFromB02([], 1), 1);
    assert.equal(countHouseholdFamiliesFromB02([], null), 0);

    // Sample BARANGAY_SUMMARY includes non-zero totalFamilies >= totalHouseholds and multiFamilyHouseholds
    const summaryQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      barangayGeoCode: 'ALL',
      criteria: '',
      matchMode: 'all',
    });
    const summaryData = buildSampleReportData(summaryQuery, true);
    assert.equal(summaryData.barangayRows?.length, 12);
    for (const row of summaryData.barangayRows ?? []) {
      assert.ok(
        (row.totalFamilies ?? 0) >= row.totalHouseholds,
        `Expected totalFamilies >= totalHouseholds for ${row.barangayName}`,
      );
      assert.ok((row.multiFamilyHouseholds ?? 0) >= 0);
    }
  });

  it('computes RA 9710 SDD helpers, reconciliation invariants, Sex Ratio, and Gender Parity Index accurately', () => {
    assert.equal(mapSexCodeToLabel(1), 'Male');
    assert.equal(mapSexCodeToLabel(2), 'Female');
    assert.equal(mapSexCodeToLabel(null), 'Unspecified');
    assert.equal(mapSexCodeToLabel(9), 'Unspecified');

    const c1 = createSddCount(105, 100, 0);
    assert.equal(c1.total, 205);
    assert.equal(computeSexRatio(c1.male, c1.female), 105);
    assert.equal(computeGenderParityIndex(c1.male, c1.female), 0.95);
    assert.equal(computeSexSharePct(c1.female, c1.total), 48.8);
    assert.equal(hasUnspecifiedSex([c1]), false);

    // Zero-division guards
    assert.equal(computeSexRatio(10, 0), null);
    assert.equal(computeGenderParityIndex(0, 10), null);
    assert.equal(computeSexSharePct(0, 0), 0);

    // Unspecified tracking reconciliation
    const c2 = splitCountBySexRatio(53, 0.5, 3);
    assert.equal(c2.unspecified, 3);
    assert.equal(c2.male + c2.female + c2.unspecified, 53);
    assert.equal(hasUnspecifiedSex([c1, c2]), true);
    assert.equal(sumSddCounts([c1, c2]).total, 258);

    // SQL sex filter mapping & EXISTS semijoin sex scoping
    assert.equal(getSexFilterSqlCode('ALL'), null);
    assert.equal(getSexFilterSqlCode('MALE'), 1);
    assert.equal(getSexFilterSqlCode('FEMALE'), 2);
    assert.ok(
      getHouseholdIndicatorSqlPredicate('solo_parent', 'FEMALE').includes('mdc.a03_sex = 2'),
    );
    assert.equal(
      getHouseholdIndicatorSqlPredicate('poor', 'FEMALE').includes('a03_sex'),
      false,
    );
  });

  it('produces SDD-compliant BARANGAY_SUMMARY breakdowns, honors sexFilter, and exports SDD CSV + 2-sheet Excel with conditional Unspecified columns', async () => {
    const query = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      barangayGeoCode: 'ALL',
      criteria: 'out_of_school_youth,no_4ps_poor',
      matchMode: 'any',
    });
    assert.equal(query.sexFilter, 'ALL');

    const report = buildSampleReportData(query, true, 'STAFF');
    assert.ok(report.summary.sddTotals);
    assert.equal(report.summary.sddTotals.hasUnspecifiedSex, false);

    // Verify every barangay reconciles Male + Female + Unspecified === Total for reference population
    // AND reconciles filtered OSY indicatorAgeCohorts === indicatorSdd.out_of_school_youth
    for (const row of report.barangayRows ?? []) {
      assert.ok(row.memberSdd, `Expected memberSdd for ${row.barangayName}`);
      assert.equal(
        row.memberSdd.population.male +
          row.memberSdd.population.female +
          row.memberSdd.population.unspecified,
        row.totalPopulation,
      );
      const osyCohortSum = sumSddCounts(
        AGE_SEX_COHORTS.map((c) => row.memberSdd!.indicatorAgeCohorts?.out_of_school_youth?.[c.id]),
      );
      assert.equal(osyCohortSum.male, row.memberSdd.indicatorSdd.out_of_school_youth!.male);
      assert.equal(osyCohortSum.female, row.memberSdd.indicatorSdd.out_of_school_youth!.female);
      assert.equal(osyCohortSum.total, row.memberSdd.indicatorSdd.out_of_school_youth!.total);
      assert.equal(row.memberSdd.pregnantOrLactating.male, 0);
    }

    // Verify 0-criteria baseline reconciles ageCohorts === full enumerated population
    const baselineReport = buildSampleReportData(
      ReportFilterQuerySchema.parse({
        surveyYear: 2024,
        reportType: 'BARANGAY_SUMMARY',
        barangayGeoCode: 'ALL',
      }),
      true,
      'STAFF',
    );
    for (const row of baselineReport.barangayRows ?? []) {
      const cohortSum = sumSddCounts(
        AGE_SEX_COHORTS.map((c) => row.memberSdd!.ageCohorts[c.id]),
      );
      assert.equal(cohortSum.male, row.memberSdd!.population.male);
      assert.equal(cohortSum.female, row.memberSdd!.population.female);
      assert.equal(cohortSum.total, row.memberSdd!.population.total);
    }

    // CSV export includes Male/Female columns ONLY for active member indicators, HH column for active household filters,
    // omits unrelated indicators (PWD, Solo Parents, etc.), and omits Unspecified when 0
    const csvStr = await generateCsvReportString(report, query, 'STAFF');
    assert.ok(csvStr.includes('Population (Male)'));
    assert.ok(csvStr.includes('Population (Female)'));
    assert.ok(csvStr.includes('Sex Ratio (M/100F)'));
    assert.ok(csvStr.includes('Out-of-School Youth (OSY) - Male'));
    assert.ok(csvStr.includes('Out-of-School Youth (OSY) - Female'));
    assert.ok(csvStr.includes('4Ps Gap (Poor No 4Ps) (HH)'));
    assert.equal(csvStr.includes('Solo Parents'), false);
    assert.equal(csvStr.includes('Persons with Disability'), false);
    assert.equal(csvStr.includes('Unspecified'), false);

    // When unspecified > 0 exists, Unspecified columns MUST surface so totals reconcile
    const reportWithUnspec = structuredClone(report);
    const firstBrgy = reportWithUnspec.barangayRows![0]!;
    firstBrgy.totalUnspecifiedSex = 2;
    firstBrgy.memberSdd!.population = createSddCount(
      firstBrgy.totalMales,
      firstBrgy.totalFemales,
      2,
    );
    reportWithUnspec.summary.sddTotals!.hasUnspecifiedSex = true;
    const { columns: unspecCols } = buildExportTabularRows(reportWithUnspec, query, 'STAFF');
    assert.ok(unspecCols.some((c) => c.header === 'Population (Unspecified)'));
    assert.ok(unspecCols.some((c) => c.header === 'Out-of-School Youth (OSY) - Unspecified'));

    // Excel export contains BOTH primary report sheet AND filter-scoped "SDD & Gender Parity Summary" sheet
    const xlsxBuffer = await generateExcelReportBuffer(report, query, 'ADMIN');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(new Uint8Array(xlsxBuffer).buffer);
    assert.equal(wb.worksheets.length, 2);
    assert.equal(wb.worksheets[0]!.name, 'Barangay Summary Report');
    assert.equal(wb.worksheets[1]!.name, 'SDD & Gender Parity Summary');
    const sddSheetText = JSON.stringify(wb.worksheets[1]!.getSheetValues());
    assert.ok(sddSheetText.includes('AGE-SEX COHORT — OUT-OF-SCHOOL YOUTH'));
    assert.equal(sddSheetText.includes('0–4 (Early Childhood)'), false);
    assert.ok(sddSheetText.includes('GPI (F/M)'));
    assert.ok(sddSheetText.includes('Out-of-School Youth'));
    // Unrelated sectoral indicators MUST NOT leak into Sheet 2 when not in criteria
    assert.equal(sddSheetText.includes('Solo Parents'), false);
    assert.equal(sddSheetText.includes('Overseas Filipino Workers'), false);

    // sexFilter = FEMALE on MEMBER_ROSTER returns strictly Female members
    const femaleQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'MEMBER_ROSTER',
      barangayGeoCode: 'ALL',
      sexFilter: 'female',
    });
    assert.equal(femaleQuery.sexFilter, 'FEMALE');
    const femaleMembers = buildSampleReportData(femaleQuery, true, 'ADMIN');
    assert.ok((femaleMembers.memberRows?.length ?? 0) > 0);
    for (const m of femaleMembers.memberRows ?? []) {
      assert.equal(m.sex, 'Female');
    }
    assert.equal(femaleMembers.summary.sddTotals?.population.male, 0);
    assert.equal(
      femaleMembers.summary.sddTotals?.population.female,
      femaleMembers.memberRows!.length,
    );
  });

  it('enforces strict filter-scoped data minimization on MEMBER_ROSTER exports (Sheet 1, CSV, and Excel Sheet 2 SDD)', async () => {
    const seniorQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'MEMBER_ROSTER',
      barangayGeoCode: 'ALL',
      criteria: 'senior_citizen',
      matchMode: 'all',
    });

    const data = buildSampleReportData(seniorQuery, true, 'ADMIN');
    const { columns } = buildExportTabularRows(data, seniorQuery, 'ADMIN');
    const headers = columns.map((c) => c.header);

    // Standard LGU Roster Base + ONLY the active filter criterion ('Senior Citizen (60+)')
    assert.deepEqual(headers, [
      'Barangay',
      'Sitio / Purok',
      'HUSN',
      'HSN',
      'Line No.',
      'Last Name',
      'First Name',
      'Middle Name',
      'Sex',
      'Age',
      'Relation to Head',
      'Senior Citizen (60+)',
    ]);

    // Verify ZERO unrelated columns leak in CSV
    const csvStr = await generateCsvReportString(data, seniorQuery, 'ADMIN');
    for (const forbidden of [
      'CBMS Household UUID',
      'Longitude (WGS84)',
      'Latitude (WGS84)',
      'Livelihood / Occupation',
      'Out-of-School Youth',
      'Attending School',
      'PWD',
      'Solo Parent',
      'Fisherfolk',
      'Farmer',
      'HH Poverty Status',
      'HH 4Ps Status',
    ]) {
      assert.equal(
        csvStr.includes(forbidden),
        false,
        `Expected unrelated column "${forbidden}" NOT to be exposed in senior_citizen MEMBER_ROSTER CSV`,
      );
    }

    // Verify Excel includes filter-scoped 2nd worksheet ("SDD & Gender Parity Summary") with SDD & GPI ONLY for Senior Citizens
    const xlsxBuffer = await generateExcelReportBuffer(data, seniorQuery, 'ADMIN');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(new Uint8Array(xlsxBuffer).buffer);
    assert.equal(wb.worksheets.length, 2);
    assert.equal(wb.worksheets[0]!.name, 'Individual Member Roster');
    assert.equal(wb.worksheets[1]!.name, 'SDD & Gender Parity Summary');

    const sheet2Text = JSON.stringify(wb.worksheets[1]!.getSheetValues());
    assert.ok(sheet2Text.includes('AGE-SEX COHORT — SENIOR CITIZEN MEMBER (AGE ≥ 60)'));
    assert.ok(sheet2Text.includes('60+ (Senior Citizens)'));
    assert.equal(
      sheet2Text.includes('0–4 (Early Childhood)'),
      false,
      'Zero-count age brackets must be omitted for age-bounded Senior Citizen indicator',
    );
    assert.ok(sheet2Text.includes('GPI (F/M)'));
    // Must NOT expose unrelated sectoral vulnerabilities in Sheet 2
    assert.equal(sheet2Text.includes('Persons with Disability'), false);
    assert.equal(sheet2Text.includes('Solo Parent'), false);
    assert.equal(sheet2Text.includes('Out-of-School Youth'), false);
    assert.equal(sheet2Text.includes('Unemployed'), false);
  });

  it('prunes unused SQL table joins in buildMemberRosterSql, buildHouseholdRosterSql, and buildBarangaySummarySql', () => {
    // 1. MEMBER_ROSTER with senior_citizen only -> joins ONLY member_demographics_core (0 other member/household section tables)
    const memQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'MEMBER_ROSTER',
      criteria: 'senior_citizen',
    });
    const memBuilt = buildMemberRosterSql(memQuery);
    assert.deepEqual(memBuilt.joinedMemberTables, ['member_demographics_core']);
    assert.deepEqual(memBuilt.joinedHouseholdTables, []);
    assert.ok(memBuilt.sql.includes('member_demographics_core mdc'));
    assert.equal(memBuilt.sql.includes('member_demographics_other'), false);
    assert.equal(memBuilt.sql.includes('member_education'), false);
    assert.equal(memBuilt.sql.includes('member_economics'), false);
    assert.equal(memBuilt.sql.includes('member_migration'), false);
    assert.equal(memBuilt.sql.includes('household_poverty'), false);
    assert.equal(memBuilt.sql.includes('household_assets'), false);
    assert.ok(memBuilt.sql.includes('AS "crit_match_senior_citizen"'));

    // Summary SQL computes exact distinct households & dynamic SDD per criterion
    const memSummaryBuilt = buildMemberRosterSql(memQuery, { summaryOnly: true });
    assert.ok(memSummaryBuilt.sql.includes('COUNT(DISTINCT h.id)::int AS total_households_covered'));
    assert.ok(memSummaryBuilt.sql.includes('"crit_sdd_senior_citizen_m"'));

    // 2. HOUSEHOLD_ROSTER for STAFF with no_electricity -> joins ONLY household_housing, omits head_mem LATERAL join
    const hhQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'HOUSEHOLD_ROSTER',
      criteria: 'no_electricity',
    });
    const staffHhBuilt = buildHouseholdRosterSql(hhQuery, 'STAFF');
    assert.deepEqual(staffHhBuilt.joinedHouseholdTables, ['household_housing']);
    assert.ok(staffHhBuilt.sql.includes('household_housing hho'));
    assert.equal(staffHhBuilt.sql.includes('head_mem'), false);
    assert.equal(staffHhBuilt.sql.includes('household_poverty'), false);
    assert.equal(staffHhBuilt.sql.includes('household_assets'), false);

    // 3. BARANGAY_SUMMARY with no_electricity & waiverOnly -> prunes unused tables and applies waiver consistently
    const brgyQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      criteria: 'no_electricity',
      waiverOnly: 'true',
    });
    const brgyBuilt = buildBarangaySummarySql(brgyQuery);
    assert.deepEqual(brgyBuilt.joinedHouseholdTables, ['household_housing']);
    assert.deepEqual(brgyBuilt.joinedMemberTables, ['member_demographics_core']);
    assert.equal(brgyBuilt.sql.includes('household_assets'), false);
    assert.equal(brgyBuilt.sql.includes('member_economics'), false);
    assert.ok(brgyBuilt.sql.includes('WHERE COALESCE(h_m.agree_to_sign_the_waiver, 1) = 1'));
  });

  it('neutralizes spreadsheet formula injection (=, +, -, @) and streams valid CSV and 2-sheet Excel via WorkbookWriter', async () => {
    assert.equal(sanitizeSpreadsheetCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
    assert.equal(sanitizeSpreadsheetCell('+cmd|\' /C calc\'!A0'), "'+cmd|' /C calc'!A0");
    assert.equal(sanitizeSpreadsheetCell('-1+1'), "'-1+1");
    assert.equal(sanitizeSpreadsheetCell('@SUM(1,2)'), "'@SUM(1,2)");
    assert.equal(sanitizeSpreadsheetCell(42), 42);
    assert.equal(sanitizeSpreadsheetCell(-3.5), -3.5);
    assert.equal(sanitizeSpreadsheetCell('Dela Cruz'), 'Dela Cruz');

    const query = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'MEMBER_ROSTER',
      criteria: 'senior_citizen',
    });
    const sample = buildSampleReportData(query, true, 'ADMIN');
    const rowsWithFormula = structuredClone(sample);
    rowsWithFormula.memberRows![0]!.lastName = '=HYPERLINK("http://evil.test","Click")';

    const { rows: exportRows } = buildExportTabularRows(rowsWithFormula, query, 'ADMIN');
    assert.equal(exportRows[0]!.lastName, '\'=HYPERLINK("http://evil.test","Click")');

    // Stream CSV in chunks into a PassThrough stream
    const csvPass = new PassThrough();
    const csvChunks: Buffer[] = [];
    csvPass.on('data', (c) => csvChunks.push(Buffer.from(c)));
    await streamCsvReportToStream(
      {
        summary: rowsWithFormula.summary,
        query,
        role: 'ADMIN',
        rowChunks: (async function* () {
          yield exportRows.slice(0, 2);
          yield exportRows.slice(2);
        })(),
      },
      csvPass,
    );
    const streamedCsv = Buffer.concat(csvChunks).toString('utf8');
    assert.equal(streamedCsv.startsWith('\uFEFF'), true);
    assert.ok(streamedCsv.includes('Senior Citizen (60+)'));
    assert.ok(streamedCsv.includes('\'=HYPERLINK'));
    assert.equal(streamedCsv.includes('HH Poverty Status'), false);

    // Stream 2-sheet Excel into a PassThrough stream (verifies valid OOXML ZIP with zero leading-slash paths)
    const xlsPass = new PassThrough();
    const xlsChunks: Buffer[] = [];
    xlsPass.on('data', (c) => xlsChunks.push(Buffer.from(c)));
    await streamExcelReportToStream(
      {
        summary: rowsWithFormula.summary,
        query,
        role: 'ADMIN',
        rowChunks: (async function* () {
          yield exportRows.slice(0, 2);
          yield exportRows.slice(2);
        })(),
      },
      xlsPass,
    );
    const streamedXlsxBuf = Buffer.concat(xlsChunks);
    assert.equal(streamedXlsxBuf[0], 0x50); // PK zip header
    assert.equal(streamedXlsxBuf[1], 0x4b);
    // Regression guard: ensure no invalid leading-slash OOXML ZIP entries (e.g. /xl/workbook.xml) exist
    assert.equal(streamedXlsxBuf.includes(Buffer.from('/xl/workbook.xml')), false);
    assert.equal(streamedXlsxBuf.includes(Buffer.from('/_rels/.rels')), false);
    assert.equal(streamedXlsxBuf.includes(Buffer.from('xl/workbook.xml')), true);
    assert.equal(streamedXlsxBuf.includes(Buffer.from('_rels/.rels')), true);

    const parsedWb = new ExcelJS.Workbook();
    await parsedWb.xlsx.load(new Uint8Array(streamedXlsxBuf).buffer);
    assert.equal(parsedWb.worksheets.length, 2);
    assert.equal(parsedWb.worksheets[0]!.name, 'Individual Member Roster');
    assert.equal(parsedWb.worksheets[1]!.name, 'SDD & Gender Parity Summary');
    const sheet2 = JSON.stringify(parsedWb.worksheets[1]!.getSheetValues());
    assert.ok(sheet2.includes('Senior Citizen'));
    assert.equal(sheet2.includes('Persons with Disability'), false);

    // Also verify HOUSEHOLD_ROSTER Excel includes 2nd SDD summary worksheet
    const hhQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'HOUSEHOLD_ROSTER',
      criteria: 'no_electricity',
    });
    const hhSample = buildSampleReportData(hhQuery, true, 'STAFF');
    const hhXlsx = await generateExcelReportBuffer(hhSample, hhQuery, 'STAFF');
    const hhWb = new ExcelJS.Workbook();
    await hhWb.xlsx.load(new Uint8Array(hhXlsx).buffer);
    assert.equal(hhWb.worksheets.length, 2);
    assert.equal(hhWb.worksheets[0]!.name, 'Household Beneficiary Roster');
    assert.equal(hhWb.worksheets[1]!.name, 'SDD & Gender Parity Summary');
    const hhSheet2 = JSON.stringify(hhWb.worksheets[1]!.getSheetValues());
    assert.ok(hhSheet2.includes('RESIDENT SEX BREAKDOWN'));
    assert.ok(hhSheet2.includes('Without Household Electricity'));
    assert.equal(hhSheet2.includes('Poor'), false);
  });

  it('embeds native editable OOXML Excel charts stacked below the SDD tables across all 3 report modes', async () => {
    // 1. MEMBER_ROSTER with criteria='senior_citizen' -> 2 stacked native charts (Age-Sex col chart + Active Criteria bar chart)
    const memQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'MEMBER_ROSTER',
      criteria: 'senior_citizen',
    });
    const memData = buildSampleReportData(memQuery, true, 'ADMIN');
    const memXlsx = await generateExcelReportBuffer(memData, memQuery, 'ADMIN');
    const memZip = await JSZip.loadAsync(memXlsx);

    // Zero leading-slash ZIP paths
    for (const entryName of Object.keys(memZip.files)) {
      assert.equal(entryName.startsWith('/'), false, `Invalid leading slash in ZIP entry: ${entryName}`);
    }

    assert.ok(memZip.file('xl/drawings/drawing1.xml'));
    assert.ok(memZip.file('xl/drawings/_rels/drawing1.xml.rels'));
    assert.ok(memZip.file('xl/worksheets/_rels/sheet2.xml.rels'));
    assert.ok(memZip.file('xl/charts/chart1.xml'));
    assert.ok(memZip.file('xl/charts/chart2.xml'));

    const contentTypes = await memZip.file('[Content_Types].xml')!.async('string');
    assert.ok(contentTypes.includes('PartName="/xl/drawings/drawing1.xml"'));
    assert.ok(contentTypes.includes('PartName="/xl/charts/chart1.xml"'));
    assert.ok(contentTypes.includes('PartName="/xl/charts/chart2.xml"'));

    // `<drawing r:id="rId1"/>` must follow `<pageSetup` and precede `</worksheet>` per ECMA-376
    const sheet2Xml = await memZip.file('xl/worksheets/sheet2.xml')!.async('string');
    const pageSetupIdx = sheet2Xml.indexOf('<pageSetup');
    const drawingIdx = sheet2Xml.indexOf('<drawing r:id="rId1"/>');
    const closeIdx = sheet2Xml.indexOf('</worksheet>');
    assert.ok(pageSetupIdx > 0 && drawingIdx > pageSetupIdx && closeIdx > drawingIdx);

    // Verify Chart 1 binds to escaped SDD sheet name & age-bounded Senior Citizen (60+ only at row 6)
    const chart1Xml = await memZip.file('xl/charts/chart1.xml')!.async('string');
    assert.ok(chart1Xml.includes("'SDD &amp; Gender Parity Summary'!$A$6:$A$6"));
    assert.ok(chart1Xml.includes("'SDD &amp; Gender Parity Summary'!$B$6:$B$6"));
    assert.ok(chart1Xml.includes("'SDD &amp; Gender Parity Summary'!$C$6:$C$6"));
    assert.ok(chart1Xml.includes('<c:barDir val="col"/>'));

    // Verify Chart 2 binds strictly to active criteria (Senior Citizen) and never exposes unrelated indicators
    const chart2Xml = await memZip.file('xl/charts/chart2.xml')!.async('string');
    assert.ok(chart2Xml.includes('<c:barDir val="bar"/>'));
    assert.ok(chart2Xml.includes('Senior Citizen'));
    assert.equal(chart2Xml.includes('Persons with Disability'), false);
    assert.equal(chart2Xml.includes('Solo Parent'), false);

    // Verify vertical stacking below SDD tables across cols A–I (0..8) with non-overlapping rows
    const drawingXml = await memZip.file('xl/drawings/drawing1.xml')!.async('string');
    const rowMatches = Array.from(drawingXml.matchAll(/<xdr:row>(\d+)<\/xdr:row>/g)).map((m) =>
      Number(m[1]),
    );
    assert.equal(rowMatches.length, 4); // [chart1From, chart1To, chart2From, chart2To]
    assert.ok(rowMatches[0]! >= 11, 'Chart 1 must anchor below the SDD tables');
    assert.ok(rowMatches[1]! > rowMatches[0]!);
    assert.ok(rowMatches[2]! > rowMatches[1]!, 'Chart 2 must stack cleanly below Chart 1');
    assert.ok(rowMatches[3]! > rowMatches[2]!);

    // Verify clean ExcelJS round-trip load
    const roundTripWb = new ExcelJS.Workbook();
    await roundTripWb.xlsx.load(new Uint8Array(memXlsx).buffer);
    assert.equal(roundTripWb.worksheets.length, 2);

    // 2. BARANGAY_SUMMARY with NO criteria -> only Chart 1 (Age-Sex Population), no Chart 2
    const brgyBaseQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      criteria: '',
    });
    const brgyBaseData = buildSampleReportData(brgyBaseQuery, true, 'STAFF');
    const brgyBaseXlsx = await generateExcelReportBuffer(brgyBaseData, brgyBaseQuery, 'STAFF');
    const brgyBaseZip = await JSZip.loadAsync(brgyBaseXlsx);
    assert.ok(brgyBaseZip.file('xl/charts/chart1.xml'));
    assert.equal(brgyBaseZip.file('xl/charts/chart2.xml'), null);

    // 3. HOUSEHOLD_ROSTER with criteria='no_electricity' -> Chart 1 Pie (Resident Sex) + Chart 2 Bar (No Electricity only)
    const hhQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'HOUSEHOLD_ROSTER',
      criteria: 'no_electricity',
    });
    const hhData = buildSampleReportData(hhQuery, true, 'STAFF');
    const hhXlsx = await generateExcelReportBuffer(hhData, hhQuery, 'STAFF');
    const hhZip = await JSZip.loadAsync(hhXlsx);
    assert.ok(hhZip.file('xl/charts/chart1.xml'));
    assert.ok(hhZip.file('xl/charts/chart2.xml'));
    const hhChart1 = await hhZip.file('xl/charts/chart1.xml')!.async('string');
    const hhChart2 = await hhZip.file('xl/charts/chart2.xml')!.async('string');
    assert.ok(hhChart1.includes('<c:pieChart>'));
    assert.ok(hhChart1.includes("'SDD &amp; Gender Parity Summary'!$C$5:$D$5"));
    assert.ok(hhChart1.includes("'SDD &amp; Gender Parity Summary'!$C$6:$D$6"));
    assert.ok(hhChart2.includes('Without Household Electricity'));
    assert.equal(hhChart2.includes('Poor'), false);
  });

  it('scopes Age-Sex cohorts per-indicator for MEMBER filters (omitting zero-count age-bounded brackets) and to matching households for HOUSEHOLD-only filters in SQL and Excel Sheet 2', async () => {
    // 1. Shared getDisplayAgeCohorts helper
    const seniorCohorts = createEmptyAgeCohorts();
    seniorCohorts['60_plus'] = createSddCount(42, 58);
    const seniorDisplay = getDisplayAgeCohorts(seniorCohorts, 'senior_citizen');
    assert.deepEqual(
      seniorDisplay.map((d) => d.meta.id),
      ['60_plus'],
    );

    const osyCohorts = createEmptyAgeCohorts();
    osyCohorts['5_14'] = createSddCount(12, 10);
    osyCohorts['15_24'] = createSddCount(28, 22);
    assert.deepEqual(
      getDisplayAgeCohorts(osyCohorts, 'out_of_school_youth').map((d) => d.meta.id),
      ['5_14', '15_24'],
    );

    const pwdCohorts = createEmptyAgeCohorts();
    pwdCohorts['25_59'] = createSddCount(15, 11);
    pwdCohorts['60_plus'] = createSddCount(9, 12);
    // Non-age-bounded PWD keeps all 5 PSA brackets
    assert.equal(getDisplayAgeCohorts(pwdCohorts, 'pwd').length, 5);

    // 2. SQL builder: MEMBER criteria -> per-indicator sdd_crit_age_* triples while keeping sdd_pop unfiltered
    const senPwdQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      criteria: 'senior_citizen,pwd',
    });
    const senPwdBuilt = buildBarangaySummarySql(senPwdQuery);
    assert.ok(senPwdBuilt.sql.includes('"sdd_pop_m"'));
    assert.ok(senPwdBuilt.sql.includes('"sdd_crit_age_senior_citizen_60_plus_m"'));
    assert.ok(senPwdBuilt.sql.includes('"sdd_crit_age_pwd_0_4_m"'));

    // 3. SQL builder: HOUSEHOLD-only criteria (Option A) -> joins pruned household_poverty on h_m & computes sdd_match_hh_pop
    const poorBrgyQuery = ReportFilterQuerySchema.parse({
      surveyYear: 2024,
      reportType: 'BARANGAY_SUMMARY',
      criteria: 'poor',
    });
    const poorBuilt = buildBarangaySummarySql(poorBrgyQuery);
    assert.ok(poorBuilt.sql.includes('LEFT JOIN public.household_poverty hp ON hp.household_id = h_m.id'));
    assert.ok(poorBuilt.sql.includes('"sdd_match_hh_pop_m"'));
    assert.equal(poorBuilt.sql.includes('household_assets'), false);

    // 4. Excel Sheet 2 for BARANGAY_SUMMARY with senior_citizen + pwd -> separate A1 (60+ only) & A2 (PWD 5 brackets)
    const senPwdSample = buildSampleReportData(senPwdQuery, true, 'ADMIN');
    assert.equal(senPwdSample.summary.sddTotals?.ageCohortScope, 'PER_MEMBER_INDICATOR');
    const senPwdXlsx = await generateExcelReportBuffer(senPwdSample, senPwdQuery, 'ADMIN');
    const senPwdWb = new ExcelJS.Workbook();
    await senPwdWb.xlsx.load(new Uint8Array(senPwdXlsx).buffer);
    const senPwdSheet2Rows = senPwdWb.worksheets[1]!.getSheetValues()
      .map((r) => (Array.isArray(r) ? r.slice(1).join(' | ') : ''))
      .join('\n');
    assert.ok(senPwdSheet2Rows.includes('SECTION A1: AGE-SEX COHORT — SENIOR CITIZEN MEMBER (AGE ≥ 60)'));
    assert.ok(senPwdSheet2Rows.includes('SECTION A2: AGE-SEX COHORT — PERSON WITH DISABILITY (PWD)'));
    const a1Section = senPwdSheet2Rows.slice(
      senPwdSheet2Rows.indexOf('SECTION A1:'),
      senPwdSheet2Rows.indexOf('SECTION A2:'),
    );
    assert.ok(a1Section.includes('60+ (Senior Citizens)'));
    assert.equal(a1Section.includes('0–4 (Early Childhood)'), false);

    const senPwdZip = await JSZip.loadAsync(senPwdXlsx);
    assert.ok(senPwdZip.file('xl/charts/chart1.xml'));
    assert.ok(senPwdZip.file('xl/charts/chart2.xml'));

    // 5. Excel Sheet 2 for BARANGAY_SUMMARY with poor (HOUSEHOLD-only, Option A) -> Matching HH Resident Age-Sex + HH bar chart
    const poorSample = buildSampleReportData(poorBrgyQuery, true, 'STAFF');
    assert.equal(poorSample.summary.sddTotals?.ageCohortScope, 'MATCHING_HOUSEHOLDS');
    const poorXlsx = await generateExcelReportBuffer(poorSample, poorBrgyQuery, 'STAFF');
    const poorWb = new ExcelJS.Workbook();
    await poorWb.xlsx.load(new Uint8Array(poorXlsx).buffer);
    const poorSheet2Text = JSON.stringify(poorWb.worksheets[1]!.getSheetValues());
    assert.ok(poorSheet2Text.includes('MATCHING HOUSEHOLDS — RESIDENT AGE-SEX STRUCTURE'));
    assert.ok(poorSheet2Text.includes('TOTAL RESIDENTS IN MATCHING HOUSEHOLDS'));
    assert.ok(poorSheet2Text.includes('ACTIVE FILTER CRITERIA — MATCHING HOUSEHOLD COUNTS'));

    const poorZip = await JSZip.loadAsync(poorXlsx);
    assert.ok(poorZip.file('xl/charts/chart1.xml'));
    assert.ok(poorZip.file('xl/charts/chart2.xml'));
  });
});
