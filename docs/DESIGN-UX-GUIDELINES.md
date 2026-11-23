# MYTHOS interface design rules

This document records the UX principles used when changing the application shell. It is based on public, maintained interface guidance rather than one-off visual preferences.

## Reference guidance

- [Google Chrome: Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance)
  - `content-first-noise-reduction`: keep persistent navigation compact and move secondary content behind on-demand disclosure.
  - `form-factor-adaptation`: adapt the layout to the actual available viewport and container size.
  - `customize-scrollbar-color-and-thickness` and `browser-ui-theming`: theme native browser controls instead of replacing them with inaccessible custom controls.
  - `scrollability-affordance-hints`: communicate overflow only where additional content is actually available.
- [Vercel Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines)
  - Avoid unwanted scrollbars and fix overflow at its source.
  - Verify laptop, mobile, and ultra-wide layouts.
  - Prefer intrinsic CSS layout with Flexbox/Grid over JavaScript measurements.
  - Keep focus indicators visible and support reduced motion.
- [GitHub Primer: Progressive Disclosure](https://primer.github.io/design/ui-patterns/progressive-disclosure/)
  - Reveal secondary information only when needed.
  - Preserve the user's current context.
  - Pair disclosure controls with clear labels and use the pattern only where it reduces real clutter.
- [GitHub Primer: Introduction](https://primer.github.io/design/guides/introduction/)
  - Treat accessibility and responsive behavior as core design requirements, including different zoom levels.

## MYTHOS layout decisions

1. The primary workspace is the conversation. Persistent navigation is limited to global navigation, the character list, local-storage status, and one entry point for library tools.
2. Import, backup, export, avatar, and lorebook actions are secondary operations. They live in a contextual **Library tools** dialog instead of a long permanent sidebar.
3. API settings remain available from the global header. They do not need a second entry in the character sidebar or chat header.
4. Opening a conversation switches to a focused, full-width chat workspace. The navigation rail is hidden while chatting and a clear back action returns to the previous library screen. This removes the simultaneous character-list and message-history scrollbars from the active chat view.
5. The always-visible right status rail is removed from the chat workspace. Its useful information remains available in the character inspector and chat header.
6. The character list and conversation history may scroll independently on their respective library and chat screens. The sidebar action area must not become a second nested scroll container.
7. Dialogs and the inspector own their own content scrolling. The page underneath remains fixed while the dialog is open.
8. Native scrollbars are retained for keyboard, touch, assistive-technology, and platform behavior, but styled to match the dark violet palette. Forced-colors mode restores system scrollbar colors.

## Verification matrix

The browser layout suite should cover at least:

- 320 × 568
- 390 × 844
- 800 × 700
- 1024 × 768
- 1280 × 600
- 1440 × 900

For each relevant viewport, verify that the document does not scroll, the composer remains visible, the main content does not collide with navigation, and secondary tools do not create a permanent nested scroll area. Also test keyboard focus, reduced motion, and forced-colors behavior.

## Scrollbar policy

- Do not hide scrollbars globally. Users must retain a clear indication that content can be scrolled.
- Use a thin, low-contrast thumb with a visible hover/focus state and a transparent track.
- Preserve a minimum usable thumb size and native scrolling behavior.
- In forced-colors mode, defer to system colors.
- Do not create a scrollable container merely to fit an oversized group of actions; simplify the information architecture first.
