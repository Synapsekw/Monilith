# Monolith iPad touch fixes

Keep the existing visual system, desktop density, keyboard access and permissions. A finger should reach the action shown, and a canceled gesture or viewport change should never write to the workspace. The local audit is the acceptance baseline.

## Execution DAG

The first batch consists of four independent worktrees with the same starting revision.

1. Shell and dashboards consume existing primitives and grid callbacks. Produce bounded overlays, separate targets, explicit edit handling and responsive navigation.
2. Boards consume the existing date, sorting and mutation APIs. Produce touch-aware gesture handling and accessible day and timeline interactions.
3. AI and integrations consume existing proposal, connection and automation APIs. Produce correctly scoped confirmation, explicit submit and responsive configuration controls.
4. Planning and management consume existing tables and form components. Produce usable controls and layouts in narrow windows.

Task 5 depends on 1–4. Combine the local files without a commit, review interfaces, run type checks, lint, unit tests and production build, then exercise the actual bundle in WebKit using sample records. The critical path is the longest of 1–4, followed by 5 and any corrective retest. Real service credentials and a physical iPad are outside the local checks.

## Budget and acceptance

Keep initial reads, indexed queries, pagination, lazy imports and virtualization in place. Resizing, displaying a menu, changing a draft and switching local views make zero new server requests. Use existing targeted mutations for intentional saves. Exercise portrait, landscape, narrow windows, cancellation, viewer permissions, external service failures and keyboard navigation. Keep work local for review.
