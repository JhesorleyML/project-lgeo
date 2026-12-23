import React from 'react';
import type { PrintChartSpec } from '../../utils/printReportModel';

const COLOR_MALE = '#0284C7';
const COLOR_FEMALE = '#DB2777';
const COLOR_UNSPEC = '#D97706';
const COLOR_INK = '#0F172A';
const COLOR_MUTED = '#475569';
const COLOR_GRID = '#E2E8F0';
const COLOR_AXIS = '#94A3B8';

function niceMax(rawMax: number): number {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 10;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  if (normalized <= 1) return magnitude;
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 2.5) return 2.5 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

function formatShortNumber(val: number): string {
  if (val >= 10000) return `${(val / 1000).toFixed(1)}k`;
  return val.toLocaleString();
}

function truncateLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(3, maxChars - 1))}…`;
}

const ChartLegend: React.FC<{
  items: ReadonlyArray<{ label: string; color: string; dashed?: boolean }>;
}> = ({ items }) => (
  <div
    style={{
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '12px',
      marginTop: '4px',
      fontSize: '7.5pt',
      color: COLOR_MUTED,
    }}
  >
    {items.map((item) => (
      <span
        key={item.label}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
      >
        {item.dashed ? (
          <span
            style={{
              display: 'inline-block',
              width: '14px',
              height: '0px',
              borderTop: `2px dashed ${item.color}`,
            }}
          />
        ) : (
          <span
            style={{
              display: 'inline-block',
              width: '9px',
              height: '9px',
              borderRadius: '2px',
              backgroundColor: item.color,
            }}
          />
        )}
        <span>{item.label}</span>
      </span>
    ))}
  </div>
);

/**
 * Pure SVG Vertical Stacked SDD Bar Chart (A4 Portrait width = 700px viewBox).
 * Renders crisp vector graphics synchronously with zero ResizeObserver dependency.
 */
const BarangayStackedSddSvg: React.FC<{
  spec: Extract<PrintChartSpec, { kind: 'barangay_stacked_sdd' }>;
}> = ({ spec }) => {
  const width = 700;
  const height = 248;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 22;
  const padBottom = 68;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = niceMax(Math.max(...spec.data.map((d) => d.total), 1));
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));
  const count = Math.max(1, spec.data.length);
  const slotW = plotW / count;
  const barW = Math.min(34, Math.max(14, slotW * 0.62));

  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={spec.title}
        style={{ display: 'block', height: 'auto' }}
      >
        {/* Horizontal Gridlines & Y-Axis Ticks */}
        {yTicks.map((tick, idx) => {
          const y = padTop + plotH - (tick / maxVal) * plotH;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={idx === 0 ? COLOR_AXIS : COLOR_GRID}
                strokeWidth={idx === 0 ? 1 : 0.8}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill={COLOR_MUTED}
                fontSize="8.5"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {formatShortNumber(tick)}
              </text>
            </g>
          );
        })}

        {/* Stacked Bars */}
        {spec.data.map((d, idx) => {
          const cx = padLeft + slotW * idx + slotW / 2;
          const x = cx - barW / 2;
          const baseY = padTop + plotH;

          const maleH = (d.male / maxVal) * plotH;
          const femaleH = (d.female / maxVal) * plotH;
          const unspecH = spec.showUnspecified ? (d.unspecified / maxVal) * plotH : 0;

          const maleY = baseY - maleH;
          const femaleY = maleY - femaleH;
          const unspecY = femaleY - unspecH;
          const topY = unspecY;

          return (
            <g key={d.label}>
              {maleH > 0 && (
                <rect
                  x={x}
                  y={maleY}
                  width={barW}
                  height={maleH}
                  fill={COLOR_MALE}
                />
              )}
              {femaleH > 0 && (
                <rect
                  x={x}
                  y={femaleY}
                  width={barW}
                  height={femaleH}
                  fill={COLOR_FEMALE}
                />
              )}
              {unspecH > 0 && (
                <rect
                  x={x}
                  y={unspecY}
                  width={barW}
                  height={unspecH}
                  fill={COLOR_UNSPEC}
                />
              )}

              {/* Direct Total Value Label */}
              <text
                x={cx}
                y={Math.max(11, topY - 4)}
                textAnchor="middle"
                fill={COLOR_INK}
                fontSize="8.5"
                fontWeight="700"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {d.total.toLocaleString()}
              </text>

              {/* Rotated Barangay Label (Fits 12 barangays cleanly in A4 Portrait) */}
              <g transform={`translate(${cx}, ${baseY + 8}) rotate(-32)`}>
                <text
                  x={0}
                  y={0}
                  textAnchor="end"
                  fill={COLOR_INK}
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="Calibri, Segoe UI, Arial, sans-serif"
                >
                  {truncateLabel(d.label, 14)}
                </text>
                {d.subLabel && (
                  <text
                    x={0}
                    y={10}
                    textAnchor="end"
                    fill={COLOR_MUTED}
                    fontSize="7.2"
                    fontFamily="Calibri, Segoe UI, Arial, sans-serif"
                  >
                    {d.subLabel}
                  </text>
                )}
              </g>
            </g>
          );
        })}
      </svg>

      <ChartLegend
        items={[
          { label: `Male (${spec.unitLabel})`, color: COLOR_MALE },
          { label: `Female (${spec.unitLabel})`, color: COLOR_FEMALE },
          ...(spec.showUnspecified
            ? [{ label: `Unspecified (${spec.unitLabel})`, color: COLOR_UNSPEC }]
            : []),
        ]}
      />
    </>
  );
};

/**
 * Pure SVG Vertical Single-Series Bar Chart with Municipal Average reference line & % rate tags.
 */
const BarangaySingleBarSvg: React.FC<{
  spec: Extract<PrintChartSpec, { kind: 'barangay_single_bar' }>;
}> = ({ spec }) => {
  const width = 700;
  const height = 246;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 26;
  const padBottom = 64;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = niceMax(
    Math.max(...spec.data.map((d) => d.value), spec.municipalMean, 1),
  );
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));
  const count = Math.max(1, spec.data.length);
  const slotW = plotW / count;
  const barW = Math.min(34, Math.max(14, slotW * 0.62));
  const meanY = padTop + plotH - (spec.municipalMean / maxVal) * plotH;

  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={spec.title}
        style={{ display: 'block', height: 'auto' }}
      >
        {yTicks.map((tick, idx) => {
          const y = padTop + plotH - (tick / maxVal) * plotH;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={idx === 0 ? COLOR_AXIS : COLOR_GRID}
                strokeWidth={idx === 0 ? 1 : 0.8}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill={COLOR_MUTED}
                fontSize="8.5"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {formatShortNumber(tick)}
              </text>
            </g>
          );
        })}

        {/* Municipal Mean Dashed Line */}
        {spec.municipalMean > 0 && (
          <g>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={meanY}
              y2={meanY}
              stroke="#C00000"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <text
              x={width - padRight - 2}
              y={Math.max(12, meanY - 3)}
              textAnchor="end"
              fill="#C00000"
              fontSize="7.8"
              fontWeight="700"
              fontFamily="Calibri, Segoe UI, Arial, sans-serif"
            >
              Avg: {spec.municipalMean.toLocaleString()}
            </text>
          </g>
        )}

        {spec.data.map((d, idx) => {
          const cx = padLeft + slotW * idx + slotW / 2;
          const x = cx - barW / 2;
          const baseY = padTop + plotH;
          const barH = (d.value / maxVal) * plotH;
          const topY = baseY - barH;

          return (
            <g key={d.label}>
              {barH > 0 && (
                <rect
                  x={x}
                  y={topY}
                  width={barW}
                  height={barH}
                  rx="2"
                  fill={spec.accentHex}
                />
              )}

              <text
                x={cx}
                y={Math.max(11, topY - (d.ratePct !== undefined ? 11 : 4))}
                textAnchor="middle"
                fill={COLOR_INK}
                fontSize="8.3"
                fontWeight="700"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {d.value.toLocaleString()}
              </text>
              {d.ratePct !== undefined && (
                <text
                  x={cx}
                  y={Math.max(20, topY - 2)}
                  textAnchor="middle"
                  fill={COLOR_MUTED}
                  fontSize="7"
                  fontFamily="Calibri, Segoe UI, Arial, sans-serif"
                >
                  ({d.ratePct}%)
                </text>
              )}

              <g transform={`translate(${cx}, ${baseY + 8}) rotate(-32)`}>
                <text
                  x={0}
                  y={0}
                  textAnchor="end"
                  fill={COLOR_INK}
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="Calibri, Segoe UI, Arial, sans-serif"
                >
                  {truncateLabel(d.label, 14)}
                </text>
              </g>
            </g>
          );
        })}
      </svg>

      <ChartLegend
        items={[
          { label: `Matching ${spec.unitLabel} (% of Total HH)`, color: spec.accentHex },
          {
            label: `Barangay Average (${spec.municipalMean.toLocaleString()} HH)`,
            color: '#C00000',
            dashed: true,
          },
        ]}
      />
    </>
  );
};

/**
 * Pure SVG Clustered Column Chart for Reference Population Age-Sex Distribution.
 */
const AgeSexClusteredSvg: React.FC<{
  spec: Extract<PrintChartSpec, { kind: 'age_sex_clustered' }>;
}> = ({ spec }) => {
  const width = 700;
  const height = 216;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 22;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = niceMax(
    Math.max(
      ...spec.data.flatMap((d) =>
        spec.showUnspecified ? [d.male, d.female, d.unspecified] : [d.male, d.female],
      ),
      1,
    ),
  );
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));
  const seriesCount = spec.showUnspecified ? 3 : 2;
  const slotW = plotW / Math.max(1, spec.data.length);
  const groupW = Math.min(84, slotW * 0.65);
  const gap = 4;
  const barW = (groupW - gap * (seriesCount - 1)) / seriesCount;

  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={spec.title}
        style={{ display: 'block', height: 'auto' }}
      >
        {yTicks.map((tick, idx) => {
          const y = padTop + plotH - (tick / maxVal) * plotH;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={idx === 0 ? COLOR_AXIS : COLOR_GRID}
                strokeWidth={idx === 0 ? 1 : 0.8}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill={COLOR_MUTED}
                fontSize="8.5"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {formatShortNumber(tick)}
              </text>
            </g>
          );
        })}

        {spec.data.map((d, idx) => {
          const cx = padLeft + slotW * idx + slotW / 2;
          const startX = cx - groupW / 2;
          const baseY = padTop + plotH;

          const bars = [
            { key: 'm', val: d.male, color: COLOR_MALE },
            { key: 'f', val: d.female, color: COLOR_FEMALE },
            ...(spec.showUnspecified
              ? [{ key: 'u', val: d.unspecified, color: COLOR_UNSPEC }]
              : []),
          ];

          return (
            <g key={d.label}>
              {bars.map((b, bIdx) => {
                const bx = startX + bIdx * (barW + gap);
                const bh = (b.val / maxVal) * plotH;
                const by = baseY - bh;
                return (
                  <g key={b.key}>
                    {bh > 0 && (
                      <rect
                        x={bx}
                        y={by}
                        width={barW}
                        height={bh}
                        rx="2"
                        fill={b.color}
                      />
                    )}
                    <text
                      x={bx + barW / 2}
                      y={Math.max(11, by - 3)}
                      textAnchor="middle"
                      fill={COLOR_INK}
                      fontSize="8"
                      fontWeight="600"
                      fontFamily="Calibri, Segoe UI, Arial, sans-serif"
                    >
                      {b.val.toLocaleString()}
                    </text>
                  </g>
                );
              })}

              <text
                x={cx}
                y={baseY + 15}
                textAnchor="middle"
                fill={COLOR_INK}
                fontSize="9"
                fontWeight="700"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                Age {d.label}
              </text>
              <text
                x={cx}
                y={baseY + 26}
                textAnchor="middle"
                fill={COLOR_MUTED}
                fontSize="7.5"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                Total: {d.total.toLocaleString()}
              </text>
            </g>
          );
        })}
      </svg>

      <ChartLegend
        items={[
          { label: 'Male', color: COLOR_MALE },
          { label: 'Female', color: COLOR_FEMALE },
          ...(spec.showUnspecified
            ? [{ label: 'Unspecified', color: COLOR_UNSPEC }]
            : []),
        ]}
      />
    </>
  );
};

/**
 * Pure SVG Horizontal Clustered SDD Bar Chart for Active Member Criteria.
 */
const CriteriaHorizontalSddSvg: React.FC<{
  spec: Extract<PrintChartSpec, { kind: 'criteria_horizontal_sdd' }>;
}> = ({ spec }) => {
  const width = 700;
  const rowH = spec.showUnspecified ? 44 : 36;
  const padLeft = 175;
  const padRight = 56;
  const padTop = 10;
  const padBottom = 24;
  const height = Math.max(110, padTop + padBottom + spec.data.length * rowH);
  const plotW = width - padLeft - padRight;

  const maxVal = niceMax(
    Math.max(
      ...spec.data.flatMap((d) =>
        spec.showUnspecified ? [d.male, d.female, d.unspecified] : [d.male, d.female],
      ),
      1,
    ),
  );
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));
  const barH = spec.showUnspecified ? 9 : 11;

  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={spec.title}
        style={{ display: 'block', height: 'auto' }}
      >
        {xTicks.map((tick, idx) => {
          const x = padLeft + (tick / maxVal) * plotW;
          return (
            <g key={idx}>
              <line
                x1={x}
                x2={x}
                y1={padTop}
                y2={height - padBottom}
                stroke={idx === 0 ? COLOR_AXIS : COLOR_GRID}
                strokeWidth={idx === 0 ? 1 : 0.8}
              />
              <text
                x={x}
                y={height - 8}
                textAnchor="middle"
                fill={COLOR_MUTED}
                fontSize="8.5"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {formatShortNumber(tick)}
              </text>
            </g>
          );
        })}

        {spec.data.map((d, idx) => {
          const topY = padTop + idx * rowH + 4;
          const bars = [
            { key: 'm', val: d.male, color: COLOR_MALE },
            { key: 'f', val: d.female, color: COLOR_FEMALE },
            ...(spec.showUnspecified
              ? [{ key: 'u', val: d.unspecified, color: COLOR_UNSPEC }]
              : []),
          ];

          return (
            <g key={d.label}>
              <text
                x={padLeft - 8}
                y={topY + (bars.length * (barH + 2)) / 2 + 2}
                textAnchor="end"
                fill={COLOR_INK}
                fontSize="8.8"
                fontWeight="700"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {truncateLabel(d.label, 26)}
              </text>
              {bars.map((b, bIdx) => {
                const by = topY + bIdx * (barH + 2);
                const bw = (b.val / maxVal) * plotW;
                return (
                  <g key={b.key}>
                    {bw > 0 && (
                      <rect
                        x={padLeft}
                        y={by}
                        width={bw}
                        height={barH}
                        rx="2"
                        fill={b.color}
                      />
                    )}
                    <text
                      x={padLeft + bw + 5}
                      y={by + barH - 2}
                      textAnchor="start"
                      fill={COLOR_INK}
                      fontSize="8"
                      fontWeight="600"
                      fontFamily="Calibri, Segoe UI, Arial, sans-serif"
                    >
                      {b.val.toLocaleString()}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>

      <ChartLegend
        items={[
          { label: 'Male Members', color: COLOR_MALE },
          { label: 'Female Members', color: COLOR_FEMALE },
          ...(spec.showUnspecified
            ? [{ label: 'Unspecified', color: COLOR_UNSPEC }]
            : []),
        ]}
      />
    </>
  );
};

/**
 * Pure SVG Horizontal Bar Chart for Active Household-Level Criteria.
 */
const CriteriaHorizontalHhSvg: React.FC<{
  spec: Extract<PrintChartSpec, { kind: 'criteria_horizontal_hh' }>;
}> = ({ spec }) => {
  const width = 700;
  const rowH = 30;
  const padLeft = 185;
  const padRight = 90;
  const padTop = 10;
  const padBottom = 24;
  const height = Math.max(96, padTop + padBottom + spec.data.length * rowH);
  const plotW = width - padLeft - padRight;

  const maxVal = niceMax(Math.max(...spec.data.map((d) => d.count), 1));
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));

  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={spec.title}
        style={{ display: 'block', height: 'auto' }}
      >
        {xTicks.map((tick, idx) => {
          const x = padLeft + (tick / maxVal) * plotW;
          return (
            <g key={idx}>
              <line
                x1={x}
                x2={x}
                y1={padTop}
                y2={height - padBottom}
                stroke={idx === 0 ? COLOR_AXIS : COLOR_GRID}
                strokeWidth={idx === 0 ? 1 : 0.8}
              />
              <text
                x={x}
                y={height - 8}
                textAnchor="middle"
                fill={COLOR_MUTED}
                fontSize="8.5"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {formatShortNumber(tick)}
              </text>
            </g>
          );
        })}

        {spec.data.map((d, idx) => {
          const y = padTop + idx * rowH + 6;
          const bw = (d.count / maxVal) * plotW;
          return (
            <g key={d.label}>
              <text
                x={padLeft - 8}
                y={y + 12}
                textAnchor="end"
                fill={COLOR_INK}
                fontSize="8.8"
                fontWeight="700"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {truncateLabel(d.label, 28)}
              </text>
              {bw > 0 && (
                <rect
                  x={padLeft}
                  y={y}
                  width={bw}
                  height={16}
                  rx="2"
                  fill="#059669"
                />
              )}
              <text
                x={padLeft + bw + 6}
                y={y + 12}
                textAnchor="start"
                fill={COLOR_INK}
                fontSize="8.2"
                fontWeight="700"
                fontFamily="Calibri, Segoe UI, Arial, sans-serif"
              >
                {d.count.toLocaleString()} HH ({d.pctOfTotalHh}%)
              </text>
            </g>
          );
        })}
      </svg>

      <ChartLegend
        items={[
          { label: 'Matching Households (% of Total Reference HH)', color: '#059669' },
        ]}
      />
    </>
  );
};

export const PrintSummaryChartCard: React.FC<{ spec: PrintChartSpec }> = ({
  spec,
}) => {
  return (
    <div
      className="cbms-print-avoid-break"
      style={{
        border: '1px solid #CBD5E1',
        borderRadius: '6px',
        padding: '10px 12px',
        backgroundColor: '#FFFFFF',
      }}
    >
      <div
        style={{
          fontSize: '9.5pt',
          fontWeight: 700,
          color: COLOR_INK,
          lineHeight: 1.25,
        }}
      >
        {spec.title}
      </div>
      <div
        style={{
          fontSize: '7.5pt',
          color: COLOR_MUTED,
          marginTop: '2px',
          marginBottom: '6px',
        }}
      >
        {spec.subtitle}
      </div>

      {spec.kind === 'barangay_stacked_sdd' && (
        <BarangayStackedSddSvg spec={spec} />
      )}
      {spec.kind === 'barangay_single_bar' && (
        <BarangaySingleBarSvg spec={spec} />
      )}
      {spec.kind === 'age_sex_clustered' && (
        <AgeSexClusteredSvg spec={spec} />
      )}
      {spec.kind === 'criteria_horizontal_sdd' && (
        <CriteriaHorizontalSddSvg spec={spec} />
      )}
      {spec.kind === 'criteria_horizontal_hh' && (
        <CriteriaHorizontalHhSvg spec={spec} />
      )}
    </div>
  );
};
