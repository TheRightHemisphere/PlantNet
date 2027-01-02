import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  DailyQuotaExceededError,
  PersistentRequestLedger
} from "./quotaLedger.ts";

test("persists request usage and refuses requests beyond the rolling budget", async () => {
  const directory = await mkdtemp(join(tmpdir(), "plantnet-quota-"));
  try {
    const filePath = join(directory, "usage.json");
    const firstProcessLedger = new PersistentRequestLedger(filePath, 2, 60_000);
    assert.equal(await firstProcessLedger.consume(100_000), 1);

    const restartedLedger = new PersistentRequestLedger(filePath, 2, 60_000);
    assert.equal(await restartedLedger.consume(101_000), 0);
    await assert.rejects(
      restartedLedger.consume(102_000),
      DailyQuotaExceededError
    );
    assert.equal(await restartedLedger.consume(161_001), 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("serializes concurrent requests against the same persisted budget", async () => {
  const directory = await mkdtemp(join(tmpdir(), "plantnet-quota-"));
  try {
    const ledger = new PersistentRequestLedger(join(directory, "usage.json"), 1, 60_000);
    const results = await Promise.allSettled([
      ledger.consume(100_000),
      ledger.consume(100_001)
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
