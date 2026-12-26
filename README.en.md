<div align="center">

# Tappy Tokens (踢踢)

**A little robot that shows where your Claude Code tokens go**

While a task runs, it types frantically across several devices. Click it to see how many<br>tokens the task used, what that is worth, and how much of your weekly limit is left.

[![Tests](https://github.com/TTMoon1030/tappy-tokens/actions/workflows/test.yml/badge.svg)](https://github.com/TTMoon1030/tappy-tokens/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-ff7a52)](LICENSE)
![macOS, Windows, Linux](https://img.shields.io/badge/macOS%20·%20Windows%20·%20Linux-5f6b7a)

[Install](#install) · [What you see](#what-you-see) · [Privacy](#privacy) · [繁體中文](README.md)

<img src="docs/images/demo-en.webp" width="960" alt="Demo: after a task is sent, Tappy starts typing while tokens and cost go up; the second tab shows each stage; it waves when it needs an answer and cheers when done">

<sub>Sample data. Tappy and the panel on the right are drawn by the mod's own code; the chat on the left is a simplified mock-up.</sub>

</div>

> The interface comes in English and Traditional Chinese. This is a personal project, not affiliated with or endorsed by Anthropic. Amounts are estimates, not bills.

## What it does

- **Usage per task**: this chat, each task and each stage, updated as it runs.
- **In money you actually pay**: your plan's monthly fee split by weekly usage, or API prices if you pay per token.
- **One robot for all your chats**: see which others are running or waiting for you.
- **Heads-up on heavy tasks**: a notice for every 5% of the weekly limit one task uses. It never stops a task.
- **Costs no tokens itself**: no model calls, no network, nothing added to your conversation.

![Three states: writing files, waiting for you, done](docs/images/states-en.png)

## Install

Same on macOS, Windows and Linux. You need a [Claude Code](https://code.claude.com/docs) version that supports mods (tested with 2.1.355).

**1. Install** from your terminal:

```
claude plugin marketplace add TTMoon1030/tappy-tokens
```

```
claude plugin install tappy-tokens@tappy-tokens
```

**2. Start a new conversation.** Tappy sits above the prompt box.

**3. Click it**, or type `/tappy`. The first time, pick your language and your plan (Pro, Max, Ultra, or API for pay-per-token) so the amounts are right. You can change both later in Settings.

<details>
<summary>Other ways to install, update, uninstall</summary>

- **Inside a terminal Claude Code session**: `/plugin install tappy-tokens --marketplace TTMoon1030/tappy-tokens`
- **Desktop app, Code tab**: click **+** next to the prompt box → **Plugins** → **Add marketplace**, enter `TTMoon1030/tappy-tokens`, then **Add plugin**.
- **Update**: run `claude plugin marketplace update tappy-tokens`, then `claude plugin update tappy-tokens@tappy-tokens`, and start a new conversation. The version is at the bottom of Settings.
- **Uninstall**: `claude plugin uninstall tappy-tokens@tappy-tokens`. Your usage history stays in `~/.claude/tappy-tokens/`; delete that folder if you don't want it.

</details>

## What you see

![The panel: home, this conversation, this week](docs/images/panel-en.png)

| Tab | Shows |
| --- | --- |
| **Home** | What is happening now, usage of this task and chat, other chats, weekly limit left |
| **This chat** | Usage of every task and stage; compact the chat with one click when it gets too long |
| **Week** | Usage per chat and per day, up to three weeks back; whether another plan would be enough |
| **Settings** | Language, plan, currency, where Tappy sits, when to warn you |

**New** is what Claude wrote or read for the first time. **Re-read** is the earlier chat, read again at every step. Most of a long chat is re-reading, at a much lower price, so the two are shown separately.

### What Tappy is telling you

![Tappy's ten faces](docs/images/faces-en.webp)

## Privacy

- No network access. Nothing leaves your computer.
- **Reads** the transcripts in `~/.claude/projects/` to count tokens and fill in older conversations.
- **Writes** `~/.claude/tappy-tokens/`: token counts, amounts, project folder names, and the first 80 characters of each task.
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
