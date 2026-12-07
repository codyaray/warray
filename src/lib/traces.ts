// "Where does this number come from?" Each trace names the row or card a number lives on (its element id) and the
// pieces it is built from, in order. The guide (src/components/TraceGuide.tsx) lands on the result, then walks the
// pieces, highlighting each one. The values shown come from the page itself, so they always match what is on screen.

export interface TraceStep { id: string; text: string }
export interface Trace { title: string; result: string; steps: TraceStep[] }

export const TRACES: Record<string, Trace> = {
  revenue: { title: "Revenue", result: "line-revenue", steps: [
    { id: "line-rent", text: "Rent income collected" }, { id: "line-other", text: "Plus other income: fees, parking, laundry, utilities" }, { id: "line-revenue", text: "Equals total revenue" }] },
  opex: { title: "Operating expenses", result: "line-opex", steps: [
    { id: "line-grp-repairs_and_maintenance", text: "Repairs and maintenance" }, { id: "line-grp-unit_turns", text: "Unit turns" }, { id: "line-grp-utilities", text: "Utilities" },
    { id: "line-grp-insurance_and_taxes", text: "Insurance and property tax" }, { id: "line-grp-management_and_leasing", text: "Management and leasing" }, { id: "line-opex", text: "Together: total operating expenses" }] },
  opexRatio: { title: "Operating expenses ÷ revenue", result: "line-opex", steps: [
    { id: "line-opex", text: "Operating expenses, and their share of revenue in the last column" }, { id: "line-revenue", text: "Divided by total revenue" }] },
  noi: { title: "Net operating income", result: "line-noi", steps: [
    { id: "line-revenue", text: "Start with total revenue" }, { id: "line-opex", text: "Subtract operating expenses" }, { id: "line-noi", text: "What is left is NOI" }] },
  debt: { title: "Debt service", result: "line-debt", steps: [
    { id: "line-interest", text: "Mortgage interest" }, { id: "line-principal", text: "Plus mortgage principal" }, { id: "line-debt", text: "Together: total debt service" }] },
  cfads: { title: "Cash flow after debt service", result: "line-cfads", steps: [
    { id: "line-noi", text: "Start with NOI" }, { id: "line-debt", text: "Subtract mortgage interest and principal" }, { id: "line-cfads", text: "What is left: cash flow after debt service" }] },
  distributions: { title: "Owner distributions", result: "line-distributions", steps: [{ id: "line-distributions", text: "Cash paid out to owners in the period" }] },
  cfdist: { title: "Cash flow after distributions", result: "line-cfdist", steps: [
    { id: "line-noi", text: "Start with NOI" }, { id: "line-debt", text: "Subtract mortgage interest and principal" }, { id: "line-cfads", text: "That is cash flow after debt service" },
    { id: "line-distributions", text: "Subtract what was paid out to owners" }, { id: "line-cfdist", text: "What is left: cash flow after distributions" }] },
  cashOnCash: { title: "Cash return", result: "return-cash", steps: [{ id: "return-cash", text: "Cash flow after debt service, over equity today and over cash invested" }] },
  totalReturn: { title: "Total return on equity", result: "return-tax", steps: [
    { id: "return-cash", text: "Cash flow after debt service" }, { id: "return-paydown", text: "Plus principal paid off the loans" }, { id: "return-appreciation", text: "Plus assumed appreciation" },
    { id: "return-tax", text: "Plus income tax saved by depreciation" }] },
  cash: { title: "Cash on hand", result: "cash-total", steps: [{ id: "cash-total", text: "Operating cash, the reserve AppFolio requires, and lender escrow across the buildings shown below" }] },
};
