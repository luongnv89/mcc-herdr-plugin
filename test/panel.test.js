"use strict";
// oxlint-disable no-control-regex -- matching terminal escapes and control characters is on purpose here
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const p = require("../panel.js");
const F = require("./system-fixtures.js");
const { bottomLeft } = require("../toggle.js");

const strip = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
const NOW = Date.parse("2026-11-03T22:00:00Z");

const DOC = JSON.stringify({
  schema: 2,
  profiles: [
    { name: "default", is_default: true, usage: { status: "ok", five_hour: { percent: 12, resets_at: "2026-11-04T01:40:00Z" }, weekly: { percent: 81, resets_at: "2026-11-09T14:00:00Z" }, source: "cache", updated_at: "2026-11-03T21:34:36Z" }, login_warning: false },
    { name: "work", is_default: false, usage: { status: "ok", five_hour: null, weekly: { percent: 96, resets_at: null } }, login_warning: true, login_expires_at: "2026-11-04T10:00:00Z" },
    { name: "old", is_default: false, usage: { status: "unavailable", reason: "token_expired", five_hour: null, weekly: null } },
  ],
});

test("parse reads schema 2 and tolerates null windows", () => {
  const rows = p.parse(DOC);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0].five, { percent: 12, resetsAt: "2026-11-04T01:40:00Z" });
  assert.equal(rows[1].five, null);
  assert.equal(rows[1].week.resetsAt, null);
  assert.equal(rows[2].status, "unavailable");
  assert.equal(rows[2].reason, "token_expired");
});

test("parse rejects another schema", () => {
  assert.throws(() => p.parse(JSON.stringify([{ name: "x" }])), /schema/);
  assert.throws(() => p.parse(JSON.stringify({ schema: 3, profiles: [] })), /schema 3/);
});

test("until and ago format durations", () => {
  assert.equal(p.until("2026-11-03T22:42:00Z", NOW), "42m");
  assert.equal(p.until("2026-11-04T01:05:00Z", NOW), "3h05");
  assert.equal(p.until("2026-11-09T01:00:00Z", NOW), "5d3h");
  assert.equal(p.until("2026-11-03T21:00:00Z", NOW), "now");
  assert.equal(p.until(null, NOW), "");
  assert.equal(p.ago("2026-11-03T21:58:00Z", NOW), "2m ago");
});

test("flags follow mcc's 80% and 95% thresholds", () => {
  assert.equal(p.flag(79), "");
  assert.equal(p.flag(80), "!");
  assert.equal(p.flag(95), "!!");
});

test("rows never exceed the pane width", () => {
  const rows = p.parse(DOC);
  for (const cols of [16, 20, 24, 28, 32, 40, 50, 60, 80, 120, 200]) {
    const layout = p.columns(cols, 7);
    for (const r of rows) {
      const text = strip(p.row(r, layout, null, NOW));
      assert.ok(p.width(text) <= cols, `${cols} cols: "${text}" is ${p.width(text)} wide`);
    }
  }
});

test("wide rows carry bars and countdowns, narrow ones drop them", () => {
  const [r] = p.parse(DOC);
  const wide = strip(p.row(r, p.columns(100, 7), null, NOW));
  assert.match(wide, /5h █+░+ +12% +3h40/);
  assert.match(wide, /wk █+░* +81%! +5d16h/);
  const narrow = strip(p.row(r, p.columns(34, 7), null, NOW));
  assert.doesNotMatch(narrow, /█/);
  assert.match(narrow, /12%.*81%!/);
});

test("a narrow pane drops the labels, then the 5-hour countdown, then the weekly one", () => {
  const [r, w] = p.parse(DOC);
  const at = (cols) => strip(p.row(r, p.columns(cols, 7), null, NOW));
  // Labels and both countdowns, no bars.
  assert.match(at(50), /default +5h +12% +3h40 +wk +81%! +5d16h/);
  // No labels: the first window is always first.
  assert.match(at(42), /default +12% +3h40 +81%! +5d16h/);
  assert.doesNotMatch(at(42), /5h|wk/);
  // The weekly reset outlasts the 5-hour one.
  assert.match(at(36), /default +12% +81%! +5d16h/);
  assert.doesNotMatch(at(36), /3h40/);
  // Narrowest columns: the name and the two percents.
  assert.match(at(28), /^ 1 default +12% +81%! *$/);
  // The columns line up when a window is missing.
  const l = p.columns(42, 7);
  assert.equal(strip(p.row(w, l, null, NOW)).indexOf("96%"), at(42).indexOf("81%"));
  // Every step of the ladder is reached on the way down, in order.
  const steps = [];
  for (let cols = 120; cols >= 16; cols--) {
    const x = p.columns(cols, 7);
    const s = x.compact ? "compact" : x.bw ? "bars" : x.labels ? "labels" : x.reset ? "both" : x.resetWeek ? "week" : "bare";
    if (steps.at(-1) !== s) steps.push(s);
  }
  assert.deepEqual(steps, ["bars", "labels", "both", "week", "bare", "compact"]);
});

test("each row starts with the account's number", () => {
  const rows = p.parse(DOC);
  assert.deepEqual(rows.map((r) => r.index), [1, 2, 3]);
  for (const cols of [22, 34, 80]) {
    const layout = p.columns(cols, 7);
    assert.deepEqual(rows.map((r) => strip(p.row(r, layout, null, NOW)).slice(0, 3)), [" 1 ", " 2 ", " 3 "], `${cols} cols`);
  }
  // Ten accounts or more: numbers are right-aligned, and rows still fit.
  const many = Array.from({ length: 12 }, (_, i) => ({ ...rows[0], index: i + 1 }));
  for (const cols of [16, 22, 34, 80]) {
    const layout = p.columns(cols, 7, 2);
    const text = many.map((r) => strip(p.row(r, layout, null, NOW)));
    assert.equal(text[0].slice(0, 4), "  1 ", `${cols} cols`);
    assert.equal(text[11].slice(0, 4), " 12 ", `${cols} cols`);
    for (const t of text) assert.ok(p.width(t) <= cols, `${cols} cols: "${t}" is ${p.width(t)} wide`);
  }
});

test("an unreadable account shows why", () => {
  const rows = p.parse(DOC);
  assert.match(strip(p.row(rows[2], p.columns(80, 7), null, NOW)), /old +login expired/);
});

test("notices name the login command", () => {
  p.ui.profiles = p.parse(DOC);
  p.ui.issues = {};
  const lines = p.noticeLines(NOW).map((n) => n.text);
  assert.ok(lines.some((l) => l === "old: login expired · mcc login old"));
  assert.ok(lines.includes("work: login ends in 12h00 · mcc login work"));
  // Past its end, the login has ended: not "ends in now".
  assert.ok(p.noticeLines(Date.parse("2026-11-05T00:00:00Z")).map((n) => n.text).includes("work: login ended · mcc login work"));
});

test("peak is the highest percent of a window", () => {
  const rows = p.parse(DOC);
  assert.equal(p.peak(rows, "five"), 12);
  assert.equal(p.peak(rows, "week"), 96);
  assert.equal(p.peak([], "five"), null);
});

test("firstError skips the --all risk notice", () => {
  assert.equal(p.firstError("⚠ --all looks usage up live…\nerror: no profiles\n"), "error: no profiles");
  assert.equal(p.firstError("⚠ only the notice\n"), "");
});

test("resizeStep moves the divider by a share of the split", () => {
  assert.deepEqual(p.resizeStep(28, 6, 57), { direction: "down", amount: 22 / 57 });
  assert.deepEqual(p.resizeStep(6, 10, 57), { direction: "up", amount: 4 / 57 });
  assert.equal(p.resizeStep(8, 8, 57), null);
});

test("parentSplit finds the split the pane is the bottom of", () => {
  const layout = {
    splits: [
      { direction: "right", rect: { x: 0, y: 0, width: 200, height: 57 } },
      { direction: "down", rect: { x: 0, y: 0, width: 100, height: 57 } },
    ],
  };
  assert.equal(p.parentSplit(layout, { x: 0, y: 29, width: 100, height: 28 }), layout.splits[1]);
  assert.equal(p.parentSplit(layout, { x: 0, y: 0, width: 100, height: 29 }), null);
});

test("bottomLeft picks the lowest pane on the left edge", () => {
  const layout = {
    area: { x: 0, y: 0, width: 200, height: 57 },
    panes: [
      { pane_id: "a", rect: { x: 0, y: 0, width: 100, height: 30 } },
      { pane_id: "b", rect: { x: 0, y: 30, width: 100, height: 27 } },
      { pane_id: "c", rect: { x: 100, y: 0, width: 100, height: 57 } },
    ],
  };
  assert.equal(bottomLeft(layout).pane_id, "b");
});

test("wantedRows fits the accounts and notices, or only the header when collapsed", () => {
  p.ui.profiles = p.parse(DOC);
  p.ui.issues = {};
  p.ui.error = null;
  p.ui.collapsed = false;
  // header + 2 stats lines + rule + 3 accounts + 2 notices + footer
  assert.equal(p.wantedRows(80), 10);
  assert.equal(p.wantedRows(55), 10, "as wide as the speeds at their widest");
  assert.equal(p.wantedRows(54), 9, "narrower: one stats line");
  p.ui.collapsed = true;
  assert.equal(p.wantedRows(), 1);
  p.ui.collapsed = false;
});

