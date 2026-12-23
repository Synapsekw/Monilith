import { fail, type ActionResult } from "./result";

/**
 * A Server Action call that always answers. When the browser is offline, or a
 * deploy replaced the action, the call rejects instead of returning a refusal;
 * unhandled, the screen would go on showing an edit that was never saved.
 */
export function attempt<T>(
  call: Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  return call.catch(() => fail("The connection failed. Try again."));
}
