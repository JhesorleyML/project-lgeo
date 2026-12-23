import { Router } from 'express';
import {
  CBMS_REPORT_DIMENSIONS,
  CBMS_REPORT_INDICATORS,
  ReportFilterQuerySchema,
  canExportReportType,
  type UserRole,
} from '@cbms/shared';
import { isDevRoleHeaderAllowed } from '../../config/env.js';
import {
  executeReportQuery,
  prepareReportStreamExport,
  streamCsvReportToStream,
  streamExcelReportToStream,
} from './reports.service.js';

export const reportsRouter = Router();

const VALID_ROLES = new Set<UserRole>([
  'ADMIN',
  'MUNICIPAL_STATISTICIAN',
  'MPDC',
  'STAFF',
]);

/**
 * Resolves the effective RBAC role for a report request.
 * - Verified JWT `req.user.role` ALWAYS takes precedence.
 * - Unauthenticated `x-cbms-role` dev role-switcher header is permitted ONLY when
 *   `allowDevHeader` is true (non-production or explicit `ALLOW_DEV_ROLE_HEADER=true`).
 * - Unauthenticated `?role=` query parameters are NEVER trusted in production.
 */
export function resolveReportUserRole(
  req: {
    user?: { role: UserRole };
    headers: Record<string, string | string[] | undefined>;
    query?: Record<string, unknown>;
  },
  allowDevHeader: boolean = isDevRoleHeaderAllowed(),
): UserRole {
  if (req.user?.role) return req.user.role;
  if (!allowDevHeader) return 'STAFF';

  const headerRole = String(req.headers['x-cbms-role'] ?? '')
    .trim()
    .toUpperCase() as UserRole;
  if (VALID_ROLES.has(headerRole)) {
    return headerRole;
  }

  return 'STAFF';
}

/**
 * GET /api/v1/reports/metadata
 * Returns the 8 CBMS Report Dimensions and 45 Whitelisted Indicators covering all 15 Sections (A-O + Poverty)
 */
reportsRouter.get('/metadata', (_req, res) => {
  res.json({
    dimensions: CBMS_REPORT_DIMENSIONS,
    indicators: CBMS_REPORT_INDICATORS,
  });
});

/**
 * GET /api/v1/reports/preview
 * Evaluates multi-dimension CBMS filters with true selective join pruning and returns live summary KPIs + preview rows.
 */
reportsRouter.get('/preview', async (req, res) => {
  const parsed = ReportFilterQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid report filter parameters',
      details: parsed.error.flatten(),
    });
    return;
  }

  const query = parsed.data;
  const role = resolveReportUserRole(req as never);

  if (!canExportReportType(role, query.reportType)) {
    res.status(403).json({
      error: 'Forbidden under RA 10173 (Data Privacy Act of 2012)',
      message: `Role '${role}' is authorized to generate Barangay Summary (BARANGAY_SUMMARY) and Household-Level Roster (HOUSEHOLD_ROSTER) reports only. Individual Household Member Rosters (${query.reportType}) require ADMIN, MUNICIPAL_STATISTICIAN, or MPDC clearance.`,
      allowedReportTypes: ['BARANGAY_SUMMARY', 'HOUSEHOLD_ROSTER'],
    });
    return;
  }

  try {
    const previewData = await executeReportQuery(query, false, role);
    res.json(previewData);
  } catch (err) {
    res.status(500).json({
      error: 'Failed to generate CBMS report preview',
      message: err instanceof Error ? err.message : 'Unknown error',
    });
  }
});

/**
 * GET /api/v1/reports/export
 * Streams a strict filter-scoped Excel (.xlsx) or UTF-8 BOM CSV (.csv) CBMS Report
 * in bounded 1,000-row chunks directly to the HTTP response.
 */
reportsRouter.get('/export', async (req, res) => {
  const parsed = ReportFilterQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid report export parameters',
      details: parsed.error.flatten(),
    });
    return;
  }

  const query = parsed.data;
  const role = resolveReportUserRole(req as never);

  if (!canExportReportType(role, query.reportType)) {
    res.status(403).json({
      error: 'Forbidden under RA 10173 (Data Privacy Act of 2012)',
      message: `Role '${role}' is authorized to export Barangay Summary (BARANGAY_SUMMARY) and Household-Level Roster (HOUSEHOLD_ROSTER) reports only. Individual Household Member exports (${query.reportType}) require ADMIN, MUNICIPAL_STATISTICIAN, or MPDC clearance.`,
      allowedReportTypes: ['BARANGAY_SUMMARY', 'HOUSEHOLD_ROSTER'],
    });
    return;
  }

  try {
    const streamInput = await prepareReportStreamExport(query, role);
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const brgySlug = query.barangayGeoCode === 'ALL' ? 'AllBarangays' : query.barangayGeoCode;
    const baseFilename = `CBMS_${query.surveyYear}_${query.reportType}_SanJose_${brgySlug}_${dateStamp}`;

    res.setHeader('X-CBMS-Total-Matching', String(streamInput.summary.totalMatchingRows));
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-CBMS-Total-Matching');

    if (query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseFilename}.csv"`);
      await streamCsvReportToStream(streamInput, res);
      return;
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${baseFilename}.xlsx"`);
    await streamExcelReportToStream(streamInput, res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Failed to export CBMS report file',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    } else {
      res.end();
    }
  }
});
