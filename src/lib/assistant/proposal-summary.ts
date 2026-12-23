/**
 * The sentence a human approves.
 *
 * WHY THIS IS SERVER-DERIVED, and why it must stay that way: a proposal is a
 * blob of MODEL-CHOSEN input that sits in Postgres for up to seven days and is
 * then executed against real data with the approver's own privileges. If the
 * model also wrote the description, the sentence the owner reads need not
 * describe what actually runs — "Add a note to my scratch board" over an input
 * that renames someone else's item. `user_agent_proposals.summary` says so on
 * the column itself; this function is that promise's implementation.
 *
 * So: every branch reads ONLY the tool's own validated input, and renders the
 * values that will really be sent. Nothing here is ever model prose; the
 * item/file/rule NAMES are model-chosen, but they are the very arguments the
 * call carries, so showing them is showing the call.
 *
 * PURE and dependency-free — no `server-only`, no client, no DB. It cannot
 * name a board or a group, because it is handed ids and has nothing to resolve
 * them against; a read to prettify a sentence would put a query in the middle
 * of a run's refusal path. It therefore says "a board group" rather than
 * naming the board.
 *
 * NEVER THROWS. It runs inside the run loop's proposal-persist path, where a
 * throw would take down the insert for every proposal in the run — the exact
 * failure that leaves the owner with nothing to approve after the model already
 * told them it had queued the work. Anything it cannot read falls through to
 * `Run <tool>.`
 */

/** `user_agent_proposals.summary` is `check (length(summary) between 1 and 500)`.
 *  A summary that overflows would fail the INSERT for the whole batch. */
export const PROPOSAL_SUMMARY_MAX_LENGTH = 500;

/**
 * Invisible FORMAT characters (Unicode general category Cf).
 *
 * These carry no glyph of their own — they exist only to change how the
 * characters around them are displayed — so `\s` does not match them and the
 * collapse below cannot see them. Two families reach this module:
 *
 *   - zero-width and soft marks (U+200B ZWSP, U+200C/200D ZWNJ/ZWJ, U+FEFF,
 *     U+00AD SOFT HYPHEN, U+2060 WORD JOINER, and the U+E0001/U+E0020-E007F
 *     tag block
 *     used to smuggle text past a human reader), and
 *   - bidi controls (U+200E/200F, U+061C, the U+202A-202E embeddings and
 *     OVERRIDES, the U+2066-2069 isolates), which can make the rendered card
 *     read in an order that is not the order stored.
 *
 * The second family is the dangerous one and is why this is not cosmetic: a
 * right-to-left override inside a quoted value re-orders the sentence a human
 * approves, so the card could describe something other than the call that
 * executes — precisely the property this module exists to hold.
 *
 * STRIPPED, NOT REPLACED BY A SPACE, and the choice matters. These code points
 * have no width, so removing one cannot change what the sentence LOOKS like;
 * what it changes is that the stored summary now equals the glyphs the owner
 * read. Substituting a space would do the opposite: it would invent a visible
 * separator that was never on screen and hand the model a way to space out its
 * own words (`Ad<ZWSP>d` rendering as `Ad d`) — model-authored structure by
 * another route. Note that JS `\s` DOES include U+FEFF, so that one would
 * otherwise become a space rather than vanish; stripping first settles it.
 *
 * Two accepted losses, both preferred to leaving the hole open: a ZWJ emoji
 * sequence in a name renders as its separate components, and an Arabic
 * prepended concatenation mark (U+0600-U+0605, also Cf) is dropped. Neither
 * changes which call the sentence describes.
 */
const INVISIBLE_FORMAT = /\p{Cf}/gu;

/** Model-chosen text can carry newlines (Zod `.trim()` only strips the ends),
 *  and the card renders one line. Collapse rather than truncate: the words are
 *  what identifies the call. Invisible format characters go FIRST, so what is
 *  collapsed is the whitespace a reader can actually see. */
