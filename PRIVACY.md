# Privacy & Permissions Audit

## Core Privacy Guarantees

1. **100% Local by Default:** Your interest profile, distribution settings, watch thresholds, exposure history, feedback history, and saved videos are stored exclusively in `chrome.storage.local` on your device.
2. **Zero Telemetry or Backend:** The extension contains no analytics, no tracking beacons, and no backend server.
3. **No Browsing History Permission:** The extension does not request `history` or `tabs` permissions.
4. **Opt-In Search Learning:** Reading search query terms on `youtube.com/results` is **disabled by default** and must be explicitly enabled by the user in **Behavior & Diversity**.
5. **Opt-In External Discovery:** Network requests to `https://www.googleapis.com/*` are only made if the user explicitly enables the YouTube Data API v3 provider, enters their own API key, and grants the optional host permission.

## Manifest V3 Permissions Audit

| Permission | Scope | Justification |
|---|---|---|
| `storage` | Required | Persist local settings, interest profile, saved videos, and transient session cache |
| `https://www.youtube.com/*` | `host_permissions` | Run content script on YouTube Home and Watch pages for Mode A/B/C UI and opt-in local watch observation |
| `https://www.googleapis.com/*` | `optional_host_permissions` | Requested only when the user enables optional YouTube Data API v3 search discovery |

## User Privacy Controls

Available in **Options Dashboard → Behavior & Diversity** and **Privacy & Data**:

- Toggle master local learning ON/OFF.
- Toggle watch behavior learning ON/OFF.
- Toggle search topic learning ON/OFF.
- Clear temporary interests without affecting long-term interests.
- Clear exposure and feedback logs.
- Export local profile as JSON (API key is automatically stripped from exports).
- Reset all learned interests or factory-reset the extension.
- Delete all local storage records.
