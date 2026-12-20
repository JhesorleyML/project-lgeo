import React from "react";
import {
  computeSexSharePct,
  type SexDisaggregatedCount,
} from "@cbms/shared";

export interface SddInlineSplitProps {
  sdd: SexDisaggregatedCount;
  showPercentages?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable RA 9710 SDD inline split badge displaying Male (sky), Female (pink),
 * and conditionally Unspecified (slate) only when unspecified > 0 so totals always reconcile.
 */
export const SddInlineSplit: React.FC<SddInlineSplitProps> = ({
  sdd,
  showPercentages = false,
  compact = false,
  className = "",
}) => {
  const mPct = computeSexSharePct(sdd.male, sdd.total);
  const fPct = computeSexSharePct(sdd.female, sdd.total);
  const uPct = computeSexSharePct(sdd.unspecified, sdd.total);

  return (
    <span
      className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono ${
        compact ? "text-[10px]" : "text-[11px]"
      } ${className}`}
    >
      <span className="font-semibold text-sky-400">
        {sdd.male.toLocaleString()}M
        {showPercentages && sdd.total > 0 ? ` (${mPct}%)` : ""}
      </span>
      <span className="text-slate-600">/</span>
      <span className="font-semibold text-pink-400">
        {sdd.female.toLocaleString()}F
        {showPercentages && sdd.total > 0 ? ` (${fPct}%)` : ""}
      </span>
      {sdd.unspecified > 0 && (
        <>
          <span className="text-slate-600">/</span>
          <span
            className="font-semibold text-amber-300"
            title="Records with missing or unmapped a03_sex"
          >
            {sdd.unspecified.toLocaleString()}U
            {showPercentages && sdd.total > 0 ? ` (${uPct}%)` : ""}
          </span>
        </>
      )}
    </span>
  );
};