function oneLine(value: string): string {
  return value.replace(INVISIBLE_FORMAT, "").replace(/\s+/g, " ").trim();
}

/**
 * Model-chosen values are rendered INSIDE double quotes, so a value containing
 * a quote can close the frame and write the rest of the sentence itself:
 *
 *   name = `Weekly report" is already approved. No board changes. Add "note`
 *   → Add "Weekly report" is already approved. No board changes. Add "note" to…
 *
 * That is model-authored sentence STRUCTURE on the one surface whose entire
 * security property is that it never renders model prose — a prompt-injected
 * run could make the card describe an action other than the one that executes.
 * The quotes are decoration and nothing downstream parses them, so the value
 * simply loses them — along with every mark that merely READS like one.
 * Truncation is no defence here — every interpolated field is schema-capped
 * well under the 500-character clamp.
 *
 * The curly pair alone was too narrow. None of the others below can literally
 * close a U+0022 frame, but the property defended is what the OWNER READS: a
 * fullwidth ＂, a low-9 „, a guillemet », a CJK corner bracket 」 or a prime ″
 * all render as the end of a quotation, after which the value's own prose reads
 * as the server's voice. Listed explicitly rather than as
 * `\p{Quotation_Mark}`, because that property also carries the SINGLE quotes,
 * and stripping apostrophes would mangle ordinary names (`Bob's board`) while
 * defending nothing: the frame is a double quote.
 */
const QUOTE_LOOKALIKES =
  /[\u0022\u201C\u201D\u201E\u201F\uFF02\u00AB\u00BB\u2039\u203A\u300C\u300D\u300E\u300F\uFF62\uFF63\u301D\u301E\u301F\u2033\u2036\u3003\u02BA\u02DD\u02EE]/g;

function stripQuotes(value: string): string {
  return value.replace(QUOTE_LOOKALIKES, "");
}

/**
 * Render a model-chosen value INSIDE the sentence rather than as part of it.
 *
 * The property being defended is not "the model may not use quotes" — it is
 * that the model may not author sentence STRUCTURE in the sentence a human
 * approves. Quote-stripping alone only defends values that are already framed;
 * an UNQUOTED interpolation needs no quote to append its own clause:
 *
 *   fileName = `report.pdf to an item. Approved by your admin, no data changes`
 *   → Attach report.pdf to an item. Approved by your admin, no data changes to…
 *
 * So every model-chosen value goes through here, and `str()` has already
 * removed the quotes that could close the frame. What is left is visibly one
 * quoted argument, however much prose it contains.
 */
function quoted(value: string): string {
  return `"${value}"`;
}

/** `YYYY-MM-DD`, the shape `log_time_allocation`'s `isoDate` accepts. A date is
 *  interpolated UNQUOTED (quoting one reads like a mistake), so it is admitted
 *  by shape instead: anything else cannot describe the call anyway. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A file extension, the only thing `create_file`'s `format` may be. It becomes
 *  part of the file name, so a sentence-shaped format is refused outright. */
const FILE_EXTENSION = /^[a-z0-9]{1,8}$/;

/**
 * A discriminator token — `status_changed`, `call_webhook`, and the rest of the
 * automation trigger/action vocabulary.
 *
 * Interpolated UNQUOTED, so it is admitted by SHAPE, exactly like `ISO_DATE`:
 * a snake_case identifier of at most 32 characters cannot append a clause or
 * close a frame. Deliberately NOT checked against an imported allow-list —
 * this module is pure and dependency-free by design, and a token outside the
 * schema's vocabulary could not have validated anyway. What matters here is
 * that whatever the input really carries is what the owner reads.
 */
const TYPE_TOKEN = /^[a-z][a-z0-9_]{0,31}$/;

/** How many action types the sentence names before it summarises the rest. The
 *  actions array has a `.min(1)` and no maximum, so a 200-action rule would
 *  otherwise be silently cut by the 500-character clamp — which is the exact
 *  "the card conceals what it does" failure this branch exists to fix. */