test("needsFit: only a panel shorter than its content, and not where the last fit left it", () => {
  assert.equal(p.needsFit(6, 9, null), true, "a drag shorter than the accounts need");
  assert.equal(p.needsFit(9, 9, null), false, "just tall enough");
  assert.equal(p.needsFit(20, 9, null), false, "a drag taller stays");
  assert.equal(p.needsFit(6, 9, 6), false, "a fit that couldn't do better, at 60% of the split");
  assert.equal(p.needsFit(null, 9, null), false, "rows unknown");
  assert.equal(p.needsFit(0, 9, null), false);
  // Collapsed, the panel wants only its header, so no height is too short.
  p.ui.profiles = p.parse(DOC);
  p.ui.collapsed = true;
  assert.equal(p.needsFit(3, p.wantedRows(), null), false);
  p.ui.collapsed = false;
});

test("a very narrow pane gets compact rows", () => {
  const rows = p.parse(DOC);
  const layout = p.columns(24, 7);
  assert.ok(layout.compact);
  assert.equal(strip(p.row(rows[0], layout, null, NOW)), " 1 default 12/81%!");
  assert.equal(strip(p.row(rows[2], layout, null, NOW)), " 3 old     ✗");
});

test("clip cuts by cells and keeps colour codes", () => {
  const line = "\x1b[32mabcdef\x1b[0m";
  assert.equal(p.clip(line, 3), "\x1b[32mabc\x1b[0m");
  assert.equal(strip(p.clip("日本語", 4)), "日本");
});

// ── Machine stats ───────────────────────────────────────────────────────────

// Set some of p.ui for one test and put it back after, so test order never matters.
function withUi(t, values) {
  const saved = Object.fromEntries(Object.keys(values).map((k) => [k, p.ui[k]]));
  Object.assign(p.ui, values);
  t.after(() => Object.assign(p.ui, saved));
}

const MEM = { used: (764905 - 8234 + 203523 + 716032) * 16384, total: F.MEMSIZE };
// fs.statfs("/") on a Mac with a 1 TB disk: the whole APFS container, 89% used.
const STATFS = { type: 26, bsize: 4096, frsize: 4096, blocks: 242837545, bfree: 27333343, bavail: 27333343 };
const DISK = { used: (242837545 - 27333343) * 4096, total: 242837545 * 4096 };
const STATES = {
  read: { cpu: 16.7, mem: MEM, disk: DISK, net: { rx: 1.2 * 1024 ** 2, tx: 40 * 1024 }, io: { read: 12 * 1024 ** 2, write: 3.1 * 1024 ** 2 }, online: true },
  busy: { cpu: 97, mem: { used: 31 * 1024 ** 3, total: 32 * 1024 ** 3 }, disk: { used: 3.9 * 1024 ** 4, total: 4 * 1024 ** 4 }, net: { rx: 999 * 1024 ** 3, tx: 999 * 1024 ** 3 }, io: { read: 999 * 1024 ** 3, write: 999 * 1024 ** 3 }, online: true },
  pending: {},
  unavailable: { cpu: null, mem: null, disk: null, net: null, io: null, online: null },
  mixed: { cpu: 3, mem: null, disk: DISK, net: undefined, io: null, online: false },
  noDisk: { cpu: 16.7, mem: MEM, disk: null, net: { rx: 1.2 * 1024 ** 2, tx: 40 * 1024 }, io: { read: 12 * 1024 ** 2, write: 3.1 * 1024 ** 2 }, online: true },
  offline: { cpu: 16.7, mem: MEM, disk: DISK, net: { rx: 0, tx: 0 }, io: { read: 0, write: 0 }, online: false },
};

test("CPU: /proc/stat samples and os.cpus() times", () => {
  const a = p.parseProcStat(F.PROC_STAT_1), b = p.parseProcStat(F.PROC_STAT_2);
  assert.deepEqual(a, { total: 1000, idle: 850 });
  assert.equal(Math.round(p.cpuPercent(a, b) * 10) / 10, 16.7);
  assert.equal(p.cpuPercent(null, b), null);
  assert.equal(p.cpuPercent(b, b), null, "no time passed");
  for (const bad of [F.EMPTY, F.GARBAGE, null]) assert.equal(p.parseProcStat(bad), null);
  const core = (user, idle) => ({ times: { user, nice: 0, sys: 10, idle, irq: 0 } });
  assert.deepEqual(p.cpuTimes([core(30, 60), core(10, 80)]), { total: 200, idle: 140 });
  assert.equal(p.cpuTimes([]), null);
});

test("memory: /proc/meminfo and vm_stat", () => {
  assert.deepEqual(p.parseMeminfo(F.MEMINFO), { used: (16384000 - 8192000) * 1024, total: 16384000 * 1024 });
  // Anonymous - purgeable + wired + compressor, in 16 KB pages.
  const mac = p.parseVmStat(F.VM_STAT, F.MEMSIZE);
  assert.deepEqual(mac, MEM);
  assert.equal(Math.round(p.memPercent(mac)), 80);
  assert.equal(p.parseVmStat(F.VM_STAT, NaN), null, "no total");
  assert.equal(p.parseVmStat(F.VM_STAT.replace(/^Anonymous pages.*$/m, ""), F.MEMSIZE), null, "a field missing");
  for (const bad of [F.EMPTY, F.GARBAGE, null]) {
    assert.equal(p.parseMeminfo(bad), null);
    assert.equal(p.parseVmStat(bad, F.MEMSIZE), null);
  }
});

test("network: physical interfaces only, from /proc/net/dev and netstat", () => {
  assert.deepEqual(p.parseNetDev(F.NET_DEV), { rx: 5200, tx: 3100 }, "eth0 + wlan0");
  // What Linux says about an interface beats the name list.
  assert.deepEqual(p.parseNetDev(F.NET_DEV, (n) => (n === "eth0" ? true : n === "wg0" ? false : undefined)), { rx: 900, tx: 700 });
  assert.deepEqual(p.parseNetstat(F.NETSTAT), { rx: 1300, tx: 700 }, "en0 + en1");
  for (const bad of [F.EMPTY, F.GARBAGE, null]) {
    assert.equal(p.parseNetDev(bad), null);
    assert.equal(p.parseNetstat(bad), null);
  }
});

test("disk I/O: whole physical disks only, from /proc/diskstats and ioreg", () => {
  assert.deepEqual(p.parseDiskstats(F.DISKSTATS), { read: 5000 * 512, write: 2600 * 512 }, "sda + nvme0n1");
  // What Linux says about a device beats the name list.
  assert.deepEqual(p.parseDiskstats(F.DISKSTATS, (n) => (n === "sda" ? false : n === "dm-0" ? true : undefined)), { read: 4000 * 512, write: 2100 * 512 });
  assert.deepEqual(p.parseDiskstats(F.DISKSTATS, () => false), { read: 0, write: 0 }, "read, but no physical disk");
  assert.deepEqual(p.parseIoreg(F.IOREG), { read: 4500, write: 3200 }, "the internal SSD + the USB disk, not the disk image");
  for (const bad of [F.EMPTY, F.GARBAGE, null]) {
    assert.equal(p.parseDiskstats(bad), null);
    assert.equal(p.parseIoreg(bad), null);
  }
});

test("disk: fs.statfs blocks in bytes, null when it can't say", () => {
  assert.deepEqual(p.parseStatfs(STATFS), DISK);
  assert.equal(Math.round(p.diskPercent(DISK)), 89);
  // Blocks count in the fragment size when Node reports one, else the block size.
  assert.deepEqual(p.parseStatfs({ frsize: 512, bsize: 4096, blocks: 100, bfree: 25 }), { used: 75 * 512, total: 100 * 512 });
  assert.deepEqual(p.parseStatfs({ bsize: 4096, blocks: 100, bfree: 25 }), { used: 75 * 4096, total: 100 * 4096 }, "older Node: no frsize");
  for (const bad of [null, undefined, {}, { ...STATFS, bsize: 0, frsize: 0 }, { ...STATFS, blocks: 0 }, { ...STATFS, bfree: STATFS.blocks + 1 }, { ...STATFS, bfree: NaN }, { ...STATFS, blocks: "x" }]) {
    assert.equal(p.parseStatfs(bad), null, JSON.stringify(bad));
  }
});

test("readDisk asks statfs about / and never fails", async () => {
  const asked = [];
  assert.deepEqual(await p.readDisk(async (dir) => { asked.push(dir); return STATFS; }), DISK);
  assert.deepEqual(asked, ["/"]);
  assert.equal(await p.readDisk(() => { throw new Error("ENOSYS"); }), null, "it throws");
  assert.equal(await p.readDisk(async () => { throw new Error("EACCES"); }), null, "it rejects");
  assert.equal(await p.readDisk(null), null, "Node has no fs.statfs");
  assert.equal(await p.readDisk(async () => ({ ...STATFS, blocks: 0 })), null, "nothing it can read");
  assert.equal(await p.readDisk(() => new Promise(() => {}), 10), null, "no answer in time");
});

test("rate: bytes per second over the time measured, never negative", () => {
  assert.deepEqual(p.rate({ rx: 1000, tx: 500, at: 0 }, { rx: 3000, tx: 500, at: 2000 }), { rx: 1000, tx: 0 });
  assert.deepEqual(p.rate({ rx: 3000, tx: 500, at: 0 }, { rx: 1000, tx: 900, at: 1000 }), { rx: 0, tx: 400 }, "a counter reset");
  assert.equal(p.rate(null, { rx: 1, tx: 1, at: 1 }), null);
  assert.equal(p.rate({ rx: 1, tx: 1, at: 5 }, { rx: 2, tx: 2, at: 5 }), null);
  // The first sample only sets the base; a failed one shows null and drops it.
  const first = p.step(null, { rx: 0, tx: 0, at: 0 }, p.rate);
  assert.equal(first.value, undefined);
  assert.deepEqual(p.step(first.base, { rx: 2048, tx: 0, at: 2000 }, p.rate).value, { rx: 1024, tx: 0 });
  assert.deepEqual(p.step(first.base, null, p.rate), { value: null, base: null });
  assert.deepEqual(p.rate({ read: 0, write: 1000, at: 0 }, { read: 5120, write: 1000, at: 5000 }), { read: 1024, write: 0 }, "disk counts too");
});

