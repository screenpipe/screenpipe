<!-- screenpipe -->
<!-- https://screenpipe.com -->

<h1><img src="https://screenpipe.com/1024x1024.png" alt="" width="36" height="36" /> Screenpipe</h1>

**Your computer history. Open to any AI.**

Find the error that flashed in a terminal, the tab you closed, or the decision buried in a call. Screenpipe captures the screen and audio you enable on macOS, Windows, and Linux. Search it yourself or give the AI you already use access through MCP or REST.

[**Download Screenpipe**](https://screenpipe.com/how-to-install?download=1) · [Docs](https://docs.screenpipe.com/home) · [Discord](https://discord.gg/screenpipe)

<picture>
  <source media="(max-width: 600px)" srcset="https://github.com/screenpipe/screenpipe/releases/download/assets/screenpipe-readme-csv-export-demo-mobile.png" />
  <img src="https://github.com/screenpipe/screenpipe/releases/download/assets/screenpipe-readme-csv-export-demo.png" width="1160" alt="Screenpipe finds the CSV export decision in a design call, Linear ticket, and note. The decision was to put CSV export in the table toolbar next to Filters." />
</picture>

## Try it

**Desktop:** [Install Screenpipe](https://docs.screenpipe.com/getting-started), choose what to capture, and look up something you just saw. Open the result in your timeline to verify it.

**Terminal:** Start the recorder in one shell:

```bash
npx -y screenpipe@latest record
```

Then add Screenpipe to Claude Code from another shell:

```bash
claude mcp add screenpipe --transport stdio --scope user -- npx -y screenpipe-mcp
```

Open a new session and ask: “Find the error I saw in the terminal in the last ten minutes. Give me the exact text and timestamp.” See [Codex, OpenCode, Cursor, and other setups](https://docs.screenpipe.com/connect-your-assistant).

## Build with your work history

The recorder exposes a REST API on `localhost:3030`. Start with `GET /health`, then use an [authenticated search](https://docs.screenpipe.com/api-recipes#2-search-the-last-24-hours) to retrieve a recent result.

```http
GET /search?q=export&content_type=all&start_time=30m+ago&end_time=now&limit=10
```

Use `/search` to find a phrase in screen text or audio transcripts, `/activity-summary` for activity across apps in a time window, and `/frames/{frame_id}/context` to inspect a source frame. Clients can use MCP for tool calls, or query the API directly. [API recipes](https://docs.screenpipe.com/api-recipes) · [CLI reference](https://docs.screenpipe.com/cli-reference)

- **Your recorder:** [Personal MCP](https://docs.screenpipe.com/mcp-server) searches the history on the recording computer.
- **Your synced devices:** [Screenpipe Cloud](https://docs.screenpipe.com/connect-your-assistant#connect-to-your-synced-recordings) searches personal history you've already synced.
- **Your team:** [Workspace MCP and API](https://docs.screenpipe.com/teams#connect-an-ai-to-the-workspace) provide access to recordings shared in the workspace.

## For teams

Pick a real process, such as matching invoices to purchase orders. Compare a few runs across email, the ERP, and the spreadsheet. Ask the people doing the work to check the steps and exceptions. Use the reviewed workflow as an SOP or give it to an agent or tool like n8n.

[Set up a team workspace](https://docs.screenpipe.com/teams) · [Map a workflow](https://docs.screenpipe.com/workflow-discovery) · [Try a workflow template](https://screenpipe.com/templates)

## Privacy and license

Screenpipe stores individual recordings on the recording device by default. Configure [recording controls](https://docs.screenpipe.com/recording-controls) and exclusions before capturing sensitive work. [Privacy data flow](https://docs.screenpipe.com/privacy-data-flow) explains cloud transcription, AI providers, Data Sync, connected apps, and workspace access. Manage diagnostics in **Settings → Privacy → Analytics**.

The [Screenpipe Commercial License](LICENSE.md) governs source and builds made from it. Official builds follow the [Terms of Service](https://screenpipe.com/terms) and applicable app license. See [current plans](https://screenpipe.com/pricing) for access and features.

## Repository guide

Start with [CONTRIBUTING.md](CONTRIBUTING.md) for development setup and contribution
requirements. Agents should also read [AGENTS.md](AGENTS.md); [CLAUDE.md](CLAUDE.md)
points to the same instructions.

| Directory | Contents |
| --- | --- |
| `apps/` | Desktop app and the Workflows web host |
| `crates/` | Rust capture, storage, engine, and service crates |
| `packages/` | SDK, CLI distribution, MCP server, browser extension, and shared UI |
| `docs/` | Contributor guides, product/design guidance, testing, and architecture specs |
| `evals/` | Coding-agent regression evaluations |
| `infra/` | Build runners and deployment infrastructure |
| `scripts/` | Repository development and maintenance tools |

### Documentation for humans and agents

- [Onboarding](docs/ONBOARDING.md): walkthrough from setup to a first contribution.
- [Vision](docs/VISION.md): product priorities and scope.
- [Design](docs/DESIGN.md): interface principles and visual conventions.
- [Testing](docs/TESTING.md): regression checklists and validation guidance.
- [Coverage](docs/COVERAGE.md): generated E2E and core engine coverage summary.
- [Native builds](docs/macos-dev-builds.md): supported build and test commands.
- [App publication](docs/human-only-app-publication.md): release and publication boundaries.

The root [package.json](package.json) exposes `@screenpipe/workflows-ui` for projects
that install this repository as a Git dependency. It forwards exports to
[`packages/workflows-ui`](packages/workflows-ui), where the implementation lives;
it is not a root JavaScript workspace or app. In-repo apps depend on that package
directly. Keep the two manifests' exports and dependencies aligned.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines, maintainers, and how to submit PRs.

Thanks to all contributors:

<a href="https://github.com/screenpipe/screenpipe/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=screenpipe/screenpipe" alt="Screenpipe contributors" />
</a>

## Translations

- [日本語 (Japanese)](docs/translations/README-ja.md)
- [简体中文 (Simplified Chinese)](docs/translations/README-zh_CN.md)
- [Français (French)](docs/translations/README-fr.md)
- [Español (Spanish)](docs/translations/README-es.md)
- [Português BR (Brazilian Portuguese)](docs/translations/README-pt_BR.md)
- [Deutsch (German)](docs/translations/README-de.md)
- [Українська (Ukrainian)](docs/translations/README-uk.md)
- [한국어 (Korean)](docs/translations/README-ko.md)
- [Русский (Russian)](docs/translations/README-ru.md)

Want to translate screenpipe into another language? See [`docs/translations/`](docs/translations/README.md).
