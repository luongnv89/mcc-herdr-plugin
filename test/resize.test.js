"use strict";
// The panel's height: fitting its content, and after a drag, against a scripted Herdr.
// panel.js reads execFile and HERDR_PANE_ID when it loads, so they're set before the
// require below, in a test file of its own.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

let herdr = () => ({ code: 1, stderr: "no herdr in tests" });
const answer = (cb, r) => cb(r.code ? Object.assign(new Error("exit"), { code: r.code }) : null, r.stdout ?? "", r.stderr ?? "");
require("node:child_process").execFile = (cmd, args, opts, cb) => {
  const r = path.basename(cmd) === "herdr" ? herdr(args) : { code: 1, stderr: `no ${cmd} in tests` };
  setImmediate(() => answer(cb, r));
};
delete process.env.HERDR_BIN_PATH;
process.env.HERDR_PANE_ID = "w1:p2";
const p = require("../panel.js");

// `n` accounts, all read: no notices under the table.
function accounts(n) {
  const profiles = Array.from({ length: n }, (_, i) => ({ name: `acct${i + 1}`, usage: { status: "ok", five_hour: null, weekly: null } }));
  p.ui.profiles = p.parse(JSON.stringify({ schema: 2, profiles }));
  p.ui.issues = {};
  p.ui.error = null;
  p.ui.liveError = null;
  p.ui.collapsed = false;
}

// A tab `total` rows high: w1:p1 above the panel (w1:p2), their divider at `ratio`
// of the split, as `herdr api snapshot` shows it. A `pane resize`, recorded in
// `resized`, moves the divider by its amount, and Herdr keeps each pane at least
// `min` of the split. A new `ratio` is a drag; `extra` holds panes added to the tab.
// `reach`, when set, is the most rows a resize gets the panel to, as a fit that can't
// quite reach its rows.
function fakeTab(t, total, { min = 0.1 } = {}) {
  p.resetFit();
  t.after(() => { herdr = () => ({ code: 1, stderr: "no herdr in tests" }); });
  const tab = { ratio: 0.5, total, min, resized: [], extra: [], reach: Infinity, moved: false };
  tab.top = () => Math.round(tab.total * tab.ratio);
  tab.panel = () => Math.min(tab.total - tab.top(), tab.moved ? tab.reach : Infinity);
  const reply = (doc) => ({ code: 0, stdout: JSON.stringify(doc) });
  herdr = (args) => {
    if (args[0] === "api" && args[1] === "snapshot") {
      const top = tab.top();
      const panes = [
        { pane_id: "w1:p1", rect: { x: 0, y: 0, width: 80, height: top } },
        { pane_id: "w1:p2", rect: { x: 0, y: top, width: 80, height: tab.panel() } },
        ...tab.extra.map((pane_id) => ({ pane_id, rect: { x: 80, y: 0, width: 40, height: total } })),
      ];
      const layout = { workspace_id: "w1", tab_id: "w1:t1", focused_pane_id: "w1:p1", area: { x: 0, y: 0, width: 120, height: total }, panes,
        splits: [{ direction: "down", rect: { x: 0, y: 0, width: 80, height: total } }] };
      return reply({ result: { snapshot: { layouts: [layout], panes: panes.map(({ pane_id }) => ({ pane_id })) } } });
    }
    if (args[0] === "pane" && args[1] === "resize") {
      const opt = (k) => args[args.indexOf(k) + 1];
      assert.equal(opt("--pane"), "w1:p2", "the panel resizes itself");
      const amount = Number(opt("--amount")), direction = opt("--direction");
      tab.resized.push({ direction, amount });
      tab.ratio = Math.max(tab.min, Math.min(1 - tab.min, tab.ratio + (direction === "down" ? amount : -amount)));
      tab.moved = true;
      return reply({ result: {} });
    }
    return { code: 1, stderr: `no herdr ${args.join(" ")} in tests` };
  };
  return tab;
}

test("the first fit brings the panel to its rows", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  await p.resize();
  assert.equal(p.wantedRows(), 10);
  assert.equal(tab.panel(), 10);
  assert.equal(tab.resized[0].direction, "down", "moving the divider down shrinks the panel");
});

test("the pane's border and title count: the panel's terminal gets its rows", async (t) => {
  const was = Object.getOwnPropertyDescriptor(process.stdout, "rows");
  t.after(() => (was ? Object.defineProperty(process.stdout, "rows", was) : delete process.stdout.rows));
  accounts(5);
  const tab = fakeTab(t, 60);
  // A pane 30 rows high whose terminal has 29: one row of title.
  Object.defineProperty(process.stdout, "rows", { value: tab.panel() - 1, configurable: true, writable: true });
  await p.resize();
  assert.equal(tab.panel(), p.wantedRows() + 1);
});

