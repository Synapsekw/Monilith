import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Select } from "./select";

/** Not yet moved to <Select>: these files are being rebuilt separately. */
const PENDING = [
  "src/components/goals/",
  "src/components/portfolios/",
  "src/components/planning/",
  "src/components/boards/WorkTrackingDialog.tsx",
];

describe("Select", () => {
  it("is a real select: labelled, keyboard and form friendly", async () => {
    const onChange = vi.fn();
    render(
      <Select aria-label="Role" defaultValue="a" onChange={onChange}>
        <option value="a">Member</option>
        <option value="b">Admin</option>
      </Select>,
    );
    await userEvent.selectOptions(screen.getByLabelText("Role"), "b");
    expect(onChange).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Role")).toHaveValue("b");
  });

  it("is the only select in the app", () => {
    const raw = (
      readdirSync("src", { recursive: true, encoding: "utf8" }) as string[]
    )
      .map((f) => join("src", f).replace(/\\/g, "/"))
      .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
      .filter((f) => f !== "src/components/ui/select.tsx")
      .filter((f) => !PENDING.some((p) => f.startsWith(p)))
      .filter((f) => /<select[\s\n]+[a-z{]/.test(readFileSync(f, "utf8")));
    expect(raw).toEqual([]);
  });
});