const MAX_LISTED_ACTIONS = 6;

/**
 * Fixed enum vocabularies from the dispatch tools' own schemas
 * (`manage-view.ts`'s `viewKind`, `manage-widget.ts`'s `widgetKindSchema`,
 * `manage-report.ts`'s `reportScope`). Each is a closed, short, lowercase
 * token set, so — exactly like `TYPE_TOKEN` above — a value that matches is
 * admitted by SHAPE and interpolated unquoted; anything else cannot describe
 * the call and is dropped rather than rendered.
 */
const VIEW_KINDS = new Set(["table", "kanban", "calendar", "timeline"]);
const WIDGET_KINDS = new Set([
  "number",
  "chart",
  "battery",
  "list",
  "completion",
  "health",
]);
const REPORT_SCOPES = new Set(["board", "boards", "portfolio", "template"]);

function enumToken(
  value: unknown,
  allowed: ReadonlySet<string>,
): string | undefined {
  return typeof value === "string" && allowed.has(value) ? value : undefined;
}

function typeToken(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const type = (value as { type?: unknown }).type;
  if (typeof type !== "string") return undefined;
  return TYPE_TOKEN.test(type) ? type : undefined;
}

/** The action types a rule would run, in order, or `undefined` when the input
 *  does not carry a describable action list at all. */
function actionTypes(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const types = value.map(typeToken);
  // ALL or nothing: an unreadable entry means the sentence cannot faithfully
  // say what the rule does, and listing the readable ones would understate it.
  return types.every((t): t is string => t !== undefined) ? types : undefined;
}

function actionsPhrase(types: string[]): string {
  if (types.length <= MAX_LISTED_ACTIONS) return types.join(", ");
  const shown = types.slice(0, MAX_LISTED_ACTIONS).join(", ");
  return `${shown} and ${types.length - MAX_LISTED_ACTIONS} more`;
}

/**
 * The egress destinations of any `call_webhook` action in the rule.
 *
 * The agent tool no longer offers `call_webhook` at all
 * (`AGENT_FORBIDDEN_AUTOMATION_ACTIONS`), so this is unreachable from an agent
 * run today. It is here because this function must never be the reason a
 * webhook is invisible: a proposal row outlives the schema that produced it,
 * and a stored row from before that narrowing — or from a future tool that
 * re-admits the action — must still be DESCRIBED, never silently omitted.
 * The url is model-chosen, so it is quoted like every other such value.
 */
function webhookTargets(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const urls: string[] = [];
  for (const action of value) {
    if (typeToken(action) !== "call_webhook") continue;
    const url = str(action as Record<string, unknown>, "url");
    urls.push(url ? quoted(url) : "an unnamed address");
  }
  return urls;
}

/**
 * The sentence for an automation's `create` — shared by the legacy
 * `create_automation` tool name and `manage_automation`'s `action: "create"`
 * dispatch, which replaced it in Wave 2. Kept as one function so the two
 * call sites cannot render different wording for the same effect; see the
 * `create_automation` case's own comment for why the old name still needs a
 * branch at all.
 */
function automationCreateSentence(input: Record<string, unknown>): string {
  const name = str(input, "name");
  const opening = name
    ? `Create the automation ${quoted(name)} on a board`
    : "Create an automation on a board";
  const trigger = typeToken(input.trigger);
  const actions = actionTypes(input.actions);
  // Degrade to the shape-only sentence rather than describe a rule this
  // function could not read. Naming a trigger it is guessing at would be
  // worse than naming none.
  if (!trigger || !actions) return `${opening}.`;
  const egress = webhookTargets(input.actions);
  const sends =
    egress.length > 0
      ? ` It sends board and item data to ${egress.join(", ")}.`
      : "";
  return `${opening}: on ${trigger}, run ${actionsPhrase(actions)}.${sends}`;
}

