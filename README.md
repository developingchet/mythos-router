<p align="center">
  <img src=".claude-plugin/icon.png" alt="mythos-router logo: an arrow from a session panel to an orange card holding a spark" width="160">
</p>

# mythos-router

[![Test](https://github.com/developingchet/mythos-router/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/developingchet/mythos-router/actions/workflows/test.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/developingchet/mythos-router/badge)](https://scorecard.dev/viewer/?uri=github.com/developingchet/mythos-router)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A Claude Code plugin that lets agents running on any model start subagents on Claude Mythos, without switching
the main session to Mythos.

Claude Code has no `mythos` model alias, and the Agent tool's `model` parameter takes aliases only, so an agent
on Opus or Fable cannot ask for a Mythos subagent ([Choose a model](https://code.claude.com/docs/en/sub-agents#choose-a-model)).
The plugin adds two agent types pinned to Mythos, and optionally routes other subagents there too.

An independent project, not affiliated with or supported by Anthropic.

![Opus asks a read-only Mythos analyst whether an accepted password followed by an MFA denial proves a successful sign-in. The analyst says the log does not show a completed login.](demos/delegate-to-mythos.gif)

Opus stays in the main session while Mythos checks two sign-in events. This reconstruction combines
a recent model verification with a real read-only delegation using synthetic logs.
[Read the demo walkthrough](demos/README.md).

## Quick start

Check [account requirements](#before-you-install) and [install the plugin](#install).
Run `/mythos-subagents status` to see the configured model, effective effort and routing.
For a first task, ask the analyst to explain two sign-in events you supply. Check
`/tasks` for the model that actually ran. The plugin selects a model. The model
interprets the evidence using the permissions already granted to the agent.

If access is unclear, `/mythos-subagents verify` makes a small model request that
may use quota. See [options](#options) and [known limits](#known-limits) for overrides.

## How it works

- **Agent types.** `mythos-router:general` has the caller's tools; `mythos-router:analyst` can only read and
  search files. Both appear in every agent's list of subagent types, so the model picks them when a task
  calls for Mythos, or when you ask for it. Both run on Mythos even when the caller passes an alias in
  `model` (see [Known limits](#known-limits) for the exceptions).
- **Routing.** With routing `on`, general-purpose agents that the caller started without a model run on Mythos
  too; with `all`, every new subagent, teammate and workflow agent does. The `routing` option sets the mode each
  session starts in, and `/mythos-subagents` changes it for one session.
- **Effort.** The `effort` option sets how hard the two agent types think, from `low` to `max`; `auto` keeps
  the model's default. Claude Code's own effort setting does not reach a subagent on another model, so without
  it a Mythos agent runs at Mythos's default whatever the session's level.
- **Newer releases.** The `model` option names the Mythos model. With `autoUpgrade` on, the plugin checks
  once a day whether a newer Mythos answers and uses it instead.

- **Skill.** `mythos-router:delegating-to-mythos` tells the main agent which type to pick, how to brief it,
  and what to avoid, such as forks (which never leave the parent's model) or a Mythos agent starting costly
  Mythos subagents of its own.

The agent types are plain agent files, so they run on Mythos even if the plugin's hooks module does not load.
Routing, the alias override, the effort level and the release check come from the hooks module, a
[mod](https://code.claude.com/docs/en/plugins/mods/create) that hooks the `agent.spawn` event and sets the
spawn's `model`. An `agent.spawn` hook cannot set effort, so for a level other than `auto` the module registers
both agent types again at session start from their files, with `effort` added.

## Before you install

- **Mythos access.** Claude Mythos is available only to organizations verified through Anthropic's
  verification programs, such as the Cyber Verification Program
  ([Mythos 5.2](https://platform.claude.com/docs/en/models/mythos-5-2/overview)). The plugin chooses the
  model; it grants nothing. To check your account, run `/model claude-mythos-5-2` in a session and send a
  message.
- **Claude Code 2.1.327 or later**; `engines` in `plugin.json` states it, and CI checks the plugin on the release pinned in `.github/ci/package.json`.
- **Cost.** Mythos is priced like Fable 5.2 and at twice Opus 5.5 per token
  ([Pricing](https://platform.claude.com/docs/en/about-claude/pricing)). Routing `all` sends every subagent
  there; start with `off` or `on`.
- **Trust.** Like every mod, the hooks module runs with your user permissions and is not sandboxed. It makes no
  network requests of its own; the release check, when you turn it on, goes through the session's own API
  client.

## Install

1. Install from a shell:

   ```sh
   claude plugin install mythos-router --marketplace developingchet/mythos-router
   ```

   This adds the marketplace and installs the plugin under the user scope, so it loads in every session and
   project. Routing starts `off`, the agent types run at the model's default effort and the release check
   stays off. To choose otherwise at install time, add `--config` once per option, such as
   `--config routing=on`, `--config effort=high` or `--config autoUpgrade=true`. A shell install does not
   prompt for options, and its closing line lists those left unset; they keep their defaults.

   Or at the prompt of a Claude Code terminal session, where an options screen asks for each value and the user
   scope is first in the list:

   ```text
   /plugin marketplace add developingchet/mythos-router
   /plugin install mythos-router@mythos-router
   ```

   If a session says a reload is pending, run `/reload-plugins`.

2. Check it. `/mythos-subagents status` names the agent types, the model and the routing mode. Then ask for a
   Mythos subagent ("use the mythos-router:general agent to …"); while it runs, `/tasks` shows its model.

The install follows the default branch. Auto-update is off for third-party marketplaces by default; to receive
releases without running `claude plugin update`, open `/plugin`, then **Marketplaces**, select `mythos-router`,
then **Enable auto-update** ([Keep plugins updated](https://code.claude.com/docs/en/plugins/install#keep-plugins-updated)).

### For a team

To offer the plugin in a shared repository, commit this to its `.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "mythos-router": { "source": { "source": "github", "repo": "developingchet/mythos-router" } }
  },
  "enabledPlugins": { "mythos-router@mythos-router": true }
}
```

Once a person trusts the folder, the marketplace is registered for them, but enabling a plugin in project
settings does not install it ([Require plugins per repository](https://code.claude.com/docs/en/plugins/org#require-plugins-per-repository)).
Each person installs it once, in the clone:

```sh
claude plugin install mythos-router@mythos-router --scope project
```

Options are read from user and managed settings only, never from a project's
([pluginConfigs](https://code.claude.com/docs/en/settings-reference#pluginconfigs)), so a repository cannot
turn routing on for the people who clone it; each person sets their own, or an administrator sets them in
managed settings.

### Configure, update and remove

```sh
claude plugin configure mythos-router@mythos-router   # show the options and which are set
claude plugin update mythos-router@mythos-router      # fetch the latest version; applies next session or after /reload-plugins
claude plugin disable mythos-router@mythos-router     # stop it without removing it
claude plugin enable mythos-router@mythos-router
claude plugin uninstall mythos-router@mythos-router
```

To change an option, use its row in `/config` (the change reloads the plugin at once), or
`/plugin configure mythos-router@mythos-router` in a session. From a shell,
`claude plugin configure mythos-router@mythos-router --values-stdin` reads the values as JSON. See the
[plugin CLI reference](https://code.claude.com/docs/en/plugins/cli-reference).

### Install a release

A marketplace added with `#<tag>` installs the tree of that release. Each
[release](https://github.com/developingchet/mythos-router/releases) is tagged `mythos-router--v<version>`, and
its notes give the exact commands and how to verify the signed zip:

```sh
claude plugin marketplace add developingchet/mythos-router#mythos-router--v<version>
claude plugin install mythos-router@mythos-router
```

To pin an install made from the default branch, remove the marketplace first. Removing it also uninstalls the
plugin and deletes its saved options:

```sh
claude plugin marketplace remove mythos-router
```

### Installing from a clone

```sh
git clone https://github.com/developingchet/mythos-router
claude --plugin-dir ./mythos-router
```

`--plugin-dir` loads it for that session only. To load the clone in every session, add it as a marketplace
and install from it (`claude plugin marketplace add ./mythos-router`, then
`claude plugin install mythos-router@mythos-router`).

## Using it

Nothing changes until a task calls for Mythos. Then:

- **Ask for it.** "Have a Mythos agent review this parser for memory-safety bugs" or "use
  mythos-router:analyst on these decompiler listings". The main agent starts the subagent; your session stays
  on its own model.
- **Let the model choose.** The agent types' descriptions name security research, vulnerability analysis,
  reverse engineering and hard debugging, so an agent may pick them for that work unprompted.
- **Route a stretch of work.** `/mythos-subagents all` before a security review sends every subagent to Mythos;
  `/mythos-subagents off` afterwards. The status line shows `subagents: Mythos (all)` while it is on.
- **Read-only analysis.** `mythos-router:analyst` cannot run commands, edit files or reach the network, which
  suits code or output you don't trust.

A Mythos agent's own subagents run on Mythos too unless given another model; its prompt tells it to hand cheap
searches to a smaller one.

### /mythos-subagents

| Argument | Effect |
| --- | --- |
| `status` (or nothing) | Shows the agent types, the model, the effort level and the routing mode |
| `on` | For this session, general-purpose agents run on Mythos when the caller names no model |
| `all` | For this session, every new subagent, teammate and workflow agent runs on Mythos |
| `off` | For this session, only the agent types run on Mythos |
| `check` | Looks for a newer release and identifies cached results |
| `verify` | Probes the effective model once. A timeout leaves routing unchanged |
| `verify fallback` | If verification fails, probes the configured model and pins it on success |
| `reset` | Clears discovery data and the session pin, and waits a day before automatic discovery |
| `pin [id]` / `unpin` | Pins the current or specified numeric Mythos ID for this plugin session, or resumes normal selection |
| `history on` / `history` / `history off` | Enables, shows or clears the last 20 routing decisions in memory. No prompts or responses are kept |

Status separates configured and effective models, time since the last probe, and each agent's effort
when registration falls back. These controls require the session owner. Verification uses the same
short, potentially billable requests as discovery. Pins and history last until the conversation ends, with
`/clear` or a resume inside the session, or the module reloads.
History records the requested model and the model reported at startup, or a denied start. It excludes prompts and clears when disabled. Check `/tasks` for the running agent. Overlapping probes only update verification status while their request is current.

Forks always inherit the parent's model, and resumed agents keep theirs. Only the session's owner can turn
routing on or run `check`: typed at the prompt, sent through Remote Control or run from an SDK host. Other
agents, channels, schedules and plugins can only turn it off.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `routing` | `off` | The routing mode each session starts in: `off`, `on` or `all` |
| `model` | `claude-mythos-5-2` | The Mythos model ID, `claude-mythos-<major>` or `claude-mythos-<major>-<minor>`. Anything else, a dated, named or provider-prefixed ID included, falls back to the default, with a toast |
| `effort` | `auto` | The effort level of the agent types: `auto` (the model's default), `low`, `medium`, `high`, `xhigh` or `max` |
| `autoUpgrade` | `false` | Check once a day for a newer Mythos release, and use the newest that answers instead of `model` |

### Effort

The options screen of an interactive install asks for `effort` with the other options. An install that kept
the default, a shell install or an update can set it later with `/plugin configure mythos-router@mythos-router`
or the option's row in `/config`. Higher levels use more output tokens, at Mythos prices.

The level applies to `mythos-router:general` and `mythos-router:analyst`. An agent that routing moves to Mythos
keeps the effort its own definition or the caller gives it. An effort the caller passes to one Agent call, and
`CLAUDE_CODE_EFFORT_LEVEL`, take precedence over the option
([Choose an effort level](https://code.claude.com/docs/en/sub-agents#choose-an-effort-level)), and Mythos may not
offer every level. If an agent type cannot be registered again with the level, a toast names it and it runs at
the model's default. `/mythos-subagents status` shows the level in use.

### Staying on the newest Mythos

Claude Code gives plugins no list of available models, so the plugin cannot read which Mythos release is newest.
Two ways to follow new releases:

- Set `model` to the new ID when a release ships.
- Turn on `autoUpgrade`. At the start of a session, at most once a day, the plugin sends a short request (capped
  at 16 output tokens) to the model IDs a newer release would most likely carry, takes the first that answers
  and looks past it the same way, up to four releases at a time. It asks, in order, for the next four minor
  versions, the `.5` release if that is further ahead, and the next major's `.0` and `.1`: after
  `claude-mythos-5-2`, that is `claude-mythos-5-3`, `-5-4`, `-5-5`, `-5-6`, `claude-mythos-6` and
  `claude-mythos-6-1`.
  A release outside that set is not found; set `model` to it. A model that does not exist, refused access,
  a rate limit or a timeout leaves the current one in place. A newer model it finds is announced in a toast,
  kept across sessions, and used while `autoUpgrade` stays on; turning it off goes back to `model`. A new major
  release can be priced differently, so check before leaving this on.

A check is finished once every ID it asked for has answered or been refused. When a request gets neither (no
response, a timeout, a rate limit, a failed sign-in or a server error), or `/clear`, `verify` or `pin`
interrupts the check, the next session start an hour or more later checks again instead of waiting a day.

`/mythos-subagents check` runs the same check at once, says when it did not finish, and with `autoUpgrade` off
reports a newer model without using it. Claude Code logs an `unrecognized_model` line for each ID that does not
exist yet; that is the expected answer.

The agent files name `claude-mythos-5-2`, which applies only if the hooks module does not load.

### When a spawn lands on another model

If a Mythos spawn starts on a different model, a toast names both. A provider's spelling of the same version,
such as `global.anthropic.claude-mythos-5-2` on Amazon Bedrock, is not a different model. The usual causes are
`CLAUDE_CODE_SUBAGENT_MODEL_FORCE`, which overrides every subagent's model including this plugin's
([Environment variables](https://code.claude.com/docs/en/env-vars)), and an account without Mythos access.

## Compatibility

Needs Claude Code 2.1.327 or later. CI checks the plugin against the release pinned in
[`.github/ci/package.json`](.github/ci/package.json). Since the mods API can change between releases,
Dependabot opens a pull request for each new Claude Code release, and the pin moves only once CI passes on it.

Version 0.0.3 was also exercised in an interactive Claude Code 2.1.348 session.
With routing `on`, `/tasks` showed Mythos 5.2 for the dedicated general agent and
general-purpose agent, and Opus 5.5 for Explore. With `all`, Explore used Mythos 5.2.
The main session remained on Opus.

## Known limits

- `on` cannot see which model an agent type defines, so it routes only general-purpose agents. Use `all` to move
  other types such as Explore, and workflow agents.
- A Mythos agent's own subagents inherit Mythos unless they are given another model.
- The `effort` option needs the hooks module. Without it the agent files apply, which set no effort, because a
  plugin option cannot be substituted into an agent file's frontmatter.
- `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` outranks the plugin.
- The release check finds only the IDs listed under [Staying on the newest Mythos](#staying-on-the-newest-mythos).
- If another command already has the name `mythos-subagents`, a toast says so. The agent types, the `routing`
  and `effort` options and the release check work without the command.

## Standards

The repository follows two open standards strictly:

- **[AGENTS.md](https://agents.md).** Instructions for coding agents working on the repository are in
  [AGENTS.md](AGENTS.md), which Claude Code and other agents read as project context.
- **[Agent Skills](https://agentskills.io/specification).** Every skill under `skills/` conforms to the
  specification, and CI checks each one with its reference validator, `skills-ref`, installed from
  PyPI with every package pinned by hash.

The subagent definitions in `agents/` use Claude Code's own
[subagent format](https://code.claude.com/docs/en/sub-agents), which neither standard covers.

## Developing

From a clone of this repository:

```sh
claude --plugin-dir .
claude plugin validate --strict .
claude plugin test .
```

The first interactive `claude --plugin-dir .` writes the API types to `.claude-plugin/types/`, which
`tsconfig.json` extends; until then an editor or `tsc -p .` reports the missing file. The folder is generated
and not committed.

The tests replace the engine beneath the plugin: they record the model each spawn reaches it with, answer
`model.complete` for the release check, and keep the store and clock in memory, so they make no requests.

To release, raise `version` in `.claude-plugin/plugin.json`, add the version to `CHANGELOG.md`, commit, and
run `claude plugin tag . --push`, which names the tag `mythos-router--v<version>` and pushes it. The tag runs
the [Test](.github/workflows/test.yml) workflow, then publishes a GitHub release with the plugin as a zip and a
checksum file, both signed with cosign.

## Support

For usage questions and setup help, see [SUPPORT.md](SUPPORT.md) or open a Question / Support issue. Report
bugs through the issue forms, security problems privately as [SECURITY.md](SECURITY.md) describes, and
problems in Claude Code or Claude Mythos access upstream.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) for the guide for coding agents. Report
security problems privately, as [SECURITY.md](SECURITY.md) describes.

## License

MIT; see [LICENSE](LICENSE).
