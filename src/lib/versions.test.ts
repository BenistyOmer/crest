import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baseVersion, between, compareVersions } from "./versions.ts";
import { FORK_REPO, UPSTREAM_REPO } from "./fork.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));

test("versions: a fork version comes after its upstream base and before the next upstream one", () => {
  const ordered = ["1.4.10", "1.5.0", "1.5.1", "1.5.1-fork.1", "1.5.1-fork.2", "1.5.1-fork.9", "1.5.1-fork.10", "1.5.2", "1.5.2-fork.1", "1.10.0", "2.0.0-fork.1"];
  for (let i = 0; i < ordered.length; i++)
    for (let j = 0; j < ordered.length; j++) assert.equal(compareVersions(ordered[i], ordered[j]), Math.sign(i - j), `${ordered[i]} / ${ordered[j]}`);
  assert.equal(compareVersions("1.5", "1.5.0"), 0);
});

test("versions: the upstream base of a version", () => {
  assert.equal(baseVersion("1.5.1-fork.12"), "1.5.1");
  assert.equal(baseVersion("1.5.1"), "1.5.1");
});

test("changelog: an update to a fork version shows what came since, upstream's versions in between included", () => {
  const entries = ["1.5.2-fork.1", "1.5.2", "1.5.1-fork.2", "1.5.1-fork.1", "1.5.1", "1.5.0"].map((version) => ({ version }));
  const seen = (from: string | null, to: string) => between(entries, from, to).map((e) => e.version);
  assert.deepEqual(seen("1.5.1", "1.5.1-fork.1"), ["1.5.1-fork.1"]);
  assert.deepEqual(seen("1.5.1-fork.1", "1.5.2-fork.1"), ["1.5.2-fork.1", "1.5.2", "1.5.1-fork.2"]);
  assert.deepEqual(seen(null, "1.5.1-fork.1"), ["1.5.1-fork.1", "1.5.1", "1.5.0"]);
  assert.deepEqual(seen("1.5.1-fork.1", "1.5.1-fork.1"), []);
});

test("this version: the same everywhere, on top of the changelog, and a fork version", () => {
  const { version } = read("src-tauri/tauri.conf.json");
  assert.match(version, /^\d+\.\d+\.\d+-fork\.[1-9]\d*$/);
  assert.equal(read("package.json").version, version);
  assert.equal(read("package-lock.json").version, version);
  assert.match(readFileSync(new URL("../../src-tauri/Cargo.toml", import.meta.url), "utf8"), new RegExp(`^version = "${version}"`, "m"));
  assert.equal(read("src/changelog.json")[0].version, version);
});

test("updates come from the fork's releases alone", () => {
  assert.notEqual(FORK_REPO, UPSTREAM_REPO);
  assert.deepEqual(read("src-tauri/tauri.conf.json").plugins.updater.endpoints, [`https://github.com/${FORK_REPO}/releases/latest/download/latest.json`]);
});
