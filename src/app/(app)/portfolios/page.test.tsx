import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PortfoliosIndex from "./page";

const getPortfolioIndex = vi.fn();
const isActiveOrgGuest = vi.fn();
vi.mock("@/lib/org/guest", () => ({
  isActiveOrgGuest: (userId: string) => isActiveOrgGuest(userId),
}));
vi.mock("@/lib/org/active", () => ({ getActiveOrgId: async () => "o1" }));
vi.mock("@/lib/auth/session", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
  getUserOrgs: vi.fn(async () => [{ id: "o1", name: "Acme" }]),
}));
vi.mock("@/lib/goals/queries", () => ({ goalsToday: () => "2026-12-22" }));
vi.mock("@/lib/portfolios/queries", () => ({
  getPortfolioIndex: (today: string) => getPortfolioIndex(today),
}));
vi.mock("@/lib/portfolios/queries-cached", () => ({
  listReadableBoardsCached: async () => [
    { id: "b1", name: "Billing", workspaceId: "w1", orgId: "o1" },
    { id: "b2", name: "Elsewhere", workspaceId: "w2", orgId: "o2" },
  ],
}));
vi.mock("@/lib/portfolios/actions", () => ({
  createPortfolio: vi.fn(),
  updatePortfolio: vi.fn(),
  deletePortfolio: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("PortfoliosIndex", () => {
  beforeEach(() => {
    getPortfolioIndex.mockReset().mockResolvedValue([]);
    isActiveOrgGuest.mockReset().mockResolvedValue(false);
  });

  it("tells a guest the page is not available, with no create control and no read", async () => {
    isActiveOrgGuest.mockResolvedValue(true);
    render(await PortfoliosIndex());

    expect(isActiveOrgGuest).toHaveBeenCalledWith("user-1");
    expect(
      screen.getByText("Portfolios is not available to guests"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New portfolio" })).toBeNull();
    expect(getPortfolioIndex).not.toHaveBeenCalled();
  });

  it("offers only boards of the active organization for a new portfolio", async () => {
    render(await PortfoliosIndex());
    screen.getByRole("button", { name: "New portfolio" }).click();
    expect(await screen.findByLabelText("Billing")).toBeInTheDocument();
    expect(screen.queryByLabelText("Elsewhere")).toBeNull();
  });
});
