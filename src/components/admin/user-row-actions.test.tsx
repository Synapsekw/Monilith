import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserRowActions } from "./user-row-actions";

// vi.mock factories are hoisted above these declarations, so the spies have to
// come from vi.hoisted — a plain `const` is still in its TDZ when the sonner
// factory reads `toast.error` eagerly. Mirrors settings/danger-zone.test.tsx.
const {
  refresh,
  deactivateUserAction,
  reactivateUserAction,
  resetUserPasswordAction,
  setUserPasswordAction,
  deleteUserAction,
  approveUserAction,
  toastError,
  toastSuccess,
} = vi.hoisted(() => ({
  approveUserAction: vi.fn(),
  refresh: vi.fn(),
  deactivateUserAction: vi.fn(),
  reactivateUserAction: vi.fn(),
  resetUserPasswordAction: vi.fn(),
  setUserPasswordAction: vi.fn(),
  deleteUserAction: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({
  toast: { error: toastError, success: toastSuccess },
}));
vi.mock("@/lib/platform/search-action", () => ({
  deactivateUserAction: (id: string) => deactivateUserAction(id),
  reactivateUserAction: (id: string) => reactivateUserAction(id),
  resetUserPasswordAction: (id: string) => resetUserPasswordAction(id),
  setUserPasswordAction,
  deleteUserAction: (id: string) => deleteUserAction(id),
  approveUserAction: (id: string) => approveUserAction(id),
}));

const USER = "22222222-2222-4222-8222-222222222222";

function renderRow(
  banned = false,
  approvalStatus: "pending" | "approved" | "rejected" = "approved",
) {
  return render(
    <UserRowActions
      userId={USER}
      email="ada@example.com"
      banned={banned}
      approvalStatus={approvalStatus}
    />,
  );
}

/** Open the row's "…" menu and pick one item by its visible label. */
async function pick(label: RegExp, banned = false) {
  const user = userEvent.setup();
  renderRow(banned);
  await user.click(screen.getByRole("button", { name: "User actions" }));
  await user.click(await screen.findByRole("menuitem", { name: label }));
}

beforeEach(() => vi.clearAllMocks());

describe("temporary password", () => {
  it.each([false, true])(
    "only sends an explicitly verified address (checked=%s)",
    async (checked) => {
      setUserPasswordAction.mockResolvedValue({ ok: true });
      const admin = userEvent.setup();
      renderRow(false, "pending");
      await admin.click(screen.getByRole("button", { name: "User actions" }));
      await admin.click(
        await screen.findByRole("menuitem", {
          name: /set temporary password/i,
        }),
      );
      const password = await screen.findByLabelText("Temporary password");
      expect(password).toHaveAttribute("type", "password");
      expect(screen.getByRole("dialog")).toHaveTextContent(/approve/i);
      await admin.type(password, "safe temporary");
      const checkbox = screen.getByRole("checkbox");
      expect(checkbox).not.toBeChecked();
      if (checked) await admin.click(checkbox);
      await admin.click(screen.getByRole("button", { name: "Set password" }));
      await waitFor(() =>
        expect(setUserPasswordAction).toHaveBeenCalledWith(
          USER,
          expect.any(FormData),
        ),
      );
      const [, data] = setUserPasswordAction.mock.calls[0];
      expect(data.get("password")).toBe("safe temporary");
      expect(data.get("verifiedEmail")).toBe(
        checked ? "ada@example.com" : null,
      );
      expect(approveUserAction).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );
});

/**
 * The defect this guards: the three menu-only actions (reset email, suspend,
 * reactivate) fire with NO dialog mounted, but their failure was written into
 * the same `error` state that only the two dialogs render. Nothing was on
 * screen to show it, so a refused action — "not a platform admin", a GoTrue
 * rejection — looked exactly like a successful one: the menu closed and the
 * row sat there unchanged. Silent failure. These are transient, row-level
 * outcomes with no field to describe, so they announce as toasts, the same way
 * settings/danger-zone.tsx surfaces a refused `ActionResult`.
 */
describe("UserRowActions menu-only failures", () => {
  it("surfaces a refused password-reset email", async () => {
    resetUserPasswordAction.mockResolvedValue({
      ok: false,
      error: "Only a platform admin can do that.",
    });

    await pick(/send password reset email/i);

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Only a platform admin can do that.",
      ),
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("surfaces a refused suspend", async () => {
    deactivateUserAction.mockResolvedValue({
      ok: false,
      error: "User is already suspended.",
    });

    await pick(/suspend/i);

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("User is already suspended."),
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("surfaces a refused reactivate", async () => {
    reactivateUserAction.mockResolvedValue({
      ok: false,
      error: "Could not reach the auth service.",
    });

    await pick(/reactivate/i, true);

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Could not reach the auth service.",
      ),
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("falls back to a generic message when the action names no reason", async () => {
    deactivateUserAction.mockResolvedValue({ ok: false });

    await pick(/suspend/i);

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Something went wrong."),
    );
  });
});

describe("UserRowActions menu-only successes", () => {
  it("confirms the password-reset email, which changes nothing on screen", async () => {
    resetUserPasswordAction.mockResolvedValue({ ok: true });

    await pick(/send password reset email/i);

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        "Password reset email sent to ada@example.com.",
        undefined,
      ),
    );
    expect(toastError).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("stays quiet on a successful suspend — the row's status cell is the feedback", async () => {
    deactivateUserAction.mockResolvedValue({ ok: true });

    await pick(/suspend/i);

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(toastError).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});

describe("UserRowActions approval", () => {
  async function openMenu(status: "pending" | "approved" | "rejected") {
    const user = userEvent.setup();
    renderRow(false, status);
    await user.click(screen.getByRole("button", { name: "User actions" }));
    await screen.findAllByRole("menuitem");
    return user;
  }

  it.each(["pending", "rejected"] as const)(
    "offers Approve for a %s account and calls the wrapper with the id",
    async (status) => {
      approveUserAction.mockResolvedValue({ ok: true });
      const user = await openMenu(status);
      await user.click(screen.getByRole("menuitem", { name: /^approve$/i }));
      await waitFor(() => expect(approveUserAction).toHaveBeenCalledWith(USER));
      await waitFor(() => expect(refresh).toHaveBeenCalled());
    },
  );

  it("does not offer Approve for an approved account", async () => {
    await openMenu("approved");
    expect(screen.queryByRole("menuitem", { name: /^approve$/i })).toBeNull();
  });

  it("surfaces a refused approval", async () => {
    approveUserAction.mockResolvedValue({
      ok: false,
      error: "Not authorized.",
    });
    const user = await openMenu("pending");
    await user.click(screen.getByRole("menuitem", { name: /^approve$/i }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Not authorized."),
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});
