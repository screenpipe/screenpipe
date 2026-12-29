# Feishu Daily Digest

Sends a short daily activity summary to a Feishu (or Lark) group bot.

## Setup

1. In Feishu, open the group → Settings → Group Bots → Add Bot → Custom Bot, and copy the webhook URL.
2. Turn off signature verification for the bot. Screenpipe stores only the webhook URL and does not sign requests.
3. Connect the webhook URL:
   - Settings → Connections → Feishu / Lark → paste the webhook URL, or
   - `screenpipe connection set feishu webhook_url=<url>`
4. Enable the pipe (scheduled daily at 6pm) or run it once from the Pipes page.

## What it posts

- Summary and up to 3 accomplishments with timestamps
- The 3 most-used apps with approximate durations
- Unfinished work and the next step

Only what Screenpipe recorded; no raw OCR text or audio transcripts. If Feishu is not connected, the pipe stops without sending.
