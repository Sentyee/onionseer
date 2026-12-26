# ADR 0002 — Delta synchronization without WebSockets

- **Status:** Accepted
- **Context:** the app is offline-first and multiple devices must synchronize household data without persistent connections or battery-heavy polling.
- **Decision:** pull/push of changes using `updated_at`, `deleted_at` and an opaque server cursor over `(updated_at, entity, id)`. No WebSockets and no silent FCM sync push. The app syncs on login/household change, foreground, network recovery, debounced local changes and manual refresh.
- **Consequences:** no persistent connection; the server is the only source of `updated_at` and sets audit fields. Other devices see changes on their next pull. Soft deletes propagate deletions; rejected changes are not retried automatically.
