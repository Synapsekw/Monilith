import { Suspense } from "react";
import { ArchivedBoardsSection } from "@/components/boards/ArchivedBoardsSection";
import {
  BoardGallery,
  type BoardGalleryEntry,
} from "@/components/boards/BoardGallery";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { PAGE_CLASS } from "@/components/ui/page-shell";
import { getBoardCardStats } from "@/lib/boards/board-cards";
import { listMyBoards, listSharedBoards } from "@/lib/boards/queries";
import { getArchivedBoards } from "@/lib/boards/trash-queries";
import { createClient } from "@/lib/supabase/server";

/**
 * The boards index: every board you own or were given, as a card, and the
 * archived ones below (the sidebar's Trash link lands on `#archived`).
 *
 * It used to redirect to the first board whenever nothing was archived, so the
 * page existed only for people with something in Trash. `/home` still sends a
 * returning user straight to their last board; this is the page you ask for.
 *
 * The three list reads gate the first byte. The numbers on the cards stream in
 * behind Suspense, with the same cards (names and links) as the fallback.
 */
export default async function BoardsIndex() {
  const [mine, shared, archived] = await Promise.all([
    listMyBoards(),
    listSharedBoards(),
    getArchivedBoards(),
  ]);
  const boards: BoardGalleryEntry[] = [
    ...mine.map((b) => ({ id: b.id, name: b.name })),
    ...shared.map((b) => ({
      id: b.id,
      name: b.name,
      sharedBy: b.owner_name ?? "a teammate",
    })),
  ];

  return (
    <div className={PAGE_CLASS}>
      <PageHeader
        title="Boards"
        description="Every board you own or have been given access to."
      />
      {boards.length > 0 ? (
        <Suspense fallback={<BoardGallery boards={boards} />}>
          <GalleryWithStats boards={boards} />
        </Suspense>
      ) : (
        <EmptyState mascot title="Your boards will appear here">
          Create a board from the sidebar, or ask a teammate to share one.
        </EmptyState>
      )}
      <ArchivedBoardsSection boards={archived} />
    </div>
  );
}

async function GalleryWithStats({ boards }: { boards: BoardGalleryEntry[] }) {
  const supabase = await createClient();
  const stats = await getBoardCardStats(
    supabase,
    boards.map((b) => b.id),
  );
  return <BoardGallery boards={boards} stats={stats} />;
}
