import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { PendingInvitation } from "@/lib/collaboration/invitations";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const markRead = vi.fn();
const markAllRead = vi.fn();
const acceptMutate = vi.fn();
const declineMutate = vi.fn();
let mockUnread = 0;
let mockNotifications: unknown[] = [];
let mockInvites: PendingInvitation[] = [];

vi.mock("@/lib/collaboration/use-notifications", () => ({
  useNotifications: (_id: string, open: boolean) => ({
    query: { data: { notifications: mockNotifications } },
    unread: mockUnread,
    previews: open
      ? {
          n1: {
            author: "Jess",
            board: "Roadmap",
            item: "Launch",
            snippet: "Check this",
          },
        }
      : undefined,
  }),
}));
vi.mock("@/lib/collaboration/use-notification-mutations", () => ({
  useNotificationMutations: () => ({ markRead, markAllRead }),
}));
vi.mock("@/lib/collaboration/use-invitations", () => ({
  useInvitations: () => ({
    query: { data: mockInvites },
    invites: mockInvites,
    count: mockInvites.length,
  }),
}));
const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/org/active-actions", () => ({ setActiveOrg: vi.fn() }));
vi.mock("@/lib/collaboration/use-invitation-mutations", () => ({
  useInvitationMutations: () => ({
    accept: {
      mutate: acceptMutate,
      isPending: false,
      variables: undefined,
      error: null,
    },
    decline: {
      mutate: declineMutate,
      isPending: false,
      variables: undefined,
      error: null,
    },
  }),
}));

import { NotificationsBell } from "@/components/notifications/NotificationsBell";

