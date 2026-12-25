# Tappy Tokens (踢踢)

[繁體中文](README.md)

A little robot that shows where your Claude Code tokens go. While a task runs, it types frantically across several devices. Click it to see how many tokens the task used, what that is worth, and how much of your weekly limit is left.

![Tappy typing at a curved desk](docs/images/busy.gif)

- **Usage per task**: this conversation, each task and each stage, updated as it runs.
- **In money you actually pay**: your plan's monthly fee split by weekly usage, or API prices if you pay per token.
- **One robot for all conversations**: see which others are running or waiting for you.
- **Heads-up on heavy tasks**: a notice for every 5% of the weekly limit one task uses. It never stops a task.
- **Costs no tokens itself**: no model calls, no network, nothing added to your conversation.

![The panel](docs/images/panel.png)

> **The interface is in Traditional Chinese only for now.** This is a personal project, not affiliated with or endorsed by Anthropic. Amounts are estimates, not bills.

## Install

Same on macOS, Windows and Linux. You need a [Claude Code](https://code.claude.com/docs) version that supports mods (tested with 2.1.355).

In a terminal Claude Code session:

```
/plugin install tappy-tokens --marketplace TTMoon1030/tappy-tokens
```

Or from your shell:

```
claude plugin marketplace add TTMoon1030/tappy-tokens
claude plugin install tappy-tokens@tappy-tokens
```

In the desktop app's Code tab: click **+** next to the prompt box → **Plugins** → **Add marketplace**, enter `TTMoon1030/tappy-tokens`, then **Add plugin**.

Then **start a new conversation**. Click the robot above the prompt box, or type `/tappy`, to open the panel. Pick your plan the first time (Pro, Max, Ultra, or 「API 付費」 for pay-per-token) so the amounts are right. You can switch to US dollars in 「設定」 (Settings).

Update: `claude plugin marketplace update tappy-tokens`, then `claude plugin update tappy-tokens@tappy-tokens`.
Uninstall: `claude plugin uninstall tappy-tokens@tappy-tokens`. Your usage history stays in `~/.claude/tappy-tokens/`; delete that folder if you don't want it.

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
