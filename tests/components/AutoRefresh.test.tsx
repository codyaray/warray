// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AutoRefresh from "@/app/data/import/AutoRefresh";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("AutoRefresh", () => {
  afterEach(() => { vi.useRealTimers(); refresh.mockReset(); });

  it("refreshes on an interval and stops when removed", () => {
    vi.useFakeTimers();
    const { unmount } = render(<AutoRefresh seconds={2} />);
    vi.advanceTimersByTime(4000);
    expect(refresh).toHaveBeenCalledTimes(2);
    unmount();
    vi.advanceTimersByTime(4000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