const invite: PendingInvitation = {
  id: "inv-1",
  org_id: "org-1",
  org_name: "Acme Inc",
  role: "member",
  created_at: new Date().toISOString(),
};

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  push.mockReset();
  markRead.mockReset();
  mockUnread = 0;
  mockNotifications = [];
  mockInvites = [];
  acceptMutate.mockReset();
  declineMutate.mockReset();
  markAllRead.mockReset();
  toast.mockReset();
  toast.success.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("NotificationsBell", () => {
  const mention = {
    id: "n1",
    kind: "mention",
    board_id: "b1",
    item_id: "i1",
    update_id: "u1",
    created_at: new Date().toISOString(),
  };

  it("offers separate touch targets for opening the bell, a row and marking all read", () => {
    mockUnread = 1;
    mockNotifications = [mention];
    render(<NotificationsBell userId="u1" />);
    const bell = screen.getByLabelText("Notifications");
    expect(bell).toHaveClass("pointer-coarse:size-11");
    fireEvent.click(bell);
    const mark = screen.getByRole("button", { name: "Mark all read" });
    expect(mark).toHaveClass("pointer-coarse:min-h-11");
    expect(
      screen.getByRole("button", { name: /Jess mentioned you/ }),
    ).toHaveClass("pointer-coarse:min-h-11");
    fireEvent.click(mark);
    expect(markAllRead).toHaveBeenCalledTimes(1);
    expect(markRead).not.toHaveBeenCalled();
  });

  it("opens the exact update in place, preserving the current board view and closing the bell", () => {
    window.history.replaceState(
      null,
      "",
      "/boards/b1?view=v1&q=filter&item=old&update=old",
    );
    mockNotifications = [mention];
    render(<NotificationsBell userId="u1" />);
    fireEvent.click(screen.getByLabelText("Notifications"));
    fireEvent.click(screen.getByRole("button", { name: /Jess mentioned you/ }));
    expect(window.location.search).toBe("?view=v1&q=filter&item=i1&update=u1");
    expect(push).not.toHaveBeenCalled();
    expect(markRead).toHaveBeenCalledWith("n1");
    expect(screen.queryByText("Open update")).toBeNull();
  });

  it("waits for the read write before crossing boards and omits the old board's params", async () => {
    window.history.replaceState(null, "", "/boards/other?view=old");
    const read = Promise.withResolvers<void>();
    markRead.mockReturnValue(read.promise);
    mockNotifications = [mention];
    render(<NotificationsBell userId="u1" />);
    fireEvent.click(screen.getByLabelText("Notifications"));
    fireEvent.click(screen.getByRole("button", { name: /Jess mentioned you/ }));
    expect(markRead).toHaveBeenCalledWith("n1");
    expect(push).not.toHaveBeenCalled();
    read.resolve();
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/boards/b1?item=i1&update=u1"),
    );
  });

  it("opens ordinary item notifications without retaining a stale update or rewriting an existing read time", () => {
    window.history.replaceState(null, "", "/boards/b1?item=old&update=old");
    mockNotifications = [
      { ...mention, kind: "assigned", read_at: "yesterday" },
    ];
    render(<NotificationsBell userId="u1" />);
    fireEvent.click(screen.getByLabelText("Notifications"));
    fireEvent.click(screen.getByText(/assigned you/));
    expect(window.location.search).toBe("?item=i1");
    expect(markRead).not.toHaveBeenCalled();
  });

  it("badge counts unread notifications plus pending invites", () => {
    mockUnread = 2;
    mockInvites = [invite];
    render(<NotificationsBell userId="u1" />);
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("renders no badge when there are no unread and no invites", () => {
    render(<NotificationsBell userId="u1" />);
    expect(screen.queryByText(/^\d+$/)).not.toBeInTheDocument();
  });

  it("publishes the badge count to the desktop shell when the bridge is present", () => {
    const setBadge = vi.fn();
    (window as { monolith?: unknown }).monolith = { setBadge };
    mockUnread = 2;
    mockInvites = [invite];

    render(<NotificationsBell userId="u1" />);

    // The same number the bell renders — not `unread` — so the dock and the
    // in-app badge can never disagree.
    expect(setBadge).toHaveBeenCalledWith(3);
    delete (window as { monolith?: unknown }).monolith;
  });

  it("does not throw in a plain browser, where there is no bridge", () => {
    expect((window as { monolith?: unknown }).monolith).toBeUndefined();
    mockUnread = 1;
    expect(() => render(<NotificationsBell userId="u1" />)).not.toThrow();
  });

  it("shows the invitation and accepts it by id", () => {
    mockInvites = [invite];
    render(<NotificationsBell userId="u1" />);
    fireEvent.click(screen.getByLabelText("Notifications"));
    expect(screen.getByText(/Acme Inc/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(acceptMutate).toHaveBeenCalled();
    expect(acceptMutate.mock.calls[0][0]).toBe("inv-1");
  });

  it("announces a pending invitation once, naming the folder, and opens the bell from it", () => {
    mockInvites = [
      {
        ...invite,
        role: "guest",
        inviter_name: "Ann",
        folder_id: "f-1",
        folder_name: "Launch",
        folder_count: 1,
      },
    ];
    const first = render(<NotificationsBell userId="u1" />);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toBe(
      "Ann invited you to the folder Launch in Acme Inc",
    );
    // The toast's action opens the bell on the invitation.
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    act(() => toast.mock.calls[0][1].action.onClick());
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    first.unmount();

    // Next page load in the same browser: already announced, not repeated.
    render(<NotificationsBell userId="u1" />);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it("announces nothing when there is no invitation", () => {
    render(<NotificationsBell userId="u1" />);
    expect(toast).not.toHaveBeenCalled();
  });

  it("announces again for a different user on the same browser", () => {
    mockInvites = [invite];
    render(<NotificationsBell userId="u1" />).unmount();
    render(<NotificationsBell userId="u2" />);
    expect(toast).toHaveBeenCalledTimes(2);
  });

  it("shows the message left by an accept, once", () => {
    window.sessionStorage.setItem(
      "monolith:invite-flash",
      "You now have access to the folder Launch in Acme Inc",
    );
    render(<NotificationsBell userId="u1" />).unmount();
    expect(toast.success).toHaveBeenCalledWith(
      "You now have access to the folder Launch in Acme Inc",
    );
    render(<NotificationsBell userId="u1" />);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });
});

describe("desktop updates", () => {
  const setBadge = vi.fn();
  const latest = { build: "old", windows: "1.2.0", mac: "1.1.12" };
  function desktop(platform?: string, version = "1.1.1", data = latest) {
    vi.stubGlobal("monolith", { isDesktop: true, platform, version, setBadge });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(data)),
    );
  }
  async function openBell(userId = "u1") {
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <NotificationsBell userId={userId} build="old" />
      </QueryClientProvider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    fireEvent.click(screen.getByLabelText("Notifications"));
    return view;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    setBadge.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("adds the newer Windows version to the same bell and dock badge as invites and unread items", async () => {
    desktop("win32");
    mockUnread = 2;
    mockInvites = [invite];
    await openBell();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(setBadge).toHaveBeenLastCalledWith(4);
    expect(
      screen.getByRole("link", { name: /Windows.*1\.2\.0/i }),
    ).toHaveAttribute("href", "/settings/desktop#windows-downloads");
    expect(screen.queryByText(/No notifications/)).toBeNull();
    fireEvent.click(screen.getByText("Mark all read"));
    expect(markAllRead).toHaveBeenCalledOnce();
    expect(setBadge).toHaveBeenLastCalledWith(3);
  });

  it.each(["darwin", undefined])(
    "links %s Mac clients to the Mac installers",
    async (platform) => {
      desktop(platform, "1.1.9");
      await openBell();
      const link = screen.getByRole("link", { name: /Mac.*1\.1\.12/i });
      expect(link).toHaveAttribute("href", "/settings/desktop#mac-downloads");
      link.addEventListener("click", (event) => event.preventDefault());
      fireEvent.click(link);
      expect(setBadge).toHaveBeenLastCalledWith(0);
    },
  );

  it("keeps a read update accessible for this user and badges the next release", async () => {
    desktop("win32");
    const first = await openBell();
    fireEvent.click(screen.getByText("Mark all read"));
    expect(markAllRead).not.toHaveBeenCalled();
    expect(setBadge).toHaveBeenLastCalledWith(0);
    first.unmount();
    const second = await openBell();
    expect(screen.queryByText("Mark all read")).toBeNull();
    expect(screen.getByRole("link", { name: /Windows/i })).toBeVisible();
    expect(screen.queryByText(/No notifications/)).toBeNull();
    second.unmount();
    const other = await openBell("u2");
    expect(setBadge).toHaveBeenLastCalledWith(1);
    other.unmount();
    desktop("win32", "1.1.1", { ...latest, windows: "1.2.1" });
    await openBell();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it.each(["1.2.0", "1.10.0", "unknown", "0.invalid"])(
    "doesn't offer a download to %s on Windows",
    async (version) => {
      desktop("win32", version);
      await openBell();
      expect(screen.queryByRole("link")).toBeNull();
      expect(screen.getByText(/No notifications/)).toBeVisible();
    },
  );

  it("announces successive workspace deployments in browsers without desktop links", async () => {
    const data = { ...latest, build: "new" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(data)),
    );
    await openBell();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByText("Mark all read"));
    expect(markAllRead).not.toHaveBeenCalled();
    expect(screen.queryByText("1")).toBeNull();
    data.build = "newer";
    await act(() => vi.advanceTimersByTimeAsync(300000));
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(toast).toHaveBeenCalledTimes(2);
  });

  it("uses the next deliberate sidebar navigation for an update only when no editor or upload is active", async () => {
    const client = new QueryClient();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ build: "new" })),
    );
    const assign = vi.fn();
    const location = Object.getOwnPropertyDescriptor(window, "location")!;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    try {
      render(
        <QueryClientProvider client={client}>
          <NotificationsBell userId="u1" build="old" />
          <input type="hidden" value="token" />
          <input type="search" />
          <input aria-label="Search items" placeholder="Search…" />
          <input type="file" hidden />
          <aside data-collapsed="false">
            <a href="/goals" onClick={(e) => e.preventDefault()}>
              Goals
            </a>
          </aside>
        </QueryClientProvider>,
      );
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(assign).not.toHaveBeenCalled();
      const link = screen.getByText("Goals");
      const editor = render(<textarea defaultValue="Unsent draft" />);
      fireEvent.click(link);
      expect(assign).not.toHaveBeenCalled();
      editor.unmount();
      const busy = vi.spyOn(client, "isMutating").mockReturnValue(1);
      fireEvent.click(link);
      expect(assign).not.toHaveBeenCalled();
      busy.mockRestore();
      fireEvent.click(link, { ctrlKey: true });
      expect(assign).not.toHaveBeenCalled();
      fireEvent.click(link);
      expect(assign).toHaveBeenCalledWith(window.location.origin + "/goals");
    } finally {
      Object.defineProperty(window, "location", location);
    }
  });

  it("keeps workspace refresh user-initiated and continues checking for desktop releases", async () => {
    const data = { ...latest, windows: "1.1.1", build: "new" };
    desktop("win32", "1.1.1", data);
    await openBell();
    expect(setBadge).toHaveBeenLastCalledWith(1);
    const refresh = screen.getByRole("button", { name: /Refresh.*workspace/i });
    expect(screen.queryByText(/No notifications/)).toBeNull();
    data.windows = "1.2.0";
    await act(() => vi.advanceTimersByTimeAsync(300000));
    expect(toast).toHaveBeenCalledTimes(1);
    expect(setBadge).toHaveBeenLastCalledWith(2);
    fireEvent.click(refresh);
    expect(screen.getByRole("alertdialog")).toHaveTextContent(/save.*uploads/i);
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(setBadge).toHaveBeenLastCalledWith(1);
  });
});
