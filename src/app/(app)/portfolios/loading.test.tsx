import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import PortfoliosLoading from "./loading";

describe("PortfoliosLoading", () => {
  it("exposes the busy a11y contract", () => {
    render(<PortfoliosLoading />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status.getAttribute("aria-label")).toMatch(/^Loading/);
  });

  it("holds the place of the cards", () => {
    render(<PortfoliosLoading />);
    expect(screen.getAllByTestId("portfolio-card-skeleton")).toHaveLength(4);
  });
});