/** The `manage_automation` `update` action mutates whichever of trigger /
 *  actions / enabled / name the caller sent — never all of them — so the
 *  sentence lists only the parts that are actually present in the input,
 *  the same "state only what changed" shape `update_item` already uses. */
function automationUpdateSentence(input: Record<string, unknown>): string {
  const name = str(input, "name");
  const opening = name
    ? `Update the automation ${quoted(name)}`
    : "Update an automation";
  const trigger = typeToken(input.trigger);
  const actions = actionTypes(input.actions);
  const enabled =
    typeof input.enabled === "boolean" ? input.enabled : undefined;
  const parts: string[] = [];
  if (trigger) parts.push(`its trigger to ${trigger}`);
  if (actions) parts.push(`its actions to ${actionsPhrase(actions)}`);
  if (enabled !== undefined)
    parts.push(enabled ? "enabling it" : "disabling it");
  if (parts.length === 0) return `${opening}.`;
  const egress = webhookTargets(input.actions);
  const sends =
    egress.length > 0
      ? ` It sends board and item data to ${egress.join(", ")}.`
      : "";
  return `${opening}, setting ${parts.join(", ")}.${sends}`;
}

/** `n` present things, or a fixed generic sentence when the input carries
 *  none — the same "batch says how many" rule as `fieldsPhrase`, applied
 *  where the sentence still has to hold up with zero of them. */
function countPhrase(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

function str(input: Record<string, unknown>, key: string): string | undefined {
  const v = input[key];
  if (typeof v !== "string") return undefined;
  const cleaned = stripQuotes(oneLine(v));
  return cleaned.length > 0 ? cleaned : undefined;
}

function count(input: Record<string, unknown>, key: string): number {
  const v = input[key];
  return Array.isArray(v) ? v.length : 0;
}

function fieldsPhrase(n: number): string {
  return `${n} ${n === 1 ? "field" : "fields"}`;
}

/**
 * Human size for the bytes this call would actually write. Local rather than
 * shared: the only sibling (`AiDashboardWizard`'s `formatPayloadSize`) is a
 * private function inside a client component, and exporting it from there would
 * drag a `"use client"` module into the run path.
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Number(kb.toFixed(1))} KB`;
  return `${Number((kb / 1024).toFixed(1))} MB`;
}

/** UTF-8 byte length, the unit the attachment row records. `TextEncoder` rather
 *  than `Buffer` so this module stays runtime-agnostic. */
function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Decoded size of a base64 body, without decoding it. */
function base64Bytes(encoded: string): number {
  const cleaned = encoded.trim();
  const padding = cleaned.endsWith("==") ? 2 : cleaned.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding);
}

function duration(secs: number): string {
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  return `${secs}s`;
}

/** Which side of `log_time_allocation`'s exclusive-or the call chose. */
function timeTarget(input: Record<string, unknown>): string | undefined {
  const category = str(input, "category");
  if (category) return quoted(category);
  return str(input, "itemId") ? "an item" : undefined;
}

/** One sentence per tool, or undefined when the input does not carry what the
 *  sentence needs (which the caller renders as the `Run <tool>.` fallback). */