test("formats: sizes, rates and used of total", () => {
  assert.deepEqual([0, 512, 40 * 1024, 1.2 * 1024 ** 2, 28 * 1024 ** 3].map(p.formatBytes), ["0 B", "512 B", "40 KB", "1.2 MB", "28.0 GB"]);
  assert.equal(p.formatRate(1.2 * 1024 ** 2), "1.2 MB/s");
  assert.equal(p.formatRate(NaN), "—");
  assert.deepEqual([40 * 1024, 1.2 * 1024 ** 2].map(p.shortBytes), ["40K", "1.2M"]);
  assert.equal(p.formatPair(28 * 1024 ** 3, 32 * 1024 ** 3), "28.0/32.0 GB");
  assert.equal(p.formatPair(1, 0), "—");
});

test("a stats source that fails reads as unavailable", () => {
  const ok = { code: 0, error: null, stdout: F.NETSTAT };
  assert.deepEqual(p.readout(ok, p.parseNetstat), { rx: 1300, tx: 700 });
  assert.equal(p.readout(null, p.parseNetstat), null, "it couldn't start");
  assert.equal(p.readout({ ...ok, code: 1 }, p.parseNetstat), null, "non-zero exit");
  // run() reports a killed program as code 0 with `error` set and what it printed so far.
  const killed = { code: 0, error: Object.assign(new Error("killed"), { killed: true }), stdout: F.NETSTAT.split("\n").slice(0, 9).join("\n") };
  assert.equal(p.readout(killed, p.parseNetstat), null, "timed out");
  assert.equal(p.readout({ ...ok, stdout: "" }, p.parseNetstat), null, "no output");
  assert.equal(p.readout({ ...ok, stdout: F.GARBAGE }, p.parseNetstat), null, "nothing it can read");
  assert.equal(p.readout(ok, () => { throw new Error("bad"); }), null);
  assert.deepEqual([p.label(undefined, String), p.label(null, String), p.label(5, (v) => `${v}%`)], ["—", "unavailable", "5%"]);
});

test("the stats lines never exceed the pane width, read or not", () => {
  for (const [name, s] of Object.entries(STATES)) {
    for (const cols of [16, 20, 24, 28, 32, 40, 50, 60, 80, 120, 200]) {
      const lines = p.statsRows(cols, s);
      assert.equal(lines.length, cols >= 55 ? 2 : 1, `${name} at ${cols} cols`);
      for (const line of lines.map(strip)) assert.ok(p.width(line) <= cols, `${name} at ${cols} cols: "${line}" is ${p.width(line)} wide`);
    }
  }
});

const rows = (cols, s, blink) => p.statsRows(cols, s, blink).map(strip);

test("the first stats line shows CPU, memory and disk space, then percents", () => {
  const s = STATES.read;
  assert.equal(rows(80, s)[0], " cpu 17% · mem 25.6/32.0 GB · disk 822.1/926.4 GB 89%");
  assert.equal(rows(55, s)[0], " cpu 17% · mem 25.6/32.0 GB · disk 822.1/926.4 GB 89%");
  assert.equal(rows(80, STATES.pending)[0], " cpu — · mem — · disk —");
  // Wider numbers can still outgrow a two-line pane: then the percents.
  const GB = 1024 ** 3;
  const big = { ...s, cpu: 100, mem: { used: 100 * GB, total: 128 * GB } };
  assert.equal(rows(56, big)[0], " cpu 100% · mem 100.0/128.0 GB · disk 822.1/926.4 GB 89%", "exactly fits");
  assert.equal(rows(55, big)[0], " cpu 100% · mem 78% · disk 89%", "one cell short: percents");
  assert.equal(rows(55, big).length, 2);
});

test("the second stats line shows the network and disk speeds, at any rate under 100 GB/s", () => {
  const s = STATES.read;
  assert.equal(rows(80, s)[1], " net ↓1.2 MB/s ↑40 KB/s · io r 12 MB/s w 3.1 MB/s");
  assert.equal(rows(55, s)[1], " net ↓1.2 MB/s ↑40 KB/s · io r 12 MB/s w 3.1 MB/s");
  const KB = 1024, GB = 1024 ** 3;
  const widest = { ...s, net: { rx: 1023 * KB, tx: 99.9 * GB }, io: { read: 1023 * KB * KB, write: 50 * GB } };
  assert.equal(rows(55, widest)[1], " net ↓1023 KB/s ↑99.9 GB/s · io r 1023 MB/s w 50.0 GB/s", "the widest rates still fit");
  assert.equal(rows(55, { ...widest, net: { rx: 200 * GB, tx: 200 * GB } })[1], " net ● · io ●", "past them: the dots");
  assert.equal(rows(80, STATES.pending)[1], " net — · io —");
});

test("a pane narrower than the widest speeds gets one stats line, with the dots after the percents", () => {
  const s = STATES.read;
  for (const cols of [54, 44]) assert.deepEqual(rows(cols, s), [" cpu 17% · mem 80% · disk 89% · net ● · io ●"], `${cols} cols`);
  assert.deepEqual(rows(43, s), [" cpu 17% · mem 80% · net ● · io ●"], "one cell short: without the disk");
  assert.deepEqual(rows(33, s), [" cpu 17% · mem 80% · net ● · io ●"]);
  assert.deepEqual(rows(32, s), [" cpu 17% · mem 80% · net ●"], "then without io");
  assert.deepEqual(rows(26, s), [" cpu 17% · mem 80% · net ●"]);
  assert.deepEqual(rows(25, s), [" cpu 17% · mem 80%"], "then without the net dot");
  // The rates don't decide it: idle or busy, the same width gets the same lines.
  const idle = { ...s, net: { rx: 0, tx: 0 }, io: { read: 0, write: 0 } };
  for (const cols of [40, 54, 55, 80]) assert.equal(rows(cols, idle).length, rows(cols, s).length, `${cols} cols`);
  assert.deepEqual(rows(54, STATES.pending), [" cpu — · mem — · disk — · net — · io —"]);
});

test("the dots: net green and blinking online, red ○ offline; io green and blinking while the disks work", () => {
  // The dots sit after the percents on the narrow line: compare from the net dot on.
  const second = (s, blink) => { const line = p.statsRows(50, s, blink)[0]; return line.slice(line.lastIndexOf("\x1b[90mnet ")); };
  assert.equal(second(STATES.read, false), "\x1b[90mnet \x1b[0m\x1b[32m●\x1b[0m\x1b[90m · \x1b[0m\x1b[90mio \x1b[0m\x1b[32m●\x1b[0m", "both on: green");
  assert.equal(second(STATES.read, true), "\x1b[90mnet \x1b[0m\x1b[90m●\x1b[0m\x1b[90m · \x1b[0m\x1b[90mio \x1b[0m\x1b[90m●\x1b[0m", "off half of the blink: dim");
  const offline = second(STATES.offline, false);
  assert.ok(offline.includes("net \x1b[0m\x1b[31m○\x1b[0m"), "offline: red, and a different shape");
  assert.ok(offline.includes("io \x1b[0m\x1b[90m●\x1b[0m"), "idle disks: dim");
  assert.equal(second(STATES.offline, true), offline, "neither blinks");
  assert.equal(rows(60, STATES.mixed)[1], " net — · io unavailable");
  assert.deepEqual(rows(45, STATES.mixed), [" cpu 3% · mem unavailable · net ○"], "an io that can't be read is too long for the narrow line");
  const wide = rows(100, STATES.offline)[1];
  assert.equal(wide, " net ↓0 B/s ↑0 B/s · io r 0 B/s w 0 B/s", "wide: the rates");
  assert.ok(!/[●○]/.test(wide), "wide: no dot");
});

test("the dots blink only while one is shown and lit: expanded, on the narrow line", (t) => {
  withUi(t, { collapsed: false });
  assert.equal(p.dotBlinks(40, STATES.read), true);
  assert.equal(p.dotBlinks(80, STATES.read), false, "the wide lines show the rates instead");
  assert.equal(p.dotBlinks(50, STATES.offline), false, "offline and idle: nothing blinks");
  assert.equal(p.dotBlinks(50, { ...STATES.offline, io: { read: 10, write: 0 } }), true, "offline, but the disks read");
  assert.equal(p.dotBlinks(50, { ...STATES.read, io: { read: 0, write: 0 } }), true, "idle disks, but online");
  assert.equal(p.dotBlinks(30, { ...STATES.offline, io: { read: 10, write: 0 } }), false, "too narrow for the io dot");
  assert.equal(p.dotBlinks(20, STATES.read), false, "too narrow for either dot");
  assert.equal(p.dotBlinks(40, STATES.pending), false);
  p.ui.collapsed = true;
  assert.equal(p.dotBlinks(40, STATES.read), false, "collapsed: no stats lines");
});

test("online: any address but loopback or link-local", () => {
  const a = (address, family = "IPv4", internal = false) => ({ address, family, internal });
  assert.equal(p.isOnline({ lo0: [a("127.0.0.1", "IPv4", true), a("::1", "IPv6", true)] }), false, "loopback only");
  assert.equal(p.isOnline({ en0: [a("169.254.12.3"), a("fe80::1c2:3ff:fe4a:5b6c", "IPv6")] }), false, "link-local only: no network");
  assert.equal(p.isOnline({ en0: [a("fe80::1", "IPv6"), a("192.168.1.20")] }), true);
  assert.equal(p.isOnline({ en0: [a("2a01:e0a:1::5", "IPv6")] }), true, "IPv6 only");
  assert.equal(p.isOnline({ en0: [a("10.0.0.5", 4)] }), true, "the numeric family of old Node");
  assert.equal(p.isOnline({}), false);
  assert.equal(p.isOnline(null), null);
  assert.equal(p.readOnline(() => { throw new Error("uv_interface_addresses"); }), null, "can't be read: unavailable");
  assert.equal(typeof p.readOnline(), "boolean", "this machine");
});

