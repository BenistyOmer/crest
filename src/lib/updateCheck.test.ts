import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBoth, offered, updateStatus, upstreamAfter, upstreamNews, type Checks } from "./updateCheck.ts";

const start: Checks = { current: "1.5.1-fork.1", phase: "idle", version: null, forkFailed: false, upstream: { version: null, checking: false, failed: false } };
const FAIL = new Error("offline");

/** What the store holds after one round, as update.ts writes it; an Error is a check that fails. */
async function round(fork: string | null | Error, upstream: string | Error, before = start): Promise<Checks> {
  let s: Checks = { ...before, phase: "checking", upstream: { ...before.upstream, checking: true } };
  const run = <T>(v: T | Error) => async () => {
    if (v instanceof Error) throw v;
    return v;
  };
  await checkBoth<string>(
    { fork: run(fork), upstream: run(upstream) },
    {
      fork: (r) => (s = r.ok ? { ...s, phase: r.value ? "available" : "current", version: r.value, forkFailed: false } : { ...s, phase: "error", forkFailed: true }),
      upstream: (r) => (s = { ...s, upstream: upstreamAfter(s.upstream, r) }),
    },
  );
  return s;
}

const said = (s: Checks) => ({ status: updateStatus(s), offer: offered(s), upstream: upstreamNews(s) });

test("neither has anything newer: up to date, and the fork's own base is not news", async () => {
  assert.deepEqual(said(await round(null, "1.5.1")), { status: "current", offer: null, upstream: null });
  assert.deepEqual(said(await round(null, "1.5.0")), { status: "current", offer: null, upstream: null });
});

test("a newer fork release is offered; one that covers the newer upstream version says nothing of it", async () => {
  assert.deepEqual(said(await round("1.5.1-fork.2", "1.5.1")), { status: "available", offer: "1.5.1-fork.2", upstream: null });
  assert.deepEqual(said(await round("1.5.2-fork.1", "1.5.2")), { status: "available", offer: "1.5.2-fork.1", upstream: null });
});

test("upstream is newer and the fork has no release of it", async () => {
  assert.deepEqual(said(await round(null, "1.5.2")), { status: "forkCurrent", offer: null, upstream: { kind: "missing", version: "1.5.2" } });
  assert.deepEqual(said(await round(null, "1.10.0")).upstream, { kind: "missing", version: "1.10.0" });
});

test("a fork update, with upstream newer than that too: both", async () => {
  assert.deepEqual(said(await round("1.5.1-fork.2", "1.5.2")), { status: "available", offer: "1.5.1-fork.2", upstream: { kind: "missing", version: "1.5.2" } });
  assert.deepEqual(said(await round("1.5.2-fork.1", "1.5.3")), { status: "available", offer: "1.5.2-fork.1", upstream: { kind: "missing", version: "1.5.3" } });
});

test("only upstream's check fails: the offer stands, and it is never called up to date", async () => {
  assert.deepEqual(said(await round("1.5.1-fork.2", FAIL)), { status: "available", offer: "1.5.1-fork.2", upstream: { kind: "failed" } });
  assert.deepEqual(said(await round(null, FAIL)), { status: "forkCurrent", offer: null, upstream: { kind: "failed" } });
  // Also when it was up to date before, and a version already known to be out stays known.
  assert.deepEqual(said(await round(null, FAIL, await round(null, "1.5.1"))), { status: "forkCurrent", offer: null, upstream: { kind: "failed" } });
  assert.deepEqual(said(await round(null, FAIL, await round(null, "1.5.2"))).upstream, { kind: "missing", version: "1.5.2" });
});

test("only the fork's check fails: upstream's version still shows, without claiming that the fork lacks it", async () => {
  assert.deepEqual(said(await round(FAIL, "1.5.2")), { status: "error", offer: null, upstream: { kind: "unsure", version: "1.5.2" } });
  assert.deepEqual(said(await round(FAIL, "1.5.1")), { status: "error", offer: null, upstream: null });
  // The offer known from before covers it.
  assert.equal(said(await round(FAIL, "1.5.2", await round("1.5.2-fork.1", "1.5.1"))).upstream, null);
});

test("both fail: two failures, no version", async () => {
  assert.deepEqual(said(await round(FAIL, FAIL)), { status: "error", offer: null, upstream: { kind: "failed" } });
});

test("while the next check runs, what the last one said stays", async () => {
  const again = (s: Checks): Checks => ({ ...s, phase: "checking", upstream: { ...s.upstream, checking: true } });
  assert.deepEqual(said(again(await round("1.5.1-fork.2", "1.5.2"))), { status: "checking", offer: "1.5.1-fork.2", upstream: { kind: "missing", version: "1.5.2" } });
  assert.deepEqual(said(again(await round(FAIL, "1.5.2"))), { status: "checking", offer: null, upstream: { kind: "unsure", version: "1.5.2" } });
  // The fork has answered, upstream not yet: not "up to date" before it has.
  assert.equal(updateStatus({ ...start, phase: "current", upstream: { version: "1.5.1", checking: true, failed: false } }), "checking");
});

test("a check that hangs counts as failed and holds nothing up; the fork's result comes first", async () => {
  const hang = () => new Promise<never>(() => {});
  const log: string[] = [];
  const apply = { fork: (r: { ok: boolean }) => void log.push(`fork ${r.ok}`), upstream: (r: { ok: boolean }) => void log.push(`upstream ${r.ok}`) };
  await checkBoth({ fork: hang, upstream: async () => "1.5.2" }, apply, 20);
  await checkBoth({ fork: async () => null, upstream: hang }, apply, 20);
  assert.deepEqual(log, ["fork false", "upstream true", "fork true", "upstream false"]);
});
