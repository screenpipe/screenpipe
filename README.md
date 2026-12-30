<!-- screenpipe -->
<!-- https://screenpipe.com -->

<p align="center">
  <a href="https://screenpipe.com"><img src="https://screenpipe.com/1024x1024.png" alt="Screenpipe" width="64" height="64" /></a>
</p>

<h1 align="center">Screenpipe</h1>

<p align="center"><strong>Your computer history. Open to any AI.</strong></p>

<p align="center">
  Screenpipe captures the screen and audio sources you enable on macOS, Windows, and Linux.
  Find something you saw or heard, or give an AI client that context through MCP or the REST API.
</p>

<p align="center">
  <a href="https://screenpipe.com/how-to-install?download=1"><strong>Download Screenpipe</strong></a> ·
  <a href="https://docs.screenpipe.com/quickstart">Quickstart</a> ·
  <a href="https://docs.screenpipe.com/connect-your-assistant">Connect your AI</a> ·
  <a href="https://discord.gg/screenpipe">Discord</a>
</p>

<p align="center">
  <img src="docs/pr-assets/desktop-ai-search/screen.png" alt="Screenpipe search shows a matching design ticket, a note, and a meeting transcript with timestamps" width="680" />
</p>

## Get started

1. [Install Screenpipe](https://docs.screenpipe.com/getting-started). Choose the screen and audio sources you want to record and [exclude sensitive apps or windows](https://docs.screenpipe.com/recording-controls).
2. Leave a harmless phrase visible in a text editor for a few seconds. Open Screenpipe search, look up the phrase, and check the app and timestamp in the result.
3. To search from Claude Code, Codex, OpenCode, Cursor, or another client, [choose an AI connection](https://docs.screenpipe.com/connect-your-assistant) and try the same search there.

<details>
<summary>Use Screenpipe from the terminal</summary>

Start the recorder:

```bash
npx -y screenpipe@latest record
```

In another terminal, check that the recorder's API is reachable:

```bash
curl --fail-with-body http://localhost:3030/health
```

Follow the [API search example](https://docs.screenpipe.com/api-recipes#2-search-the-last-24-hours) to authenticate and verify a recent recording. For ongoing capture from the terminal, see the [CLI reference](https://docs.screenpipe.com/cli-reference) and the repository's [CLI skill](crates/screenpipe-core/assets/skills/screenpipe-cli/SKILL.md).

</details>

## Connect an AI or build with the API

| What you want to search | Where to start |
| --- | --- |
| Your history on the computer that recorded it | [Personal MCP setup](https://docs.screenpipe.com/mcp-server) for Claude Code, Codex, Cursor, OpenCode, and other MCP clients |
| Your history from devices you've chosen to sync | [Screenpipe Cloud](https://docs.screenpipe.com/connect-your-assistant#connect-to-your-synced-recordings) in a supported client |
| Recordings shared in a team workspace | [Hosted workspace MCP or API](https://docs.screenpipe.com/teams#connect-an-ai-to-the-workspace) |
| Screen text and transcripts from your own script | [REST API recipes](https://docs.screenpipe.com/api-recipes) |

Try asking your connected AI: “Find the error I saw in the terminal in the last ten minutes. Give me the exact text and timestamp.”

## Map how your team works

Use a shared workspace to trace a process across apps, compare a few runs, and review the steps with someone who does the work. Document the exceptions and approvals before turning the findings into an SOP or handing them to an agent.

<p align="center">
  <img src="docs/pr-assets/cloud-workflow-layout/after.jpg" alt="Cloud workspace showing the starting condition, three steps, source apps, and review status for a research workflow" width="760" />
</p>

[Set up a team workspace](https://docs.screenpipe.com/teams) · [Map a workflow](https://docs.screenpipe.com/workflow-discovery) · [Browse workflow templates](https://screenpipe.com/templates)

## Privacy and plans

- **Recording.** Screenpipe stores individual recordings on the recording device by default. Choose the sources and exclusions that fit your work.
- **Sharing and processing.** Cloud transcription, AI providers, Data Sync, workspace sharing, and connected apps have separate data paths. Review [privacy data flow](https://docs.screenpipe.com/privacy-data-flow) and [recording controls](https://docs.screenpipe.com/recording-controls).
- **Diagnostics.** Use **Settings → Privacy → Analytics** to manage product and diagnostic telemetry. See the [privacy policy](https://screenpipe.com/privacy) for details.
- **Plans and license.** [See current plans](https://screenpipe.com/pricing) for the desktop app and workspace features. The [Screenpipe Commercial License](LICENSE.md) governs the source code and builds made from it. Official builds are governed by the [Terms of Service](https://screenpipe.com/terms) and the applicable subscription or app license.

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
