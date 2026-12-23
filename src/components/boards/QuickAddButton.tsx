"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The same affordance submits cards, items and subitems without Return. */
export function QuickAddButton({
  label,
  disabled,
  onAdd,
}: {
  label: string;
  disabled: boolean;
  onAdd: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      disabled={disabled}
      // Keep focus in the field for rapid entry with the software keyboard.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onAdd}
      data-testid="add-affordance"
      className="border-border-bright text-primary disabled:text-muted-foreground pointer-coarse:enabled:bg-state-selected size-[18px] rounded-md border-dashed disabled:opacity-100 pointer-coarse:size-11"
    >
      <Plus className="size-3 pointer-coarse:size-4" aria-hidden />
    </Button>
  );
}
