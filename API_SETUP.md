# API Setup Guide — YouTube Data API v3 (Optional)

Mode A (**YouTube**) and Mode B/C (**Local Saved Collection**) work completely offline with **no API key**.

If you want Mode B (**Custom**) or Mode C (**Hybrid**) to discover new videos from YouTube beyond your local saved collection, you can configure your own official **YouTube Data API v3** key.

## Step 1: Create a Google Cloud Project & API Key

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (e.g., `Personal YouTube Balancer`).
3. Navigate to **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
4. Navigate to **APIs & Services → Credentials → Create Credentials → API key**.
5. *(Recommended)* Click **Edit API key** → **API restrictions** → restrict the key to **YouTube Data API v3** only.

## Step 2: Configure the Extension

1. Open the extension **Options Dashboard → Discovery Sources**.
2. Toggle **Enable YouTube Data API v3 Search** to **ON**.
3. Paste your API key into the **YouTube Data API v3 Key** field (stored locally in `chrome.storage.local` only; never exported in profile backups).
4. Click **Grant API Host Permission** to authorize `https://www.googleapis.com/*`.
5. Set your **Daily Budget** (default: `1000` units/day = 10 search calls).
6. Click **Test Discovery Now** to verify connectivity.

## Quota & Caching Behavior

- Google's default daily quota is **10,000 units/day**.
- Each `search.list` request costs **100 units**.
- The extension tracks daily UTC quota usage locally and stops making requests before exceeding your configured budget.
- In compliance with YouTube API Terms, API search responses are cached only in transient session storage (`chrome.storage.session`) for the configured TTL (default 30 minutes) and are never permanently archived.
- If your quota is exhausted (or returns HTTP 403 `quotaExceeded`), the extension gracefully falls back to your Local Saved Collection (or YouTube surface candidates in Hybrid Mode) and displays a clear status notice.
