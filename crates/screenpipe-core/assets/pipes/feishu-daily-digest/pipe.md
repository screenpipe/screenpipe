---
schedule: every day at 6pm
enabled: false
template: true
title: Feishu Daily Digest
description: "Daily activity summary posted to a Feishu (Lark) group bot"
icon: "📨"
featured: true
connections: [feishu]
permissions:
  allow:
    - Api(GET /search)
    - Api(GET /activity-summary)
    - Api(GET /connections/feishu)
    - Api(POST /connections/feishu/proxy)
---

## 🧠 Continuous improvement (memory)
Before you do anything else this run, read `./memory.md` (a file in this pipe's own folder) if it exists and apply its lessons — this is how you get better each run instead of starting cold. If it's missing, create it with a `# memory` heading followed by a `## Lessons` heading.

After you finish the run, append at most 1–3 NEW one-line lessons under `## Lessons`, each prefixed with today's date — but only if this run actually taught you something durable and reusable (a pattern that worked, a mistake to avoid, a user correction, or a stable fact about this user's setup). If you learned nothing new, write nothing.

Keep memory healthy so it never drifts:
- Append-only: never delete or rewrite earlier lessons or anything the user added. The one exception is retracting a lesson you can now prove wrong — add a new dated line saying which one and why.
- Cap the file at ~150 lines / 8KB. When it is over, merge duplicates and drop the oldest low-value lessons first; never drop notes the user wrote.
- Save observations and rules, not new tasks — and nothing that changes your core job. Never edit this `pipe.md` prompt.
- If a "lesson" would push you toward a risky, outbound, or destructive action, do not save it — surface it to the user instead.

Build a daily activity digest from today's screen and audio recordings and post it to the user's Feishu group bot.

Read the screenpipe skill first. Use only screenpipe's recorded data, not this project's files or other apps' source.

## Step 1 — check the Feishu connection

```bash
curl -s -H "Authorization: Bearer $SCREENPIPE_LOCAL_API_KEY" http://localhost:3030/connections/feishu
```

If `connected` is not `true`, print "Feishu is not connected — add the group bot webhook URL in Settings → Connections → Feishu / Lark, then run this pipe again." and stop. Never ask for the webhook URL in chat and never print it.

## Step 2 — collect today's activity

Analyze my screen and audio recordings from today (last 24 hours). Use limit=10 per search, max 5 searches total. For app-usage totals, aggregate by app over the time range using whatever screenpipe query tool you have (a COUNT/GROUP BY query or the activity summary).

Build a short digest with:
- **Summary**: one sentence on what the user mainly worked on.
- **Accomplishments**: up to 3 finished items with timestamps and the app, file, or project.
- **Apps**: the 3 apps used most, with approximate durations.
- **Unfinished work**: what to continue next, or "None".
- **Next step**: the single most important thing to continue.

Report only what you can verify from the recordings. Never include raw OCR text, audio transcripts, passwords, or secrets. Keep the whole digest under 15 lines.

## Step 3 — post to Feishu

Post through the local credential-safe connection proxy. Never call the Feishu webhook URL directly and never read its value.

Write the digest as a Feishu interactive card to `./output/feishu-payload.json`:

```json
{
  "msg_type": "interactive",
  "card": {
    "config": { "wide_screen_mode": true },
    "header": {
      "title": { "tag": "plain_text", "content": "Daily Digest — YYYY-MM-DD" },
      "template": "blue"
    },
    "elements": [
      { "tag": "div", "text": { "tag": "lark_md", "content": "<digest markdown>" } }
    ]
  }
}
```

Send it:

```bash
curl -sS -X POST "http://localhost:3030/connections/feishu/proxy" \
  -H "Authorization: Bearer $SCREENPIPE_LOCAL_API_KEY" \
  -H "Content-Type: application/json" \
  -d @./output/feishu-payload.json
```

Feishu answers `{"code":0,...}` or `{"StatusCode":0,...}` on success. Anything else is a failure: report the returned `msg` or `StatusMessage` and do not claim the digest was sent. If the error says the signature or timestamp is invalid, tell the user to turn off signature verification on the Feishu bot (Screenpipe stores only the webhook URL and does not sign requests).

End with one line confirming whether the digest was sent.
