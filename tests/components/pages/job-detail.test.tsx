// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import JobDetail from "@/app/jobs/detail/page";

vi.mock("@/lib/auth/session", () => ({ requirePermission: vi.fn() }));
vi.mock("@/app/jobs/actions", () => ({ nameJob: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), useRouter: () => ({ push: vi.fn() }), usePathname: () => "/jobs/detail", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/metrics/jobs", () => ({
  jobByKey: async () => ({
    job: { job_key: "turn:1", kind: "Unit turn", title: "Turned Unit A", is_named: false, job_type: "turn", bills: 2, total: 200.5, unpaid: 0, days: null, target_days: null, reported_billed: 500.5 },
    lines: [100.25, 100.25].map((paid) => ({ bill_date: "2000-01-01", payee_name: "Example Co", account_name: "Labor", approval_status: "Exempt", paid, unpaid: 0 })),
    unbilled: [{ work_order_id: 7, created_on: "2000-01-02", description: "Example cleaning", vendor_name: "Ada Example", amount: 300 }],
  }),
}));

describe("job detail", () => {
  it("shows cents and the work orders behind the difference", async () => {
    render(await JobDetail({ searchParams: Promise.resolve({ key: "turn:1" }) }));
    expect(screen.getByText("$200.50")).toBeInTheDocument();
    expect(screen.getAllByText("$100.25")).toHaveLength(2);
    expect(screen.getByText("Example cleaning")).toBeInTheDocument();
    expect(screen.getByText(/which matches/)).toBeInTheDocument();
  });
});
