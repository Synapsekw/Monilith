import { it, beforeEach, expect, vi } from "vitest";
import {
  render,
  screen,
  waitFor,
  fireEvent,
  act,
} from "@testing-library/react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import {
  UpdateIndicatorsProvider,
  indicatorsKey,
  ViewedUpdates,
} from "@/lib/collaboration/update-indicators";
import { UpdateIndicator } from "./UpdateIndicator";
import { NameCell } from "./table/NameCell";
import type { Item } from "@/lib/boards/queries";
import type { CellControls } from "./table/shared";
const { rpc, mark } = vi.hoisted(() => ({ rpc: vi.fn(), mark: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/lib/collaboration/update-read-actions", () => ({
  markItemUpdatesRead: mark,
}));
vi.mock("@/lib/collaboration/use-notification-mutations", () => ({
  useMarkItemMentionsRead: vi.fn(),
}));
const board = "11111111-1111-4111-8111-111111111111",
  item = "22222222-2222-4222-8222-222222222222",
  latest = "33333333-3333-4333-8333-333333333333";
const key = indicatorsKey(board, "reader");
const data = { [item]: { latestId: latest, unread: 2, mentioned: true } };
beforeEach(() => {
  mark.mockReset().mockResolvedValue({ ok: true });
  rpc.mockReset().mockResolvedValue({ data, error: null });
  history.replaceState({}, "", "/boards/" + board + "?view=table&update=stale");
});
function setup(viewed?: string, enabled = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (id?: string) => (
    <QueryClientProvider client={qc}>
      <UpdateIndicatorsProvider
        boardId={board}
        userId="reader"
        enabled={enabled}
      >
        <NameCell
          item={{ id: item, name: "Pricing" } as Item}
          controls={{ canEdit: false } as CellControls}
        />
        <UpdateIndicator itemId="empty" name="Empty" />
        {id && <ViewedUpdates itemId={item} updates={[{ id }]} />}
      </UpdateIndicatorsProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(tree(viewed));
  return { qc, show: (id?: string) => rerender(tree(id)) };
}
it("puts a mention marker beside the existing name for viewers and opens the thread without losing the view", async () => {
  setup();
  const open = await screen.findByRole("button", {
    name: /Pricing.*2 unread updates.*mentioned/i,
  });
  expect(open).toHaveTextContent("2");
  expect(screen.queryByRole("button", { name: /Empty/i })).toBeNull();
  fireEvent.click(open);
  expect(location.search).toBe("?view=table&item=" + item);
  expect(mark).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledTimes(1);
});
it("never stamps an unseen newer row, then clears only this reader's count when the latest post is shown", async () => {
  const { qc, show } = setup("older");
  await screen.findByRole("button", { name: /2 unread updates/ });
  expect(mark).not.toHaveBeenCalled();
  show(latest);
  await screen.findByRole("button", { name: /Pricing.*all updates read/i });
  expect(mark).toHaveBeenCalledWith({ itemId: item, updateId: latest });
  expect(qc.getQueryData(key)).toEqual({
    [item]: { latestId: latest, unread: 0, mentioned: false },
  });
});
it("does not erase a newer realtime update when an earlier read returns late", async () => {
  let finish!: () => void;
  mark.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ ok: true });
      }),
  );
  const { qc } = setup(latest);
  await waitFor(() => expect(mark).toHaveBeenCalledTimes(1));
  const next = { [item]: { latestId: "new", unread: 1, mentioned: false } };
  await act(async () => {
    qc.setQueryData(key, next);
    finish();
  });
  expect(qc.getQueryData(key)).toEqual(next);
});
it("shows a capped bubble for ordinary unread comments, preserving it if the read fails", async () => {
  rpc.mockResolvedValue({
    data: { [item]: { latestId: latest, unread: 100, mentioned: false } },
    error: null,
  });
  mark.mockResolvedValue({ ok: false, error: "network" });
  setup(latest);
  await waitFor(() => expect(mark).toHaveBeenCalledTimes(1));
  expect(
    screen.getByRole("button", { name: /Pricing.*99\+ unread/ }),
  ).toHaveTextContent("99+");
  expect(screen.queryByRole("button", { name: /mentioned/i })).toBeNull();
});
it("never fetches or writes in offline replay", () => {
  setup(latest, false);
  expect(rpc).not.toHaveBeenCalled();
  expect(mark).not.toHaveBeenCalled();
});
