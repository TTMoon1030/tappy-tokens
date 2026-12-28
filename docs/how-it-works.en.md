[繁體中文](how-it-works.md)

# How it works and how the numbers are calculated

## One robot for all your chats

You can see what your other chats are doing from here:

- When this chat is idle and another chat is waiting for you, Tappy raises its hand on that chat's behalf and says which chat is waiting for you.
- When this chat is busy, a short note is added at the end, saying for example that 1 more is waiting for you or 2 more are running.
- Chats go by their name in the sidebar. A chat without a name uses its first message.
- “Other chats” on Home lists what each one is doing, with the ones waiting for you at the top. Finished chats stay listed for 5 more minutes. Click a title to see how much it used (a mod has no way to jump straight to that chat).

How it's done: each chat writes its own status to a small file in `~/.claude/tappy-tokens/live/`, and the chats check each other's files every 5 seconds. This only works between chats on the same computer that have Tappy loaded. The file is deleted when a chat goes idle or closes. A chat that crashed drops off the list after two and a half minutes.

## The everyday view: see where tokens go

- **Home**: Tappy in its place: a flying saucer, a kitchen or an office, picked in Settings (it keeps busy while a task runs, stops and waves next to a red exclamation mark when it’s your turn, and cheers when it’s done), tokens used by this task and by the whole chat, which stage it has reached, other chats, the weekly limit gauge (how much is left this week and whether it will last until the reset), and how much you used today. The Chinese interface compares today's cost to iced Americanos at NT$50 each; the English interface uses an iced coffee at US$4.
- **This chat**: total usage, how long the chat is (how much each step has to re-read), and usage per task. Click a task to see how many steps **each stage** took, how much it used and its share, plus the stages still to come. If a task used at least twice as much as your usual task, it says so.
- **Week**: counted from the last limit reset, the total for all chats and the usage of **each chat** (scheduled runs with the same name are combined into one row); whether the usage went to Claude itself or to the subagents it sent out (when subagents use a lot, it works out how much switching them to Sonnet would save); how much of your account's usage came from this computer; usage per day; and whether another plan would be enough. Click a chat to see its tasks and stages. At the top you can go back to **last week, 2 weeks ago and 3 weeks ago**, with a comparison to the week before (if this week isn't over, it compares with the same point last week, and only once a full day has passed since the reset).
- **Settings**: plan, currency, Tappy’s place (flying saucer, kitchen or office), where Tappy sits, how big Tappy is (50% to 250%, picture and text together), and how much usage triggers a warning.

The interface comes in Traditional Chinese and English, and you can switch in Settings. The first run guesses from your computer's locale and time zone. Stored usage records are the same in both languages.

**It warns you about heavy usage.** Each time a single task uses another 5% of your weekly limit (you can change this to 2% or 10%, or turn it off), a message appears in the corner of the screen. A system notification is sent only if you have been away for more than a minute. Tasks past the threshold also show their share on the button, on Home and in the list of other chats. Subagent usage counts toward the task that sent them out. It only warns you. It never stops a task by itself.

**One click compacts a chat that has grown too long.** When a chat holds more than 300,000 tokens and nothing is running, Home and “This chat” show “Compact this chat”. It does the same thing as `/compact`: Claude condenses the earlier part into a summary and carries on from there. Every step after that re-reads much less, but some detail may be lost, and compacting uses some of your limit too. For every additional 300,000 tokens, it reminds you once when a task finishes (unless you turned warnings off). The code is in `hooks/tidy.ts`. The warning thresholds are calculated in `hooks/alarm.ts`.

**After an update, open chats offer the new version.** Every 15 seconds Tappy looks at the version on disk (it only reads a file, never the network). When it has changed, the panel shows “Switch to the new version”: the button puts `/reload-plugins` in the prompt box, you press Enter, and the chat carries on. If you have unsent text there, it is left alone. The desktop app only accepts `/reload-plugins` when you send it yourself, so Tappy can't switch for you. To make it automatic, add the folder to `env` in `~/.claude/settings.json`: `CLAUDE_CODE_PLUGIN_DIRS` is the folder path and `CLAUDE_CODE_PLUGIN_DIR_WATCH` is `1`. Open chats then switch as soon as the files change. To have new versions fetched automatically too, see “Fully automatic updates” in the [README](../README.en.md).

