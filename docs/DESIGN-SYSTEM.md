# MYTHOS Design System

The interface uses a dark, low-noise visual language with violet as the interaction accent. This document defines the shared rules so new features do not introduce unrelated colors, spacing, radii, or interaction patterns.

## Principles

1. **Conversation first.** The active story owns the workspace. Navigation and library operations are available when needed, not permanently competing for attention.
2. **Progressive disclosure.** Keep high-frequency actions visible. Put import/export, backup, diagnostics, and advanced controls behind clearly named entry points.
3. **One primary scroll region per task.** A chat screen scrolls its message history. A catalog scrolls its own content. Dialogs and inspectors may scroll internally when their content genuinely exceeds the available height. Avoid nested scroll containers for groups of actions.
4. **Responsive density, not scaled-down desktop.** Reduce secondary labels, use compact spacing, and move navigation out of the active chat at narrow effective viewport widths.
5. **Native behavior first.** Keep native scrolling, keyboard interaction, form controls, and forced-colors support. Style them; do not replace them with inaccessible imitations.

## Tokens

Shared values live in `src/styles/tokens.css`.

| Token family | Rule |
|---|---|
| Color | Canvas, surfaces, text, accent, success, danger and borders are centrally defined |
| Spacing | 4px base scale: 4, 8, 12, 16, 20, 24, 32, 40, 48 |
| Radius | 8, 10, 13, 17px and pill |
| Typography | DM Sans for UI, Manrope for display, named sizes and line-height values |
| Interaction | Shared focus ring, motion durations and 36/42px control heights |
| Elevation | Shared popover and modal shadows |

Legacy variables (`--bg`, `--panel`, `--line`, `--muted`, `--text`, `--accent`, `--accent2`, `--green`) are aliases to tokens. New styles should use the descriptive token names. Do not introduce new one-off hex values when an existing token applies.

## Component contracts

Shared component rules live in `src/styles/components.css`; layout behavior lives in `src/styles/experience.css`.

- Buttons must have visible hover, focus-visible, disabled and active states.
- Icon-only controls require an accessible name.
- Primary actions use `.primary-button`; secondary actions use `.secondary-button`.
- Form controls share a minimum 42px height, consistent border, radius, text color and focus treatment.
- Modal content is bounded by the viewport and scrolls inside the modal, never behind it.
- Long user-controlled text must wrap and must not widen the workspace.
- Motion must respect `prefers-reduced-motion`.

## Scrollbar rules

- Use the shared dark-violet native scrollbar styling in `experience.css`.
- Do not globally hide scrollbars.
- Keep scroll tracks transparent and thumbs subtle but visible on hover.
- Preserve keyboard and touch scrolling.
- Restore system colors in `forced-colors` mode.
- Do not add a scroll container merely to contain an oversized navigation or action list. Simplify the screen first.

## Responsive verification

The Playwright layout suite covers effective viewport sizes representative of common zoom settings and laptop displays:

- 320 × 568
- 390 × 844
- 800 × 700
- 853 × 512 (compact 150% zoom equivalent)
- 1024 × 768
- 1092 × 614 (125% zoom equivalent on a 1366 × 768 display)
- 1280 × 600
- 1440 × 900

For each relevant viewport, verify:

- No document-level horizontal or vertical overflow.
- The composer remains visible in chat.
- The active chat does not show the library sidebar.
- Controls remain reachable and legible.
- Dialogs do not push the underlying page.
- Focus indicators remain visible and reduced-motion preferences are respected.

Effective viewport sizes are used in CI because browser zoom controls are not consistently exposed through cross-browser automation. A real browser zoom check remains part of manual release review.

## Source guidance

- [Google Chrome Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance): content-first noise reduction, form-factor adaptation, scroll affordances and scrollbar theming.
- [Vercel Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines): avoid accidental overflow, use intrinsic layout and verify real viewport sizes.
- [GitHub Primer: Progressive Disclosure](https://primer.github.io/design/ui-patterns/progressive-disclosure/): reveal secondary controls on demand while preserving context.

## Change policy

When adding a new UI pattern:

1. Reuse an existing token or propose a token with a clear semantic name.
2. Reuse a shared component class before creating a new visual variant.
3. Add responsive behavior at the component boundary.
4. Add or extend Playwright coverage for the smallest relevant viewport.
5. Verify keyboard focus, reduced motion, long text and modal scrolling.
