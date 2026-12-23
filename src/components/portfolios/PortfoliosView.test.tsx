import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { portfolioRow as row } from "@/lib/portfolios/fixtures";
import type { PortfolioListEntry } from "@/lib/portfolios/view";
import { PortfoliosView } from "./PortfoliosView";

const actions = vi.hoisted(() => ({
  createPortfolio: vi.fn(),
  updatePortfolio: vi.fn(),
  deletePortfolio: vi.fn(),
}));
const push = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/portfolios/actions", () => actions);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", async () => ({
  useRouter: () => ({ push }),
  useSearchParams: (await import("@/test/url-search-params"))
    .useUrlSearchParams,
}));

const entry = (
  id: string,
  name: string,
  rows: PortfolioListEntry["rows"] = [],
  over: Partial<PortfolioListEntry> = {},
): PortfolioListEntry => ({
  id,
  orgId: "o1",
  name,
  description: null,
  canEdit: true,
  rows,
  ...over,
});
const three = [
  entry("p1", "Apps", [
    row({ id: "1", name: "Mobile", timelineEnd: "2027-02-01" }),
  ]),
  entry("p2", "Launch", [
    row({
      id: "2",
      name: "Billing",
      overdueItems: 2,
      autoHealth: "off_track",
      timelineEnd: "2026-12-10",
    }),
  ]),
  entry("p3", "Empty"),
];
const boards = [
  { id: "b1", name: "Alpha" },
  { id: "b2", name: "Beta" },
];

const show = (
  portfolios: PortfolioListEntry[],
  orgNames: Record<string, string> = { o1: "Acme" },
) =>
  render(
    <PortfoliosView
      portfolios={portfolios}
      boards={boards}
      today="2026-12-22"
      activeOrgId="o1"
      orgNames={orgNames}
    />,
  );
const cards = () =>
  screen
    .queryAllByTestId("portfolio-card")
    .map((c) => within(c).getByRole("link").textContent);

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/portfolios");
});

describe("PortfoliosView", () => {
  it("explains portfolios and offers one create button when there are none", () => {
    const { container } = show([]);
    expect(container.querySelector("svg[data-mood]")).not.toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("leaves out totals and search for one or two portfolios", () => {
    window.history.replaceState(null, "", "/portfolios?q=nothing");
    show(three.slice(0, 2));
    expect(screen.queryAllByTestId("kpi-card")).toHaveLength(0);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(cards()).toHaveLength(2);
  });

  it("puts the portfolio that needs help first and names its board", () => {
    show(three);
    expect(cards()).toEqual(["Launch", "Apps", "Empty"]);
    const [launch, apps, empty] = screen.getAllByTestId("portfolio-card");
    expect(launch).toHaveTextContent("Billing ended 12 days ago");
    expect(apps).toHaveTextContent("Ends Feb 1");
    expect(empty).toHaveTextContent("No boards yet. Open it to add some.");
    expect(screen.getAllByTestId("kpi-card")).toHaveLength(4);
  });

  it("finds a portfolio by a board inside it, and clears", async () => {
    show(three);
    await userEvent.type(screen.getByRole("searchbox"), "mobi");
    expect(cards()).toEqual(["Apps"]);
    await userEvent.type(screen.getByRole("searchbox"), "xx");
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(cards()).toHaveLength(3);
  });

  it("keeps the chosen order in the URL", async () => {
    show(three);
    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "name");
    expect(cards()).toEqual(["Apps", "Empty", "Launch"]);
    expect(window.location.search).toBe("?sort=name");
  });

  it("names the organization only when there are several", () => {
    const { unmount } = show(three);
    expect(screen.queryByText("Acme")).toBeNull();
    unmount();
    show([...three.slice(0, 2), entry("p4", "Other", [], { orgId: "o2" })], {
      o1: "Acme",
      o2: "Globex",
    });
    expect(screen.getByText("Globex")).toBeInTheDocument();
  });

  it("offers options only on portfolios the person may edit", () => {
    show([three[0]!, entry("p5", "Theirs", [], { canEdit: false })]);
    expect(
      screen.getByRole("button", { name: "Options for Apps" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Options for Theirs" }),
    ).toBeNull();
  });

  it("asks before deleting, says the boards stay, and shows a refusal", async () => {
    actions.deletePortfolio.mockResolvedValue({
      ok: false,
      error: "Not yours.",
    });
    show(three);
    await userEvent.click(
      screen.getByRole("button", { name: "Options for Launch" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete portfolio" }),
    );
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Its 1 board and their items stay");
    expect(actions.deletePortfolio).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete portfolio" }),
    );
    expect(actions.deletePortfolio).toHaveBeenCalledWith({ portfolioId: "p2" });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Not yours.",
    );
  });

  it("renames in place", async () => {
    actions.updatePortfolio.mockResolvedValue({ ok: true, data: null });
    show(three);
    await userEvent.click(
      screen.getByRole("button", { name: "Options for Apps" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Edit name and description" }),
    );
    const name = screen.getByLabelText("Name");
    expect(name).toHaveValue("Apps");
    await userEvent.type(name, " 2");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(actions.updatePortfolio).toHaveBeenCalledWith({
      portfolioId: "p1",
      name: "Apps 2",
      description: "",
    });
  });
});

describe("new portfolio", () => {
  async function fill() {
    await userEvent.click(
      screen.getByRole("button", { name: "New portfolio" }),
    );
    await userEvent.type(screen.getByLabelText("Name"), "Q1");
    await userEvent.click(screen.getByLabelText("Beta"));
  }
  const submit = () =>
    userEvent.click(screen.getByRole("button", { name: "Create portfolio" }));

  it("asks for a name before it calls the server", async () => {
    show([]);
    await userEvent.click(
      screen.getByRole("button", { name: "New portfolio" }),
    );
    await submit();
    expect(screen.getByText("Give the portfolio a name.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveFocus();
    expect(actions.createPortfolio).not.toHaveBeenCalled();
  });

  it("creates with the chosen boards, opens it, and names what was not added", async () => {
    actions.createPortfolio.mockResolvedValue({
      ok: true,
      data: {
        portfolio: { id: "new", name: "Q1" },
        notAdded: [{ boardId: "b2", error: "x" }],
        descriptionLost: false,
      },
    });
    show([]);
    await fill();
    await submit();
    expect(actions.createPortfolio).toHaveBeenCalledWith({
      name: "Q1",
      description: "",
      boardIds: ["b2"],
    });
    expect(push).toHaveBeenCalledWith("/portfolios/new");
    expect(toast.error).toHaveBeenCalledWith('Created "Q1". Not added: Beta.');
  });

  it("stays open and keeps the input when the server refuses", async () => {
    actions.createPortfolio.mockResolvedValue({ ok: false, error: "No room." });
    show([]);
    await fill();
    await submit();
    await act(async () => {});
    expect(screen.getByText("No room.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Q1");
    expect(push).not.toHaveBeenCalled();
  });
});
