import { toast } from "sonner";
import { attempt } from "@/lib/actions/attempt";
import type { CellUndo } from "@/lib/focus/row-actions-core";
import { undoMyWorkChange } from "@/lib/my-work/actions";

/** Say that a My Work edit was saved, and offer to put it back. */
export function toastWithUndo(done: string, itemName: string, undo: CellUndo) {
  toast.success(done, {
    action: {
      label: "Undo",
      onClick: () => {
        void attempt(undoMyWorkChange(undo)).then((r) => {
          if (r.ok) toast.success(`Undone: ${itemName}`);
          else toast.error(`"${itemName}" was not changed back. ${r.error}`);
        });
      },
    },
  });
}
