import { IDENTIFICATION_LIMITS } from "@flora/shared/constants/limits";
import type {
  IdentificationError,
  IdentificationSuccess,
  PlantOrgan
} from "@flora/shared/contracts/identification";

export type IdentificationInput = {
  file: File;
  organ: PlantOrgan;
};

export class IdentificationClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number
  ) {
    super(message);
    this.name = "IdentificationClientError";
  }
}

export async function checkIdentificationAvailability(
  fetcher: typeof fetch = fetch
): Promise<boolean> {
  try {
    const response = await fetcher("/api/health", {
      method: "GET",
      signal: AbortSignal.timeout(3_000)
    });
    const payload: unknown = await response.json();
    return (
      response.ok &&
      isRecord(payload) &&
      payload.identificationConfigured === true
    );
  } catch {
    return false;
  }
}

export async function identifyImages(
  inputs: IdentificationInput[],
  fetcher: typeof fetch = fetch
): Promise<IdentificationSuccess> {
  if (
    inputs.length === 0 ||
    inputs.length > IDENTIFICATION_LIMITS.maxImagesPerRequest
  ) {
    throw new RangeError("Choose between one and five frames for each analysis.");
  }

  const form = new FormData();
  let totalBytes = 0;
  for (const input of inputs) {
    totalBytes += input.file.size;
    if (totalBytes > IDENTIFICATION_LIMITS.maxTotalBytes) {
      throw new RangeError("The selected frames exceed the 8 MB request limit.");
    }
    form.append("images", input.file, input.file.name);
    form.append("organs", input.organ);
  }

  let response: Response;
  try {
    response = await fetcher("/api/identify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(IDENTIFICATION_LIMITS.requestTimeoutMs)
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new IdentificationClientError(
        "Analysis took too long. Your selected images remain on this device; try again later.",
        "analysis_timeout",
        0
      );
    }
    throw new IdentificationClientError(
      "The analysis server could not be reached. Your selected images remain on this device.",
      "server_unavailable",
      0
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = parseError(payload);
    throw new IdentificationClientError(
      error?.error.message ?? "Analysis failed. Your selected images remain on this device.",
      error?.error.code ?? "analysis_failed",
      response.status
    );
  }

  const result = parseSuccess(payload);
  if (!result) {
    throw new IdentificationClientError(
      "The analysis server returned an invalid response.",
      "analysis_failed",
      502
    );
  }
  return result;
}

function parseError(value: unknown): IdentificationError | null {
  if (!isRecord(value) || !isRecord(value.error)) {
    return null;
  }
  if (
    !isIdentificationErrorCode(value.error.code) ||
    typeof value.error.message !== "string"
  ) {
    return null;
  }
  return {
    error: {
      code: value.error.code,
      message: value.error.message
    }
  };
}

function isIdentificationErrorCode(
  value: unknown
): value is IdentificationError["error"]["code"] {
  return (
    value === "invalid_request" ||
    value === "unsupported_media" ||
    value === "payload_too_large" ||
    value === "quota_exhausted" ||
    value === "provider_quota_exhausted" ||
    value === "provider_unavailable" ||
    value === "provider_configuration" ||
    value === "analysis_timeout" ||
    value === "analysis_failed" ||
    value === "server_error" ||
    value === "origin_not_allowed" ||
    value === "not_found"
  );
}

function parseSuccess(value: unknown): IdentificationSuccess | null {
  if (!isRecord(value) || !Array.isArray(value.candidates)) {
    return null;
  }
  const budget = value.requestBudget;
  if (
    !isRecord(budget) ||
    typeof budget.limit !== "number" ||
    !Number.isInteger(budget.limit) ||
    typeof budget.remaining !== "number" ||
    !Number.isInteger(budget.remaining) ||
    budget.remaining < 0 ||
    budget.remaining > budget.limit ||
    typeof budget.windowMs !== "number" ||
    !Number.isFinite(budget.windowMs) ||
    budget.windowMs <= 0
  ) {
    return null;
  }

  const candidates = [];
  for (const candidate of value.candidates) {
    if (
      !isRecord(candidate) ||
      typeof candidate.rank !== "number" ||
      !Number.isInteger(candidate.rank) ||
      typeof candidate.score !== "number" ||
      !Number.isFinite(candidate.score) ||
      candidate.score < 0 ||
      candidate.score > 1 ||
      typeof candidate.scientificName !== "string" ||
      !(candidate.authorship === null || typeof candidate.authorship === "string") ||
      !Array.isArray(candidate.commonNames) ||
      candidate.commonNames.some((name) => typeof name !== "string") ||
      !(candidate.family === null || typeof candidate.family === "string") ||
      !(candidate.gbifId === null || typeof candidate.gbifId === "string")
    ) {
      return null;
    }
    candidates.push({
      rank: candidate.rank,
      score: candidate.score,
      scientificName: candidate.scientificName,
      authorship: candidate.authorship,
      commonNames: candidate.commonNames,
      family: candidate.family,
      gbifId: candidate.gbifId
    });
  }

  return {
    candidates,
    requestBudget: {
      limit: budget.limit,
      remaining: budget.remaining,
      windowMs: budget.windowMs
    }
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
