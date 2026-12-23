import test from "node:test";
import assert from "node:assert/strict";
import { parseTimeframeInput, isTimeframeStartKey } from "../timeframeParser.ts";
import { CommandRegistry, fuzzyScore } from "../CommandRegistry.ts";
import { KeyboardShortcutManager, matchesCombo, parseCombo } from "../KeyboardShortcutManager.ts";

test("parseTimeframeInput maps standard and custom intervals", () => {
  assert.deepEqual(parseTimeframeInput("1"), { ok: true, interval: "1m", label: "1 minute" });
  assert.deepEqual(parseTimeframeInput("3"), { ok: true, interval: "3m", label: "3 minutes" });
  assert.deepEqual(parseTimeframeInput("5"), { ok: true, interval: "5m", label: "5 minutes" });
  assert.deepEqual(parseTimeframeInput("15"), { ok: true, interval: "15m", label: "15 minutes" });
  assert.deepEqual(parseTimeframeInput("30"), { ok: true, interval: "30m", label: "30 minutes" });
  assert.deepEqual(parseTimeframeInput("45"), { ok: true, interval: "45m", label: "45 minutes" });
  assert.deepEqual(parseTimeframeInput("60"), { ok: true, interval: "1h", label: "1 hour" });
  assert.deepEqual(parseTimeframeInput("120"), { ok: true, interval: "2h", label: "2 hours" });
  assert.deepEqual(parseTimeframeInput("240"), { ok: true, interval: "4h", label: "4 hours" });
  assert.deepEqual(parseTimeframeInput("D"), { ok: true, interval: "1d", label: "1 day" });
  assert.deepEqual(parseTimeframeInput("W"), { ok: true, interval: "1wk", label: "1 week" });
  assert.deepEqual(parseTimeframeInput("M"), { ok: true, interval: "1mo", label: "1 month" });

  // Custom intervals
  assert.equal(parseTimeframeInput("2m").interval, "2m");
  assert.equal(parseTimeframeInput("10 minutes").interval, "10m");
  assert.equal(parseTimeframeInput("125").interval, "125m");
  assert.equal(parseTimeframeInput("2d").interval, "2d");
  assert.equal(parseTimeframeInput("3w").interval, "3wk");

  // Unsupported / invalid intervals
  assert.equal(parseTimeframeInput("").ok, false);
  assert.equal(parseTimeframeInput("999").ok, false);
  assert.equal(parseTimeframeInput("xyz").ok, false);
  assert.equal(isTimeframeStartKey("5"), true);
  assert.equal(isTimeframeStartKey("d"), false);
  assert.equal(isTimeframeStartKey("M"), false);
  assert.equal(isTimeframeStartKey("W"), false);
  assert.equal(isTimeframeStartKey("R"), false);
});

test("CommandRegistry supports fuzzy search, aliases, and execution", () => {
  const reg = new CommandRegistry();
  let executed = 0;
  reg.registerMany([
    {
      id: "draw.fib",
      label: "Fibonacci Retracement",
      category: "Drawings",
      aliases: ["fib", "golden ratio"],
      execute: () => {
        executed += 1;
      },
    },
    {
      id: "chart.log",
      label: "Toggle Logarithmic Scale",
      category: "Chart",
      aliases: ["log"],
      execute: () => {},
    },
  ]);

  assert.ok(fuzzyScore("trl", "Trend Line") > 0);
  assert.equal(reg.search("fib")[0]?.id, "draw.fib");
  assert.equal(reg.search("log")[0]?.id, "chart.log");
  assert.equal(reg.execute("draw.fib"), true);
  assert.equal(executed, 1);
  assert.equal(reg.execute("nonexistent"), false);
});

test("KeyboardShortcutManager handles modifiers, inputs, modals, and priority", () => {
  const mgr = new KeyboardShortcutManager();
  const calls = [];

  mgr.register({
    id: "palette",
    combo: "Mod+K",
    priority: 100,
    allowInInput: true,
    allowWhenModalOpen: true,
    handler: () => {
      calls.push("palette");
      return true;
    },
  });
  mgr.register({
    id: "trend",
    combo: "Alt+T",
    priority: 70,
    handler: () => {
      calls.push("trend");
      return true;
    },
  });
  mgr.setFallbackListener((e) => calls.push(`fallback:${e.key}`));

  // Ctrl+K works even inside input
  mgr.dispatch({ key: "k", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: { tagName: "INPUT" } });
  assert.deepEqual(calls, ["palette"]);

  // Alt+T ignored inside input
  mgr.dispatch({ key: "t", ctrlKey: false, metaKey: false, altKey: true, shiftKey: false, target: { tagName: "INPUT" } });
  assert.deepEqual(calls, ["palette"]);

  // Alt+T works on chart
  mgr.dispatch({ key: "t", ctrlKey: false, metaKey: false, altKey: true, shiftKey: false, target: { tagName: "DIV" } });
  assert.deepEqual(calls, ["palette", "trend"]);

  // Plain letter falls back when no modal open
  mgr.dispatch({ key: "R", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: { tagName: "DIV" } });
  assert.deepEqual(calls, ["palette", "trend", "fallback:R"]);

  // Blocked when modal is open
  mgr.setModalStateGetter(() => true);
  mgr.dispatch({ key: "t", ctrlKey: false, metaKey: false, altKey: true, shiftKey: false, target: { tagName: "DIV" } });
  assert.deepEqual(calls, ["palette", "trend", "fallback:R"]);

  // "?" shortcut matches Shift+/
  assert.equal(
    matchesCombo({ key: "?", ctrlKey: false, metaKey: false, altKey: false, shiftKey: true }, parseCombo("Shift+/")),
    true
  );
});
