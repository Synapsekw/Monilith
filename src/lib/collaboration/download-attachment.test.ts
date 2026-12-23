import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { getAttachmentDownloadUrl } from "./actions";
import { downloadAttachment } from "./download-attachment";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./actions", () => ({ getAttachmentDownloadUrl: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("downloadAttachment", () => {
  it("uses a signed download without opening a popup after the lookup", async () => {
    const url = "https://files.example.invalid/document?download=report.pdf";
    vi.mocked(getAttachmentDownloadUrl).mockResolvedValue({
      ok: true,
      data: { url },
    });
    const popup = vi.spyOn(window, "open").mockReturnValue(null);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    await downloadAttachment("report");
    expect(getAttachmentDownloadUrl).toHaveBeenCalledWith({
      attachmentId: "report",
    });
    expect(click).toHaveBeenCalledTimes(1);
    const link = click.mock.instances[0];
    expect(link).toHaveAttribute("href", url);
    expect(link).toHaveAttribute("download");
    // jsdom does not reflect referrerPolicy into the HTML attribute.
    expect(link).toHaveProperty("referrerPolicy", "no-referrer");
    expect(popup).not.toHaveBeenCalled();
  });

  it("keeps the user in the app and shows errors on failed lookups", async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    vi.mocked(getAttachmentDownloadUrl)
      .mockResolvedValueOnce({ ok: false, error: "Attachment not found." })
      .mockRejectedValueOnce(new Error("Offline"));
    await downloadAttachment("missing");
    expect(toast.error).toHaveBeenCalledWith("Attachment not found.");
    await downloadAttachment("offline");
    expect(toast.error).toHaveBeenLastCalledWith(
      expect.stringContaining("connection"),
    );
    expect(click).not.toHaveBeenCalled();
  });
});
