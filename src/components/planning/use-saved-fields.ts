import { useEffect, useRef } from "react";

type Input = HTMLInputElement | HTMLTextAreaElement;

/**
 * For panels whose fields save when they are left. A panel can also go away
 * under a field, with Back for one, and removing a focused field does not blur
 * it: whatever is still being edited is then saved as the panel unmounts.
 *
 * `commit` gets `unreadable` when a number input holds text that is not a
 * number. Its value then reads as empty, and must not be saved as such.
 */
export function useSavedFields<F extends string>(
  commit: (field: F, unreadable: boolean) => void,
) {
  const latest = useRef(commit);
  const editing = useRef<{ field: F; unreadable: boolean } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const left = editing.current;
      editing.current = null;
      if (left) latest.current(left.field, left.unreadable);
    };
  }, []);
  return {
    /** False once the panel is gone, and an error needs another place. */
    mounted,
    /** Call from onChange. */
    edited(field: F, el: Input) {
      editing.current = { field, unreadable: el.validity.badInput };
    },
    /** Call from onBlur. */
    left(field: F, el: Input) {
      editing.current = null;
      commit(field, el.validity.badInput);
    },
  };
}
