# UI guidelines

Use this document when adding a screen or changing an existing one. The goal is consistency with the current app, not a new visual language. The source of truth for tokens and components is code: `mobile/src/core/ui/tokens.ts`, `theme.ts`, and the primitives in `mobile/src/core/ui/`.

## Design principles

- **Warm, food-oriented palette.** Green for actions/selection, orange for brand accents and primary CTAs, warm off-white backgrounds and clean cards. Use theme tokens from `useAppTheme()`; never hardcode colors in screens.
- **Clarity over decoration.** Strong hierarchy, clean cards, short text badges. Flat surfaces by default; no decorative shadows.
- **Offline state is always visible.** Connectivity and sync status are shown in the header or banners without blocking local content.
- **Never rely on color alone.** Expiry, priority, sync state, warnings and errors carry text or icons in addition to color.
- **Material 3 via React Native Paper with project styling.** Use existing primitives before creating new ones.
- **Bilingual and accessible by default.** Every user-facing string goes through i18next (`es`/`en`); follow the accessibility rules below.

## Theme, typography and assets

- **Theme modes:** `system`, `light` and `dark`, stored in `app_settings` as `theme_mode` and managed by `core/ui/themePreference.ts`. The root layout hydrates it before hiding the splash; Paper, `StatusBar` and screens resolve light/dark from it. Do not hardcode light-only colors or read `useColorScheme()` directly in screens.
- **Tokens:** use semantic tokens from `useAppTheme()` (`background`, `surface`, `text`, `textMuted`, `primary`, `primaryText`, `onPrimary`, `primarySoft`, `onPrimarySoft`, `accent`, `onAccent`, `accentSoft`, `dangerContainer`, `dangerText`, `outline`, `checkOutline`, badge tokens, etc.). `primary` is for headers/primary buttons; `primaryText` is for text, icons, controls and bars on surfaces; orange `accent` always uses dark text (`onAccent`), never white. If you add or change a token, update `theme.test.ts` and verify WCAG AA contrast (≥ 4.5:1 for text, ≥ 3:1 for controls/borders) in both themes. Test contrast in `mobile/src/core/ui/theme.test.ts`.
- **Literals:** the only intentional raw color values are black backgrounds behind camera view surfaces (scanner/receipt capture). A static test fails if screens add literal colors, disable font scaling or truncate with `numberOfLines`.
- **Fonts:** Figtree (Regular 400 / Bold 700 / ExtraBold 800) loaded from `mobile/assets/fonts/` with its OFL license file. Use `AppText` variants and weights from the theme rather than new font families. Existing style scale: screen title 30/800, section title 18/800, row title 16/700, body 16/400, secondary 13/400, labels 13/700, badges 13/700, buttons 15/800, bottom nav 14/700.
- **Brand assets:** icon/splash/adaptive icons live in `mobile/assets/images/`. Do not stretch, rotate or recolor the logo; no new brand assets are needed for normal screens.

## Layout and components

- **Spacing/shape:** 4/8 grid, screen content padding 16, block gap 10; cards radius 16 with `surface` background; featured cards radius 20 with 18 padding; fields/buttons/pills height ≥ 48 with radius 14–24; touch targets at least **48×48 dp** (use `AppIconButton`, not bare icons).
- **Screens:** wrap in `AppScreen` (safe area, scroll, optional header/bottom nav/refresh control). Use `HeroHeader` for main screens (title + subtitle, optional actions; use `actionsBelow` when there are many actions so the title keeps full width). Use `AppCard`, `ListRow`, `Badge`, `PillButton`, `SelectablePill`, `FormField`, `ExpiryCallout` and `StateViews` (`NoticeBanner`, `EmptyState`, `LoadingState`, `ErrorState`) instead of bespoke equivalents.
- **Forms:** labels above inputs, helper/error text below, 48 dp fields, validation messages exposed as alerts/live regions. Long forms scroll; the primary CTA stays reachable.
- **Lists:** card rows navigate to detail; secondary info in `textMuted`; badges on the right. Use `ListRow` for accessible pressable rows. Buying items uses a checkbox-like action with a 48 dp target.
- **Navigation:** four bottom tabs: **Inventory**, **Shopping**, **Diet**, **Settings** via `AppBottomNav`. Secondary screens (batch detail/edit, scanner, products, receipts, prices, price detail, waste statistics, notifications, licenses) are stack screens with a back action, accessed from Inventory/Shopping/Settings headers/rows; do not add bottom tabs. Bottom nav labels stay readable at large font scales (limited multiplier allowed).
- **Charts:** bars are plain accessible views (not color-only) with a textual summary; no chart library. Price/diet/waste bars use theme colors and expose labels/percentages to accessibility.
- **Modals/confirmations:** destructive confirmations use danger styling (`dangerContainer`/white for the destructive action) and explicit cancel. Persistent errors use inline alerts, not snackbars.
- **Icons:** use `@expo/vector-icons` through `AppIconButton` with an `accessibilityLabel`; don't leave icon-only buttons unlabeled.

## States to implement on every screen

- **Loading:** `LoadingState` (spinner + text); lists should not block already-rendered content unnecessarily.
- **Empty:** `EmptyState` with a short title and optional action.
- **Error:** `ErrorState` with specific message and a retry action that does not lose local data; use `accessibilityRole="alert"`/live region.
- **Offline:** an informational banner/notice (`NoticeBanner`) while local SQLite content remains visible. Actions that require the network (e.g. account deletion) explain the requirement and stay disabled or show a localized message.
- **Refresh/retry:** pull-to-refresh or an explicit retry button where data may change externally; re-read SQLite after refreshing network caches, never render directly from the network response.

## Accessibility

- Use `accessibilityRole`/`accessibilityLabel` on buttons, tabs, pills, switches and graphics; selected state for tabs/pills; `accessibilityLiveRegion` and alert roles for errors and status notices.
- Never set `allowFontScaling={false}` on screens or `numberOfLines` to truncate titles/actions; allow wrapping and growth up to **200 %** font scale. Text and controls must remain reachable at 200 %.
- Maintain logical focus order; verify with TalkBack and 200 % font scale for any new screen.
- State must be understandable without color (text badges such as “Cheapest”, “Low”, “Needs review”, “Confirmed”, “Offline”).
- Use `accessibilityLabel`s that describe the full row/action (e.g. product name + quantity + expiry status) where a visual row combines multiple texts.

## Localisation

- All strings in `mobile/src/core/i18n/locales/es.ts` and `en.ts`; no hardcoded user-facing text. Add keys to both languages together.
- Use `Intl`/existing formatters for dates, months, numbers, currency and decimal separators. Dates shown in prose use localized formats (ISO only in editable date fields).
- Use domain units (`unit`, `g`, `kg`, `ml`, `L`) and allow text expansion in buttons/pills; layouts must wrap rather than truncate.

## Theme and screen verification

- Check every new/changed screen in **light and dark** modes, with **offline** state, **loading/empty/error** states where applicable, **TalkBack** labels and **200 % font scale**.
- New screens should fit the existing patterns listed above and reuse primitives; add/update Jest tests for accessibility labels, states, theme and localization keys (including `i18n.test.ts` if you add keys).
- Third-party attributions are centralized in Settings → Licenses (`/licenses`) and README. If adding a third-party library/data/resource, add its license text/attribution there and update `mobile/assets/licenses/` or `mobile/assets/fonts/` as appropriate.
