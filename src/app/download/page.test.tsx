import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import DownloadPage, { metadata } from "./page";

vi.mock("@/lib/desktop/read-release", () => ({
  getDesktopReleases: () => new Promise(() => {}),
}));

it("shows the iPad web app steps while desktop downloads are pending", () => {
  // Render only the server shell so the async release reader stays suspended.
  const { container } = render(null);
  container.innerHTML = renderToStaticMarkup(<DownloadPage />);
  expect(screen.getByRole("status")).toHaveTextContent(/checking/i);
  expect(metadata.title).toMatch(/iPad/);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/iPad/);

  const ipad = screen.getByRole("region", { name: /iPad/ });
  const steps = within(ipad).getAllByRole("listitem");
  expect(steps).toHaveLength(3);
  expect(steps[0]).toHaveTextContent(/Safari/);
  expect(steps[0]).toHaveTextContent(/monolith\.works\/download/);
  expect(steps[1]).toHaveTextContent(/Share.*Add to Home Screen/);
  expect(steps[2]).toHaveTextContent(/Open as Web App.*Add/);
  expect(within(ipad).queryByRole("button")).toBeNull();
  expect(ipad.querySelector("a[download]")).toBeNull();
});
