import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  FileSpreadsheet,
  Filter,
  Globe2,
  GraduationCap,
  HeartHandshake,
  Home,
  Layers,
  MapPin,
  Radar as RadarIcon,
  Scale,
  Users,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  HEADLINE_CHOROPLETH_METRICS,
  computeSexRatio,
  createSddCount,
  type HeadlineChoroplethMetricId,
  type ReportPreviewResponse,
  type VulnerabilityCriterionId,
} from "@cbms/shared";
import { useMapFilterStore } from "../store/useMapFilterStore";
import {
  KpiCarouselZone,
  type DashboardKpiCardItem,
} from "../components/dashboard/KpiCarouselZone";
import { SddInlineSplit } from "../components/dashboard/SddInlineSplit";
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
  getMetricValueFromChoroplethRow,
  isCoverageMetric,
  parseChoroplethFeatures,
  type DashboardSddMode,
  type DashboardTabId,
  type DashboardUnitMode,
  type SddMemberIndicatorKey,
} from "../utils/dashboardAnalytics";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

const DASHBOARD_TABS: ReadonlyArray<{
  id: DashboardTabId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "poverty_mpi",
    label: "1. Poverty & MPI",
    subtitle: "Choropleth Rank, 10-Axis MPI & +5%..+25% Buffer",
    icon: RadarIcon,
  },
  {
    id: "gender_sdd",
    label: "2. Gender & SDD Profile",
    subtitle: "RA 9710: Age-Sex Pyramid & Sectoral Gender Parity",
    icon: Scale,
  },
  {
    id: "education_livelihood",
    label: "3. Education & Livelihood",
    subtitle: "Sections A, C, D & E: OSY, Literacy, TVET & Labor (M/F)",
    icon: GraduationCap,
  },
  {
    id: "social_protection_wash",
    label: "4. 4Ps Gap, Welfare & WASH",
    subtitle: "Sections B, G, J, M, N & O: 4Ps, Vulnerable SDD & WASH",
    icon: HeartHandshake,
  },
  {
    id: "gis_infrastructure",
    label: "5. Physical GIS & CLUP",
    subtitle: "26 CLUP Zones, 239 Roads & 124 Critical Facilities",
    icon: Layers,
  },
];

const EDU_SDD_OPTIONS: ReadonlyArray<{
  key: SddMemberIndicatorKey;
  label: string;
}> = [
  { key: "outOfSchoolYouth", label: "OSY (6–24)" },
  { key: "nonLiterate", label: "Literacy Gap (10+)" },
  { key: "tvet", label: "TVET / TESDA" },
];

const LIV_SDD_OPTIONS: ReadonlyArray<{
  key: SddMemberIndicatorKey;
  label: string;
}> = [
  { key: "fisherfolk", label: "Fisherfolk" },
  { key: "farmer", label: "Farmers" },
  { key: "unemployed", label: "Unemployed" },
  { key: "underemployed", label: "Underemployed" },
];

