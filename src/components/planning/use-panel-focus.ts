import { useRef } from "react";

/**
 * Focus for a side panel that opens from the URL, so it has no trigger of its
 * own: into the panel when it opens (not its first field, which would raise the
 * keyboard on a phone), and back to what opened it when it closes.
 */
export function usePanelFocus() {
  const opener = useRef<Element | null>(null);
  return {
    onOpenAutoFocus(e: Event) {
      e.preventDefault();
      opener.current = document.activeElement;
      (e.currentTarget as HTMLElement).focus();
    },
    onCloseAutoFocus(e: Event) {
      const el = opener.current;
      if (!(el instanceof HTMLElement) || !el.isConnected) return;
      e.preventDefault();
      el.focus();
    },
  };
}
