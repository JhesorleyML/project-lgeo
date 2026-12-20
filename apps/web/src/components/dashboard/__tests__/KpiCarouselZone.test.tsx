import { describe, it } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createSddCount } from "@cbms/shared";
import {
  KpiCarouselZone,
  type DashboardKpiCardItem,
} from "../KpiCarouselZone.js";
import { SddInlineSplit } from "../SddInlineSplit.js";

const DummyIcon: React.FC<{ className?: string }> = ({ className }) =>
  React.createElement("svg", { className, "data-icon": "dummy" });

const BASE_SIX_CARDS: readonly DashboardKpiCardItem[] = [
  {
    id: "enumerated_households",
    title: "Enumerated Households",
    icon: DummyIcon,
    iconClassName: "text-sky-400",
    value: "7,293",
    valueClassName: "text-white",
    subtitle: "Pop: 26,701 (All San Jose (12 Barangays))",
  },
  {
    id: "total_families",
    title: "Total Families",
    icon: DummyIcon,
    iconClassName: "text-indigo-400",
    value: "8,704 (1.19/HH)",
    valueClassName: "text-indigo-400",
    subtitle: "Multi-Family HH: 1,124 (15.4%) · Sec B",
  },
  {
    id: "poverty_4ps_gap",
    title: "Poverty & 4Ps Gap",
    icon: DummyIcon,
    iconClassName: "text-rose-400",
    value: "28.4%",
    valueClassName: "text-rose-400",
    subtitle: "2,071 Poor HH (412 without 4Ps)",
  },
  {
    id: "out_of_school_youth",
    title: "Out-of-School Youth (OSY)",
    icon: DummyIcon,
    iconClassName: "text-amber-400",
    value: "418 HH (5.7%)",
    valueClassName: "text-amber-400",
    subtitle: "Age 6–24 (Sec D) · Non-Literate: 184 HH (2.5%)",
  },
  {
    id: "primary_livelihood",
    title: "Primary Livelihood",
    icon: DummyIcon,
    iconClassName: "text-sky-400",
    value: "1,120 Fish / 840 Farm",
    valueClassName: "text-white",
    subtitle: "Fisherfolk (15.4% HH) · Farmers (11.5% HH) · Sec E",
  },
  {
    id: "power_digital_access",
    title: "Power & Digital Access",
    icon: DummyIcon,
    iconClassName: "text-emerald-400",
    value: "92.4% / 51.2% Net",
    valueClassName: "text-emerald-400",
    subtitle: "Electricity (Sec O) & Home Internet (Sec K)",
  },
];

describe("KpiCarouselZone Component Rendering & Extensibility", () => {
  it("renders the 6 Executive Dashboard KPI cards (with Total Families right after Enumerated Households) inside a non-wrapping horizontal snap track", () => {
    const html = renderToStaticMarkup(
      React.createElement(KpiCarouselZone, {
        items: BASE_SIX_CARDS,
        themeMode: "dark",
      }),
    );

    assert.match(html, /aria-label="Executive KPI Summary Cards"/);
    assert.match(html, /data-testid="kpi-carousel-zone"/);
    assert.match(html, /kpi-horizontal-scroll/);
    assert.match(html, /flex-nowrap/);
    assert.match(html, /overflow-x-auto/);
    assert.match(html, /snap-x snap-mandatory/);
    assert.match(html, /lg:w-\[calc\(\(100%-3rem\)\/4\)\]/);
    assert.match(html, /lg:min-w-\[264px\]/);

    // Verify all 6 headline cards render as semantic <article> elements in exact order
    const articleMatches = html.match(/<article\b/g) ?? [];
    assert.equal(articleMatches.length, 6);
    assert.ok(
      html.indexOf("Enumerated Households") < html.indexOf("Total Families"),
    );
    assert.ok(
      html.indexOf("Total Families") < html.indexOf("Poverty &amp; 4Ps Gap"),
    );
    assert.match(html, /8,704 \(1\.19\/HH\)/);
    assert.match(html, /Multi-Family HH: 1,124 \(15\.4%\) · Sec B/);
    assert.match(html, /Out-of-School Youth \(OSY\)/);
    assert.match(html, /Primary Livelihood/);
    assert.match(html, /Power &amp; Digital Access/);
  });

  it("scales cleanly to 8+ cards and distinguishes static <article> cards from interactive <button> cards", () => {
    const extendedCards: readonly DashboardKpiCardItem[] = [
      ...BASE_SIX_CARDS,
      {
        id: "senior_citizens",
        title: "Senior Citizens (Age 60+)",
        icon: DummyIcon,
        iconClassName: "text-indigo-400",
        value: "1,420 HH",
        subtitle: "Section A: Senior citizen households",
        onClick: () => undefined,
        actionTitle: "Inspect Senior Citizen households on map",
      },
      {
        id: "pwd_households",
        title: "Persons with Disability (PWD)",
        icon: DummyIcon,
        iconClassName: "text-violet-400",
        value: "385 HH",
        subtitle: "Section B: PWD households",
        onClick: () => undefined,
        actionTitle: "Inspect PWD households on map",
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(KpiCarouselZone, {
        items: extendedCards,
        themeMode: "light",
        ariaLabel: "Municipal KPI Strip",
      }),
    );

    assert.match(html, /aria-label="Municipal KPI Strip"/);
    const articleMatches = html.match(/<article\b/g) ?? [];
    const buttonMatches = html.match(/<button\b/g) ?? [];
    assert.equal(articleMatches.length, 6);
    assert.equal(buttonMatches.length, 2);
    assert.match(html, /Senior Citizens \(Age 60\+\)/);
    assert.match(html, /Inspect Senior Citizen households on map/);
    assert.match(html, /Persons with Disability \(PWD\)/);
    assert.match(html, /Inspect PWD households on map/);
  });

  it("renders SddInlineSplit with Male/Female counts and surfaces Unspecified only when > 0", () => {
    const cleanHtml = renderToStaticMarkup(
      React.createElement(SddInlineSplit, {
        sdd: createSddCount(1375, 1310, 0),
        showPercentages: true,
      }),
    );
    assert.match(cleanHtml, /1,375M/);
    assert.match(cleanHtml, /51\.2%/);
    assert.match(cleanHtml, /1,310F/);
    assert.match(cleanHtml, /48\.8%/);
    assert.equal(cleanHtml.includes("U"), false);

    const unspecHtml = renderToStaticMarkup(
      React.createElement(SddInlineSplit, {
        sdd: createSddCount(100, 95, 5),
        showPercentages: false,
      }),
    );
    assert.match(unspecHtml, /100M/);
    assert.match(unspecHtml, /95F/);
    assert.match(unspecHtml, /5U/);
  });
});
