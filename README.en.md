<div align="center">

# Tappy Tokens (踢踢)

**A little robot that shows where your Claude Code tokens go**

While a task runs, it types frantically across several devices. Click it to see how many<br>tokens the task used, what that is worth, and how much of your weekly limit is left.

[![Tests](https://github.com/TTMoon1030/tappy-tokens/actions/workflows/test.yml/badge.svg)](https://github.com/TTMoon1030/tappy-tokens/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-ff7a52)](LICENSE)
![macOS, Windows, Linux](https://img.shields.io/badge/macOS%20·%20Windows%20·%20Linux-5f6b7a)

[Install](#install) · [What you see](#what-you-see) · [Privacy](#privacy) · [繁體中文](README.md)

<img src="docs/images/demo.webp" width="960" alt="Demo: after a task is sent, Tappy starts typing while tokens and cost go up; the second tab shows each stage; it waves when it needs an answer and cheers when done">

<sub>Sample data. Tappy and the panel on the right are drawn by the mod's own code; the chat on the left is a simplified mock-up.</sub>

</div>

> **The interface is in Traditional Chinese only for now.** This is a personal project, not affiliated with or endorsed by Anthropic. Amounts are estimates, not bills.

## What it does

- **Usage per task**: this conversation, each task and each stage, updated as it runs.
- **In money you actually pay**: your plan's monthly fee split by weekly usage, or API prices if you pay per token.
- **One robot for all conversations**: see which others are running or waiting for you.
- **Heads-up on heavy tasks**: a notice for every 5% of the weekly limit one task uses. It never stops a task.
- **Costs no tokens itself**: no model calls, no network, nothing added to your conversation.

![Three states: writing files, waiting for you, done](docs/images/states.png)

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

**3. Click it**, or type `/tappy`. Pick your plan the first time (Pro, Max, Ultra, or 「API 付費」 for pay-per-token) so the amounts are right. You can switch to US dollars in 「設定」 (Settings).

<details>
<summary>Other ways to install, update, uninstall</summary>

- **Inside a terminal Claude Code session**: `/plugin install tappy-tokens --marketplace TTMoon1030/tappy-tokens`
- **Desktop app, Code tab**: click **+** next to the prompt box → **Plugins** → **Add marketplace**, enter `TTMoon1030/tappy-tokens`, then **Add plugin**.
- **Update**: run `claude plugin marketplace update tappy-tokens`, then `claude plugin update tappy-tokens@tappy-tokens`, and start a new conversation. The version is at the bottom of 「設定」 (Settings).
- **Uninstall**: `claude plugin uninstall tappy-tokens@tappy-tokens`. Your usage history stays in `~/.claude/tappy-tokens/`; delete that folder if you don't want it.

</details>

## What you see

![The panel: home, this conversation, this week](docs/images/panel.png)

| Tab | Shows |
| --- | --- |
| 首頁 **Home** | What is happening now, usage of this task and conversation, other conversations, weekly limit left |
| 這個對話 **This conversation** | Usage of every task and stage; one-click tidy-up when it gets too long |
| 本週 **This week** | Usage per conversation and per day, up to three weeks back; whether another plan would be enough |
| 設定 **Settings** | Plan, currency, where Tappy sits, when to warn you |

新內容 (**new**) is what Claude wrote or read for the first time. 重讀前文 (**re-read**) is the earlier conversation, read again at every step. Most of a long conversation is re-reading, at a much lower price, so the two are shown separately.

![Tappy's ten faces](docs/images/faces.webp)

<sub>Idle · thinking · working · reading · subagents helping<br>waiting for you · done · stopped early · weekly limit running low · asleep</sub>

## Privacy

- No network access. Nothing leaves your computer.
- **Reads** the transcripts in `~/.claude/projects/` to count tokens and fill in older conversations.
- **Writes** `~/.claude/tappy-tokens/`: token counts, amounts, project folder names, and the first 80 characters of each task.
- Runs `/compact` only when you press 「整理這個對話」 (Tidy this conversation).

## How accurate is it?

It is an estimate. Anthropic doesn't publish weekly limits as numbers, so this uses third-party measurements and corrects them with the percentage your account reports. Details (in Chinese): [how it works](docs/how-it-works.md).

## Develop

```
claude plugin validate .
claude plugin test .
claude --plugin-dir .        start a session with this folder's version
```

Model prices are in `hooks/prices.ts`, plan fees and limits in `hooks/plans.ts`. An English interface would be a very welcome contribution.

## License

[MIT](LICENSE). Claude and Claude Code are trademarks of Anthropic. The presentation was inspired by [ccusage](https://github.com/ccusage/ccusage), [Claude-Code-Usage-Monitor](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor), [AgentLimits](https://github.com/Nihondo/AgentLimits) and [ccseva](https://github.com/Iamshankhadeep/ccseva); none of their code is used.