test("the disk is green, yellow from 80% and red from 95%, like CPU and memory", () => {
  const GB = 1024 ** 3;
  // Memory stays green, so only the disk's own percent can turn its colour.
  const at = (pct) => ({ cpu: 10, mem: { used: 10 * GB, total: 100 * GB }, disk: { used: pct * GB, total: 100 * GB }, net: undefined });
  const disk = (code) => `\x1b[90mdisk \x1b[0m\x1b[${code}m`;
  for (const [pct, code] of [[79, 32], [80, 33], [94, 33], [95, 31], [100, 31]]) {
    for (const cols of [80, 50]) {
      const line = p.statsRows(cols, at(pct))[0];
      assert.ok(line.includes(disk(code)), `${pct}% at ${cols} cols: ${JSON.stringify(line)}`);
      assert.ok(line.includes(`\x1b[90mmem \x1b[0m\x1b[32m`), `${pct}% at ${cols} cols: memory stays green`);
    }
  }
  assert.equal(rows(80, at(80))[0], " cpu 10% · mem 10.0/100.0 GB · disk 80.0/100.0 GB 80%");
});

test("a metric that can't be read says so, and the rest still show", () => {
  assert.deepEqual(rows(80, STATES.mixed), [" cpu 3% · mem unavailable · disk 822.1/926.4 GB 89%", " net — · io unavailable"]);
  assert.deepEqual(rows(80, STATES.unavailable), [" cpu unavailable · mem unavailable · disk unavailable", " net unavailable · io unavailable"]);
  assert.deepEqual(rows(80, STATES.noDisk), [" cpu 17% · mem 25.6/32.0 GB · disk unavailable", " net ↓1.2 MB/s ↑40 KB/s · io r 12 MB/s w 3.1 MB/s"]);
  assert.equal(rows(60, STATES.noDisk)[0], " cpu 17% · mem 25.6/32.0 GB · disk unavailable");
});

test("each sample updates the stats: CPU, network and disk I/O from the second one on", (t) => {
  withUi(t, { stats: {}, cpuBase: null, netBase: null, ioBase: null });
  p.applyStats({ cpu: { total: 1000, idle: 850 }, mem: MEM, disk: DISK, net: { rx: 0, tx: 0 }, io: { read: 0, write: 0 }, at: 0 });
  assert.deepEqual(p.ui.stats, { cpu: undefined, mem: MEM, disk: DISK, net: undefined, io: undefined, online: undefined }, "the disk, like memory, from the first sample");
  p.applyStats({ cpu: { total: 1900, idle: 1600 }, mem: MEM, disk: DISK, net: { rx: 10240, tx: 5120 }, io: { read: 51200, write: 25600 }, at: 5000 });
  assert.equal(Math.round(p.ui.stats.cpu), 17);
  assert.deepEqual(p.ui.stats.net, { rx: 2048, tx: 1024 });
  assert.deepEqual(p.ui.stats.io, { read: 10240, write: 5120 });
  p.applyStats({ cpu: null, mem: MEM, disk: DISK, net: { rx: 20480, tx: 5120 }, io: null, at: 10000 });
  assert.equal(p.ui.stats.cpu, null, "CPU failed this time");
  assert.equal(p.ui.stats.io, null, "the disk I/O failed this time");
  assert.deepEqual(p.ui.stats.net, { rx: 2048, tx: 0 }, "the network still updates");
  p.applyStats({ cpu: { total: 2900, idle: 1700 }, mem: MEM, disk: DISK, net: null, io: { read: 51200, write: 25600 }, at: 15000 });
  assert.deepEqual(rows(80), [" cpu — · mem 25.6/32.0 GB · disk 822.1/926.4 GB 89%", " net unavailable · io —"]);
  p.applyStats({ cpu: { total: 3900, idle: 2550 }, mem: MEM, disk: null, net: { rx: 30720, tx: 5120 }, io: { read: 61440, write: 25600 }, at: 20000 });
  assert.equal(p.ui.stats.disk, null, "the disk failed this time");
  assert.deepEqual(rows(80), [" cpu 15% · mem 25.6/32.0 GB · disk unavailable", " net — · io r 2.0 KB/s w 0 B/s"]);
});

test("collapse and expand start the CPU, network and disk I/O over from a new base", (t) => {
  withUi(t, { stats: {}, cpuBase: null, netBase: null, ioBase: null });
  p.applyStats({ cpu: { total: 1000, idle: 850 }, mem: MEM, disk: DISK, net: { rx: 0, tx: 0 }, io: { read: 0, write: 0 }, at: 0 });
  p.applyStats({ cpu: { total: 1900, idle: 1600 }, mem: MEM, disk: DISK, net: { rx: 10240, tx: 0 }, io: { read: 10240, write: 0 }, at: 5000 });
  assert.equal(Math.round(p.ui.stats.cpu), 17);
  p.resetStats();
  assert.deepEqual(p.ui.stats, {}, "— until the next sample");
  // The first sample after the reset only sets the bases again.
  p.applyStats({ cpu: { total: 2900, idle: 1700 }, mem: MEM, disk: DISK, net: { rx: 20480, tx: 0 }, io: { read: 20480, write: 0 }, at: 60000 });
  assert.deepEqual(p.ui.stats, { cpu: undefined, mem: MEM, disk: DISK, net: undefined, io: undefined, online: undefined });
});

test("collapsed, the title line adds CPU and memory, and the network when there's room", (t) => {
  withUi(t, { collapsed: true, profiles: p.parse(DOC), stats: STATES.read });
  assert.match(strip(p.header(120)), /5h 12% · wk 96% · cpu 17% · mem 80% · net ↓1\.2M ↑40K/);
  // 72 cells: the keys take room at the end, so mem is the last to fit whole.
  const mid = strip(p.header(72));
  assert.match(mid, /5h 12% · wk 96% · cpu 17% · mem 80%/);
  assert.doesNotMatch(mid, /net/);
  for (const [name, s] of Object.entries(STATES)) {
    p.ui.stats = s;
    for (const cols of [24, 28, 32, 40, 50, 60, 80, 120, 200]) {
      const text = strip(p.header(cols));
      assert.ok(p.width(text) <= cols, `${name} at ${cols} cols: "${text}" is ${p.width(text)} wide`);
    }
    // Under 24 columns the title and ↻ alone overflow (draw() cuts them); the stats and key hints add nothing.
    for (const cols of [16, 20]) {
      p.ui.stats = s;
      const withStats = strip(p.header(cols));
      p.ui.stats = {};
      assert.equal(p.width(withStats), p.width(strip(p.header(cols))), `${name} at ${cols} cols`);
    }
  }
});

test("a plain space always sits between the info text and the refresh button", (t) => {
  withUi(t, { collapsed: false, profiles: p.parse(DOC), stats: STATES.read });
  for (const collapsed of [false, true]) {
    p.ui.collapsed = collapsed;
    for (const cols of [24, 28, 32, 40, 50, 60, 80, 120]) {
      const line = p.header(cols);
      // The button's highlight starts at its colour code: the cell before it is a plain space.
      const at = line.lastIndexOf("\x1b[7m");
      assert.ok(at > 0, `${cols} cols: the button is drawn`);
      const before = strip(line.slice(0, at));
      assert.equal(before.slice(-1), " ", `${cols} cols${collapsed ? ", collapsed" : ""}: "${strip(line)}"`);
      assert.notEqual(before.slice(-2, -1), "", `${cols} cols: text before the button`);
      assert.ok(p.width(strip(line)) <= cols, `${cols} cols: "${strip(line)}" is ${p.width(strip(line))} wide`);
    }
  }
});

test("readStats reads this machine without failing", async () => {
  const r = await p.readStats();
  assert.ok(r.cpu === null || r.cpu.total > 0);
  assert.ok(r.mem === null || (r.mem.total > 0 && r.mem.used >= 0 && r.mem.used <= r.mem.total));
  assert.ok(r.net === null || (r.net.rx >= 0 && r.net.tx >= 0));
  assert.ok(r.io === null || (r.io.read >= 0 && r.io.write >= 0));
  assert.ok(r.disk === null || (r.disk.total > 0 && r.disk.used >= 0 && r.disk.used <= r.disk.total));
  assert.ok(r.online === null || typeof r.online === "boolean");
});

test("readStats reads the rest when the disk can't be read", async (t) => {
  const fsp = require("node:fs").promises, statfs = fsp.statfs;
  t.after(() => { fsp.statfs = statfs; });
  fsp.statfs = undefined;
  const r = await p.readStats();
  assert.equal(r.disk, null);
  assert.ok(r.cpu === null || r.cpu.total > 0);
  assert.ok(r.mem === null || r.mem.total > 0);
  assert.ok("net" in r);
  assert.ok("io" in r);
});

