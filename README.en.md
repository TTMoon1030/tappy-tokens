<div align="center">

# Tappy Tokens (踢踢)

**A little robot that shows where your Claude Code tokens go**

While a task runs, it is busy at the controls of its flying saucer. Click it to see how many<br>tokens the task used, what that is worth, and how much of your weekly limit is left.

[![Tests](https://github.com/TTMoon1030/tappy-tokens/actions/workflows/test.yml/badge.svg)](https://github.com/TTMoon1030/tappy-tokens/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-ff7a52)](LICENSE)
![macOS, Windows, Linux](https://img.shields.io/badge/macOS%20·%20Windows%20·%20Linux-5f6b7a)

[Install](#install) · [What you see](#what-you-see) · [Privacy](#privacy) · [繁體中文](README.md)

<img src="docs/images/demo-en.webp" width="960" alt="Demo: after a task is sent, Tappy starts flying its saucer while tokens and cost go up; the second tab shows each stage; it waves when it needs an answer and cheers when done">

<sub>Sample data. Tappy and the panel on the right are drawn by the mod's own code; the chat on the left is a simplified mock-up.</sub>

</div>

> The interface comes in English and Traditional Chinese. This is a personal project, not affiliated with or endorsed by Anthropic. Amounts are estimates, not bills.

## What it does

- **Usage per task**: this chat, each task and each stage, updated as it runs.
- **In money you actually pay**: your plan's monthly fee split by weekly usage, or API prices if you pay per token.
- **One robot for all your chats**: see which others are running or waiting for you.
- **Your choice of place and size**: let Tappy fly a saucer, cook or work in an office, and set its size above the prompt box from 50% to 250%.
- **Heads-up on heavy tasks**: a notice for every 5% of the weekly limit one task uses. It never stops a task.
- **Costs no tokens itself**: no model calls, no network, nothing added to your conversation.

![Three states: writing files, waiting for you, done](docs/images/states-en.png)

## Install

Same on macOS, Windows and Linux. You need a [Claude Code](https://code.claude.com/docs) version that supports mods (tested with 2.1.355).

### Easiest: paste this to Claude

Copy the block below, paste it into Claude Code and send it.

```
Please install the Claude Code plugin "Tappy Tokens" ( https://github.com/TTMoon1030/tappy-tokens ).
It shows how many tokens each task uses and what that costs.

1. Run these in order:
   claude plugin marketplace add TTMoon1030/tappy-tokens
   claude plugin install tappy-tokens@tappy-tokens
   If it says plugins or mods aren't supported, run "claude update" and try again.

2. Once it's installed, ask me: "Would you like to give the author a star on GitHub
   as a thank-you?" Wait for my answer before doing anything.
   - If I say yes: if gh is already signed in to GitHub on this computer, run
     gh api -X PUT user/starred/TTMoon1030/tappy-tokens
     and tell me which account it used. If gh is missing or not signed in, don't
     install anything. Just open the project page so I can click Star myself.
   - If I say no or don't answer: skip it and don't ask again.

3. Then tell me how to start: open a new chat, click the little robot above the
   prompt box or type Call TT, and pick my language and Claude plan.
```

### By hand

**1. Install** from your terminal:

```
claude plugin marketplace add TTMoon1030/tappy-tokens
```

```
claude plugin install tappy-tokens@tappy-tokens
```

**2. Start a new conversation.** Tappy sits above the prompt box.

**3. Click it**, or type `Call TT` in the prompt box (`/tappy` works too, and neither uses tokens). The first time, pick your language and your plan (Pro, Max, Ultra, or API for pay-per-token) so the amounts are right. You can change both later in Settings.

<details>
<summary>Other ways to install, update, uninstall</summary>

- **Inside a terminal Claude Code session**: `/plugin install tappy-tokens --marketplace TTMoon1030/tappy-tokens`
- **Desktop app, Code tab**: click **+** next to the prompt box → **Plugins** → **Add marketplace**, enter `TTMoon1030/tappy-tokens`, then **Add plugin**.
- **Update**: run `claude plugin marketplace update tappy-tokens`, then `claude plugin update tappy-tokens@tappy-tokens`, and start a new conversation. In chats that are already open, Tappy says a new version is ready: open the panel, press the button, then Enter, and there's no need to reopen them. (Versions before 1.4.0 don't say so. Send `/reload-plugins` in the chat instead.) The version is at the bottom of Settings.
- **Fully automatic updates** (optional): new versions install themselves and open chats switch over, with nothing to press. Paste this to Claude:

  ```text
  Please set tappy-tokens to update automatically. Back up ~/.claude/settings.json first, then merge these in and leave everything else alone:
  1. In extraKnownMarketplaces, give tappy-tokens "autoUpdate": true (add the entry if it's missing: source github, repo TTMoon1030/tappy-tokens)
  2. In env, add CLAUDE_CODE_PLUGIN_DIRS = <full path of my home folder>/.claude/plugins/marketplaces/tappy-tokens, CLAUDE_CODE_PLUGIN_DIR_WATCH = "1" and FORCE_AUTOUPDATE_PLUGINS = "1"
  If CLAUDE_CODE_PLUGIN_DIRS already has a value, ask me first. Check that the folder exists, and that the JSON is valid when you're done.
  ```

  Then quit Claude completely and open it again. It checks for a new version within 10 minutes of the first message in each chat. `FORCE_AUTOUPDATE_PLUGINS` applies to every plugin, so other plugin sources with auto-update on will update too.
- **Uninstall**: `claude plugin uninstall tappy-tokens@tappy-tokens`. Your usage history stays in `~/.claude/tappy-tokens/`; delete that folder if you don't want it.

</details>

## What you see

![The panel: home, this conversation, this week](docs/images/panel-en.png)

| Tab | Shows |
| --- | --- |
| **Home** | What is happening now, usage of this task and chat, other chats, weekly limit left |
| **This chat** | Usage of every task and stage; compact the chat with one click when it gets too long |
| **Week** | Usage per chat and per day, up to three weeks back; whether another plan would be enough |
| **Settings** | Language, plan, currency, Tappy’s place, where it sits, how big it is, when to warn you |

**New** is what Claude wrote or read for the first time. **Re-read** is the earlier chat, read again at every step. Most of a long chat is re-reading, at a much lower price, so the two are shown separately.

### What Tappy is telling you

![Tappy's ten faces](docs/images/faces-en.webp)

### Give Tappy a different place

![Tappy busy in a flying saucer, a kitchen and an office](docs/images/places.png)

Go to **Settings** → **Tappy’s place** and pick **Flying saucer**, **Cooking** or **Office**. In the kitchen, Tappy chops, tosses the wok and stirs the soup while your task is cooking, then serves the dish when it’s done. It changes right away, and other open chats follow within about 15 seconds. The light in the office follows the time of day.

### Make Tappy bigger or smaller

<img src="docs/images/size-en.webp" width="960" alt="Pressing Large, Huge, Small, Medium and + in Settings; Tappy and the text next to it change size right away">

Press Tappy to open the panel → **Settings** → **Tappy’s size**:

- Pick **Small, Medium, Large or Huge**, then fine-tune with **−** and **+**, 10% per press.
- It changes right away and is remembered. Other open chats follow within about 15 seconds.
- Tappy can also be a small floating widget, which uses the same size, or be hidden.

> The width of the panel on the right belongs to Claude Code: drag its edge with the mouse. Terminals can't show pictures, so Tappy is a text face there, such as `[•‿•]`, with no size to set.

## Privacy

- No network access. Nothing leaves your computer.
- **Reads** the transcripts in `~/.claude/projects/` to count tokens and fill in older conversations.
- **Writes** `~/.claude/tappy-tokens/`: token counts, amounts, project folder names, the first 80 characters of each task, and which version each chat runs.
- Runs `/compact` only when you press “Compact this chat”.

## How accurate is it?

It is an estimate. Anthropic doesn't publish weekly limits as numbers, so this uses third-party measurements and corrects them with the percentage your account reports. Details: [how it works](docs/how-it-works.en.md).

## Develop

```
claude plugin validate .
claude plugin test .
claude --plugin-dir .        start a session with this folder's version
```

- Prices: `hooks/prices.ts`. Plan fees and weekly limits: `hooks/plans.ts`.
- Interface text: both languages sit side by side in the code, as `say('中文', 'English')`. See `hooks/lang.ts`.
- The character and its animation: [how Tappy was made](docs/character.en.md).

[Reporting a problem](https://github.com/TTMoon1030/tappy-tokens/issues)? Include your operating system, `claude --version`, and a screenshot with personal details covered.

## License

[MIT](LICENSE). Claude and Claude Code are trademarks of Anthropic. The presentation was inspired by [ccusage](https://github.com/ccusage/ccusage), [Claude-Code-Usage-Monitor](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor), [AgentLimits](https://github.com/Nihondo/AgentLimits) and [ccseva](https://github.com/Iamshankhadeep/ccseva); none of their code is used.
