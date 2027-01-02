import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { IDENTIFICATION_LIMITS } from "@flora/shared/constants/limits";

export class DailyQuotaExceededError extends Error {
  constructor() {
    super("The configured daily identification request budget is exhausted.");
    this.name = "DailyQuotaExceededError";
  }
}

type LedgerFile = {
  timestamps: number[];
};

type LockRecord = {
  pid: number;
  createdAt: number;
};

export class PersistentRequestLedger {
  private readonly filePath: string;
  private readonly limit: number;
  private readonly windowMs: number;

  constructor(
    filePath: string,
    limit: number = IDENTIFICATION_LIMITS.dailyProviderRequestLimit,
    windowMs: number = IDENTIFICATION_LIMITS.providerQuotaWindowMs
  ) {
    this.filePath = filePath;
    this.limit = limit;
    this.windowMs = windowMs;
  }

  async consume(now = Date.now()): Promise<number> {
    if (!Number.isFinite(now)) {
      throw new RangeError("Quota ledger time must be a finite timestamp.");
    }

    return this.withLock(async () => {
      const timestamps = await this.readTimestamps();
      const recent = timestamps.filter((timestamp) => timestamp > now - this.windowMs);
      if (recent.length >= this.limit) {
        throw new DailyQuotaExceededError();
      }

      recent.push(now);
      await this.writeTimestamps(recent);
      return this.limit - recent.length;
    });
  }

  private async readTimestamps(): Promise<number[]> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        !("timestamps" in parsed) ||
        !Array.isArray(parsed.timestamps) ||
        parsed.timestamps.some(
          (timestamp) => typeof timestamp !== "number" || !Number.isFinite(timestamp)
        )
      ) {
        throw new Error("The request usage ledger has an invalid structure.");
      }
      return parsed.timestamps;
    } catch (error) {
      if (isNodeError(error) && error.code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }

  private async writeTimestamps(timestamps: number[]): Promise<void> {
    const temporaryPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(
      temporaryPath,
      JSON.stringify({ timestamps } satisfies LedgerFile),
      { encoding: "utf8", mode: 0o600 }
    );
    await rename(temporaryPath, this.filePath);
  }

  private async withLock<T>(operation: () => Promise<T>): Promise<T> {
    await mkdir(dirname(this.filePath), { recursive: true, mode: 0o700 });
    const lockPath = `${this.filePath}.lock`;
    const deadline = Date.now() + 5_000;
    let lockHandle: Awaited<ReturnType<typeof open>> | undefined;

    while (!lockHandle && Date.now() < deadline) {
      try {
        lockHandle = await open(lockPath, "wx", 0o600);
        const record: LockRecord = { pid: process.pid, createdAt: Date.now() };
        await lockHandle.writeFile(JSON.stringify(record));
      } catch (error) {
        if (!isNodeError(error) || error.code !== "EEXIST") {
          throw error;
        }
        await this.removeStaleLock(lockPath);
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
    }

    if (!lockHandle) {
      throw new Error("Could not acquire the persistent quota ledger lock.");
    }

    try {
      return await operation();
    } finally {
      await lockHandle.close();
      await rm(lockPath, { force: true });
    }
  }

  private async removeStaleLock(lockPath: string): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(lockPath, "utf8");
    } catch (error) {
      if (isNodeError(error) && error.code === "ENOENT") {
        return;
      }
      throw error;
    }

    let lock: Partial<LockRecord>;
    try {
      lock = JSON.parse(raw) as Partial<LockRecord>;
    } catch {
      const { mtimeMs } = await import("node:fs/promises").then(({ stat }) =>
        stat(lockPath)
      );
      if (Date.now() - mtimeMs > 30_000) {
        await rm(lockPath, { force: true });
      }
      return;
    }

    if (typeof lock.pid !== "number" || !Number.isInteger(lock.pid)) {
      if (
        typeof lock.createdAt === "number" &&
        Date.now() - lock.createdAt > 30_000
      ) {
        await rm(lockPath, { force: true });
      }
      return;
    }

    try {
      process.kill(lock.pid, 0);
    } catch (error) {
      if (isNodeError(error) && error.code === "ESRCH") {
        await rm(lockPath, { force: true });
      } else if (!isNodeError(error) || error.code !== "EPERM") {
        throw error;
      }
    }
  }
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
