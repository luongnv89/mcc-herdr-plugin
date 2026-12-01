# mcc-herdr-plugin

A [Herdr](https://herdr.dev) plugin that shows the 5-hour and weekly Claude Code usage
of every account [mcc](https://github.com/luongnv89/mcc) manages, and the spend of its API-key profiles, in a
small pane at the bottom-left of the tab, right under the sidebar's agent list. The pane also shows
this machine's CPU, memory, disk space, network speed and disk read/write speed.

```
 ▾ mcc usage ● Claude Code operational                                  updated 4m ago  ↻ refresh
 cpu 12% · mem 27.0/32.0 GB · disk 822.1/926.4 GB 89%
 net ↓1.2 MB/s ↑40 KB/s · io r 12 MB/s w 3.1 MB/s
─────────────────────────────────────────────────────────────────────────────────────────────────
 1 csdaisy  5h ░░░░░░░░░░░░░░░░░░░░   0%           wk ███░░░░░░░░░░░░░░░░░  13%   21h57  ⚠ 1h ago
 2 default  5h █░░░░░░░░░░░░░░░░░░░   5%   3h17    wk ███░░░░░░░░░░░░░░░░░  17%   4d4h
►3 work     5h █████░░░░░░░░░░░░░░░  25%   1h27    wk █████░░░░░░░░░░░░░░░  24%   6d0h
 4 devin    1d ····················    —           wk ███████████░░░░░░░░░  54%   3d4h
 5 api      api ██░░░░░░░░░░░░░░░░░ est. $4.60 this month of $50.00 budget (9%)
 csdaisy: login expired · mcc login csdaisy
 devin: overage balance $3.50
 r refresh · c collapse · q close · d details
```

It works in both Herdrs: the terminal one (`herdr`, a plugin, below) and the desktop
app (Herdr.app, a sidebar section, see [Herdr app](#herdr-app)). The terminal panel is
the Herdr twin of [rex-mcc](https://github.com/luongnv89/rex-extensions/tree/main/mcc),
the same panel for Rex, and does what it does.

Press `d` for the details: what else mcc knows about each account, in place of the bars.

```
 1 csdaisy  seen now   login —       upd 1h    5h —          wk 19:57     ⚠
 2 default  seen 1d    login —       upd 4m    5h 01:17      wk Sun 02:00
►3 work     seen 15m   login 6d0h    upd 4m    5h 23:27      wk Mon 22:00
 4 devin    seen —     login —       upd 4m    1d —          wk Sat 02:00
 5 api      seen 1m    login —       upd —     api $4.60 of $50.00 (9%)
```

The rows are in order of weekly use, least first, as `mcc usage` sorts them by default.
Devin is included. An account without a weekly number comes after those with one, and
API-key profiles come last. Each row starts with its number in that order and shows a
bar, the percent used and the time until the window resets. As the pane narrows, the
bars go first, then the `5h` and `wk` labels (the 5-hour window is always the first
column, the weekly one the second), then the 5-hour countdown, then the weekly one, so
a narrow pane still shows when the week resets: `12%  3h40  81%!  5d16h`, then
`12%  81%!  5d16h`, then `12%  81%!`. As in `mcc usage`, `!` marks 80% or more and
`!!` marks 95% or more. The default account's name is in cyan.

A green `►` in place of the row's leading space marks the profile `mcc run` would
start in the folder of the pane you work in. That's the focused pane of the panel's
tab, or the last one while the panel has focus. The panel asks `mcc here`, which
reports the project default set on that folder with `mcc project set`, or inherited
from a parent folder. The mark moves within about 2 seconds when you focus another pane
or `cd` elsewhere. A project default you set or remove shows at the next 30-second
cache read. That's not always the cyan account: cyan is the one mcc uses where no
folder sets a default. Where none applies, no row is marked. Nothing is marked when mcc
isn't found, `mcc here` fails, or the profile it names isn't in the table.

A ⚠ marks an account whose last live lookup failed or whose login ends soon, with a
line under the table naming the `mcc login` command that fixes it. When an account's
numbers are more than an hour old, its row says how old they are.

[Devin](https://devin.ai) shows in mcc when the Devin CLI is signed in. It has a daily
window instead of a 5-hour one: its row says `1d`, with a dash when its plan hides
that window. When its overage balance is above zero, a line under the table shows it.
A Devin login that has run out names `devin auth login`, since mcc never touches that
login.

An **API-key profile** (`mcc add ALIAS --api-key-…`) is billed by the Anthropic API
instead of a Claude subscription, so it has no 5-hour or weekly window. Its row says
`api` and shows mcc's estimate of what it spent this month on this machine. mcc gets
that from what Claude Code reports to its statusline and shows it as `mcc usage` does:
`est. $4.60 this month of $50.00 budget (9%)`. With a budget (`--budget`, or
`mcc config set profiles.ALIAS.api_budget_usd`), a bar shows how much of it is spent:
green, yellow from 80% and red from 95%. Before its first session it says `no cost
recorded yet`. Narrower panes get shorter forms. The percent carries mcc's `!` from
80% of the budget and `!!` from 95%. Where the percent doesn't fit, the amount keeps
the mark. An API-key profile has no Claude login, so it never gets a ⚠ or an
`mcc login` line. A refresh doesn't look it up: the spend is local.

When the pane is wide enough (about 91 columns or more), each row also says, after its
windows, when the account was last used (`seen 7m`) and how long before its login runs
out (`login 6d0h`, yellow when it ends soon). These are `mcc usage`'s LAST ACTIVE and
LOGIN ENDS columns. A column shows only when some account has a value for it. In a
narrower pane, press `d`.

**Details** (`d`) swaps each row's bars for:

- the same last use and login end;
- how old its numbers are (`upd 4m`, yellow past an hour);
- when each window resets, as a clock time (`5h 13:10`, `wk Fri 18:00`).

As the pane narrows, they're dropped from the end of that list, so in a pane 51 columns
wide the reset times go first. The panel's height doesn't change. Press `d` again for
the bars.

Two lines under the title show this machine. The first has its CPU, memory and disk
space use (green, yellow from 80%, red from 95%). The second has how fast it's
receiving (↓) and sending (↑) over the network, and how fast its disks read (`r`) and
write (`w`). A value it can't read says `unavailable`; the rest still show.

In a pane narrower than 55 columns, the two lines become one: the percents, then two
dots instead of the speeds, as in `cpu 17% · mem 80% · disk 89% · net ● · io ●`.
`net ●` blinks green while this machine is online, or is a red `net ○` when it's
offline. `io ●` blinks green while the disks read or write, and is dim when they're idle.
Narrower still, the disk goes first, then the io dot, then the net dot.

## Install

You need Node 20 or later, Herdr 0.9.5 or later, and [mcc](https://github.com/luongnv89/mcc) on your `PATH`. If Herdr's
server can't find `mcc`, set `MCC_BIN` to its full path. For Claude Code's status, the
machine Herdr runs on needs HTTPS access to `status.claude.com`; without it, the status
shows as unknown and the rest of the panel works as before.

```bash
herdr plugin install luongnv89/mcc-herdr-plugin
```

To update, run `herdr plugin update mcc-herdr-plugin`. To remove it, run
`herdr plugin uninstall mcc-herdr-plugin`.

Then bind a key to it:

```bash
herdr plugin action invoke mcc-herdr-plugin.bind-key
```

This adds `prefix+u` to `~/.config/herdr/config.toml` and reloads the config. If
`prefix+u` is taken, it uses the first free `prefix+` letter instead, and it says which
key it picked. If the panel already has a key, it changes nothing. It saves the old
config as `config.toml.bak-mcc-herdr-plugin`. To choose the key yourself, run
`node bind-key.js prefix+x` in the plugin folder (`herdr plugin list` shows
where that is), or add the binding by hand and run
`herdr server reload-config`:

```toml
[[keys.command]]
key = "prefix+u"
type = "plugin_action"
command = "mcc-herdr-plugin.toggle"
description = "mcc usage panel"
```

Herdr plugins can't declare keys in their manifest, so linking or installing the
plugin doesn't bind one. Without a key, run `herdr plugin action invoke mcc-herdr-plugin.toggle`.

## Use

| Key or click | Does |
| --- | --- |
| `r`, or click **↻ refresh** (expanded, anywhere right of the title) | Look every account's usage up live. The button spins while it runs, then reads ✓ updated or ✗ failed; a failed refresh leaves a line saying why until one succeeds |
| `c`, Enter, or click the title (collapsed, also the summary) | Collapse or expand |
| `d`, or click **d details** in the footer (expanded) | Switch between the bars and the details |
| `↑` `↓`, `j` `k`, or the wheel | Scroll when the accounts don't fit |
| `q` | Close the panel |

Running the toggle action again in the same tab also closes the panel. Click the
panel, or move focus to it, before using its keys. Expanded, the footer names them, and
each hint there is a button. Collapsed, the title row names them, as
`c expand · r refresh · q close`, or `c▸ r↻ q✕` in a narrow pane.

**Collapse** shrinks the pane so the panes above get the space back. The title row
then shows the highest 5-hour and weekly percent across accounts, the CPU and memory
percent, and the network when there's room. Herdr keeps a split
at least a tenth of its height, so a collapsed pane still shows a few rows. Expanding
fits the pane to its rows again, up to 60% of the split. The panel remembers whether
it was collapsed.

**Claude Code's status:** the title row names Claude Code's own service status after
`mcc usage`, from its component on [status.claude.com](https://status.claude.com):
**● Operational** in green, **▲ Degraded** in yellow, **✕ Partial outage** or
**✕ Outage** in red, **◆ Maintenance** in cyan, or a dim **? Status unknown** when it
can't be read. In a wide pane it reads `● Claude Code operational`; narrower,
`● Operational`, then the mark alone. Operational and unknown take only the room the
rest of the row leaves, never cutting the summary or the "updated …" text, so a
collapsed panel at 36 columns keeps its keys and shows none; a degraded, outage or
maintenance state goes first, ahead of the summary and the keys. It's read when the
panel opens, then again once the answer is a minute old, collapsed or not, and gives
up after 10 seconds. `? Status unknown` means the panel couldn't read
`https://status.claude.com/api/v2/components.json` in time, or found no Claude Code
component in a state it knows: check that Herdr's machine reaches it
(`curl -sS https://status.claude.com/api/v2/components.json`). It tries again a
minute later.

**Refresh** runs `mcc usage --all`, which looks up every account's usage live with
that account's own login and saves the result to mcc's cache. It sends each
account's OAuth token to Anthropic's undocumented, rate-limited usage endpoint, so it
only runs when you ask for it. For the details, see `mcc usage --help`. Between
refreshes, the panel rereads mcc's cache (`mcc usage --json-v2`) every 30 seconds.
That picks up whatever `mcc statusline` caches as you work. A refresh also reads the
login end that Claude Code may keep in the macOS Keychain, which the cache read can't
see, so the panel keeps what the last refresh found there. The machine's stats update
by themselves every 5 seconds, collapsed or not.

**Height:** the panel grows or shrinks to show every row when its content changes,
such as an account added or a notice shown, even past 60% of the split. It also refits
when a pane is added to or closed in the tab, or when the pane crosses 55 columns and
gains or loses a stats line. You can drag the border above it to make the panel
taller, and that height stays. If you drag it shorter than its accounts need, it snaps
back to show every account once you let go. Only when the split can't hold them all do
the rows scroll. The snap then takes as much of the split as Herdr allows, once, and a
later drag keeps its place until the accounts change.

## What it runs

Herdr runs the plugin as your user. The panel:

- runs `mcc usage --json-v2` every 30 seconds, and `mcc usage --all --json-v2` when you
  refresh. With other machines set up in mcc (`[machines.NAME]` in
  `~/.mcc/config.toml`), each of these makes mcc connect to them over SSH;
- every 2 seconds, runs `herdr api snapshot` to read which pane of the panel's tab is
  focused and that pane's folder. When the folder changes, and after each 30-second
  reread, it runs `mcc here` in that folder. `mcc here` only reads mcc's settings: it
  signs nothing in and looks up no usage;
- every 5 seconds, reads the machine's CPU, memory, disk space, network and disk I/O.
  On macOS that's `/usr/bin/vm_stat`, `/usr/sbin/netstat -ibn` and
  `/usr/sbin/ioreg -r -c IOBlockStorageDevice -l -w0 -d2`. On Linux it's
  `/proc/meminfo`, `/proc/net/dev`, `/proc/diskstats`, `/sys/devices/virtual/net`
  and `/sys/block`. On both, it adds a `statfs` call on `/` (no program);
- requests `https://status.claude.com/api/v2/components.json` with Node's `fetch` when
  it opens, then once the last answer is a minute old, giving up after 10 seconds, for
  Claude Code's status. The request carries no token and nothing about your accounts;
- runs `herdr api snapshot` and `herdr pane resize` to fit its height;
- writes only to the plugin's state dir: whether it was collapsed, and a file naming
  its pane so the toggle action can find and close it.

It sends nothing anywhere itself, except the status request to status.claude.com
above. A refresh makes mcc send each account's login to
Anthropic's usage endpoint.

The CPU comes from Node's `os.cpus()`. On macOS, memory used is counted as Activity
Monitor's "Memory Used" counts it (app memory, wired and compressed). The disk is the
one the system runs from (`/`), read with Node's `fs.statfs`. On macOS that's the whole
APFS container, as Finder counts it. The network counts physical interfaces only, and
the disk speeds count whole physical disks only, so no byte counts twice. Online means
some interface has an address other than loopback or link-local. Nothing is sent to
check that the internet answers.

## Why a pane and not part of the sidebar

Herdr plugins (v1) can open terminal panes but can't draw inside Herdr's own sidebar.
So the panel is an ordinary split pane placed at the tab's bottom-left corner, next to
the bottom of the sidebar. You can move or resize it like any other pane.

## Herdr app

The desktop app (Herdr.app, `herdr-app`) can't load terminal plugins: it's extended
with mods, small JavaScript panels that draw in its own window. So the app gets its
own version: a **Usage** section in the left sidebar, right under **Agents**.

```
 Agents                                  ◷
 …
──────────────────────────────────────────
 Usage ● Operational                ↻  👁
 CPU 12%  Mem 27.0/32.0 GB  Net ↓1.2 MB/s…
 updated 3m ago          5h        week
 csdaisy            0%  3h21    13%  2d22h
 work              12%  51m     38%  1d1h
 default           47%  3h21    81%! 3d8h
──────────────────────────────────────────
 ⚙ Settings
```

- **👁** (or a click on "Usage") shows or hides the values. Hidden, the section
  shrinks to its title line and the Agents list gets the room. It remembers.
- **↻** looks every account up live (`mcc usage --all`), only when you click it.
  Between clicks it rereads mcc's cache every 30 seconds while it shows.
- The accounts are in the terminal panel's order: by weekly use, least first,
  API-key profiles last. Devin's first bar is its daily window. An API-key profile
  shows its spend this month (`$4.60 of $50.00 (9%)`) instead of bars, and never a ⚠
  or an `mcc login` line.
- Devin shows any overage balance in a line under the rows, and `devin auth login`
  when its login has run out.
- Each row shows a window's percent, with mcc's `!` from 80% and `!!` from 95%, and
  the time until it resets. As in the terminal panel, a wider sidebar adds a bar
  before each percent (about 290 px and up), and a narrower one drops the bars first,
  then the 5-hour reset time (under about 238 px), then the weekly one (under about
  200 px), so a narrow sidebar still shows when the week resets.
- Hover a row for each window's percent, when it resets and how old the numbers
  are. Green under 80%, yellow from 80%, red from 95%; numbers more than an hour old
  show faded, with their age (◷ 3h) beside the name. A name in yellow with ⚠ has a
  problem, and a line under the rows says which `mcc login` fixes it. A failed ↻
  says why in a line of its own.
- The line under the title is this machine's CPU, memory and network, updated
  every 5 seconds while the values show; hover it for the detail. CPU and memory
  take the same colours. One it can't read says `unavailable`, and the rest still show.
- After "Usage", the title line names Claude Code's own service status, from its
  component on [status.claude.com](https://status.claude.com), as the terminal panel
  does: **● Operational** in green, **▲ Degraded** in yellow, **✕ Partial outage** or
  **✕ Outage** in red, **◆ Maintenance** in cyan, or a dim **? Status unknown** when it
  can't be read. A wide sidebar says `● Claude Code operational`; narrower,
  `● Operational`, then the mark alone; hover it for the word. It shows hidden or not.
  The section requests `https://status.claude.com/api/v2/components.json` with the
  app's `fetch` (or `curl` when that fails) once a minute while Herdr's window is on
  screen, giving up after 10 seconds. The request carries no token and nothing about
  your accounts.
- With the sidebar collapsed to its rail, it shows C, M and N lines for the CPU,
  memory and download rate, then each account's 5-hour percent (faded when stale,
  ⚠ for a problem), under a 👁 button that shows or hides them, with the status's
  mark beside it.

### Install

You need Herdr app 0.1.13 or later, Node 20 or later to run the installer, and mcc
on your `PATH` (or in `~/.local/bin`, `~/.cargo/bin`, `/opt/homebrew/bin` or
`/usr/local/bin`).

```bash
git clone https://github.com/luongnv89/mcc-herdr-plugin
node mcc-herdr-plugin/herdr-app/install.js
```

This copies the mod to `~/.config/herdr-app/mods/mcc-usage`, runs `herdr-app check`
on it and adds this block to the layout Herdr shows now, under the agents list
(it saves the old file as `<layout>.json.bak-mcc-usage`):

```json
{ "id": "mcc-usage", "type": "block", "content": { "mod": "mcc-usage" }, "size": { "px": 120 } }
```

The section then sizes the block to its rows itself. Herdr's own layouts (`main`,
`terminals`, `win98`) are replaced on every start, so the installer only edits your
own; clone one first, then run it again:

```bash
herdr-app do layout.clone '{"name":"main","as":"my-layout"}'
```

`--layout NAME` picks another of your layouts. To update, pull and run it again. To
remove it, run `node herdr-app/install.js --uninstall`: it takes the block out of
every layout of yours that has it (saving each as `<layout>.json.bak-mcc-usage`
first), then deletes the mod.

### Keys

The section takes `mcc-usage.toggle`, `mcc-usage.show`, `mcc-usage.hide` and
`mcc-usage.refresh`. To bind one, add it to `~/.config/herdr-app/keys.json`:

```json
"global": { "cmd-shift-u": "mcc-usage.toggle" }
```

or run it from a shell: `herdr-app do mcc-usage.toggle`.

### Limits

Herdr gives a mod's programs 30 seconds. If `mcc usage --all` takes longer (many
accounts, a slow network), ↻ shows an error; the section still rereads the cache, so
it shows whatever mcc saved in that time.

The CPU, memory and network are of the machine Herdr runs on, also in a space on
another machine. They come from `/proc` on Linux and `vm_stat`, `netstat` and `iostat`
on macOS; elsewhere what it can't read shows as unavailable. On macOS, memory used is counted as
Activity Monitor's "Memory Used" counts it (app memory, wired and compressed), so it
comes close to that figure. The network counts physical interfaces only: loopback,
bridges, VPN tunnels and container interfaces are left out so no byte counts twice.
The terminal panel reads the same sources (CPU from Node's `os.cpus()`).

## Develop

```bash
git clone https://github.com/luongnv89/mcc-herdr-plugin
cd mcc-herdr-plugin
herdr plugin link "$PWD"
node --test test/*.test.js
node panel.js            # run outside Herdr to see the panel in your terminal
```

A linked plugin runs straight from your folder, so a change shows the next time the
panel opens.

- `herdr-plugin.toml`: the manifest, with two actions (`toggle`, `bind-key`) and one pane (`panel`).
- `toggle.js`: opens the panel at the tab's bottom-left, or closes it.
- `panel.js`: the panel itself. Plain Node, no npm packages. Ported from rex-mcc;
  only how it talks to Herdr differs.
- `bind-key.js`: binds a key to `toggle` in Herdr's config.
- `herdr-app/mcc-usage/`: the Herdr app mod. `main.js` draws the section,
  `usage.js` holds the parts with no Herdr in them (reading mcc's JSON, times,
  notices, the block's height) and `system.js` reads the machine's CPU, memory and
  network from what Linux and macOS print (`panel.js` has a copy of its parsers;
  a test checks the two agree). After a change, run `node herdr-app/install.js`
  again: the app reloads the mod as soon as its files change.
- `herdr-app/install.js`: copies the mod and adds its block to your layout.
- `test/`: unit tests for reading mcc's JSON, the rows and the details at every
  width, API-key and Devin rows, the `►` mark against a scripted Herdr and mcc
  (`here.test.js`), the pane's height after fits and drags (`resize.test.js`), finding
  mcc again on each read (`cache.test.js`), Claude Code's status against a stand-in `fetch`, how `bind-key` picks a key and edits the config, the app mod's helpers,
  the machine stats parsers (fixtures in `test/system-fixtures.js`) and where the
  installer puts the block.

## License

MIT
