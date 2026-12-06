// Industry benchmarks, each with its source. Gathered 2026-12-04 from public pages; confidence is
// ours: high = published figure from the named source, medium = published but different definition,
// stale or secondhand, low = vendor blog. Where no credible source was found there is no entry:
// compare against your own history instead. Re-verify before relying on one for a decision.

export type Confidence = "high" | "medium" | "low";

export interface Benchmark {
  /** What the number is, shown under a tile. */
  text: string;
  /** For a chart reference line (same unit as the chart), when a single value makes sense. */
  line?: number;
  confidence: Confidence;
  source: string;
  url: string;
  note?: string;
}

export const BENCH = {
  physicalOccupancy: {
    text: "Chicago metro 94.9–96.3% (2026)",
    line: 95,
    confidence: "medium",
    source: "CoStar via Cushman & Wakefield; RealPage; Yardi Matrix (2026)",
    url: "https://www.cushmanwakefield.com/en/united-states/insights/us-marketbeats/chicago-marketbeats/multifamily",
    note: "Sources define occupancy differently; small B/C buildings often run lower than institutional stock.",
  },
  turnover: {
    text: "US 41–51% annual",
    confidence: "medium",
    source: "NAA 2019 survey (51%); AvalonBay 2025 (41%, REIT low)",
    url: "https://naahq.org/news/2019-naa-survey-operating-income-expenses-rental-apartment-communities",
    note: "NAA figure is dated; REIT figures run lower than small B/C stock.",
  },
  renewalRate: {
    text: "US 56% renewed (H1 2026)",
    line: 56,
    confidence: "medium",
    source: "RealPage, via LeaseLock",
    url: "https://leaselock.com/greg-willett-signposts-multifamily-resident-retention-renewal-pricing-power/",
  },
  daysVacant: {
    text: "US avg 34 days vacant (2024)",
    line: 34,
    confidence: "low",
    source: "RealPage, via Multi-Housing News",
    url: "https://www.multihousingnews.com/6-ways-to-lower-resident-turnover-time-costs/",
    note: "Second-hand; make-ready definitions vary.",
  },
  renewalIncrease: {
    text: "US renewals +3.5%, new leases +1.9% (2026 YTD)",
    confidence: "medium",
    source: "RealPage, via LeaseLock",
    url: "https://leaselock.com/?p=46234",
  },
  workOrderDays: {
    text: "Avg 4–7 days to complete",
    confidence: "low",
    source: "AppWork; Property Meld (Jan 2026)",
    url: "https://propertymeld.com/wp-content/uploads/2026/03/PM26-Industry-Benchmarking-Report-January-FNL.pdf",
    note: "Vendor data; definitions differ.",
  },
  opexPerUnit: {
    text: "US same-store $8,213/unit/yr (2025)",
    line: 8213,
    confidence: "high",
    source: "NAA, Where the Dollar of Rent Went 2025",
    url: "https://naahq.org/news/where-dollar-rent-went-2025",
    note: "Includes taxes and payroll; sample skews to larger communities.",
  },
  opexRatio: {
    text: "US ~44% of rent (derived)",
    line: 44,
    confidence: "medium",
    source: "Derived from NAA 2025 ($8,213 / $1,545 × 12)",
    url: "https://naahq.org/news/where-dollar-rent-went-2025",
    note: "Our calculation, not an NAA-published ratio.",
  },
  noiMargin: {
    text: "US ~56% (derived)",
    line: 56,
    confidence: "low",
    source: "Derived from NAA 2025 (100% minus ~44% opex)",
    url: "https://naahq.org/news/where-dollar-rent-went-2025",
  },
  dscr: {
    text: "Lender minimum 1.25x (agency small loan)",
    line: 1.25,
    confidence: "high",
    source: "Fannie Mae Small Mortgage Loan program; Freddie Mac 1.20–1.40x by tier",
    url: "https://multifamily.fanniemae.com/financing-options/small-loans/small-mortgage-loan-program",
    note: "Interest-only loans typically need 0.10–0.15x more.",
  },
  capRate: {
    text: "Chicago cap rate 6.0–6.8% (2026)",
    confidence: "medium",
    source: "Northmarq (6.0%); Matthews/CoStar (6.81%)",
    url: "https://www.northmarq.com/insights/insights/chicago-multifamily-rents-rise-fueling-sales-activity-q2-2026",
    note: "Sources differ by ~80 bps; no clean small B/C figure.",
  },
  leadToLease: {
    text: "Avg 8.7% lead-to-lease (top 16.5%)",
    line: 8.7,
    confidence: "low",
    source: "Vendor blogs (DoorLoop, Lethub)",
    url: "https://www.doorloop.com/blog/lead-to-lease-conversion-rate",
    note: "'Lead' is defined differently everywhere; trend your own funnel.",
  },
} as const satisfies Record<string, Benchmark>;

export type BenchKey = keyof typeof BENCH;

/** Metrics for which no credible public benchmark was found. Shown as such, never filled in. */
export const NO_BENCHMARK = "No credible public benchmark found; compare to your own history.";