export const AnalyticsDashboardPage: React.FC = () => {
  const {
    themeMode,
    surveyYear,
    selectedMetric,
    activeRole,
    dataRefreshVersion,
    showHouseholdPoints,
    setActivePage,
    setSelectedMetric,
    toggleHouseholdPoints,
    clearVulnerabilityCriteria,
    toggleVulnerabilityCriterion,
  } = useMapFilterStore();

  // Anti-clutter Progressive Disclosure state (persistent across tab switches)
  const [activeTab, setActiveTab] = useState<DashboardTabId>("poverty_mpi");
  const [selectedBarangayCode, setSelectedBarangayCode] =
    useState<string>("ALL");
  const [unitMode, setUnitMode] = useState<DashboardUnitMode>("rate");
  const [sddMode, setSddMode] = useState<DashboardSddMode>("sdd_split");
  const [eduSddIndicator, setEduSddIndicator] =
    useState<SddMemberIndicatorKey>("outOfSchoolYouth");
  const [livSddIndicator, setLivSddIndicator] =
    useState<SddMemberIndicatorKey>("fisherfolk");
  const [tab4RightMode, setTab4RightMode] = useState<"member_sdd" | "hh_wash">(
    "member_sdd",
  );
  const [matrixViewMode, setMatrixViewMode] = useState<
    "headline" | "sdd_sectoral"
  >("headline");
  const [tab1RightMode, setTab1RightMode] = useState<"radar" | "buffer">(
    "radar",
  );
  const [tab4LeftMode, setTab4LeftMode] = useState<"landuse" | "roads">(
    "landuse",
  );

  // 1. Barangay Choropleth Fast-Path Query (mv_barangay_yearly_indicators)
  const choroplethQuery = useQuery({
    queryKey: ["gis-choropleth", surveyYear, dataRefreshVersion],
    queryFn: async ({ signal }) => {
      const res = await fetch(
        `${API_BASE}/gis/choropleth?surveyYear=${surveyYear}`,
        { signal },
      );
      if (!res.ok) throw new Error("Failed to load barangay indicators");
      return res.json();
    },
    placeholderData: (prev) => prev,
    staleTime: 60_000,
  });

  // 2. 8-Dimension Aggregated Barangay Summary Query (Zero PII, RA 10173 compliant for all roles including STAFF)
  const barangaySummaryQuery = useQuery<ReportPreviewResponse>({
    queryKey: [
      "dashboard-barangay-summary",
      surveyYear,
      activeRole,
      dataRefreshVersion,
    ],
    queryFn: async ({ signal }) => {
      const res = await fetch(
        `${API_BASE}/reports/preview?reportType=BARANGAY_SUMMARY&surveyYear=${surveyYear}&barangayGeoCode=ALL`,
        {
          headers: { "x-cbms-role": activeRole },
          signal,
        },
      );
      if (!res.ok) throw new Error("Failed to load sectoral barangay summary");
      return res.json();
    },
    placeholderData: (prev) => prev,
    staleTime: 60_000,
  });

  // 3. Physical GIS Reference Layers (fetched on demand or cached for Tab 4)
  const landUseQuery = useQuery({
    queryKey: ["gis-land-use"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${API_BASE}/gis/land-use`, { signal });
      if (!res.ok) throw new Error("Failed to load land use zones");
      return res.json();
    },
    staleTime: 300_000,
  });

  const roadsQuery = useQuery({
    queryKey: ["gis-roads"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${API_BASE}/gis/roads`, { signal });
      if (!res.ok) throw new Error("Failed to load road networks");
      return res.json();
    },
    staleTime: 300_000,
  });

  const landmarksQuery = useQuery({
    queryKey: ["gis-landmarks", "ALL"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${API_BASE}/gis/landmarks`, { signal });
      if (!res.ok) throw new Error("Failed to load municipal landmarks");
      return res.json();
    },
    staleTime: 300_000,
  });

  const choroplethRows = useMemo(
    () => parseChoroplethFeatures(choroplethQuery.data?.features ?? []),
    [choroplethQuery.data],
  );

  const reportRows = useMemo(
    () => barangaySummaryQuery.data?.barangayRows ?? [],
    [barangaySummaryQuery.data],
  );

  // Scoped Headline KPIs (reacts to Barangay Cross-Filter)
  const {
    rows,
    totals,
    hasUploadedData,
    selectedBarangayName,
    rankedChoroplethBars,
    municipalMetricMean,
  } = useMemo(() => {
    const scopeChoropleth =
      selectedBarangayCode !== "ALL"
        ? choroplethRows.filter(
            (r) => r.barangayGeoCode === selectedBarangayCode,
          )
        : choroplethRows;
    const scopeReport =
      selectedBarangayCode !== "ALL"
        ? reportRows.filter((r) => r.barangayGeoCode === selectedBarangayCode)
        : reportRows;

    const totals = buildExecutiveKpiSummary(scopeChoropleth, scopeReport);

    const ranked = [...choroplethRows]
      .map((r) => ({
        ...r,
        displayValue: getMetricValueFromChoroplethRow(
          r,
          selectedMetric,
          unitMode,
        ),
      }))
      .sort((a, b) => b.displayValue - a.displayValue);

    const meanVal =
      ranked.length > 0
        ? Number(
            (
              ranked.reduce((s, r) => s + r.displayValue, 0) / ranked.length
            ).toFixed(1),
          )
        : 0;

    const activeBrgy = choroplethRows.find(
      (r) => r.barangayGeoCode === selectedBarangayCode,
    );

    return {
      rows: [...choroplethRows].sort((a, b) => b.poor_rate - a.poor_rate),
      hasUploadedData:
        choroplethRows.reduce((s, r) => s + r.totalHouseholds, 0) > 0,
      selectedBarangayName: activeBrgy
        ? `Brgy. ${activeBrgy.barangayName}`
        : "All San Jose (12 Barangays)",
      rankedChoroplethBars: ranked,
      municipalMetricMean: meanVal,
      totals,
    };
  }, [
    choroplethRows,
    reportRows,
    selectedBarangayCode,
    selectedMetric,
    unitMode,
  ]);

  // Memoized datasets for the 5 Tabs
  const mpiRadarData = useMemo(
    () => build10AxisMpiRadarData(reportRows, selectedBarangayCode),
    [reportRows, selectedBarangayCode],
  );

  const povertyBufferData = useMemo(
    () => buildGraduatedPovertyCurveData(choroplethRows, selectedBarangayCode),
    [choroplethRows, selectedBarangayCode],
  );

  const ageSexPyramidData = useMemo(
    () => buildAgeSexPyramidData(reportRows, selectedBarangayCode, unitMode),
    [reportRows, selectedBarangayCode, unitMode],
  );

  const sectoralSddParityData = useMemo(
    () => buildSectoralSddParityData(reportRows, selectedBarangayCode, unitMode),
    [reportRows, selectedBarangayCode, unitMode],
  );

  const hasUnspecifiedSectoral = useMemo(
    () => sectoralSddParityData.some((d) => d.unspecifiedCount > 0),
    [sectoralSddParityData],
  );

  const educationChartData = useMemo(
    () => buildEducationChartData(reportRows, unitMode),
    [reportRows, unitMode],
  );

  const eduSddBars = useMemo(
    () => buildBarangaySddIndicatorBars(reportRows, eduSddIndicator, unitMode),
    [reportRows, eduSddIndicator, unitMode],
  );

  const livelihoodChartData = useMemo(
    () => buildLivelihoodChartData(reportRows, unitMode),
    [reportRows, unitMode],
  );

  const livSddBars = useMemo(
    () => buildBarangaySddIndicatorBars(reportRows, livSddIndicator, unitMode),
    [reportRows, livSddIndicator, unitMode],
  );

  const fourPsGapChartData = useMemo(
    () => buildFourPsGapChartData(reportRows, unitMode),
    [reportRows, unitMode],
  );

  const vulnerableSectorBars = useMemo(
    () => buildVulnerableSectorBars(reportRows, selectedBarangayCode, unitMode),
    [reportRows, selectedBarangayCode, unitMode],
  );

  const memberVulnerableSddBars = useMemo(
    () => vulnerableSectorBars.filter((b) => b.level === "MEMBER"),
    [vulnerableSectorBars],
  );

  const householdWashBars = useMemo(
    () => vulnerableSectorBars.filter((b) => b.level === "HOUSEHOLD"),
    [vulnerableSectorBars],
  );

  const reportRowByCode = useMemo(
    () => new Map(reportRows.map((r) => [r.barangayGeoCode, r])),
    [reportRows],
  );

  const hasAnyUnspecifiedInMatrix = useMemo(
    () =>
      totals.totalUnspecifiedSex > 0 ||
      reportRows.some((r) => (r.totalUnspecifiedSex ?? 0) > 0),
    [totals.totalUnspecifiedSex, reportRows],
  );

  const gisInfraData = useMemo(
    () =>
      aggregateGisInfrastructureData(
        landUseQuery.data?.features ?? [],
        roadsQuery.data?.features ?? [],
        landmarksQuery.data?.features ?? [],
      ),
    [landUseQuery.data, roadsQuery.data, landmarksQuery.data],
  );

  const activeMetricLabel =
    HEADLINE_CHOROPLETH_METRICS.find((m) => m.id === selectedMetric)?.label ??
    selectedMetric;
  const isCoverage = isCoverageMetric(selectedMetric);
  const unitSuffix = unitMode === "rate" ? "%" : " HH";
  const memberUnitSuffix = unitMode === "rate" ? "%" : " Members";

  const tooltipStyle = useMemo(
    () => ({
      backgroundColor: themeMode === "light" ? "#ffffff" : "#0f172a",
      borderColor: themeMode === "light" ? "#cbd5e1" : "#334155",
      borderRadius: "0.75rem",
      color: themeMode === "light" ? "#0f172a" : "#f8fafc",
      fontSize: "11px",
    }),
    [themeMode],
  );

  const axisTickColor = themeMode === "light" ? "#475569" : "#94a3b8";
  const gridStrokeColor = themeMode === "light" ? "#e2e8f0" : "#1e293b";

  // Helper to deep-link from any chart into the Full-Screen Web-GIS Map with a vulnerability filter
  const handleInspectVulnerabilityOnMap = (
    criterion: VulnerabilityCriterionId,
  ) => {
    clearVulnerabilityCriteria();
    toggleVulnerabilityCriterion(criterion);
    if (!showHouseholdPoints) {
      toggleHouseholdPoints();
    }
    setActivePage("map");
  };

  const handleToggleBarangayScope = (code: string) => {
    setSelectedBarangayCode((prev) => (prev === code ? "ALL" : code));
  };

  // Extensible data-driven KPI cards rendered in the horizontally scrollable KPIZone
  const kpiCards = useMemo<readonly DashboardKpiCardItem[]>(
    () => [
      {
        id: "enumerated_households",
        title: "Enumerated Households",
        icon: Home,
        iconClassName: "text-sky-400",
        value: totals.totalHouseholds.toLocaleString(),
        valueClassName: "text-white",
        subtitle: (
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>Pop: {totals.totalPopulation.toLocaleString()}</span>
            {totals.populationSdd.total > 0 && (
              <SddInlineSplit sdd={totals.populationSdd} compact />
            )}
          </div>
        ),
      },
      {
        id: "population_sdd",
        title: "Population Sex Distribution",
        icon: Scale,
        iconClassName: "text-pink-400",
        value: (
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-sky-400">{totals.malePct}% M</span>
            <span className="text-sm font-normal text-slate-500">/</span>
            <span className="text-pink-400">{totals.femalePct}% F</span>
          </div>
        ),
        valueClassName: "text-white",
        subtitle: (
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <SddInlineSplit sdd={totals.populationSdd} compact />
            <span>
              · Ratio {totals.sexRatio !== null ? `${totals.sexRatio}:100` : "N/A"}
            </span>
          </div>
        ),
        onClick: () => setActiveTab("gender_sdd"),
        actionTitle: "Open Gender & SDD Profile tab",
      },
      {
        id: "total_families",
        title: "Total Families",
        icon: Users,
        iconClassName: "text-indigo-400",
        value: (
          <>
            {totals.totalFamilies.toLocaleString()}{" "}
            <span className="text-sm font-normal text-slate-400">
              ({totals.avgFamiliesPerHh}/HH)
            </span>
          </>
        ),
        valueClassName: "text-indigo-400",
        subtitle: `Multi-Family HH: ${totals.multiFamilyHouseholds.toLocaleString()} (${totals.multiFamilyRate}%) · Sec B`,
      },
      {
        id: "poverty_4ps_gap",
        title: "Poverty & 4Ps Gap",
        icon: AlertTriangle,
        iconClassName: "text-rose-400",
        value: `${totals.avgPoorRate}%`,
        valueClassName: "text-rose-400",
        subtitle: `${totals.poorHouseholds.toLocaleString()} Poor HH (${totals.totalUnreachedPoor.toLocaleString()} without 4Ps)`,
      },
      {
        id: "out_of_school_youth",
        title: "Out-of-School Youth (OSY)",
        icon: GraduationCap,
        iconClassName: "text-amber-400",
        value: (
          <>
            {(totals.osySdd.total > 0
              ? totals.osySdd.total
              : totals.totalOsyHh
            ).toLocaleString()}{" "}
            <span className="text-sm font-normal text-slate-400">
              {totals.osySdd.total > 0
                ? `(${totals.totalOsyHh.toLocaleString()} HH)`
                : `HH (${totals.osyRate}%)`}
            </span>
          </>
        ),
        valueClassName: "text-amber-400",
        subtitle:
          totals.osySdd.total > 0 ? (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>OSY:</span>
              <SddInlineSplit sdd={totals.osySdd} compact />
              <span>· Non-Lit: {totals.nonLiterateSdd.total.toLocaleString()}</span>
            </div>
          ) : (
            `Age 6–24 (Sec D) · Non-Literate: ${totals.totalNonLiterateHh.toLocaleString()} HH (${totals.nonLiterateRate}%)`
          ),
      },
      {
        id: "primary_livelihood",
        title: "Primary Livelihood",
        icon: Briefcase,
        iconClassName: "text-sky-400",
        value: (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sky-400">
              {totals.totalFisherfolk.toLocaleString()}
              <span className="ml-1 text-xs font-medium text-slate-400">
                Fish
              </span>
            </span>
            <span className="text-base font-normal text-slate-500">/</span>
            <span className="text-emerald-400">
              {totals.totalFarmer.toLocaleString()}
              <span className="ml-1 text-xs font-medium text-slate-400">
                Farm
              </span>
            </span>
          </div>
        ),
        valueClassName: "text-white",
        subtitle:
          totals.fisherfolkSdd.total > 0 || totals.farmerSdd.total > 0 ? (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>Fish:</span>
              <SddInlineSplit sdd={totals.fisherfolkSdd} compact />
              <span>· Farm:</span>
              <SddInlineSplit sdd={totals.farmerSdd} compact />
            </div>
          ) : (
            `Fisherfolk (${totals.fisherfolkRate}% HH) · Farmers (${totals.farmerRate}% HH) · Sec E`
          ),
      },
      {
        id: "power_digital_access",
        title: "Power & Digital Access",
        icon: Zap,
        iconClassName: "text-emerald-400",
        value: (
          <div className="flex items-baseline gap-2">
            <span>{totals.avgElecRate}%</span>
            <span className="text-sky-400">/ {totals.avgNetRate}% Net</span>
          </div>
        ),
        valueClassName: "text-emerald-400",
        subtitle: "Electricity (Sec O) & Home Internet (Sec K)",
      },
    ],
    [totals],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* 1. PERSISTENT HERO & GLOBAL CROSS-FILTER BAR (Always Visible - 3-Second Rule) */}
      <div
        className={`flex flex-col gap-4 rounded-2xl border p-5 ${
          themeMode === "light"
            ? "border-slate-200 bg-gradient-to-br from-white via-sky-50/70 to-indigo-50/80 shadow-sm"
            : "border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/60"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                {surveyYear} Survey Snapshot
              </span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  hasUploadedData
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-amber-500/20 text-amber-300"
                }`}
              >
                {hasUploadedData
                  ? "Live PostGIS CBMS Dataset"
                  : `No Uploaded Dataset for ${surveyYear} (0 Households)`}
              </span>
              <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                Scope: {selectedBarangayName}
              </span>
              <span className="rounded bg-pink-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-pink-300">
                RA 9710 SDD Compliant
              </span>
            </div>
            <h1 className="mt-1.5 text-xl font-bold text-white">
              San Jose Municipal CBMS Decision Support & Spatial Analytics
            </h1>
            <p className="mt-0.5 max-w-2xl text-xs text-slate-400">
              Cross-filtered multi-sectoral analytics with Sex-Disaggregated
              Data (SDD) across Demographics, Education & OSY, Employment &
              Livelihood, Poverty/MPI, 4Ps Social Protection, and CLUP GIS.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActivePage("reports")}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
              <span>Report Generator</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePage("uploads")}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-500/50 hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-sky-400" />
              <span>Upload CBMS</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePage("map")}
              className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-sky-900/40 transition hover:bg-sky-500"
            >
              <Globe2 className="h-4 w-4" />
              <span>Launch Web-GIS Map</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Global Cross-Filter Controls (Barangay Scope + MAUP Normalized Rate vs. HH Count Toggle) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
              <Filter className="h-3.5 w-3.5 text-sky-400" />
              <span>Barangay Cross-Filter:</span>
            </span>
            <select
              aria-label="Barangay Cross-Filter"
              value={selectedBarangayCode}
              onChange={(e) => setSelectedBarangayCode(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-100"
            >
              <option value="ALL">All San Jose (12 Barangays)</option>
              {choroplethRows.map((b) => (
                <option key={b.barangayGeoCode} value={b.barangayGeoCode}>
                  Brgy. {b.barangayName} ({b.barangayGeoCode})
                </option>
              ))}
            </select>
            {selectedBarangayCode !== "ALL" && (
              <button
                type="button"
                onClick={() => setSelectedBarangayCode("ALL")}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
              >
                Reset to All 12 Barangays ×
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">SDD Display:</span>
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
                <button
                  type="button"
                  onClick={() => setSddMode("sdd_split")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    sddMode === "sdd_split"
                      ? "bg-pink-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Sex-Disaggregated (M / F)
                </button>
                <button
                  type="button"
                  onClick={() => setSddMode("combined")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    sddMode === "combined"
                      ? "bg-sky-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Combined
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Metric Unit:</span>
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
                <button
                  type="button"
                  onClick={() => setUnitMode("rate")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    unitMode === "rate"
                      ? "bg-sky-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  % Rate (Normalized)
                </button>
                <button
                  type="button"
                  onClick={() => setUnitMode("count")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    unitMode === "count"
                      ? "bg-sky-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  # Count
                </button>
              </div>
            </div>
          </div>
        </div>
        {totals.totalUnspecifiedSex > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              SDD Reconciliation Notice:{" "}
              <strong>{totals.totalUnspecifiedSex.toLocaleString()}</strong>{" "}
              enumerated member record(s) have missing/unmapped{" "}
              <code className="font-mono">a03_sex</code> and are tracked as{" "}
              <strong>Unspecified</strong> so Male + Female + Unspecified =
              Total Population.
            </span>
          </div>
        )}
      </div>

      {/* 2. PERSISTENT TOP-LINE KPI ZONE (Horizontally Scrollable — Extensible for Additional KPI Cards) */}
      <KpiCarouselZone items={kpiCards} themeMode={themeMode} />

      {/* 3. TABBED ANALYTICAL CONTAINER (Hybrid Progressive Disclosure: Strictly 2 Charts Per Active Tab) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        {/* 5 Thematic Domain Tabs */}
        <div
          role="tablist"
          aria-label="CBMS Analytical Domain Tabs"
          className="mb-5 grid gap-2 border-b border-slate-800 pb-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          {DASHBOARD_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  isActive
                    ? "border-sky-500/60 bg-sky-500/15 text-white shadow-sm"
                    : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? "text-sky-400" : "text-slate-400"
                    }`}
                  />
                  <span>{tab.label}</span>
                </div>
                <span className="mt-1 line-clamp-1 text-[10px] text-slate-400">
                  {tab.subtitle}
                </span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: POVERTY & MULTIDIMENSIONAL MPI (2 Paired Charts) */}
        {activeTab === "poverty_mpi" && (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Tab 1 Left Chart: Ranked Barangay Choropleth Indicator Bar Chart */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    Barangay Ranking: {activeMetricLabel}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Click any bar to cross-filter the dashboard · Dashed line =
                    Municipal Mean ({municipalMetricMean}
                    {unitSuffix})
                  </p>
                </div>
                <select
                  aria-label="Select Choropleth Indicator"
                  value={selectedMetric}
                  onChange={(e) =>
                    setSelectedMetric(
                      e.target.value as HeadlineChoroplethMetricId,
                    )
                  }
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-100"
                >
                  {HEADLINE_CHOROPLETH_METRICS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={rankedChoroplethBars}
                    layout="vertical"
                    margin={{ top: 5, right: 24, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={gridStrokeColor}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                      unit={unitMode === "rate" ? "%" : ""}
                    />
                    <YAxis
                      type="category"
                      dataKey="barangayName"
                      width={96}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value: number) => [
                        `${value.toLocaleString()}${unitSuffix}`,
                        activeMetricLabel,
                      ]}
                    />
                    <ReferenceLine
                      x={municipalMetricMean}
                      stroke="#38bdf8"
                      strokeDasharray="4 4"
                      label={{
                        value: `Mean: ${municipalMetricMean}${unitMode === "rate" ? "%" : ""}`,
                        position: "top",
                        fill: "#38bdf8",
                        fontSize: 10,
                      }}
                    />
                    <Bar
                      dataKey="displayValue"
                      name={activeMetricLabel}
                      radius={[0, 4, 4, 0]}
                      cursor="pointer"
                      onClick={(d: { barangayGeoCode?: string }) => {
                        if (d?.barangayGeoCode) {
                          handleToggleBarangayScope(d.barangayGeoCode);
                        }
                      }}
                    >
                      {rankedChoroplethBars.map((entry) => {
                        const isSelected =
                          selectedBarangayCode === entry.barangayGeoCode;
                        const baseColor = isCoverage ? "#10b981" : "#f43f5e";
                        const highlightColor = isCoverage
                          ? "#34d399"
                          : "#fb7185";
                        return (
                          <Cell
                            key={entry.barangayGeoCode}
                            fill={isSelected ? highlightColor : baseColor}
                            fillOpacity={
                              selectedBarangayCode === "ALL" || isSelected
                                ? 0.92
                                : 0.35
                            }
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Tab 1 Right Chart: 10-Axis Multidimensional Deprivation Radar OR Graduated Poverty Buffer Curve */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    {tab1RightMode === "radar"
                      ? `10-Axis Multidimensional Deprivation Footprint (${selectedBarangayName})`
                      : `Graduated Poverty & Shock-Vulnerability Buffer (+5% to +25%)`}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {tab1RightMode === "radar"
                      ? "Includes Poverty, OSY (Education), Unemployment, Hunger, WASH, Housing & Disasters"
                      : "Cumulative households susceptible to inflation or typhoon income shocks"}
                  </p>
                </div>

                <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTab1RightMode("radar")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      tab1RightMode === "radar"
                        ? "bg-sky-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    10-Axis MPI Radar
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab1RightMode("buffer")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      tab1RightMode === "buffer"
                        ? "bg-sky-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    +5%..+25% Buffer Curve
                  </button>
                </div>
              </div>

              <div className="h-80 w-full">
                {tab1RightMode === "radar" ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart
                      data={mpiRadarData}
                      outerRadius="72%"
                      margin={{ top: 10, right: 20, bottom: 10, left: 20 }}
                    >
                      <PolarGrid stroke={gridStrokeColor} />
                      <PolarAngleAxis
                        dataKey="shortAxis"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                      />
                      <PolarRadiusAxis
                        angle={30}
                        tick={{ fill: axisTickColor, fontSize: 9 }}
                        tickFormatter={(val: number) => `${val}%`}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(value: number, name: string) => [
                          `${value}%`,
                          name,
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Radar
                        name={selectedBarangayName}
                        dataKey="scopeRate"
                        stroke="#f43f5e"
                        fill="#f43f5e"
                        fillOpacity={0.4}
                      />
                      <Radar
                        name="San Jose Municipal Average"
                        dataKey="municipalRate"
                        stroke="#38bdf8"
                        fill="#38bdf8"
                        fillOpacity={0.18}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={povertyBufferData}
                      margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                      />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                      />
                      <YAxis
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit="%"
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(value: number, name: string) => [
                          `${value}%`,
                          name,
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Area
                        type="monotone"
                        dataKey="rate"
                        name={`${selectedBarangayName} (% HH)`}
                        stroke="#f43f5e"
                        fill="#f43f5e"
                        fillOpacity={0.35}
                      />
                      <Area
                        type="monotone"
                        dataKey="municipalRate"
                        name="Municipal Baseline (% HH)"
                        stroke="#f59e0b"
                        fill="#f59e0b"
                        fillOpacity={0.15}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: GENDER & SDD PROFILE (RA 9710 / PCW — Age-Sex Pyramid + Sectoral Gender Parity) */}
        {activeTab === "gender_sdd" && (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Tab 2 Left Chart: Age-Sex Population Pyramid */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    Age-Sex Population Pyramid ({selectedBarangayName})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Section A (<code className="font-mono">a03_sex × a05_age</code>) ·
                    Male (left) vs. Female (right) · Sex Ratio:{" "}
                    <span className="font-mono text-sky-300">
                      {totals.sexRatio !== null ? `${totals.sexRatio}:100` : "N/A"}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePage("reports")}
                  className="inline-flex items-center gap-1 rounded-lg border border-pink-500/40 bg-pink-500/10 px-2.5 py-1 text-[10px] font-semibold text-pink-300 hover:bg-pink-500/20"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Export SDD Summary</span>
                </button>
              </div>

              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={ageSexPyramidData}
                    layout="vertical"
                    stackOffset="sign"
                    margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={gridStrokeColor}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                      tickFormatter={(v: number) =>
                        `${Math.abs(v).toLocaleString()}${unitMode === "rate" ? "%" : ""}`
                      }
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={132}
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(
                        value: number,
                        name: string,
                        item: {
                          payload?: {
                            maleCount: number;
                            femaleCount: number;
                            unspecifiedCount: number;
                            sexRatio: number | null;
                          };
                        },
                      ) => {
                        const absVal = Math.abs(value);
                        const p = item?.payload;
                        if (name === "Male") {
                          return [
                            `${absVal.toLocaleString()}${unitMode === "rate" ? "%" : ""} (${(p?.maleCount ?? 0).toLocaleString()} M)`,
                            "Male",
                          ];
                        }
                        const extra =
                          p && p.unspecifiedCount > 0
                            ? ` · ${p.unspecifiedCount.toLocaleString()} Unspec.`
                            : "";
                        return [
                          `${absVal.toLocaleString()}${unitMode === "rate" ? "%" : ""} (${(p?.femaleCount ?? 0).toLocaleString()} F · Ratio ${p?.sexRatio ?? "N/A"}:100${extra})`,
                          "Female",
                        ];
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <ReferenceLine x={0} stroke="#94a3b8" strokeWidth={1.5} />
                    <Bar
                      dataKey="maleNegative"
                      name="Male"
                      stackId="pyramid"
                      fill="#38bdf8"
                      radius={[4, 0, 0, 4]}
                    />
                    <Bar
                      dataKey="femaleValue"
                      name="Female"
                      stackId="pyramid"
                      fill="#ec4899"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Tab 2 Right Chart: Sectoral Sex-Disaggregated Distribution & Gender Parity (GPI) */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    Sectoral Sex-Disaggregated Parity Matrix ({selectedBarangayName})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Member-level CBMS indicators (Sections A–E) ·{" "}
                    {unitMode === "rate"
                      ? "100% Male/Female Share"
                      : "Stacked Male/Female Member Counts"}{" "}
                    · Tooltip includes GPI (F/M)
                  </p>
                </div>
              </div>

              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={sectoralSddParityData}
                    layout="vertical"
                    margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={gridStrokeColor}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      domain={unitMode === "rate" ? [0, 100] : [0, "auto"]}
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                      unit={unitMode === "rate" ? "%" : ""}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={132}
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(
                        value: number,
                        name: string,
                        item: {
                          payload?: {
                            maleCount: number;
                            femaleCount: number;
                            unspecifiedCount: number;
                            maleSharePct: number;
                            femaleSharePct: number;
                            gpi: number | null;
                            sexRatio: number | null;
                          };
                        },
                      ) => {
                        const p = item?.payload;
                        if (name === "Male") {
                          return [
                            `${(p?.maleCount ?? 0).toLocaleString()} (${p?.maleSharePct ?? value}%)`,
                            "Male",
                          ];
                        }
                        if (name === "Female") {
                          return [
                            `${(p?.femaleCount ?? 0).toLocaleString()} (${p?.femaleSharePct ?? value}%) · GPI ${p?.gpi ?? "N/A"} · Ratio ${p?.sexRatio ?? "N/A"}:100`,
                            "Female",
                          ];
                        }
                        return [
                          `${(p?.unspecifiedCount ?? 0).toLocaleString()} (${value}${unitMode === "rate" ? "%" : ""})`,
                          "Unspecified Sex",
                        ];
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {unitMode === "rate" && (
                      <ReferenceLine
                        x={50}
                        stroke="#94a3b8"
                        strokeDasharray="4 4"
                      />
                    )}
                    <Bar
                      dataKey="maleValue"
                      name="Male"
                      stackId="sdd_parity"
                      fill="#38bdf8"
                    />
                    <Bar
                      dataKey="femaleValue"
                      name="Female"
                      stackId="sdd_parity"
                      fill="#ec4899"
                      radius={hasUnspecifiedSectoral ? [0, 0, 0, 0] : [0, 4, 4, 0]}
                    />
                    {hasUnspecifiedSectoral && (
                      <Bar
                        dataKey="unspecifiedValue"
                        name="Unspecified"
                        stackId="sdd_parity"
                        fill="#94a3b8"
                        radius={[0, 4, 4, 0]}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: EDUCATION (OSY) & LIVELIHOOD (Sections A, C, D & E — 2 Paired Charts with SDD M/F Split) */}
        {activeTab === "education_livelihood" && (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Tab 3 Left Chart: Education, Out-of-School Youth (OSY), Basic Literacy Gap & TVET (Sections A & D) */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    {sddMode === "sdd_split"
                      ? `Education SDD Split (Male vs. Female): ${EDU_SDD_OPTIONS.find((o) => o.key === eduSddIndicator)?.label ?? "OSY"}`
                      : "Education, Out-of-School Youth (OSY), Literacy & TVET (Sections A & D)"}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {sddMode === "sdd_split"
                      ? "Member-level Male vs. Female breakdown per Barangay (Sections A & D · a03_sex)"
                      : "Compares OSY (Age 6–24 not attending school), Basic Illiteracy (10+), and TVET Graduates/Trainees"}
                  </p>
                </div>
                {sddMode === "sdd_split" ? (
                  <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[10px]">
                    {EDU_SDD_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setEduSddIndicator(opt.key)}
                        className={`rounded-md px-2 py-1 font-semibold transition ${
                          eduSddIndicator === opt.key
                            ? "bg-pink-600 text-white"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActivePage("reports")}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/20"
                  >
                    <GraduationCap className="h-3.5 w-3.5" />
                    <span>Export OSY Roster</span>
                  </button>
                )}
              </div>

              <div className="h-80 w-full">
                {sddMode === "sdd_split" ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={eduSddBars}
                      layout="vertical"
                      margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit={unitMode === "rate" ? "%" : ""}
                      />
                      <YAxis
                        type="category"
                        dataKey="barangayName"
                        width={96}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(
                          value: number,
                          name: string,
                          item: {
                            payload?: {
                              maleCount: number;
                              femaleCount: number;
                              maleSharePct: number;
                              femaleSharePct: number;
                              gpi: number | null;
                            };
                          },
                        ) => {
                          const p = item?.payload;
                          if (name === "Male") {
                            return [
                              `${value.toLocaleString()}${memberUnitSuffix} (${(p?.maleCount ?? 0).toLocaleString()} M · ${p?.maleSharePct ?? 0}% share)`,
                              "Male",
                            ];
                          }
                          return [
                            `${value.toLocaleString()}${memberUnitSuffix} (${(p?.femaleCount ?? 0).toLocaleString()} F · ${p?.femaleSharePct ?? 0}% share · GPI ${p?.gpi ?? "N/A"})`,
                            "Female",
                          ];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="maleValue"
                        name="Male"
                        stackId="edu_sdd"
                        fill="#38bdf8"
                        cursor="pointer"
                        onClick={(d: { barangayGeoCode?: string }) =>
                          d?.barangayGeoCode &&
                          handleToggleBarangayScope(d.barangayGeoCode)
                        }
                      />
                      <Bar
                        dataKey="femaleValue"
                        name="Female"
                        stackId="edu_sdd"
                        fill="#ec4899"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={educationChartData}
                      layout="vertical"
                      margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit={unitMode === "rate" ? "%" : ""}
                      />
                      <YAxis
                        type="category"
                        dataKey="barangayName"
                        width={96}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(
                          value: number,
                          name: string,
                          item: {
                            dataKey?: string | number;
                            payload?: {
                              osySdd?: { male: number; female: number };
                              nonLiterateSdd?: { male: number; female: number };
                              tvetSdd?: { male: number; female: number };
                            };
                          },
                        ) => {
                          const p = item?.payload;
                          const sdd =
                            item?.dataKey === "osyValue"
                              ? p?.osySdd
                              : item?.dataKey === "nonLiterateValue"
                                ? p?.nonLiterateSdd
                                : p?.tvetSdd;
                          const splitStr = sdd
                            ? ` [${sdd.male}M / ${sdd.female}F]`
                            : "";
                          return [
                            `${value.toLocaleString()}${unitSuffix}${splitStr}`,
                            name,
                          ];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="osyValue"
                        name="Out-of-School Youth (OSY 6–24)"
                        fill="#f59e0b"
                        radius={[0, 3, 3, 0]}
                        cursor="pointer"
                        onClick={(d: { barangayGeoCode?: string }) =>
                          d?.barangayGeoCode &&
                          handleToggleBarangayScope(d.barangayGeoCode)
                        }
                      />
                      <Bar
                        dataKey="nonLiterateValue"
                        name="Basic Literacy Gap (Age 10+)"
                        fill="#f43f5e"
                        radius={[0, 3, 3, 0]}
                      />
                      <Bar
                        dataKey="tvetValue"
                        name="TVET / TESDA Graduates"
                        fill="#38bdf8"
                        radius={[0, 3, 3, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Tab 3 Right Chart: Employment, Primary Livelihood (Fisherfolk vs. Farmers) & Labor Force (Sections C & E) */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    {sddMode === "sdd_split"
                      ? `Livelihood & Labor SDD Split (M vs. F): ${LIV_SDD_OPTIONS.find((o) => o.key === livSddIndicator)?.label ?? "Fisherfolk"}`
                      : "Employment, Livelihood & Labor Force (Sections C & E)"}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {sddMode === "sdd_split"
                      ? "Member-level Male vs. Female labor & livelihood counts per Barangay (Section E · a03_sex)"
                      : "Fisherfolk (E18) vs. Farmers (E17) alongside Unemployed & Underemployed Members"}
                  </p>
                </div>
                {sddMode === "sdd_split" ? (
                  <div className="inline-flex flex-wrap rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[10px]">
                    {LIV_SDD_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setLivSddIndicator(opt.key)}
                        className={`rounded-md px-2 py-1 font-semibold transition ${
                          livSddIndicator === opt.key
                            ? "bg-pink-600 text-white"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActivePage("reports")}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/20"
                  >
                    <Briefcase className="h-3.5 w-3.5" />
                    <span>Export Livelihood Roster</span>
                  </button>
                )}
              </div>

              <div className="h-80 w-full">
                {sddMode === "sdd_split" ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={livSddBars}
                      layout="vertical"
                      margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit={unitMode === "rate" ? "%" : ""}
                      />
                      <YAxis
                        type="category"
                        dataKey="barangayName"
                        width={96}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(
                          value: number,
                          name: string,
                          item: {
                            payload?: {
                              maleCount: number;
                              femaleCount: number;
                              maleSharePct: number;
                              femaleSharePct: number;
                              gpi: number | null;
                            };
                          },
                        ) => {
                          const p = item?.payload;
                          if (name === "Male") {
                            return [
                              `${value.toLocaleString()}${memberUnitSuffix} (${(p?.maleCount ?? 0).toLocaleString()} M · ${p?.maleSharePct ?? 0}% share)`,
                              "Male",
                            ];
                          }
                          return [
                            `${value.toLocaleString()}${memberUnitSuffix} (${(p?.femaleCount ?? 0).toLocaleString()} F · ${p?.femaleSharePct ?? 0}% share · GPI ${p?.gpi ?? "N/A"})`,
                            "Female",
                          ];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="maleValue"
                        name="Male"
                        stackId="liv_sdd"
                        fill="#38bdf8"
                        cursor="pointer"
                        onClick={(d: { barangayGeoCode?: string }) =>
                          d?.barangayGeoCode &&
                          handleToggleBarangayScope(d.barangayGeoCode)
                        }
                      />
                      <Bar
                        dataKey="femaleValue"
                        name="Female"
                        stackId="liv_sdd"
                        fill="#ec4899"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={livelihoodChartData}
                      layout="vertical"
                      margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit={unitMode === "rate" ? "%" : ""}
                      />
                      <YAxis
                        type="category"
                        dataKey="barangayName"
                        width={96}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(
                          value: number,
                          name: string,
                          item: {
                            dataKey?: string | number;
                            payload?: {
                              fisherfolkSdd?: { male: number; female: number };
                              farmerSdd?: { male: number; female: number };
                              unemployedSdd?: { male: number; female: number };
                              underemployedSdd?: {
                                male: number;
                                female: number;
                              };
                            };
                          },
                        ) => {
                          const p = item?.payload;
                          const sdd =
                            item?.dataKey === "fisherfolkValue"
                              ? p?.fisherfolkSdd
                              : item?.dataKey === "farmerValue"
                                ? p?.farmerSdd
                                : item?.dataKey === "unemployedValue"
                                  ? p?.unemployedSdd
                                  : p?.underemployedSdd;
                          const splitStr = sdd
                            ? ` [${sdd.male}M / ${sdd.female}F]`
                            : "";
                          return [
                            `${value.toLocaleString()}${unitSuffix}${splitStr}`,
                            name,
                          ];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="fisherfolkValue"
                        name="Fisherfolk (Sec E18)"
                        fill="#06b6d4"
                        radius={[0, 3, 3, 0]}
                        cursor="pointer"
                        onClick={(d: { barangayGeoCode?: string }) =>
                          d?.barangayGeoCode &&
                          handleToggleBarangayScope(d.barangayGeoCode)
                        }
                      />
                      <Bar
                        dataKey="farmerValue"
                        name="Farmers (Sec E17)"
                        fill="#10b981"
                        radius={[0, 3, 3, 0]}
                      />
                      <Bar
                        dataKey="unemployedValue"
                        name="Unemployed"
                        fill="#f43f5e"
                        radius={[0, 3, 3, 0]}
                      />
                      <Bar
                        dataKey="underemployedValue"
                        name="Underemployed"
                        fill="#a855f7"
                        radius={[0, 3, 3, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: SOCIAL PROTECTION (4Ps GAP), VULNERABLE SECTORS & WASH (2 Paired Charts) */}
        {activeTab === "social_protection_wash" && (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Tab 4 Left Chart: 4Ps Coverage vs. Unreached Poor (no_4ps_poor Gap) Stacked Bar Chart (HH-grain) */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    4Ps Social Protection Coverage vs. Unreached Poor Gap (Sec
                    M)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Household-level: Stacks 4Ps-Covered Poor HH against
                    Left-Behind Indigent Households (poor = 1 AND 4Ps != 1)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleInspectVulnerabilityOnMap("no_4ps_poor")}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/25"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Map Unreached Poor</span>
                </button>
              </div>

              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={fourPsGapChartData}
                    layout="vertical"
                    margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={gridStrokeColor}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                      unit={unitMode === "rate" ? "%" : ""}
                    />
                    <YAxis
                      type="category"
                      dataKey="barangayName"
                      width={96}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value: number, name: string) => [
                        `${value.toLocaleString()}${unitSuffix}`,
                        name,
                      ]}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="coveredPoorValue"
                      stackId="fourps"
                      name="4Ps-Covered Poor HH"
                      fill="#10b981"
                    />
                    <Bar
                      dataKey="unreachedPoorGapValue"
                      stackId="fourps"
                      name="Unreached Poor Gap (No 4Ps)"
                      fill="#f43f5e"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Tab 4 Right Chart: Vulnerable Member SDD (M/F) OR Household WASH/Housing Deprivations */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    {sddMode === "sdd_split" && tab4RightMode === "member_sdd"
                      ? `Vulnerable Member Sectors — SDD Split (${selectedBarangayName})`
                      : sddMode === "sdd_split"
                        ? `Household WASH, Housing & Climate Shocks (${selectedBarangayName})`
                        : `Vulnerable Groups & WASH/Housing Deprivations (${selectedBarangayName})`}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Click any bar to isolate matching GPS points on the Web-GIS
                    Map
                  </p>
                </div>
                {sddMode === "sdd_split" && (
                  <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setTab4RightMode("member_sdd")}
                      className={`rounded-md px-2 py-1 font-semibold transition ${
                        tab4RightMode === "member_sdd"
                          ? "bg-pink-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Members (M / F)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab4RightMode("hh_wash")}
                      className={`rounded-md px-2 py-1 font-semibold transition ${
                        tab4RightMode === "hh_wash"
                          ? "bg-sky-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      WASH & Shocks (HH)
                    </button>
                  </div>
                )}
              </div>

              <div className="h-80 w-full">
                {sddMode === "sdd_split" && tab4RightMode === "member_sdd" ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={memberVulnerableSddBars}
                      layout="vertical"
                      margin={{ top: 5, right: 24, left: 16, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit={unitMode === "rate" ? "%" : ""}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={150}
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(
                          value: number,
                          name: string,
                          item: {
                            payload?: {
                              sdd?: {
                                male: number;
                                female: number;
                                unspecified: number;
                                total: number;
                              };
                            };
                          },
                        ) => {
                          const sdd = item?.payload?.sdd;
                          if (name === "Male") {
                            return [
                              `${value.toLocaleString()}${memberUnitSuffix} (${(sdd?.male ?? 0).toLocaleString()} M)`,
                              "Male",
                            ];
                          }
                          return [
                            `${value.toLocaleString()}${memberUnitSuffix} (${(sdd?.female ?? 0).toLocaleString()} F)`,
                            "Female",
                          ];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="maleValue"
                        name="Male"
                        stackId="vuln_sdd"
                        fill="#38bdf8"
                        cursor="pointer"
                        onClick={(d: {
                          mapCriterion?: VulnerabilityCriterionId;
                        }) => {
                          if (d?.mapCriterion) {
                            handleInspectVulnerabilityOnMap(d.mapCriterion);
                          }
                        }}
                      />
                      <Bar
                        dataKey="femaleValue"
                        name="Female"
                        stackId="vuln_sdd"
                        fill="#ec4899"
                        radius={[0, 4, 4, 0]}
                        cursor="pointer"
                        onClick={(d: {
                          mapCriterion?: VulnerabilityCriterionId;
                        }) => {
                          if (d?.mapCriterion) {
                            handleInspectVulnerabilityOnMap(d.mapCriterion);
                          }
                        }}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={
                        sddMode === "sdd_split"
                          ? householdWashBars
                          : vulnerableSectorBars
                      }
                      layout="vertical"
                      margin={{ top: 5, right: 24, left: 16, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit={unitMode === "rate" ? "%" : ""}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={150}
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(
                          value: number,
                          _name: string,
                          item: {
                            payload?: {
                              sdd?: { male: number; female: number };
                            };
                          },
                        ) => {
                          const sdd = item?.payload?.sdd;
                          const sddNote = sdd
                            ? ` · Members: ${sdd.male}M / ${sdd.female}F`
                            : "";
                          return [
                            `${value.toLocaleString()}${unitSuffix}${sddNote}`,
                            "Affected Households",
                          ];
                        }}
                      />
                      <Bar
                        dataKey="value"
                        name="Affected Households"
                        radius={[0, 4, 4, 0]}
                        cursor="pointer"
                        onClick={(d: {
                          mapCriterion?: VulnerabilityCriterionId;
                        }) => {
                          if (d?.mapCriterion) {
                            handleInspectVulnerabilityOnMap(d.mapCriterion);
                          }
                        }}
                      >
                        {(sddMode === "sdd_split"
                          ? householdWashBars
                          : vulnerableSectorBars
                        ).map((entry) => (
                          <Cell key={entry.id} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: PHYSICAL GIS & CLUP INFRASTRUCTURE (2 Paired Charts) */}
        {activeTab === "gis_infrastructure" && (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Tab 4 Left Chart: CLUP Existing Land Use (ha) OR Road Network Condition (km) */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    {tab4LeftMode === "landuse"
                      ? "CLUP Existing Land Use Area Breakdown (~2,677.67 ha)"
                      : "Municipal Road Network Condition (~61.96 km Spheroidal)"}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {tab4LeftMode === "landuse"
                      ? "26 DHSUD / CLUP MultiPolygon zones stored in EPSG:4326"
                      : "239 Road MultiLineString segments measured via PostGIS ST_Length(::geography)"}
                  </p>
                </div>

                <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTab4LeftMode("landuse")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      tab4LeftMode === "landuse"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Land Use (ha)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab4LeftMode("roads")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      tab4LeftMode === "roads"
                        ? "bg-sky-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Roads (km)
                  </button>
                </div>
              </div>

              <div className="h-80 w-full">
                {tab4LeftMode === "landuse" ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={gisInfraData.landUseByCategory}
                      layout="vertical"
                      margin={{ top: 5, right: 24, left: 16, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit=" ha"
                      />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={135}
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(value: number) => [
                          `${value.toLocaleString()} ha`,
                          "CLUP Area",
                        ]}
                      />
                      <Bar
                        dataKey="hectares"
                        name="Area (Hectares)"
                        fill="#10b981"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={gisInfraData.roadsByCondition}
                      layout="vertical"
                      margin={{ top: 5, right: 24, left: 16, bottom: 5 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={gridStrokeColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fill: axisTickColor, fontSize: 10 }}
                        unit=" km"
                      />
                      <YAxis
                        type="category"
                        dataKey="condition"
                        width={110}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(value: number) => [
                          `${value.toLocaleString()} km`,
                          "Spheroidal Length",
                        ]}
                      />
                      <Bar
                        dataKey="lengthKm"
                        name="Length (km)"
                        fill="#38bdf8"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Tab 4 Right Chart: 124 Critical Facilities & Landmarks by Sector */}
            <div className="flex flex-col rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold text-white">
                    Critical Facilities & Community Lifelines by Sector (124
                    POIs)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Supports PostGIS ST_DWithin(geom::geography) 250m–1000m
                    service catchment buffers on the Map
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePage("map")}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/20"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Open Catchment Map</span>
                </button>
              </div>

              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={gisInfraData.facilitiesBySector}
                    layout="vertical"
                    margin={{ top: 5, right: 24, left: 16, bottom: 5 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={gridStrokeColor}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={145}
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value: number) => [
                        `${value} Facilities`,
                        "Mapped POIs",
                      ]}
                    />
                    <Bar
                      dataKey="count"
                      name="Facility Count"
                      radius={[0, 4, 4, 0]}
                    >
                      {gisInfraData.facilitiesBySector.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. INTERACTIVE 12-BARANGAY MATRIX TABLE (Click any row to cross-filter the active charts above) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">
              Barangay Socio-Economic & Sex-Disaggregated Matrix (12 Barangays)
            </h2>
            <p className="text-xs text-slate-400">
              Click any Barangay row to cross-filter the active charts above, or
              toggle between Headline and Sectoral SDD views.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMatrixViewMode("headline")}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  matrixViewMode === "headline"
                    ? "bg-sky-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Headline + Sex Ratio
              </button>
              <button
                type="button"
                onClick={() => setMatrixViewMode("sdd_sectoral")}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  matrixViewMode === "sdd_sectoral"
                    ? "bg-pink-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                SDD Sectoral (M / F)
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <BarChart3 className="h-4 w-4 text-sky-400" />
              <span className="text-slate-400">Scope:</span>
              <span className="font-bold text-sky-300">
                {selectedBarangayName}
              </span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {matrixViewMode === "headline" ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="pb-2.5">Barangay (PSGC)</th>
                  <th className="pb-2.5 text-right">Households</th>
                  <th className="pb-2.5 text-right">Population</th>
                  <th className="pb-2.5 text-right text-sky-400">Male</th>
                  <th className="pb-2.5 text-right text-pink-400">Female</th>
                  {hasAnyUnspecifiedInMatrix && (
                    <th className="pb-2.5 text-right text-amber-300">Unspec.</th>
                  )}
                  <th className="pb-2.5 text-right">Sex Ratio</th>
                  <th className="pb-2.5 text-right">Poverty Rate</th>
                  <th className="pb-2.5 text-right">Electricity</th>
                  <th className="pb-2.5 text-right">Home Internet</th>
                  <th className="pb-2.5 text-right">4Ps</th>
                  <th className="pb-2.5 text-right">GIS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {rows.map((r) => {
                  const isSelected = selectedBarangayCode === r.barangayGeoCode;
                  const rep = reportRowByCode.get(r.barangayGeoCode);
                  const males = rep?.totalMales ?? r.totalMales;
                  const females = rep?.totalFemales ?? r.totalFemales;
                  const unspec =
                    rep?.totalUnspecifiedSex ?? r.totalUnspecifiedSex;
                  const sr =
                    rep?.sexRatio ??
                    r.sexRatio ??
                    computeSexRatio(males, females);
                  return (
                    <tr
                      key={r.barangayGeoCode}
                      onClick={() =>
                        handleToggleBarangayScope(r.barangayGeoCode)
                      }
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-sky-500/15 hover:bg-sky-500/20"
                          : "hover:bg-slate-800/40"
                      }`}
                    >
                      <td className="py-2.5">
                        <span className="font-semibold text-white">
                          Brgy. {r.barangayName}
                        </span>
                        <span className="ml-2 font-mono text-[10px] text-slate-500">
                          {r.barangayGeoCode}
                        </span>
                        {isSelected && (
                          <span className="ml-2 rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-300">
                            Active Filter
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-200">
                        {r.totalHouseholds.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-300">
                        {r.totalPopulation.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right font-mono text-sky-300">
                        {males.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right font-mono text-pink-300">
                        {females.toLocaleString()}
                      </td>
                      {hasAnyUnspecifiedInMatrix && (
                        <td className="py-2.5 text-right font-mono text-amber-300">
                          {unspec.toLocaleString()}
                        </td>
                      )}
                      <td className="py-2.5 text-right font-mono text-slate-300">
                        {sr !== null ? sr.toFixed(1) : "N/A"}
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold text-rose-400">
                        {r.poor_rate.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-right font-mono text-emerald-400">
                        {r.electricity_rate.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-right font-mono text-sky-400">
                        {r.internet_rate.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-right font-mono text-indigo-300">
                        {r.beneficiary_4ps_rate.toFixed(1)}%
                      </td>
                      <td
                        className="py-2.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setActivePage("map")}
                          className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/20"
                        >
                          <MapPin className="h-3 w-3" />
                          <span>Map</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="pb-2.5">Barangay (PSGC)</th>
                  <th className="pb-2.5 text-right">Population (M / F)</th>
                  <th className="pb-2.5 text-right">Sex Ratio</th>
                  <th className="pb-2.5 text-right">OSY (M / F)</th>
                  <th className="pb-2.5 text-right">Seniors (M / F)</th>
                  <th className="pb-2.5 text-right">PWD (M / F)</th>
                  <th className="pb-2.5 text-right">Solo Parents (M / F)</th>
                  <th className="pb-2.5 text-right">Fisherfolk (M / F)</th>
                  <th className="pb-2.5 text-right">Farmers (M / F)</th>
                  <th className="pb-2.5 text-right">Unemployed (M / F)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {reportRows.map((r) => {
                  const isSelected = selectedBarangayCode === r.barangayGeoCode;
                  const sdd = r.memberSdd;
                  const pop =
                    sdd?.population ??
                    createSddCount(
                      r.totalMales,
                      r.totalFemales,
                      r.totalUnspecifiedSex ?? 0,
                    );
                  const sr =
                    r.sexRatio ?? computeSexRatio(pop.male, pop.female);
                  return (
                    <tr
                      key={r.barangayGeoCode}
                      onClick={() =>
                        handleToggleBarangayScope(r.barangayGeoCode)
                      }
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-sky-500/15 hover:bg-sky-500/20"
                          : "hover:bg-slate-800/40"
                      }`}
                    >
                      <td className="py-2.5">
                        <span className="font-semibold text-white">
                          Brgy. {r.barangayName}
                        </span>
                        <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                          {r.barangayGeoCode}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <SddInlineSplit sdd={pop} compact />
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-300">
                        {sr !== null ? sr.toFixed(1) : "N/A"}
                      </td>
                      <td className="py-2.5 text-right">
                        <SddInlineSplit
                          sdd={sdd?.outOfSchoolYouth ?? createSddCount(0, 0, 0)}
                          compact
                        />
                      </td>
                      <td className="py-2.5 text-right">
                        <SddInlineSplit
                          sdd={sdd?.seniorCitizens ?? createSddCount(0, 0, 0)}
                          compact
                        />
                      </td>
                      <td className="py-2.5 text-right">
                        <SddInlineSplit
                          sdd={sdd?.pwd ?? createSddCount(0, 0, 0)}
                          compact
                        />
                      </td>
                      <td className="py-2.5 text-right">
                        <SddInlineSplit
                          sdd={sdd?.soloParents ?? createSddCount(0, 0, 0)}
                          compact
                        />
                      </td>
                      <td className="py-2.5 text-right">
                        <SddInlineSplit
                          sdd={sdd?.fisherfolk ?? createSddCount(0, 0, 0)}
                          compact
                        />
                      </td>
                      <td className="py-2.5 text-right">
                        <SddInlineSplit
                          sdd={sdd?.farmer ?? createSddCount(0, 0, 0)}
                          compact
                        />
                      </td>
                      <td className="py-2.5 text-right">
                        <SddInlineSplit
                          sdd={sdd?.unemployed ?? createSddCount(0, 0, 0)}
                          compact
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
