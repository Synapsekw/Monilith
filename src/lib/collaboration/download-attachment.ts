"use client";

import { toast } from "sonner";
import { getAttachmentDownloadUrl } from "./actions";

/** The signed response already requests attachment disposition with the
 * original filename. A new window after the async lookup can be blocked. */
export async function downloadAttachment(attachmentId: string) {
  try {
    const result = await getAttachmentDownloadUrl({ attachmentId });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const link = document.createElement("a");
    link.href = result.data.url;
    link.download = "";
    link.referrerPolicy = "no-referrer";
    link.click();
  } catch {
    toast.error(
      "Couldn’t download this file. Check your connection and try again.",
    );
  }
}