**Chats on different versions can stay open together.** All chats share one set of settings, but an open chat may still run an older version. So settings a version doesn’t recognize are skipped, and values are saved in a form older versions understand (`hooks/kept.ts`). If the panel can’t be drawn, it says why and offers a “Reload Tappy” button instead of going blank. When a chat loads Tappy, it notes its version in `~/.claude/tappy-tokens/open/`, so you can tell which chats haven’t switched yet.

**Look at new and re-read tokens separately.** “New” is what Claude wrote or read for the first time. “Re-read” is the earlier chat, which has to be read again at every step. In a long chat, more than 90% is re-reading, at a much lower price, so the total alone gives the wrong idea of how much work was done.

**How stages are split**: if Claude made a list of steps (the desktop app's list, TodoWrite or TaskCreate), the stages follow that list, and everything before the list is grouped as “Getting oriented”. If there is no list, stages follow what Claude was doing (reading files, editing files, running commands, writing the answer). Subagents count toward the stage that sent them out. Older tasks are filled in from the chat transcript; if the transcript is gone, they can't be split into stages. When Claude forgets to update its list, usage stays with the stage that hasn't been checked off yet.

To see the four kinds of tokens, unit prices, the exchange rate and the conversion method, press **Full data** in Settings. Your choice is remembered; press “Simple view” to switch back. The next section, “What's in the panel”, describes the full data view.

## What's in the panel

- **This chat**: the total cost and its share of your weekly limit. The ring on the right shows how much of the limit your whole account has used this week. Every task has a cost and a percentage too. Click a title to expand the details: tokens × price per million = cost, split into output, cache write, cache read and input.
- **All chats** (this whole page covers only the last 30 days): cost for today, 7 days and 30 days, a daily bar chart (14 days), and 30 chats (sorted by most recent or highest cost). Scheduled runs with the same name are combined into one row. Click a title to see the tasks inside. “Add the last 30 days” reads every older chat that hasn't been recorded yet in one go (891 chats took about 35 seconds in a test).
- **Settings**: show amounts by plan fee (the default) or API prices, NT$ or US$, the exchange rate, your plan and its weekly total, and the official unit prices of each model.

The layout follows Apple's design principles: the most important number is the largest, details appear only when you open them, and color is used only for data. Keep to this direction when changing the layout.

You can type `/tt` (or `/tappy`, or `Call TT`) in the prompt box at any time to open and refresh the panel. If it is already open, it closes and opens again. `Call TT` only counts when it is the whole message (any capitalization or spacing); inside a longer message it goes to Claude as usual. Tappy stops the message before it reaches the model, so it uses no tokens. The same words sent by another chat, a schedule or a plugin don't count. The desktop app shows a stopped message in a red box as a prompt blocked by a hook; that isn't an error. `/tt` is a regular command, so nothing is blocked.

## This week's pace

The ring shows how much of the limit your account has used this week, and the gray mark shows how much of the week has passed. If the arc is past the mark, you are using your limit faster than time is passing: orange means slightly faster, red means 10 percentage points or more ahead. After one full day, it estimates how much you will have used by the reset, or when you will run out. When less than 20% is left, the button above the prompt box says so too.

## How up to date it is

- **This chat**: updates each time Claude finishes a step (one model response), without waiting for the task to end. The running time updates every 15 seconds.
- **All chats**: checked every 15 seconds while the panel is open and recalculated only if there is new usage. Usage from other chats is at most about half a minute behind.
- **Your account's weekly %**: updates with the latest model response in this chat.

## How costs are calculated

- The token count of each step comes from the API and is multiplied by [Anthropic's official prices](https://platform.claude.com/docs/en/about-claude/pricing).
- Web search fees, compacting a chat and the fast mode surcharge don't show up in individual steps. They are found by comparing with Claude Code's own total (the number in `/cost`), and the difference is listed as “Search, compacting, etc.”
- This is an estimate based on API prices, not a bill. If you are on a subscription plan, usage within the plan is not charged separately.

## How the plan fee is split

```
share of weekly limit = cost at API prices ÷ weekly total
cost by plan fee      = share × weekly fee (monthly fee × 12 ÷ 365.25 × 7)
```

| Plan | Monthly fee | Weekly total (at API prices) |
| --- | --- | --- |
| Pro | US$20 | US$213 |
| Max | US$100 | US$785 |
| Ultra | US$200 | US$2,045 |

- Monthly fees come from the [official plans page](https://claude.com/pricing). For weekly totals, only the multiples between plans are officially published. The numbers in the table are medians from [third-party measurements](https://wokey.ai/claude-usage-limits), and you can replace them with your own in the panel.
- The weekly total corrects itself. If your account says X% is used, the usage recorded on this computer divided by X% is the least your weekly total can be. If that is higher than the number in the table, it is used instead, and all plans are scaled up together. No correction is made when your account has used less than 5% or has already reached its limit, and a number you entered yourself takes priority.
- During an official promotion, usage counts as half (the 2026 holiday promotion runs until 8 a.m. Taiwan time on January 4, 2027). This is included automatically. Add future promotions to `OFFERS` in `hooks/plans.ts`.
- This is only an estimate. How the limit is actually counted has not been published, and measurements suggest cache reads barely count toward it, so tasks with a lot of cache reads will be overestimated. Fable also has its own weekly limit, which is not tracked separately here.
- If you don't use up your limit, all tasks added together will come to less than the weekly fee.
- Expanding a task shows what percentage of the weekly limit the same usage would be on Pro, Max and Ultra. “All chats” makes the same comparison once, using the last 7 days. The Pro plan doesn't include Fable. Tasks that used Fable are marked, but the 7-day comparison doesn't separate them out.
- To check the numbers yourself: after using only this computer for a while, take this week's total at API prices (count half during a promotion) and divide it by the percentage of the weekly limit used, as shown in the panel. The result is your account's weekly total. It is only accurate once usage reaches 10% or more, and usage from other computers and the chat apps draws on the same limit.

## What it uses itself

- It makes no model calls and adds nothing to your chat, so it costs no tokens and uses none of your limit.
- While the panel is closed, it only saves data. It doesn't redraw or re-read anything.
- Chart entrance animations play once, when the panel opens. Tappy's movements are built into the image and played by the display itself, so the code doesn't have to keep redrawing. When Tappy is ready, it only blinks now and then, and when it is asleep it doesn't move at all. Nothing plays when your system is set to reduce motion.

## When a new model comes out or prices change

Edit `hooks/prices.ts` and update `CHECKED_ON` in it. Plan fees and weekly totals are in `hooks/plans.ts`. If a model isn't in the price table, the panel says so and uses Claude Code's own estimate for the cost in the meantime.

## Where data is stored

In `~/.claude/tappy-tokens/`, one file per chat, containing token counts, costs and the first 80 characters of each task. It stays on this computer. Nothing is uploaded, and two computers don't sync with each other.

## Known limitations

- Tasks from before the panel was installed are filled in from the chat transcript when you open that chat. The transcript is not a public format, so `hooks/transcript.ts` may need changes if a future version changes it.
- Filled-in data can't see these extra costs, such as search fees, so it is slightly lower than the actual amount.
- Transcripts of any size are filled in. Opening the panel checks for missing records (from an earlier fill that didn't finish, or from chats run somewhere without the panel) and fills them in automatically in the background, at most once an hour. Large chats of several GB take a minute or two, and the Week page shows the progress.
- Before December 26, 2026, there was an 80 MB cap. It happened to skip the chats that used the most, so totals came out about 80% too low. When changing this part, check the results chat by chat against the transcripts in `~/.claude/projects`, not just the small chats.
