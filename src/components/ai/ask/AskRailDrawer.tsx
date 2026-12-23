"use client";

import { useEffect, useState, type ReactNode } from "react";
import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

/** Reuse the layout's streamed rail. Opening history never navigates or
 * unmounts the composer, so a draft survives a look at the conversations. */
export function AskRailDrawer({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia("(min-width: 48rem)");
    const close = () => setOpen(false);
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, [open]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="ghost" className="mr-auto md:hidden">
          <PanelLeft aria-hidden /> Conversations
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="w-72 max-w-[85vw] gap-0 p-0 [&>button]:flex [&>button]:items-center [&>button]:justify-center pointer-coarse:[&>button]:top-1.5 pointer-coarse:[&>button]:right-1.5 pointer-coarse:[&>button]:size-11"
        aria-describedby={undefined}
        onClick={(event) => {
          // Also dismiss when selecting the current thread or New chat on
          // /ask itself. Neither changes the pathname.
          if (
            event.target instanceof Element &&
            event.target.closest("a[href], [data-new-chat]")
          )
            setOpen(false);
        }}
      >
        <SheetTitle className="sr-only">Conversations</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}
