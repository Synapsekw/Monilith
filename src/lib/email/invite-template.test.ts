import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { INVITE_CONFIRM_PATH } from "@/lib/auth/invite-paths";

describe.each(["invite", "recovery"])("%s email template", (type) => {
  const html = readFileSync(
    resolve(process.cwd(), `supabase/templates/${type}.html`),
    "utf8",
  );
  // `&amp;` in an attribute or text node is a literal `&` once the mail client
  // parses it.
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) =>
    m[1].replaceAll("&amp;", "&"),
  );

  it("links to the app's server-side confirm route with the token hash", () => {
    expect(hrefs).toHaveLength(2);
    for (const href of hrefs) {
      expect(href).toBe(
        `{{ .SiteURL }}${INVITE_CONFIRM_PATH}?token_hash={{ .TokenHash }}&type=${type}`,
      );
    }
  });

  it("no longer uses the default confirmation URL (fragment session, lost on the server)", () => {
    expect(html).not.toContain("{{ .ConfirmationURL }}");
  });

  it("shows the same link as text for people who paste it", () => {
    expect(html.replaceAll("&amp;", "&")).toContain(
      `>{{ .SiteURL }}${INVITE_CONFIRM_PATH}?token_hash={{ .TokenHash }}&type=${type}</a`,
    );
  });

  it("builds the logo URL from the site URL variable and keeps the brand", () => {
    expect(html).toContain("{{ .SiteURL }}/email/monolith-logo@2x.png");
    expect(html).toMatch(/MONOLITH/);
    expect(html).not.toMatch(/Pulse/);
  });
});

it("describes password setup and approval before workspace access in the invitation", () => {
  const html = readFileSync(
    resolve(process.cwd(), "supabase/templates/invite.html"),
    "utf8",
  );
  const copy = html.replace(/\s+/g, " ");
  expect(copy).toMatch(/set your password/i);
  expect(copy).toMatch(/approv/i);
  expect(html).toContain('name="viewport"');
});
