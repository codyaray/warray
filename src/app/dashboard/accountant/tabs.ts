export const ACCT_BASE = "/dashboard/accountant";
export const ACCT_TABS = [
  { id: "overview", label: "Overview" },
  { id: "cash", label: "Cash & deposits" },
  { id: "payables", label: "Payables" },
  { id: "receivables", label: "Receipts & receivables" },
  { id: "capital", label: "Owners' capital" },
] as const;
export type AcctTab = (typeof ACCT_TABS)[number]["id"];
