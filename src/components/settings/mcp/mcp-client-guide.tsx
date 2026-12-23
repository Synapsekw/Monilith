"use client";

import type { ReactNode } from "react";
import { Tabs } from "radix-ui";
import { cn } from "@/lib/utils";

const CLIENTS = [
  { id: "desktop", label: "Claude Desktop" },
  { id: "web", label: "claude.ai" },
  { id: "code", label: "Claude Code" },
  { id: "other", label: "Other client" },
] as const;

function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="text-muted-foreground list-decimal space-y-2 pl-5 text-sm">
      {children}
    </ol>
  );
}

function Command({ children }: { children: ReactNode }) {
  return (
    <code className="border-border bg-surface-muted text-foreground mt-1.5 block rounded-sm border px-3 py-2 font-mono text-xs [overflow-wrap:anywhere] select-all">
      {children}
    </code>
  );
}

/**
 * Per-client setup steps. Switching clients is an in-page toggle over content
 * the page already has, so it uses the History API only — never a <Link> or
 * router navigation, which would re-run every query on the page
 * (AGENTS.md §5). Mirrors the tab idiom in OrgAdminConsole.
 */
export function McpClientGuide({ serverUrl }: { serverUrl: string }) {
  function select(next: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("client", next);
    window.history.pushState(null, "", `${url.pathname}${url.search}`);
  }

  return (
    <Tabs.Root
      defaultValue="desktop"
      onValueChange={select}
      className="@container space-y-4 py-4 [overflow-wrap:anywhere]"
    >
      <Tabs.List
        aria-label="MCP client"
        className="border-border grid grid-cols-2 gap-1 border-b @lg:flex"
      >
        {CLIENTS.map((c) => (
          <Tabs.Trigger
            key={c.id}
            value={c.id}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors pointer-coarse:min-h-11",
              "focus-visible:ring-ring/50 rounded-t-sm focus-visible:ring-2 focus-visible:outline-none",
              "text-muted-foreground hover:text-foreground hover:border-border-hover data-[state=active]:border-primary data-[state=active]:text-foreground border-transparent",
            )}
          >
            {c.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>

      <Tabs.Content value="desktop">
        <Steps>
          <li>Open Claude Desktop and go to Settings → Connectors.</li>
          <li>
            Choose <b>Add custom connector</b>.
          </li>
          <li>
            Name it <b>Monolith</b> and paste the server URL from above.
          </li>
          <li>
            Click <b>Connect</b>. A Monolith sign-in page opens in your browser
            — approve the request there.
          </li>
          <li>
            Back in Claude, ask &ldquo;list my Monolith boards&rdquo; to confirm
            it works.
          </li>
        </Steps>
      </Tabs.Content>

      <Tabs.Content value="web">
        <Steps>
          <li>Open claude.ai and go to Settings → Connectors.</li>
          <li>
            Choose <b>Add custom connector</b> and paste the server URL from
            above.
          </li>
          <li>Approve the Monolith sign-in prompt that opens.</li>
          <li>
            Start a new chat and ask &ldquo;list my Monolith boards&rdquo; to
            confirm it works.
          </li>
        </Steps>
      </Tabs.Content>

      <Tabs.Content value="code">
        <Steps>
          <li>
            Run this in your terminal:
            <Command>
              claude mcp add --transport http monolith {serverUrl}
            </Command>
            {/* The alias is client-local — it names the connector inside the
                MCP client, so it carries no server-side contract. */}
          </li>
          <li>
            Run <code className="font-mono text-xs">/mcp</code> inside Claude
            Code and authenticate when prompted.
          </li>
          <li>
            Ask &ldquo;list my Monolith boards&rdquo; to confirm the connection.
          </li>
        </Steps>
      </Tabs.Content>

      <Tabs.Content value="other">
        <Steps>
          <li>
            Monolith speaks the Model Context Protocol over streamable HTTP,
            with OAuth 2.1 (dynamic client registration + PKCE) for
            authentication.
          </li>
          <li>
            Point your client at the server URL from above. It discovers the
            authorization server automatically via the standard
            <code className="mx-1 font-mono text-xs">
              /.well-known/oauth-protected-resource
            </code>
            metadata — no manual client ID or secret to configure.
          </li>
          <li>Complete the sign-in in the browser window your client opens.</li>
        </Steps>
      </Tabs.Content>
    </Tabs.Root>
  );
}