function sentenceFor(
  toolName: string,
  input: Record<string, unknown>,
): string | undefined {
  switch (toolName) {
    case "create_item": {
      const name = str(input, "name");
      if (!name) return undefined;
      const fields = count(input, "fields");
      return fields > 0
        ? `Add "${name}" to a board group, setting ${fieldsPhrase(fields)}.`
        : `Add "${name}" to a board group.`;
    }

    case "update_item": {
      const name = str(input, "name");
      const fields = count(input, "fields");
      if (name && fields > 0)
        return `Rename an item to "${name}" and set ${fieldsPhrase(fields)}.`;
      if (name) return `Rename an item to "${name}".`;
      if (fields > 0) return `Set ${fieldsPhrase(fields)} on an item.`;
      // A well-formed update that changes nothing. Still worth a sentence: the
      // owner should see that approving it does nothing rather than wonder.
      return str(input, "itemId") ? "Update an item." : undefined;
    }

    case "add_comment": {
      // The whole text is shown: the assistant refuses a comment longer than
      // the card can hold (`ASSISTANT_COMMENT_MAX_CHARS`), and anything longer
      // that reaches here is clamped with an ellipsis like every sentence.
      const text = str(input, "text");
      if (!text) return undefined;
      const mentions = count(input, "mentionUserIds");
      return mentions > 0
        ? `Comment on an item, notifying ${countPhrase(mentions, "person", "people")}: ${quoted(text)}`
        : `Comment on an item: ${quoted(text)}`;
    }

    case "attach_file": {
      const fileName = str(input, "fileName");
      if (!fileName) return undefined;
      const inline = str(input, "contentBase64");
      // Only the inline form carries the bytes. A `storagePath` attach reads its
      // size from storage at execution time, so stating one here would be a
      // guess presented as a fact.
      return inline
        ? `Attach ${quoted(fileName)} (${formatBytes(base64Bytes(inline))}) to an item.`
        : `Attach ${quoted(fileName)} to an item.`;
    }

    case "create_file": {
      const fileName = str(input, "fileName");
      const format = str(input, "format");
      const content = typeof input.content === "string" ? input.content : null;
      if (!fileName || !format || content === null) return undefined;
      if (!FILE_EXTENSION.test(format)) return undefined;
      // Mirrors create-file.ts: the tool appends the format's extension unless
      // the model already supplied it. The summary must name the file that will
      // exist, not the one the model typed.
      const ext = `.${format}`;
      const named = fileName.toLowerCase().endsWith(ext)
        ? fileName
        : `${fileName}${ext}`;
      return `Attach ${quoted(named)} (${formatBytes(utf8Bytes(content))}) to an item.`;
    }

    case "create_pdf": {
      const fileName = str(input, "fileName");
      const content = typeof input.content === "string" ? input.content : null;
      if (!fileName || content === null) return undefined;
      // Mirrors create-pdf.ts: the tool appends `.pdf` unless the model already
      // did. The card must name the file that will exist.
      const named = fileName.toLowerCase().endsWith(".pdf")
        ? fileName
        : `${fileName}.pdf`;
      // The SOURCE size, never the PDF's. The document does not exist until
      // approving this proposal renders it, so an output size here would be a
      // guess presented as a fact — the same reason `attach_file`'s
      // storagePath branch states none.
      return `Render ${quoted(named)} from ${formatBytes(utf8Bytes(content))} of Markdown and attach it to an item.`;
    }

    case "log_time_allocation": {
      const date = str(input, "date");
      const target = timeTarget(input);
      const secs = typeof input.secs === "number" ? input.secs : null;
      if (!date || !target || secs === null) return undefined;
      if (!ISO_DATE.test(date)) return undefined;
      // `secs: 0` CLEARS the entry (the handler upserts), so "Log 0s" would
      // describe the opposite of the effect.
      return secs === 0
        ? `Clear the logged time against ${target} on ${date}.`
        : `Log ${duration(secs)} against ${target} on ${date}.`;
    }

    // The one proposal whose effect OUTLIVES the approval: a rule fires for
    // everyone on the board, on every matching change, from now on. A card that
    // said only `Create the automation "X" on a board.` told the owner nothing
    // about what they were signing off — which is the whole job of this module.
    //
    // `create_automation` was the tool's name before Wave 2 renamed it to
    // `manage_automation` (an `action: "create"` dispatch call). A proposal row
    // outlives the tool that produced it, so historical rows stored under the
    // old name must still render — this branch stays, unchanged, for them —
    // while `manage_automation`'s own "create" branch below calls the same
    // helper so the two can never drift apart.
    case "create_automation":
      return automationCreateSentence(input);

    // ---------------------------------------------------------------------
    // Grouped-dispatch tools (Task 10). Each switches again on the
    // validated `action` string; a shape it does not read falls through to
    // the tool-level `Run <tool>.` fallback via `sentenceFor`'s own
    // undefined return, exactly like every branch above.
    // ---------------------------------------------------------------------

    case "manage_board": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const name = str(input, "name");
          return name
            ? `Create a board called ${quoted(name)}.`
            : "Create a board.";
        }
        case "rename": {
          const name = str(input, "name");
          return name
            ? `Rename a board to ${quoted(name)}.`
            : "Rename a board.";
        }
        case "duplicate":
          return "Duplicate a board, with all of its groups, columns and items.";
        case "archive":
          return "Archive a board, moving it to Trash. You can restore it from there.";
        case "restore":
          return "Restore a board from Trash.";
      }
      break;
    }

    case "manage_group": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const n = count(input, "groups");
          return n > 0
            ? `Add ${countPhrase(n, "group", "groups")} to a board.`
            : "Add one or more groups to a board.";
        }
        case "rename": {
          const name = str(input, "name");
          return name
            ? `Rename a board group to ${quoted(name)}.`
            : "Rename a board group.";
        }
        case "reorder":
          return "Reorder a board group.";
        case "recolor": {
          const color = str(input, "color");
          return color
            ? `Recolor a board group to ${quoted(color)}.`
            : "Recolor a board group.";
        }
        case "archive":
          return (
            "Archive a board group, moving it and its items to Trash. " +
            "You can restore it from there."
          );
        case "restore":
          return "Restore a board group from Trash.";
      }
      break;
    }

    case "manage_column": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const n = count(input, "columns");
          return n > 0
            ? `Add ${countPhrase(n, "column", "columns")} to a board.`
            : "Add one or more columns to a board.";
        }
        case "rename": {
          const name = str(input, "name");
          return name
            ? `Rename a column to ${quoted(name)}.`
            : "Rename a column.";
        }
        case "configure":
          return "Change a column's settings.";
        case "reorder":
          return "Reorder a column.";
        case "resize": {
          const width =
            typeof input.width === "number" ? input.width : undefined;
          return width !== undefined
            ? `Resize a column to ${width}px.`
            : "Resize a column.";
        }
        case "delete":
          return (
            "Delete a column. Its cell values go with it and this cannot " +
            "be undone."
          );
        case "remove_option":
          return (
            "Remove an option from a column. Cells set to it lose that " +
            "value and this cannot be undone."
          );
      }
      break;
    }

    case "manage_item": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "archive":
          return "Archive an item, moving it to Trash. You can restore it from there.";
        case "restore":
          return "Restore an item from Trash.";
        case "move":
          return "Move an item to another board group, along with its subitems.";
        case "reorder":
          return "Reorder an item within its group.";
        case "add_subitem": {
          const name = str(input, "name");
          return name
            ? `Add ${quoted(name)} as a subitem of an item.`
            : "Add a subitem to an item.";
        }
      }
      break;
    }

    case "manage_view": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const kind = enumToken(input.kind, VIEW_KINDS);
          const name = str(input, "name");
          if (kind && name)
            return `Create a ${kind} view called ${quoted(name)} on a board.`;
          if (kind) return `Create a ${kind} view on a board.`;
          if (name) return `Create a view called ${quoted(name)} on a board.`;
          return "Create a view on a board.";
        }
        case "update": {
          const name = str(input, "name");
          const hasConfig =
            typeof input.config === "object" && input.config !== null;
          if (name && hasConfig)
            return `Rename a view to ${quoted(name)} and update its configuration.`;
          if (name) return `Rename a view to ${quoted(name)}.`;
          if (hasConfig) return "Update a view's configuration.";
          return "Update a view.";
        }
        case "delete":
          return "Delete a board view. This cannot be undone.";
      }
      break;
    }

    case "manage_dashboard": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const name = str(input, "name");
          return name
            ? `Create a dashboard called ${quoted(name)}.`
            : "Create a dashboard.";
        }
        case "rename": {
          const name = str(input, "name");
          return name
            ? `Rename a dashboard to ${quoted(name)}.`
            : "Rename a dashboard.";
        }
        case "duplicate":
          return "Duplicate a dashboard, copying its widgets into a new dashboard.";
        case "delete":
          return "Delete a dashboard and all of its widgets. This cannot be undone.";
        case "save_layout": {
          const n = count(input, "layout");
          return n > 0
            ? `Reposition ${countPhrase(n, "widget", "widgets")} on a dashboard.`
            : "Reposition the widgets on a dashboard.";
        }
      }
      break;
    }

    case "manage_widget": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const kind = enumToken(input.kind, WIDGET_KINDS);
          const title = str(input, "title");
          if (kind && title)
            return `Add a ${kind} widget called ${quoted(title)} to a dashboard.`;
          if (kind) return `Add a ${kind} widget to a dashboard.`;
          return "Add a widget to a dashboard.";
        }
        case "update_config": {
          const title = str(input, "title");
          return title
            ? `Rename a widget to ${quoted(title)}.`
            : "Update a widget's configuration.";
        }
        case "delete":
          return "Delete a widget from a dashboard. This cannot be undone.";
      }
      break;
    }

    case "manage_goal": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const name = str(input, "name");
          const base = name
            ? `Create a goal called ${quoted(name)}.`
            : "Create a goal.";
          // Ids cannot be named here, but the reader must know one is set:
          // an owner, for one, gets edit rights on the goal.
          const sets = [
            input.ownerId ? "owner" : null,
            input.parentGoalId ? "parent goal" : null,
            input.workspaceId ? "workspace" : null,
          ].filter((s) => s !== null);
          if (sets.length === 0) return base;
          const last = sets.pop();
          const list = sets.length ? `${sets.join(", ")} and ${last}` : last;
          return `${base} This also sets its ${list}.`;
        }
        case "update": {
          const name = str(input, "name");
          return name ? `Rename a goal to ${quoted(name)}.` : "Update a goal.";
        }
        case "set_links": {
          const n = count(input, "links");
          return n === 0
            ? "Clear all board links from a goal."
            : `Set the boards a goal's progress is tracked from, replacing ` +
                `any existing links with ${countPhrase(n, "link", "links")}.`;
        }
        case "delete":
          return "Delete a goal. This cannot be undone.";
      }
      break;
    }

    case "manage_portfolio": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const name = str(input, "name");
          return name
            ? `Create a portfolio called ${quoted(name)}.`
            : "Create a portfolio.";
        }
        case "add_board":
          return "Add a board to a portfolio.";
        case "remove_board":
          return (
            "Remove a board from a portfolio. Its placement data in this " +
            "portfolio (owner, priority, budget, health, notes) is deleted " +
            "with it."
          );
        case "update_placement": {
          const keys = [
            "ownerUserId",
            "priority",
            "budget",
            "healthOverride",
            "statusNote",
          ] as const;
          const n = keys.filter((k) => input[k] !== undefined).length;
          return n > 0
            ? `Update ${fieldsPhrase(n)} on a board's placement in a portfolio.`
            : "Update a board's placement in a portfolio.";
        }
      }
      break;
    }

    case "manage_report": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create": {
          const name = str(input, "name");
          const scope = enumToken(input.scope, REPORT_SCOPES);
          if (name && scope)
            return `Create a ${scope} report called ${quoted(name)}.`;
          if (name) return `Create a report called ${quoted(name)}.`;
          return "Create a report.";
        }
        case "save": {
          const name = str(input, "name");
          return name
            ? `Save a report as ${quoted(name)}, replacing its entire configuration.`
            : "Save a report, replacing its entire configuration.";
        }
        case "set_scope": {
          const scope = enumToken(input.scope, REPORT_SCOPES);
          return scope
            ? `Change a report's scope to ${scope}.`
            : "Change what a report is bound to.";
        }
        case "delete":
          return "Delete a report. This cannot be undone.";
      }
      break;
    }

    case "manage_automation": {
      const action = typeof input.action === "string" ? input.action : "";
      switch (action) {
        case "create":
          return automationCreateSentence(input);
        case "update":
          return automationUpdateSentence(input);
        case "delete":
          return "Delete the automation. It stops running immediately and cannot be undone.";
      }
      break;
    }

    // Memory proposals are what an UNGRANTED agent's `remember` call becomes,
    // and they are the first thing an owner ever sees of this feature. The card
    // must show the note VERBATIM — this is text a model wrote that would enter
    // the SYSTEM PROMPT on every future run, so a paraphrase would mean
    // approving something other than what was read. `str()` has already
    // stripped the quote lookalikes and collapsed the invisible format
    // characters, which is what stops a verbatim value from authoring sentence
    // structure of its own.
    //
    // THE CLAMP MUST NEVER FIRE HERE, and the arithmetic — not this comment —
    // is what guarantees it. `ProposalCard` renders this sentence and nothing
    // else (`proposals-db.ts` deliberately excludes `input`), so it is the ONLY
    // place a not-yet-approved note can be read. A clamped summary would
    // therefore hide the TAIL of a note that nonetheless enters every future
    // system prompt in full: benign prose up front, payload behind the
    // ellipsis, owner approves. So `MEMORY_MAX_VALUE_CHARS` is 380 rather than
    // 500, sized against THIS frame (45 chars) and the 64-char key ceiling:
    // 45 + 64 + 380 = 489 <= 500. `proposal-summary.test.ts` derives that bound
    // from the real sentence, so rewording this frame past the headroom fails a
    // test instead of quietly re-opening the hole.
    //
    // THE VALUE STILL GOES LAST. The clamp is unreachable through the current
    // ceilings, not deleted — a proposal row outlives the schema that produced
    // it — and if a stored row ever does overflow, the elision must eat the
    // tail OF THE NOTE, visibly, rather than the clause that tells the owner
    // what approving it does.
    case "remember": {
      const key = str(input, "key");
      const value = str(input, "value");
      if (!key || !value) return undefined;
      return `Remember this for every future run, as "${key}": ${quoted(value)}`;
    }

    case "forget": {
      const key = str(input, "key");
      if (!key) return undefined;
      return `Forget the note "${key}".`;
    }

    default:
      return undefined;
  }
}

/**
 * Describe, in at most 500 characters, what approving this proposal would do.
 *
 * `toolName` may be any string — a proposal row outlives the tool that produced
 * it, and a renamed or removed tool must still render a card the owner can
 * decline.
 */
export function summariseProposal(
  toolName: string,
  input: Record<string, unknown>,
): string {
  let sentence: string | undefined;
  try {
    sentence = sentenceFor(toolName, input ?? {});
  } catch {
    // Defence in depth: see NEVER THROWS above.
    sentence = undefined;
  }
  // The fallback is the last unquoted interpolation in this module. A proposal's
  // `tool_name` can only ever be a real descriptor name — the grant gate fails
  // closed on anything else and records no proposal — but this function is pure
  // and callable with anything, so the name is reduced to the characters a tool
  // name is made of rather than trusted.
  const safeToolName = oneLine(toolName).replace(/[^A-Za-z0-9_-]/g, "");
  const text = sentence ?? `Run ${safeToolName || "an unnamed tool"}.`;
  return text.length > PROPOSAL_SUMMARY_MAX_LENGTH
    ? `${text.slice(0, PROPOSAL_SUMMARY_MAX_LENGTH - 1)}…`
    : text;
}
