# Desktop 3.0 sample

Run `bun install --frozen-lockfile` and `bun run build` in this folder. Open
`dist/index.html` in a browser. Use **Lab** to choose macOS or Windows,
change the window mode, select an app state or trigger a notification or link.
Use Escape to close a panel and Cmd/Ctrl K to search. Reload to reset the sample.

All activity, recordings, accounts, API access, subscriptions and integrations
are fictional. The sample has no engine or Tauri connection. Copy and export
actions use the browser clipboard and downloads. The desktop app does not load
this example.

For the offline interaction test, install the browser once with
`bun x playwright install chromium`, then run `bun run test`. Set
`LAB_SHOTS` to an output directory for sample screenshots. The test visits
the state picker and opens every desktop event on both layouts.
