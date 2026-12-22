# Item mentions and unread activity

Keep the existing board, member controls, item sheet, tabs and bell. In the update composer, @ opens the full eligible roster and typing filters locally. Include the board owner, direct shares and inherited folder members. Preserve the separate rules for personal Monos. Use a trimmed name, falling back to the email local part. Keep the account ID for delivery and the original label for resolving name changes.

A mention creates one notification per tagged person except the sender, subject to existing preferences. Show context only from rows the recipient can still read. Opening a notification selects Updates, scrolls to the specific post and highlights it. A removed post must never point at a different comment.

Use the existing item name area for an @ with the unread count when mentioned, a counted speech bubble for other unread activity, an outline for a read thread and nothing for an empty item. No additional board column. Hide the count after successfully opening Updates for that user. Readers have separate database cursors. Skip the author's own posts. Counts saturate at 99+.

## Performance and execution

First paint loads the bounded board roster in the board page's existing parallel wave. One board-wide summary loads independently of the table. Indexed scans cover the board's 5,000 active items and up to 100 unread posts per item. Never load every post or issue one request per row. Keystrokes and local view changes cost zero requests. Opening an item uses the regular 30-post read, with one extra item-scoped lookup only for a missing linked update. Same-board navigation uses the History API. Only changed read state triggers writes. Coalesce realtime refreshes.

The independent units are roster access, composer and rendering, notification display and navigation, and read tracking. Integrate at BoardViews and ItemPanel. Verify keyboard selection, deleted mentions, old posts, read isolation, stale reads, access changes and existing board interactions before integration.
