"use client";

import { useTransition, useState } from "react";
import { Download } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { exportBoard } from "@/lib/boards/spreadsheet-actions";
import type { ImportFormat } from "@/lib/boards/spreadsheet/types";

function triggerDownload(base64: string, mime: string, fileName: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/** Export the board and download the file. Shared by {@link ExportMenu} and
 *  the board header's "…" menu, which carries the action on narrow screens. */
export function useBoardExport(
  boardId: string,
  onError: (message: string) => void,
) {
  const [isPending, startTransition] = useTransition();
  function handleExport(format: ImportFormat) {
    startTransition(async () => {
      const result = await exportBoard({ boardId, format });
      if (result.ok) {
        triggerDownload(
          result.data.base64,
          result.data.mime,
          result.data.fileName,
        );
      } else {
        onError(result.error);
      }
    });
  }
  return { isPending, handleExport };
}

export function ExportMenu({
  boardId,
  iconOnly = false,
}: {
  boardId: string;
  /** Render just the download icon (accessible name stays "Export"). */
  iconOnly?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const { isPending, handleExport: runExport } = useBoardExport(
    boardId,
    setError,
  );

  function handleExport(format: ImportFormat) {
    setError(null);
    runExport(format);
  }

  return (
    <div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size={iconOnly ? "icon" : "sm"}
            aria-label="Export"
            disabled={isPending}
          >
            <Download className="size-3.5" />
            {iconOnly ? null : "Export"}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => handleExport("xlsx")}>
            Excel (.xlsx)
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => handleExport("csv")}>
            CSV (.csv)
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error ? (
        <p role="alert" className="text-destructive mt-1 text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}