test("the refresh button is a wide target: the right of the title line, not just its label", (t) => {
  withUi(t, { collapsed: false, profiles: p.parse(DOC), stats: {} });
  for (const cols of [40, 60, 120]) {
    const text = strip(p.header(cols));
    const at = text.indexOf("↻ refresh");
    const button = p.ui.buttons.find((b) => b.row === 0 && at >= b.from && at < b.to);
    assert.ok(button, `${cols} cols: the label is clickable`);
    assert.ok(button.to >= cols, `${cols} cols: the button runs to the end of the row`);
    assert.ok(button.to - button.from >= p.width("  ↻ refresh  "), `${cols} cols: wider than its label`);
    const toggle = p.ui.buttons.find((b) => b.row === 0 && b.from === 0);
    assert.ok(toggle.to <= button.from, `${cols} cols: the caret still collapses`);
    assert.ok(p.width(text) <= cols, `${cols} cols: "${text}" fits`);
  }
});

test("the refresh button spins, then says how the refresh went for a moment", (t) => {
  withUi(t, { refreshing: true, flash: null });
  assert.match(p.refreshButton().text, /refreshing/);
  p.ui.refreshing = false;
  p.ui.flash = { ok: true, until: 2000 };
  assert.match(p.refreshButton(1000).text, /✓ updated/);
  p.ui.flash = { ok: false, until: 2000 };
  assert.match(p.refreshButton(1000).text, /✗ failed/);
  assert.match(p.refreshButton(3000).text, /↻ refresh/, "then back to refresh");
  p.ui.flash = null;
  for (const cols of [24, 32, 60]) {
    p.ui.flash = { ok: false, until: Infinity };
    assert.ok(p.width(strip(p.header(cols))) <= cols, `failed label fits ${cols} cols`);
  }
});

test("the footer's hints are buttons, and a collapsed panel has none", () => {
  const ranges = p.footerButtons(7, false).map(({ row, from, to }) => [row, from, to]);
  assert.deepEqual(ranges, [[7, 0, 11], [7, 13, 24], [7, 26, 34], [7, 36, 46]]);
  assert.ok(p.footerButtons(7, false).every((b) => typeof b.action === "function"));
  assert.deepEqual(p.footerButtons(7, true), []);
});

test("collapsed, a click on the summary isn't refresh: it falls through to expand", (t) => {
  withUi(t, { collapsed: true, profiles: p.parse(DOC), stats: STATES.read, refreshing: false, flash: null });
  for (const cols of [72, 120]) {
    const text = strip(p.header(cols));
    const label = text.indexOf("↻ refresh");
    const refresh = p.ui.buttons.find((b) => b.row === 0 && label >= b.from && label < b.to);
    assert.ok(refresh, `${cols} cols: the label is clickable`);
    assert.ok(refresh.from <= label && refresh.to >= cols, `${cols} cols: the button runs from its label to the end of the row`);
    for (const word of ["5h", "wk", "cpu", "mem"]) {
      const x = text.indexOf(word);
      assert.ok(x > 0, `${cols} cols: "${word}" is shown`);
      assert.ok(!p.ui.buttons.some((b) => b.row === 0 && x >= b.from && x < b.to), `${cols} cols: "${word}" isn't on a button`);
    }
  }
});

test("a failed refresh says why under the table until one succeeds", (t) => {
  withUi(t, { profiles: [], issues: {}, error: null, liveError: "live lookup timed out" });
  assert.deepEqual(p.noticeLines().map((n) => n.text), ["refresh failed: live lookup timed out"]);
  p.ui.liveError = null;
  assert.deepEqual(p.noticeLines(), []);
});

test("collapsed, the title line names the keys c, r and q at the default 36 cells and wider; expanded, the footer does", (t) => {
  withUi(t, { collapsed: true, profiles: p.parse(DOC), stats: STATES.read, refreshing: false, flash: null });
  for (const cols of [36, 40, 50, 60, 72, 90]) {
    const text = strip(p.header(cols));
    assert.match(text, / c▸ r↻ q✕ +↻ refresh/, `${cols} cols: "${text}"`);
  }
  // In words where the summary still fits beside them.
  const wide = strip(p.header(120));
  assert.match(wide, /mem 80% · net ↓1\.2M ↑40K {2}c expand · r refresh · q close +↻ refresh/, wide);
  for (const [name, s] of Object.entries(STATES)) {
    p.ui.stats = s;
    for (const cols of [24, 28, 32, 36, 40, 60, 120, 200]) {
      const text = strip(p.header(cols));
      assert.ok(p.width(text) <= cols, `${name} at ${cols} cols: "${text}" is ${p.width(text)} wide`);
    }
  }
  // The keys are part of the summary: a click there expands, and the button still refreshes.
  p.ui.stats = STATES.read;
  for (const cols of [36, 120]) {
    const text = strip(p.header(cols));
    const keys = text.indexOf(cols === 36 ? "c▸" : "c expand"), label = text.indexOf("↻ refresh");
    assert.ok(!p.ui.buttons.some((b) => b.row === 0 && keys >= b.from && keys < b.to), `${cols} cols: the keys aren't on a button`);
    assert.ok(p.ui.buttons.some((b) => b.row === 0 && label >= b.from && label < b.to && b.to >= cols), `${cols} cols: the button still refreshes`);
  }
  // Expanded, the footer names them, so the title line doesn't.
  p.ui.collapsed = false;
  for (const cols of [36, 120]) assert.doesNotMatch(strip(p.header(cols)), /c▸|c expand/);
  assert.equal(p.footerButtons(7, false).length, 4);
});

// mcc 0.11: Devin as its own provider, and each profile's last activity and login end.
const DEVIN_DOC = JSON.stringify({
  schema: 2,
  profiles: [
    { name: "default", is_default: true, provider: "claude", last_activity: "2026-11-03T21:53:00Z", login_expires_at: "2026-11-09T22:00:00Z",
      usage: { status: "ok", five_hour: { percent: 12, resets_at: "2026-11-04T01:40:00Z" }, weekly: { percent: 30, resets_at: "2026-11-09T14:00:00Z" }, source: "cache", updated_at: "2026-11-03T20:30:00Z" } },
    { name: "work", is_default: false, provider: "claude", last_activity: null, login_expires_at: null, login_warning: false,
      usage: { status: "ok", five_hour: { percent: 50, resets_at: null }, weekly: { percent: 60, resets_at: null } } },
    { name: "devin", is_default: false, provider: "devin", last_activity: null,
      usage: { status: "ok", five_hour: null, daily: { percent: 40, resets_at: "2026-11-04T08:00:00Z" }, weekly: { percent: 54, resets_at: "2026-11-07T08:00:00Z" }, overage_usd: 3.5 } },
  ],
});

test("parse reads Devin's daily window, its overage and each profile's last activity", () => {
  const [d, w, v] = p.parse(DEVIN_DOC);
  assert.equal(d.provider, "claude");
  assert.equal(d.lastActivity, "2026-11-03T21:53:00Z");
  assert.equal(d.day, null);
  assert.equal(d.overage, null);
  assert.equal(w.lastActivity, null);
  assert.equal(v.provider, "devin");
  assert.equal(v.five, null);
  assert.deepEqual(v.day, { percent: 40, resetsAt: "2026-11-04T08:00:00Z" });
  assert.equal(v.overage, 3.5);
  // mcc 0.10 and older send neither key: a Claude Code profile.
  assert.equal(p.parse(DOC)[0].provider, "claude");
});

test("Devin's row shows its daily window, never as a 5-hour one", () => {
  const v = p.parse(DEVIN_DOC)[2];
  const wide = strip(p.row(v, p.columns(100, 7), null, NOW));
  assert.match(wide, /devin +1d █+░+ +40% +10h00 +wk █+░+ +54%/);
  assert.doesNotMatch(wide, /5h/);
  assert.match(strip(p.row(v, p.columns(22, 7), null, NOW)), /devin +40\/54%/);
  // Its daily window doesn't count toward the 5-hour peak.
  assert.equal(p.peak(p.parse(DEVIN_DOC), "five"), 50);
  // A plan that hides the daily window: a dash, as mcc shows.
  const hidden = { ...v, day: null };
  assert.match(strip(p.row(hidden, p.columns(100, 7), null, NOW)), /1d ·+ +— +wk/);
});

test("Devin's login is renewed with its own CLI", () => {
  const v = p.parse(DEVIN_DOC)[2];
  assert.equal(p.loginCommand(v), "devin auth login");
  assert.equal(p.loginCommand(p.parse(DEVIN_DOC)[0]), "mcc login default");
  p.ui.profiles = [{ ...v, status: "unavailable", reason: "unauthorized", overage: null }];
  p.ui.issues = {};
  assert.deepEqual(p.noticeLines(NOW).map((n) => n.text), ["devin: login rejected · devin auth login"]);
});

test("an overage balance shows only above zero", () => {
  const v = p.parse(DEVIN_DOC)[2];
  p.ui.issues = {};
  for (const [overage, want] of [[3.5, ["devin: overage balance $3.50"]], [0, []], [-8.042181, []], [null, []]]) {
    p.ui.profiles = [{ ...v, overage }];
    assert.deepEqual(p.noticeLines(NOW).map((n) => n.text), want, String(overage));
  }
});

test("since is the short time since", () => {
  assert.equal(p.since("2026-11-03T21:59:30Z", NOW), "now");
  assert.equal(p.since("2026-11-03T21:53:00Z", NOW), "7m");
  assert.equal(p.since("2026-11-03T19:00:00Z", NOW), "3h");
  assert.equal(p.since("2026-11-01T22:00:00Z", NOW), "2d");
});