test("a panel that isn't the bottom of a top/bottom split is left as it is", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  const real = herdr;
  herdr = (args) => {
    const r = real(args);
    if (args[1] !== "snapshot") return r;
    const doc = JSON.parse(r.stdout);
    doc.result.snapshot.layouts[0].splits = [];
    return { code: 0, stdout: JSON.stringify(doc) };
  };
  await p.resize();
  assert.deepEqual(tab.resized, []);
});

test("a drag that leaves the panel shorter than its accounts snaps back to fit them", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  await p.resize();
  assert.equal(tab.panel(), p.wantedRows());
  // The user drags the divider down: the panel is 3 rows high.
  tab.resized.length = 0;
  tab.ratio = 0.95;
  assert.equal(await p.settleResize(), true);
  assert.ok(tab.resized.length >= 1, "the divider moves back");
  assert.equal(tab.resized[0].direction, "up");
  assert.equal(tab.panel(), p.wantedRows(), "every account shows");
});

test("a drag that makes the panel taller stays", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  await p.resize();
  tab.resized.length = 0;
  tab.ratio = 0.5;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, [], "nothing moves the divider");
  assert.equal(tab.panel(), 30);
});

test("the smallest height follows the accounts: one more and a short drag snaps to fit it too", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  await p.resize();
  accounts(8);
  tab.ratio = 0.95;
  assert.equal(await p.settleResize(), true);
  assert.equal(p.wantedRows(), 13);
  assert.equal(tab.panel(), 13);
});

test("a pane added to the tab, which evens out its splits, makes the panel fit again", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  await p.resize();
  assert.equal(tab.panel(), 10);
  tab.extra.push("w1:p9");
  tab.ratio = 0.5;
  assert.equal(await p.settleResize(), true);
  assert.equal(tab.panel(), 10);
});

test("accounts that need more than 60% of the split: a fit stops at 60%, a short drag snaps back past it to fit them all", async (t) => {
  accounts(15);
  const tab = fakeTab(t, 30);
  // The first fit, like one for new content that the split can't hold, stops at 60%: the rows scroll.
  await p.resize();
  assert.equal(tab.panel(), 18);
  assert.ok(tab.panel() < p.wantedRows(), "the rows scroll");
  // The fit's own move settles: nothing moves again.
  tab.resized.length = 0;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, []);
  // A drag shorter snaps back past 60%, to every account, once.
  tab.ratio = 0.8;
  assert.equal(await p.settleResize(), true);
  assert.equal(tab.panel(), p.wantedRows(), "every account shows");
  assert.ok(tab.panel() > 18, "past 60% of the split");
  tab.resized.length = 0;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, []);
});

test("accounts the split can't hold: the snap back goes as far as Herdr lets it, then stops", async (t) => {
  accounts(15);
  const tab = fakeTab(t, 20);
  await p.resize();
  assert.equal(tab.panel(), 12);
  tab.ratio = 0.8;
  assert.equal(await p.settleResize(), true);
  assert.equal(tab.ratio, tab.min, "the pane above keeps what Herdr keeps it");
  assert.ok(tab.panel() < p.wantedRows(), "past that, the rows scroll");
  // The snap's own move settles: no endless snapping.
  tab.resized.length = 0;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, []);
});

test("accounts the split can't hold: after the snap, a drag shorter keeps its place until the accounts change", async (t) => {
  accounts(16);
  const tab = fakeTab(t, 20);
  await p.resize();
  tab.ratio = 0.8;
  assert.equal(await p.settleResize(), true);
  assert.equal(tab.ratio, tab.min);
  // The user takes the pane above back: it stays.
  tab.resized.length = 0;
  tab.ratio = 0.7;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, [], "no snap back");
  assert.equal(tab.ratio, 0.7);
  // One account fewer, still too many for the split: the content fit stops at 60%,
  // and a short drag snaps back again.
  accounts(15);
  await p.refit();
  assert.equal(tab.panel(), 12);
  tab.ratio = 0.8;
  assert.equal(await p.settleResize(), true);
  assert.equal(tab.ratio, tab.min, "snapping works again");
});

test("a snap back that Herdr stops short of every account isn't repeated: a later drag keeps its place", async (t) => {
  // 14 accounts want 19 of the 20 rows, under 99% of the split, but Herdr keeps the
  // pane above a tenth of it: the panel can't get past 18.
  accounts(14);
  const tab = fakeTab(t, 20);
  await p.resize();
  tab.ratio = 0.8;
  assert.equal(await p.settleResize(), true);
  assert.equal(tab.ratio, tab.min);
  assert.ok(tab.panel() < p.wantedRows());
  tab.resized.length = 0;
  tab.ratio = 0.7;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, [], "the pane above can be had back");
  assert.equal(tab.ratio, 0.7);
});

test("a snapshot of an unexpected shape leaves the pane as it is", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  herdr = () => ({ code: 0, stdout: JSON.stringify({ result: { snapshot: { layouts: [{ panes: [{ pane_id: "w1:p2", rect: { x: 0, y: 0, width: 80, height: 30 } }] }] } } }) });
  await p.resize();
  assert.deepEqual(tab.resized, []);
});

