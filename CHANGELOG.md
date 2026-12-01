# Changelog

## Unreleased

## 0.3.0 (2026-12-01)

The terminal panel now does everything rex-mcc, its Rex twin, does.

- **Claude Code's status on the title row.** After `mcc usage`, the title row names Claude Code's service status from its component on [status.claude.com](https://status.claude.com): **● Operational** in green, **▲ Degraded** in yellow, **✕ Partial outage** or **✕ Outage** in red, **◆ Maintenance** in cyan, or a dim **? Status unknown** when it can't be read. A wide pane says `● Claude Code operational`; narrower, `● Operational`, then the mark alone. Operational and unknown use only the room the rest of the row leaves; a degraded, outage or maintenance state goes ahead of the summary and the keys. The panel requests `https://status.claude.com/api/v2/components.json` with Node's `fetch` when it opens, then again once the answer is a minute old, and gives up after 10 seconds.
- **Reset times in a narrow pane.** As the pane narrows, the bars go, then the `5h` and `wk` labels (`12%  3h40  81%!  5d16h`), then the 5-hour countdown, so the weekly reset is the last one left (`12%  81%!  5d16h`), then the weekly countdown (`12%  81%!`). Before, the countdowns went before the labels did. The narrowest panes still get `12/81%!`. A stale row's `2h ago` no longer holds back room in the bars view; as in rex-mcc, a narrow pane may cut it.
- **Details view.** `d` (or **d details** in the footer) swaps the bars for when each account was last used, when its login ends, how old its numbers are and when each window resets as a clock time. In a pane about 91 columns or wider, the last use and login end also show beside the bars.
- **Where you work.** A green `►` marks the profile `mcc run` would start in the folder of the focused pane of the panel's tab, as `mcc here` reports it, and follows you from pane to pane within about 2 seconds.
- **API-key profiles** show their estimated spend this month, with a bar of their budget, instead of windows, and never a ⚠ or an `mcc login` line.
- **Devin** shows its daily window as `1d`, its overage balance when above zero, and `devin auth login` when its login has run out.
- **Order and numbers.** Rows are ordered by weekly use, least first, as `mcc usage` sorts them, with API-key profiles last, and each starts with its number.
- **Disk.** The stats are two lines: CPU, memory and disk space, then network and disk read/write speed. A pane narrower than 55 columns gets one line with blinking online and disk-activity dots.
- **Refresh** spins at least briefly, then reads ✓ updated or ✗ failed; a failed refresh leaves a line saying why until one succeeds. The whole right of the title row is the button. A login end found in the Keychain by a refresh is kept.
- **Keys and buttons.** Collapsed, the title row names the keys; expanded, the footer's hints are buttons.
- **Height.** The panel grows to show every account, even past 60% of the split, snaps back when dragged shorter than its accounts, and refits when a pane is added to or closed in the tab or when it crosses 55 columns. Resizing no longer blocks the panel while Herdr answers.
- mcc is looked up again for each cache read and refresh, so a moved mcc is found.
- A login past its end reads `login ended` in the notice, in the panel and the app, instead of `login ends in now`.
- **Herdr app: Claude Code's status and reset times.** The Usage section's title line names Claude Code's service status as the terminal panel does (`● Claude Code operational`, `● Operational`, then the mark alone as the sidebar narrows; on the rail, the mark beside 👁), read from status.claude.com once a minute while the window is on screen. Each row now shows when each window resets and mcc's `!`/`!!`, and narrows as the terminal panel does: the bars go first, then the 5-hour reset time, then the weekly one.
- **Herdr app.** The Usage section orders accounts the same way, shows an API-key profile's spend instead of bars (with no ⚠ or `mcc login` line), Devin's daily window and overage balance, and `devin auth login` for Devin.

## 0.2.0 (2026-11-11)

- **Herdr app.** A Usage section for the Herdr desktop app's left sidebar, under Agents (`herdr-app/mcc-usage`): every mcc account's 5-hour and weekly usage as small bars, with an eye button that shows or hides the values (the section shrinks to its title line), a ↻ button for a live lookup, and tooltips with reset times. `node herdr-app/install.js` copies it and adds it to your layout; `--uninstall` takes it out. Key commands: `mcc-usage.toggle`, `.show`, `.hide`, `.refresh`.
- **Machine stats.** Both the terminal panel and the app's Usage section show this machine's CPU and memory use and its network download/upload rate, updated every 5 seconds without any action (the usage numbers still reread every 30 seconds). Linux reads `/proc`; macOS reads `vm_stat`, `netstat` and `iostat` (memory as Activity Monitor's "Memory Used"). Only physical network interfaces count. A value that can't be read shows `unavailable` and the rest of the section still shows. Collapsed, the panel's title adds the CPU and memory percent; on the app's rail, C, M and N lines show them.

## 0.1.0 (2026-11-03)

First release.

- A pane at the bottom-left of a Herdr tab, under the sidebar's agent list, with the 5-hour and weekly usage of every account mcc manages (`mcc usage --json-v2`): a bar, the percent used and the time until reset, with mcc's `!` (80%+) and `!!` (95%+) marks.
- **↻ refresh** (or `r`) looks every account up live with `mcc usage --all`, only when you ask. Between refreshes the panel rereads mcc's cache every 30 seconds.
- A ⚠ and a line naming the `mcc login` command for an account whose login has expired or ends soon. Numbers older than an hour say how old they are.
- Collapse and expand with a click on the title (or `c`): collapsing gives the pane's rows back to the panes above it; expanding fits the pane to its rows.
- A `bind-key` action that binds `prefix+u`, or the first free key, in Herdr's config.
