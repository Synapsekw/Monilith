import { renderToStaticMarkup } from "react-dom/server";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AssemblyLanding } from "./assembly-landing";

vi.mock("./assembly-effects", () => ({ AssemblyEffects: () => null }));

describe("Assembly landing", () => {
  it("renders substantive approved content before client effects load", () => {
    const html = renderToStaticMarkup(<AssemblyLanding />);
    expect(html).toContain("Good work.");
    expect(html).toContain("Every part has a purpose");
    expect(html).toContain("500 pooled AI credits per seat");
    expect(html).toContain("/landing/assembly/board-blue.jpg");
    expect(html).not.toContain("<iframe");
    // Sign-up waits for approval and nothing is billed yet: no trial promise.
    expect(html).not.toMatch(/trial\b(?!-)|card required/i);
    expect(html).not.toContain("LOCAL DESIGN CONCEPT");
  });

  it("renders arrows as decorative vectors instead of emoji-capable text", () => {
    const { container } = render(<AssemblyLanding />);
    expect(container.textContent).not.toMatch(/[↗↓↑]/u);
    const watch = screen.getByRole("link", { name: "Watch it take shape" });
    expect(watch.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    for (const link of screen.getAllByRole("link", {
      name: "Request access",
    })) {
      expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it("keeps signup and login in this deployment", () => {
    render(<AssemblyLanding />);
    for (const link of screen.getAllByRole("link", {
      name: /request access/i,
    })) {
      expect(link).toHaveAttribute("href", "/signup");
    }
    for (const link of screen.getAllByRole("link", { name: /log in/i })) {
      expect(link).toHaveAttribute("href", "/login");
    }
    expect(
      screen.getByRole("link", { name: /product updates/i }),
    ).toHaveAttribute("href", "/updates");
    expect(
      screen.getByRole("link", { name: /Mac, Windows and iPad/ }),
    ).toHaveAttribute("href", "/download");
  });

  it("returns signed-in visitors to the workspace from every entry CTA", () => {
    const { container } = render(<AssemblyLanding signedIn />);
    expect(
      container.querySelectorAll('a[href="/signup"],a[href="/login"]'),
    ).toHaveLength(0);
    for (const link of screen.getAllByRole("link", { name: /enter app/i })) {
      expect(link).toHaveAttribute("href", "/");
    }
  });

  it("keeps navigation local and exposes the motion and screen controls", () => {
    const { container } = render(<AssemblyLanding />);
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    for (const link of within(nav).getAllByRole("link")) {
      const href = link.getAttribute("href")!;
      expect(href).toMatch(/^#/);
      expect(container.querySelector(href)).not.toBeNull();
    }
    expect(
      screen.getByRole("button", { name: "Pause motion" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /explore the screen/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /assemble the monolith/i }),
    ).not.toBeInTheDocument();
  });
});