test("past 60% after a snap, new content refits to every account, not back to 60%", async (t) => {
  accounts(15);
  const tab = fakeTab(t, 30);
  await p.resize();
  tab.ratio = 0.8;
  await p.settleResize();
  assert.equal(tab.panel(), p.wantedRows());
  // One more account: the panel grows to show it too.
  accounts(16);
  await p.refit();
  assert.equal(tab.panel(), p.wantedRows(), "every account shows");
  tab.resized.length = 0;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, []);
  // Two fewer: the panel shrinks to fit them, still past 60%.
  accounts(14);
  await p.refit();
  assert.equal(tab.panel(), p.wantedRows(), "shrinks to fit, not to 60%");
  assert.ok(tab.panel() > 18);
});

test("accounts that need more than 60% of the split: a drag taller than 60% stays", async (t) => {
  accounts(15);
  const tab = fakeTab(t, 30);
  await p.resize();
  assert.equal(tab.panel(), 18);
  // The user drags the panel taller, past 60% and past what its accounts need.
  tab.resized.length = 0;
  tab.ratio = 0.2;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, [], "nothing pulls the divider back to 60%");
  assert.equal(tab.panel(), 24);
});

test("a pane made narrower than the widest speeds loses a stats line and refits; wider gets it back", async (t) => {
  const was = Object.getOwnPropertyDescriptor(process.stdout, "columns");
  t.after(() => (was ? Object.defineProperty(process.stdout, "columns", was) : delete process.stdout.columns));
  Object.defineProperty(process.stdout, "columns", { value: 80, configurable: true, writable: true });
  accounts(5);
  const tab = fakeTab(t, 60);
  await p.resize();
  assert.equal(tab.panel(), 10);
  assert.equal(await p.refit(), false, "same width: nothing to fit");
  process.stdout.columns = 40;
  assert.equal(await p.refit(), true);
  assert.equal(tab.panel(), 9, "one row shorter");
  process.stdout.columns = 50;
  tab.resized.length = 0;
  assert.equal(await p.refit(), false, "still narrow: nothing moves");
  assert.deepEqual(tab.resized, []);
  process.stdout.columns = 80;
  assert.equal(await p.refit(), true);
  assert.equal(tab.panel(), 10, "the row comes back");
});

test("a fit that ends short of its rows isn't set off again by its own move", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  tab.reach = p.wantedRows() - 2;
  await p.resize();
  assert.equal(tab.panel(), tab.reach);
  // The fit's own move settles: it doesn't read as a drag, so nothing moves again.
  tab.resized.length = 0;
  await p.settleResize();
  assert.deepEqual(tab.resized, [], "no endless snapping");
});

test("collapsed, a drag never snaps the panel back", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60);
  p.ui.collapsed = true;
  await p.resize();
  tab.resized.length = 0;
  tab.ratio = 0.9;
  assert.equal(await p.settleResize(), false);
  assert.deepEqual(tab.resized, []);
  p.ui.collapsed = false;
});

// A second fit asked for while one runs (a double press of c, a double click on the
// title) isn't dropped: it runs once the first ends, so the panel ends at its rows.
test("a fit asked for while another runs still happens, after it", async (t) => {
  accounts(5);
  const tab = fakeTab(t, 60, { min: 0.01 });
  const real = herdr;
  // Toggle collapsed and fit; just as that fit's move lands, toggle back and fit again.
  async function doubleToggle() {
    let again = null;
    tab.resized.length = 0;
    herdr = (args) => {
      const r = real(args);
      if (!again && args[1] === "snapshot" && tab.resized.length) {
        p.ui.collapsed = !p.ui.collapsed;
        again = p.resize();
      }
      return r;
    };
    p.ui.collapsed = !p.ui.collapsed;
    await p.resize();
    herdr = real;
    assert.ok(again, "the second fit was asked for mid-fit");
    await again;
  }
  await p.resize();
  assert.equal(tab.panel(), 10);
  // Expanded, collapsed, then expanded again mid-fit: every account shows.
  await doubleToggle();
  assert.equal(p.ui.collapsed, false);
  assert.equal(tab.panel(), p.wantedRows(), "expanded, the panel fits its accounts");
  // Collapsed, expanded, then collapsed again mid-fit: only the header.
  p.ui.collapsed = true;
  await p.resize();
  assert.equal(tab.panel(), 1);
  await doubleToggle();
  assert.equal(p.ui.collapsed, true);
  assert.equal(tab.panel(), p.wantedRows(), "collapsed, the panel is back to its header");
  p.ui.collapsed = false;
});

test("while Herdr doesn't answer, nothing moves and nothing fails", async (t) => {
  accounts(5);
  fakeTab(t, 60);
  herdr = () => ({ code: 1, stderr: '{"error":{"code":"server_not_running"}}' });
  await p.resize();
  assert.equal(await p.settleResize(), false);
});
