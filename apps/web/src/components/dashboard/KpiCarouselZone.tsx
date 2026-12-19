import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  computeKpiScrollState,
  computeNextKpiScrollLeft,
  type KpiScrollState,
} from "../../utils/dashboardAnalytics";

export interface DashboardKpiCardItem {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClassName: string;
  value: React.ReactNode;
  valueClassName?: string;
  subtitle: React.ReactNode;
  onClick?: () => void;
  actionTitle?: string;
}

export interface KpiCarouselZoneProps {
  items: readonly DashboardKpiCardItem[];
  themeMode: "dark" | "light";
  ariaLabel?: string;
}

const INITIAL_SCROLL_STATE: KpiScrollState = {
  hasOverflow: false,
  canScrollLeft: false,
  canScrollRight: false,
};

const CARD_GAP_PX = 16;

export const KpiCarouselZone: React.FC<KpiCarouselZoneProps> = ({
  items,
  themeMode,
  ariaLabel = "Executive KPI Summary Cards",
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollState, setScrollState] =
    useState<KpiScrollState>(INITIAL_SCROLL_STATE);

  const syncScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const next = computeKpiScrollState(
      el.scrollLeft,
      el.clientWidth,
      el.scrollWidth,
    );

    setScrollState((prev) =>
      prev.hasOverflow === next.hasOverflow &&
      prev.canScrollLeft === next.canScrollLeft &&
      prev.canScrollRight === next.canScrollRight
        ? prev
        : next,
    );
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    syncScrollState();

    const handleScroll = () => syncScrollState();
    el.addEventListener("scroll", handleScroll, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => syncScrollState());
      resizeObserver.observe(el);
    }
    window.addEventListener("resize", handleScroll, { passive: true });

    return () => {
      el.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
      resizeObserver?.disconnect();
    };
  }, [items.length, syncScrollState]);

  const handleStepScroll = useCallback((direction: "left" | "right") => {
    const el = scrollRef.current;
    if (!el) return;

    const firstCard = el.firstElementChild as HTMLElement | null;
    const cardStepPx = firstCard
      ? Math.round(firstCard.getBoundingClientRect().width + CARD_GAP_PX)
      : undefined;

    const targetLeft = computeNextKpiScrollLeft(
      el.scrollLeft,
      el.clientWidth,
      el.scrollWidth,
      direction,
      cardStepPx,
    );

    el.scrollTo({ left: targetLeft, behavior: "smooth" });
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!scrollState.hasOverflow) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        handleStepScroll("right");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleStepScroll("left");
      }
    },
    [handleStepScroll, scrollState.hasOverflow],
  );

  const navButtonClass =
    themeMode === "light"
      ? "border-slate-300 bg-white/95 text-slate-700 shadow-slate-900/10 hover:border-sky-400 hover:bg-sky-50 hover:text-sky-700"
      : "border-slate-700 bg-slate-900/95 text-slate-200 shadow-slate-950/60 hover:border-sky-500/70 hover:bg-slate-800 hover:text-white";

  const leftFadeClass =
    themeMode === "light"
      ? "from-[#f1f5f9] via-[#f1f5f9]/75 to-transparent"
      : "from-slate-950 via-slate-950/75 to-transparent";

  const rightFadeClass =
    themeMode === "light"
      ? "from-[#f1f5f9] via-[#f1f5f9]/75 to-transparent"
      : "from-slate-950 via-slate-950/75 to-transparent";

  return (
    <section
      aria-label={ariaLabel}
      className="relative"
      data-testid="kpi-carousel-zone"
    >
      {/* Left Edge Fade Indicator */}
      {scrollState.canScrollLeft && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 z-10 w-10 rounded-l-2xl bg-gradient-to-r ${leftFadeClass}`}
        />
      )}

      {/* Right Edge Fade Indicator */}
      {scrollState.canScrollRight && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 z-10 w-10 rounded-r-2xl bg-gradient-to-l ${rightFadeClass}`}
        />
      )}

      {/* Edge-Mounted Left Scroll Chevron */}
      {scrollState.hasOverflow && (
        <button
          type="button"
          onClick={() => handleStepScroll("left")}
          disabled={!scrollState.canScrollLeft}
          tabIndex={scrollState.canScrollLeft ? 0 : -1}
          aria-label="Scroll KPI cards left"
          title="Previous KPI cards"
          className={`absolute top-1/2 -left-3.5 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border shadow-md backdrop-blur-sm transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-sky-500/60 ${navButtonClass} ${
            scrollState.canScrollLeft
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          }`}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      {/* Horizontally Scrollable KPI Card Track */}
      <div
        ref={scrollRef}
        tabIndex={scrollState.hasOverflow ? 0 : undefined}
        onKeyDown={handleKeyDown}
        className={`kpi-horizontal-scroll flex flex-nowrap gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50 focus-visible:rounded-2xl ${
          scrollState.hasOverflow ? "pb-2" : "pb-0.5"
        }`}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const baseCardClass =
            "flex shrink-0 snap-start flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-left w-[264px] sm:w-[272px] lg:w-[calc((100%-3rem)/4)] lg:min-w-[264px]";

          const cardBody = (
            <>
              <div className="flex items-start justify-between gap-2 text-xs text-slate-400">
                <span className="leading-snug">{item.title}</span>
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${item.iconClassName}`} />
              </div>
              <div
                className={`mt-2 text-2xl font-bold ${
                  item.valueClassName ?? "text-white"
                }`}
              >
                {item.value}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {item.subtitle}
              </div>
            </>
          );

          if (item.onClick) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                title={item.actionTitle}
                className={`${baseCardClass} transition hover:border-sky-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60`}
              >
                {cardBody}
              </button>
            );
          }

          return (
            <article key={item.id} className={baseCardClass}>
              {cardBody}
            </article>
          );
        })}
      </div>

      {/* Edge-Mounted Right Scroll Chevron */}
      {scrollState.hasOverflow && (
        <button
          type="button"
          onClick={() => handleStepScroll("right")}
          disabled={!scrollState.canScrollRight}
          tabIndex={scrollState.canScrollRight ? 0 : -1}
          aria-label="Scroll KPI cards right"
          title="Next KPI cards"
          className={`absolute top-1/2 -right-3.5 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border shadow-md backdrop-blur-sm transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-sky-500/60 ${navButtonClass} ${
            scrollState.canScrollRight
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          }`}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}
    </section>
  );
};
