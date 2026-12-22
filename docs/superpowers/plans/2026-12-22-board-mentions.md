# Board mentions implementation plan

**Goal** Bring the approved behavior to the current Monolith UI without replacing any existing views.

**Architecture** Next.js App Router, Supabase RLS and React Query. Store per-user high-water marks in PostgreSQL and bind selected names to IDs. Use the existing per-board and per-item realtime channels.

## Execution DAG

Batch 1 runs A, B, C and D concurrently in isolated worktrees. Batch 2 integrates all four in E. The critical path is D → E, including database verification and full repository gates. No first-paint dependency between the roster and the main board read. One bounded summary per open board, zero additional queries per keystroke, row, filter or view switch.

- [x] A. Roster consumes authenticated board and folder access and produces listMentionableMembers and validation of human recipients in update-core. Test guest visibility, deactivation and direct membership against synthetic data before integrating the SQL.
- [x] B. Composer consumes member identities and produces tagged mentions with optional original labels. Exercise selection, keyboard, deletion, aliases, display name changes and targetUpdateId in MentionTextarea and UpdatesTab tests.
- [x] C. Bell consumes visible notification/update rows and produces item and update URL parameters plus useMarkItemMentionsRead. Check targeted reads, lost access and same-board navigation in notification tests.
- [x] D. Read tracking consumes the authenticated session and item_updates, produces board_update_indicators and mark_item_updates_read. Test monotone cursors and independent recipients, then mount badges in the existing board views and refresh on update events. Test a missing deep-linked row outside the newest page.
- [x] E. BoardViews and ItemPanel consume A–D. Run the collaboration and board tests, check the migration ledger and generated types, then run typecheck, lint, test and build with the repository integration helper. Verify the existing design and log the manual two-account walkthrough.