test("the seen and login columns show when there's room and data for them", () => {
  const rows = p.parse(DEVIN_DOC);
  const x = p.extrasFor(rows, NOW);
  assert.deepEqual(x, { active: true, login: true, stale: true });
  // No account with a last activity or a login end: no columns.
  assert.deepEqual(p.extrasFor(p.parse(DOC).map((r) => ({ ...r, loginExpiresAt: null })), NOW), { active: false, login: false, stale: false });
  assert.equal(p.columns(200, 7, 1, { active: false, login: false, stale: true }).extras, undefined);

  const wide = p.columns(140, 7, 1, x);
  assert.deepEqual(wide.extras, { active: true, login: true });
  assert.equal(wide.bw, 20);
  const [d, w, v] = rows.map((r) => strip(p.row(r, wide, null, NOW)));
  assert.match(d, /5d16h +seen 7m +login 6d0h +1h ago$/);
  assert.match(w, /seen — +login — +$/);
  assert.match(v, /seen — +login — +$/);
  // A login ending soon is flagged in its column too.
  const warn = p.row({ ...rows[0], loginWarning: true }, wide, null, NOW);
  assert.match(warn, /\x1b\[33m6d0h/);
  assert.match(strip(warn), /⚠/);

  // Narrower, the columns go before the bars get thinner than 8.
  let on = null;
  for (let cols = 140; cols > 40; cols--) if (p.columns(cols, 7, 1, x).extras) on = cols;
  assert.equal(p.columns(on, 7, 1, x).bw, 8);
  assert.equal(p.columns(on - 1, 7, 1, x).extras, undefined);
  assert.equal(p.columns(on - 1, 7, 1, x).bw, 20);
});

// Past the extra columns, the age keeps its room only while the windows fit beside it.
test("rows with the extra columns never exceed the pane width, their age included", () => {
  const rows = [...p.parse(DEVIN_DOC), { ...p.parse(DOC)[2], lastActivity: "2026-10-01T00:00:00Z", loginExpiresAt: "2026-12-30T00:00:00Z" }];
  const x = p.extrasFor(rows, NOW);
  for (let cols = 16; cols <= 200; cols++) {
    const layout = p.columns(cols, 7, 1, x);
    if (!layout.extras) continue;
    for (const r of rows) {
      const text = strip(p.row({ ...r, updatedAt: r.updatedAt && "2026-10-01T00:00:00Z" }, layout, null, NOW));
      assert.ok(p.width(text) <= cols, `${cols} cols: "${text}" is ${p.width(text)} wide`);
    }
  }
});

test("a login end the live lookup found outlasts the cache read", () => {
  const fresh = () => p.parse(DEVIN_DOC);
  const live = { work: "2026-11-20T00:00:00Z", default: "2026-12-30T00:00:00Z", devin: "2026-11-01T00:00:00Z" };
  const [d, w, v] = p.withLiveLogins(fresh(), live, NOW);
  assert.equal(w.loginExpiresAt, "2026-11-20T00:00:00Z");
  // The cache's own value wins, and one that has passed is dropped.
  assert.equal(d.loginExpiresAt, "2026-11-09T22:00:00Z");
  assert.equal(v.loginExpiresAt, null);
});

test("clock is a reset's time of day, with the weekday past a day", () => {
  assert.equal(p.clock("2026-11-04T01:40:00Z", NOW, "UTC"), "01:40");
  assert.equal(p.clock("2026-11-09T14:00:00Z", NOW, "UTC"), "Mon 14:00");
  assert.equal(p.clock("2026-11-04T01:40:00Z", NOW, "Europe/Paris"), "02:40");
  assert.equal(p.clock(null, NOW, "UTC"), "");
});

test("the details view swaps the bars for last use, login, age and reset times", () => {
  const rows = p.parse(DEVIN_DOC);
  const wide = p.detailColumns(100, 7, 1, "UTC");
  const [d, w, v] = rows.map((r) => strip(p.row(r, wide, null, NOW)));
  assert.equal(d, " 1 default  seen 7m    login 6d0h    upd 1h    5h 01:40      wk Mon 14:00  ");
  assert.match(w, /work +seen — +login — +upd — +5h — +wk —/);
  assert.match(v, /devin +seen — +login — +upd — +1d 08:00 +wk Sat 08:00/);
  assert.doesNotMatch(d, /█|%/);
  // A login ending soon, or numbers over an hour old, are in yellow; the ⚠ stays.
  const warn = p.row({ ...rows[0], loginWarning: true }, wide, null, NOW);
  assert.match(warn, /\x1b\[33m6d0h/);
  assert.match(warn, /\x1b\[33m1h/);
  assert.match(strip(warn), /⚠$/);
  // About 51 wide, the reset times go first.
  const mid = p.detailColumns(51, 7, 1, "UTC");
  assert.deepEqual(mid.details, { active: true, login: true, age: true });
  assert.equal(strip(p.row(rows[0], mid, null, NOW)), " 1 default  seen 7m    login 6d0h    upd 1h    ");
});

test("details rows never exceed the pane width", () => {
  const rows = [...p.parse(DEVIN_DOC), p.parse(DOC)[2], { ...p.parse(DOC)[0], lastActivity: "2026-10-01T00:00:00Z", loginExpiresAt: "2026-12-30T00:00:00Z", loginWarning: true }];
  for (let cols = 12; cols <= 200; cols++) {
    const layout = p.detailColumns(cols, 7, 1, "UTC");
    for (const r of rows) {
      const text = strip(p.row(r, layout, "token_expired", NOW));
      assert.ok(p.width(text) <= cols, `${cols} cols: "${text}" is ${p.width(text)} wide`);
    }
  }
});

test("the details view doesn't change the panel's height", () => {
  p.ui.profiles = p.parse(DEVIN_DOC);
  p.ui.issues = {};
  p.ui.collapsed = false;
  p.ui.details = false;
  const before = p.wantedRows();
  p.ui.details = true;
  assert.equal(p.wantedRows(), before);
  p.ui.details = false;
});

test("a row that couldn't be read keeps the extra columns in line", () => {
  const [ok] = p.parse(DEVIN_DOC);
  const bad = { ...p.parse(DOC)[2], lastActivity: "2026-11-03T21:00:00Z" };
  const layout = p.columns(120, 7, 1, { active: true, login: true, stale: false });
  const at = (r) => strip(p.row(r, layout, null, NOW)).indexOf("seen");
  assert.ok(at(ok) > 0);
  assert.equal(at(bad), at(ok));
});

test("a narrow footer keeps q close", () => {
  const strip2 = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
  const cols = 36, out = [];
  const write = process.stdout.write, c = process.stdout.columns, r = process.stdout.rows;
  Object.defineProperty(process.stdout, "columns", { value: cols, configurable: true });
  Object.defineProperty(process.stdout, "rows", { value: 12, configurable: true });
  process.stdout.write = (s) => { out.push(s); return true; };
  try {
    p.ui.profiles = p.parse(DOC); p.ui.issues = {}; p.ui.collapsed = false; p.ui.details = false; p.ui.loaded = true;
    p.draw();
  } finally {
    process.stdout.write = write;
    Object.defineProperty(process.stdout, "columns", { value: c, configurable: true });
    Object.defineProperty(process.stdout, "rows", { value: r, configurable: true });
  }
  assert.match(strip2(out.join("")), /r refresh · c collapse · q close/);
});

// mcc #132: API-key profiles, billed by the API instead of a Claude subscription. No
// windows; the spend this month on this machine and an optional budget instead.
const API_DOC = JSON.stringify({
  schema: 2,
  profiles: [
    { name: "default", is_default: true, provider: "claude", last_activity: "2026-11-03T21:53:00Z", login_expires_at: "2026-11-09T22:00:00Z",
      usage: { status: "ok", five_hour: { percent: 12, resets_at: "2026-11-04T01:40:00Z" }, weekly: { percent: 30, resets_at: "2026-11-09T14:00:00Z" }, source: "cache", updated_at: "2026-11-03T20:30:00Z" } },
    { name: "api", is_default: false, provider: "claude", auth: "api_key", last_activity: "2026-11-03T21:00:00Z", login_expires_at: null, login_warning: false,
      usage: { status: "unavailable", reason: "no_data", five_hour: null, weekly: null, source: "cache", updated_at: null, est_cost_usd: 3.324475100000001, budget_usd: 50 } },
  ],
});
const apiRow = (usage) => ({ ...p.parse(API_DOC)[1], ...usage });

test("parse reads an API-key profile's spend and budget", () => {
  const [d, a] = p.parse(API_DOC);
  assert.equal(d.apiKey, false);
  assert.equal(d.cost, null);
  assert.equal(a.apiKey, true);
  assert.equal(a.cost, 3.324475100000001);
  assert.equal(a.budget, 50);
  // Older mcc sends no `auth`: every profile is a subscription one, as before.
  assert.ok(p.parse(DOC).every((r) => !r.apiKey && r.cost == null && r.budget == null));
});

test("an API-key profile's spend reads as mcc says it", () => {
  assert.deepEqual(p.spendTexts(apiRow({})).slice(0, 3), ["est. $3.32 this month of $50.00 budget (7%)", "$3.32 this month of $50.00 (7%)", "$3.32 of $50.00 (7%)"]);
  assert.equal(p.spendTexts(apiRow({ budget: null }))[0], "est. $3.32 this month");
  assert.equal(p.spendTexts(apiRow({ budget: 0 }))[0], "est. $3.32 this month of $0.00 budget");
  assert.equal(p.spendTexts(apiRow({ cost: null }))[0], "no cost recorded yet; $50.00 budget");
  assert.equal(p.spendTexts(apiRow({ cost: null, budget: null }))[0], "no cost recorded yet");
  assert.deepEqual(p.spendTexts(apiRow({ reason: "disabled" })), ["usage off (MCC_NO_USAGE)"]);
});

test("an API-key profile's row shows its spend in place of the windows, at every width", () => {
  const [d, a] = p.parse(API_DOC);
  const wide = p.columns(100, 7);
  const row = strip(p.row(a, wide, null, NOW));
  assert.match(row, /api +api █*░+ est\. \$3\.32 this month of \$50\.00 budget \(7%\)/);
  assert.doesNotMatch(row, /5h|wk|no usage|⚠/);
  // Its bar ends where the 5-hour bars end, and the row is as wide as theirs.
  const end = (r) => r.lastIndexOf("░");
  assert.equal(end(row), end(strip(p.row({ ...d, five: { percent: 0, resetsAt: null } }, wide, null, NOW)).split(" wk")[0]));
  assert.equal(p.width(row), p.width(strip(p.row({ ...d, updatedAt: null }, wide, null, NOW))));
  assert.match(strip(p.row(a, p.columns(60, 7), null, NOW)), /api +api ░+ \$3\.32 this month of \$50\.00 \(7%\)/);
  assert.match(strip(p.row(a, p.columns(40, 7), null, NOW)), /api +api \$3\.32 \(7%\)/);
  assert.match(strip(p.row(a, p.columns(22, 7), null, NOW)), /api +\$3\.32 \(7%\)$/);
  // Over budget: the bar is full.
  assert.match(strip(p.row(apiRow({ cost: 60 }), wide, null, NOW)), /api █+ .*\(120%!!\)/);
  // No budget, no bar.
  assert.match(strip(p.row(apiRow({ budget: null }), wide, null, NOW)), /api +api est\. \$3\.32 this month +$/);
});

test("a compact API-key row marks 80% and 95% of the budget with ! and !!, not by color alone", () => {
  const compact = p.columns(24, 7);
  assert.equal(compact.compact, true);
  const text = (usage) => strip(p.row(apiRow(usage), compact, null, NOW));
  // No room for "(82%!)" in 10 columns: the marker the subscription rows have.
  assert.match(text({ cost: 41 }), /api +\$41\.00!$/);
  assert.match(text({ cost: 48.5 }), /api +\$48\.50!!$/);
  assert.match(text({ cost: 60 }), /api +\$60\.00!!$/);
  assert.match(text({ cost: 1234.56, budget: 1272.74 }), /api +\$1234\.56!!$/);
  // Under 80%, and with no budget to be a share of: the amount alone, as before.
  assert.match(text({ cost: 30 }), /api +\$30\.00$/);
  assert.match(text({}), /api +\$3\.32 \(7%\)$/);
  assert.match(text({ cost: 48.5, budget: null }), /api +\$48\.50$/);
  assert.match(text({ cost: 48.5, budget: 0 }), /api +\$48\.50$/);
  // The marker goes with the color, which rounds the share as the row prints it.
  assert.equal(p.spendTexts(apiRow({ cost: 39.8 })).at(-2), "$39.80!");
  assert.equal(p.spendTexts(apiRow({ cost: 39.7 })).at(-1), "$39.70");
  assert.ok(p.spendTexts(apiRow({ cost: 39.7 })).every((t) => !t.includes("!")));
  // The forms that say the share carry the marker on it, as `mcc usage` prints it: (82%!), (97%!!).
  assert.equal(p.spendTexts(apiRow({ cost: 41 }))[0], "est. $41.00 this month of $50.00 budget (82%!)");
  assert.deepEqual(p.spendTexts(apiRow({ cost: 48.5 })), ["est. $48.50 this month of $50.00 budget (97%!!)", "$48.50 this month of $50.00 (97%!!)", "$48.50 of $50.00 (97%!!)", "$48.50 (97%!!)", "$48.50!!", "$48.50"]);
  assert.match(strip(p.row(apiRow({ cost: 48.5 }), p.columns(40, 7), null, NOW)), /api +api \$48\.50 \(97%!!\) *$/);
  assert.match(strip(p.row(apiRow({ cost: 48.5 }), p.detailColumns(100, 7), null, NOW)), /api \$48\.50 \(97%!!\) *$/);
});

test("an API-key profile's row keeps the extra columns in line", () => {
  const [d, a] = p.parse(API_DOC);
  const layout = p.columns(120, 7, 1, { active: true, login: true, stale: false });
  const at = (r) => strip(p.row(r, layout, null, NOW)).indexOf("seen");
  assert.ok(at(d) > 0);
  assert.equal(at(a), at(d));
});

test("details show an API-key profile's spend where the reset times go", () => {
  const a = p.parse(API_DOC)[1];
  const v = strip(p.row(a, p.detailColumns(100, 7), null, NOW));
  assert.match(v, /api +seen 1h +login — +upd — +api \$3\.32 of \$50\.00 \(7%\)/);
  assert.doesNotMatch(v, /5h|wk/);
});

test("an API-key profile needs no login: no notice, no ⚠, no issue from a refresh", () => {
  const rows = p.parse(API_DOC);
  p.ui.profiles = rows;
  p.ui.issues = {};
  assert.deepEqual(p.noticeLines(NOW), []);
  // A refresh reports it as not logged in, for older readers.
  const live = p.parse(API_DOC.replace('"no_data"', '"not_logged_in"').replaceAll('"source":"cache"', '"source":"live"'));
  assert.equal(live[1].reason, "not_logged_in");
  assert.deepEqual(p.liveIssues(live), {});
  p.ui.issues = { api: "not_logged_in" };
  assert.deepEqual(p.noticeLines(NOW), []);
  assert.doesNotMatch(strip(p.row(rows[1], p.columns(100, 7), "not_logged_in", NOW)), /⚠/);
  // A subscription profile that isn't logged in still gets both.
  const out = { ...rows[0], name: "work", isDefault: false, status: "unavailable", reason: "not_logged_in", five: null, week: null };
  assert.deepEqual(p.liveIssues([out]), { work: "not_logged_in" });
  p.ui.profiles = [out];
  p.ui.issues = {};
  assert.deepEqual(p.noticeLines(NOW).map((n) => n.text), ["work: not logged in · mcc login work"]);
});

test("accounts are ordered by weekly use, least first, with API-key profiles last", () => {
  const doc = JSON.stringify({
    schema: 2,
    profiles: [
      { name: "api", auth: "api_key", usage: { status: "unavailable", reason: "no_data", est_cost_usd: 1 } },
      { name: "heavy", usage: { status: "ok", five_hour: { percent: 5 }, weekly: { percent: 70 } } },
      { name: "gone", usage: { status: "unavailable", reason: "token_expired" } },
      { name: "light", is_default: true, usage: { status: "ok", five_hour: { percent: 90 }, weekly: { percent: 10 } } },
      { name: "devin", provider: "devin", usage: { status: "ok", daily: { percent: 1 }, weekly: { percent: 40 } } },
      { name: "tied", usage: { status: "ok", weekly: { percent: 70 } } },
    ],
  });
  const rows = p.ordered(p.parse(doc));
  assert.deepEqual(rows.map((r) => r.name), ["light", "devin", "heavy", "tied", "gone", "api"]);
  assert.deepEqual(rows.map((r) => r.index), [1, 2, 3, 4, 5, 6]);
  // parse itself keeps mcc's order and numbers.
  assert.deepEqual(p.parse(doc).map((r) => r.index), [1, 2, 3, 4, 5, 6]);
  assert.equal(p.parse(doc)[0].name, "api");
});

// ── The Herdr app's copy ────────────────────────────────────────────────────

const system = () => import("data:text/javascript;base64," +
  fs.readFileSync(path.join(__dirname, "..", "herdr-app", "mcc-usage", "system.js")).toString("base64"));

test("panel.js's parsers give what system.js's give, on every fixture", async () => {
  const sys = await system();
  const texts = [F.PROC_STAT_1, F.PROC_STAT_2, F.MEMINFO, F.VM_STAT, F.IOSTAT, F.NET_DEV, F.NETSTAT, F.EMPTY, F.GARBAGE, null];
  for (const text of texts) {
    for (const fn of ["parseProcStat", "parseMeminfo", "parseNetstat"]) assert.deepEqual(p[fn](text), sys[fn](text), `${fn} on ${JSON.stringify(text)?.slice(0, 30)}`);
    assert.deepEqual(p.parseVmStat(text, F.MEMSIZE), sys.parseVmStat(text, F.MEMSIZE));
    assert.deepEqual(p.parseNetDev(text), sys.parseNetDev(text));
  }
  const virtual = (n) => (n === "eth0" ? true : n === "wg0" ? false : undefined);
  assert.deepEqual(p.parseNetDev(F.NET_DEV, virtual), sys.parseNetDev(F.NET_DEV, virtual));
  const a = p.parseProcStat(F.PROC_STAT_1), b = p.parseProcStat(F.PROC_STAT_2);
  assert.equal(p.cpuPercent(a, b), sys.cpuPercent(a, b));
  const pairs = [[{ rx: 1000, tx: 500, at: 0 }, { rx: 3000, tx: 500, at: 2000 }], [{ rx: 3000, tx: 500, at: 0 }, { rx: 1000, tx: 900, at: 1000 }], [null, { rx: 1, tx: 1, at: 1 }]];
  for (const [x, y] of pairs) {
    assert.deepEqual(p.rate(x, y), sys.rate(x, y));
    assert.deepEqual(p.step(x, y, p.rate), sys.step(x, y, sys.rate));
  }
  for (const n of [0, 512, 40 * 1024, 1.2 * 1024 ** 2, 28 * 1024 ** 3, 3 * 1024 ** 5, NaN, -1]) {
    for (const fn of ["formatBytes", "formatRate", "shortBytes"]) assert.equal(p[fn](n), sys[fn](n), `${fn}(${n})`);
  }
  assert.equal(p.formatPair(MEM.used, MEM.total), sys.formatPair(MEM.used, MEM.total));
  for (const v of [undefined, null, 5]) assert.equal(p.label(v, String), sys.label(v, String));
});


test("a stats command that timed out reads as unavailable, even with some output", (t) => {
  withUi(t, { stats: {}, cpuBase: null, netBase: null, ioBase: null });
  // run() reports a killed program as code 0 with `error` set and what it printed so far.
  const killed = { code: 0, error: Object.assign(new Error("killed"), { killed: true }), stdout: F.NETSTAT.split("\n").slice(0, 9).join("\n"), stderr: "" };
  assert.equal(p.readout(killed, p.parseNetstat), null);
  assert.equal(p.readout({ code: 1, error: null, stdout: F.NETSTAT }, p.parseNetstat), null);
  assert.equal(p.readout({ code: 0, error: null, stdout: "" }, p.parseNetstat), null);
  p.applyStats({ cpu: { total: 1000, idle: 850 }, mem: MEM, net: p.readout(killed, p.parseNetstat), at: 0 });
  p.applyStats({ cpu: { total: 1900, idle: 1600 }, mem: MEM, net: null, at: 5000 });
  assert.match(strip(p.statsRows(80)[1]), /^ net unavailable/);
});

// ── Claude Code's status in the title line ────────────────────────────

const comps = (status, name = "Claude Code") => ({ components: [{ name: "claude.ai", status: "major_outage" }, { name, status }] });
const answer = (body, { ok = true, raw = false } = {}) => ({
  ok, status: ok ? 200 : 503,
  json: async () => { if (raw) throw new SyntaxError("Unexpected token <"); return body; },
  body: { cancel: async () => {} },
});
// A stand-in for status.claude.com, and a quiet stdout for the draw() each read ends with.
function withStatusPage(t, respond) {
  const fetch = globalThis.fetch, write = process.stdout.write;
  const calls = [];
  globalThis.fetch = async (url, opts) => { calls.push({ url, opts }); return respond(url, opts); };
  process.stdout.write = () => true;
  t.after(() => { globalThis.fetch = fetch; process.stdout.write = write; });
  withUi(t, { status: null, statusing: false, collapsed: false, profiles: p.parse(DOC), stats: STATES.read, refreshing: false, flash: null, loaded: true });
  return calls;
}
const sgrOf = (line, text) => { const i = line.indexOf(text); return i < 0 ? null : line.slice(0, i).match(/\x1b\[([0-9;]+)m$/)?.[1]; };

test("the title line names Claude Code's status from its component, a mark and colour of its own for each state", async (t) => {
  let state = "operational";
  const calls = withStatusPage(t, () => answer(comps(state)));
  const want = {
    operational: ["●", "Claude Code operational", "32"],
    degraded_performance: ["▲", "Claude Code degraded", "33"],
    partial_outage: ["✕", "Claude Code partial outage", "31"],
    major_outage: ["✕", "Claude Code outage", "31"],
    under_maintenance: ["◆", "Claude Code maintenance", "36"],
  };
  for (const [s, [mark, words, colour]] of Object.entries(want)) {
    state = s;
    p.ui.status = null;
    await p.fetchStatus();
    assert.equal(p.ui.status.state, s);
    const line = p.header(120);
    assert.match(strip(line), new RegExp(`^ ▾ mcc usage ${mark} ${words} `), s);
    assert.equal(sgrOf(line, `${mark} ${words}`), colour, `${s} is drawn in its colour`);
  }
  assert.equal(calls.at(-1).url, "https://status.claude.com/api/v2/components.json");
  assert.ok(calls.at(-1).opts.signal, "the read gives up after a timeout");
  // Outages and degraded service look unlike the normal state, colour aside.
  assert.notEqual(want.operational[0], want.degraded_performance[0]);
  assert.notEqual(want.operational[0], want.major_outage[0]);
});

test("Claude Code's status reads unknown, and the panel still draws, when status.claude.com can't say", async (t) => {
  let respond;
  withStatusPage(t, (...a) => respond(...a));
  const cases = {
    "HTTP 503": () => answer(null, { ok: false }),
    "not JSON": () => answer(null, { raw: true }),
    "null": () => answer(null),
    "no components": () => answer({ page: {} }),
    "no Claude Code component": () => answer({ components: [{ name: "claude.ai", status: "operational" }] }),
    "a state it doesn't know": () => answer(comps("on_fire")),
    "refused": () => Promise.reject(new TypeError("fetch failed")),
    "timed out": () => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
  };
  for (const [name, r] of Object.entries(cases)) {
    respond = r;
    p.ui.status = { state: "operational", at: 0 };
    await p.fetchStatus();
    assert.equal(p.ui.status.state, "unknown", name);
    const line = p.header(120);
    assert.match(strip(line), /^ ▾ mcc usage \? Claude Code status unknown /, name);
    assert.equal(sgrOf(line, "? Claude Code status unknown"), "90", `${name}: dim`);
    assert.match(strip(line), /↻ refresh/, `${name}: the refresh button is still there`);
  }
  // The rest of the panel draws as before.
  let frame = "";
  process.stdout.write = (s) => { frame += s; return true; };
  p.draw();
  const text = strip(frame);
  for (const name of ["default", "work", "old"]) assert.match(text, new RegExp(name), `${name}'s row is drawn`);
  // And a Node without fetch reads unknown too.
  globalThis.fetch = undefined;
  p.ui.status = null;
  await p.fetchStatus();
  assert.equal(p.ui.status.state, "unknown");
});

test("Claude Code's status is read at start, again once a minute old, and one read at a time", async (t) => {
  let state = "operational";
  const calls = withStatusPage(t, () => answer(comps(state)));
  await p.pollStatus();
  assert.equal(calls.length, 1, "read when there's none yet");
  const at = p.ui.status.at;
  await p.pollStatus(at + p.STATUS_POLL - 1);
  assert.equal(calls.length, 1, "not again within a minute");
  state = "major_outage";
  await p.pollStatus(at + p.STATUS_POLL);
  assert.equal(calls.length, 2, "again once a minute old");
  assert.match(strip(p.header(120)), /Claude Code outage/, "the title line follows the change");
  // A read that's still running isn't doubled.
  let release;
  globalThis.fetch = async () => { calls.push({}); await new Promise((r) => { release = r; }); return answer(comps("operational")); };
  p.ui.status = null;
  const first = p.pollStatus(), second = p.pollStatus();
  await second;
  release();
  await first;
  assert.equal(calls.length, 3);
  assert.equal(p.ui.status.state, "operational");
});

test("the status fits the title line: named where there's room, its mark alone, or gone; an outage before the keys", (t) => {
  withStatusPage(t, () => answer(comps("operational")));
  for (const collapsed of [false, true]) {
    p.ui.collapsed = collapsed;
    for (const state of [...Object.keys(STATES_OF_STATUS), "unknown"]) {
      p.ui.status = { state, at: Date.now() };
      for (const cols of [24, 28, 32, 36, 40, 50, 60, 72, 80, 120, 200]) {
        const line = p.header(cols), text = strip(line);
        const where = `${state} at ${cols} cols${collapsed ? ", collapsed" : ""}: "${text}"`;
        assert.ok(p.width(text) <= cols, where);
        const label = text.indexOf("↻ refresh");
        assert.ok(label > 0, `${where}: the refresh button is drawn`);
        // The status sits right after the title and isn't on the refresh button.
        const mark = text.indexOf(STATES_OF_STATUS[state] ?? "?", 12);
        if (mark === 13) assert.ok(!p.ui.buttons.some((b) => b.action === p.refresh && mark >= b.from && mark < b.to), `${where}: the status isn't the refresh button`);
        const toggle = p.ui.buttons.find((b) => b.row === 0 && b.from === 0);
        const button = p.ui.buttons.find((b) => b.row === 0 && label >= b.from && label < b.to);
        assert.ok(button && toggle.to <= button.from, `${where}: the caret still collapses`);
      }
    }
  }
  // Operational or unknown never takes room from the summary or "updated …" text.
  const infoOf = (cols) => strip(p.header(cols)).replace(/^ [▸▾] mcc usage/, "").replace(/ +↻ refresh +$/, "");
  for (const collapsed of [false, true]) {
    p.ui.collapsed = collapsed;
    for (const cols of [24, 28, 32, 36, 40, 44, 47, 50, 60, 72, 80, 120, 200]) {
      p.ui.status = null;
      const bare = infoOf(cols).trim();
      for (const state of ["operational", "unknown"]) {
        p.ui.status = { state, at: Date.now() };
        const shown = infoOf(cols);
        const said = state === "operational" ? ["● Claude Code operational", "● Operational", "●"] : ["? Claude Code status unknown", "? Status unknown", "?"];
        const at = said.find((s) => shown.startsWith(" " + s + " ") || shown === " " + s);
        assert.equal((at ? shown.slice(at.length + 1) : shown).trim(), bare, `${state} at ${cols} cols${collapsed ? ", collapsed" : ""}: "${shown}"`);
      }
    }
  }
  // Operational, collapsed at the default 36 cells: the keys keep their place, the status gives way.
  p.ui.collapsed = true;
  p.ui.status = { state: "operational", at: Date.now() };
  assert.match(strip(p.header(36)), / c▸ r↻ q✕ +↻ refresh/);
  // An outage there takes the room first.
  p.ui.status = { state: "major_outage", at: Date.now() };
  assert.match(strip(p.header(36)), /^ ▸ mcc usage ✕/);
  // Expanded, the status is named and "updated …" still shows at the default width.
  p.ui.collapsed = false;
  p.ui.status = { state: "operational", at: Date.now() };
  const mid = strip(p.header(60));
  assert.match(mid, /^ ▾ mcc usage ● (Claude Code )?[Oo]perational /, mid);
  assert.match(mid, /updated/, mid);
});
const STATES_OF_STATUS = { operational: "●", degraded_performance: "▲", partial_outage: "✕", major_outage: "✕", under_maintenance: "◆" };
