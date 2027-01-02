import { IDENTIFICATION_LIMITS } from "@flora/shared/constants/limits";
import type {
  IdentificationCandidate,
  IdentificationErrorCode,
  IdentificationSuccess
} from "@flora/shared/contracts/identification";
import { DailyQuotaExceededError } from "./quotaLedger.ts";

const providerEndpoint = "https://my-api.plantnet.org/v2/identify/all";
const acceptedImageTypes = new Set(["image/jpeg", "image/png"]);
const acceptedOrgans = new Set([
  "unknown",
  "whole-plant",
  "leaf",
  "flower",
  "fruit",
  "bark"
]);

export type IdentificationDependencies = {
  apiKey: string | undefined;
  consumeRequest: () => Promise<number>;
  fetcher?: typeof fetch;
};

type ProviderCandidate = {
  score: number;
  species: {
    scientificNameWithoutAuthor?: string;
    scientificName?: string;
    scientificNameAuthorship?: string;
    commonNames?: string[];
    family?: { scientificName?: string };
  };
  gbif?: { id?: string | number };
};

export async function handleIdentificationRequest(
  request: Request,
  dependencies: IdentificationDependencies
): Promise<Response> {
  if (request.method !== "POST") {
    return errorResponse(405, "invalid_request", "Use POST to submit reviewed images.");
  }

  if (!dependencies.apiKey) {
    return errorResponse(
      503,
      "provider_configuration",
      "Image identification is not configured on this server."
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
    return errorResponse(
      415,
      "unsupported_media",
      "Send reviewed JPEG or PNG images as multipart form data."
    );
  }

  const contentLength = request.headers.get("content-length");
  const maxMultipartBytes =
    IDENTIFICATION_LIMITS.maxTotalBytes +
    IDENTIFICATION_LIMITS.maxMultipartOverheadBytes;
  if (contentLength && Number(contentLength) > maxMultipartBytes) {
    return errorResponse(
      413,
      "payload_too_large",
      "The selected images exceed the 8 MB request limit."
    );
  }

  let submitted: FormData;
  try {
    submitted = await request.formData();
  } catch {
    return errorResponse(400, "invalid_request", "The image form data could not be read.");
  }

  const images = submitted.getAll("images");
  const organs = submitted.getAll("organs");
  if (
    images.length === 0 ||
    images.length > IDENTIFICATION_LIMITS.maxImagesPerRequest ||
    organs.length !== images.length
  ) {
    return errorResponse(
      400,
      "invalid_request",
      "Choose between one and five images and provide one plant-part label per image."
    );
  }

  let totalBytes = 0;
  const parsedImages: Array<{ file: File; organ: string; bytes: Uint8Array }> = [];
  for (let index = 0; index < images.length; index += 1) {
    const entry = images[index];
    const organ = organs[index];
    if (!(entry instanceof File) || typeof organ !== "string") {
      return errorResponse(400, "invalid_request", "An image or plant-part label is invalid.");
    }
    if (!acceptedImageTypes.has(entry.type)) {
      return errorResponse(
        415,
        "unsupported_media",
        "Only JPEG and PNG image files can be analyzed."
      );
    }
    if (!acceptedOrgans.has(organ)) {
      return errorResponse(400, "invalid_request", "A plant-part label is not supported.");
    }
    if (entry.size === 0) {
      return errorResponse(400, "invalid_request", "An image file is empty.");
    }
    const bytes = new Uint8Array(await entry.arrayBuffer());
    if (!hasSupportedImageSignature(bytes, entry.type)) {
      return errorResponse(
        415,
        "unsupported_media",
        "The selected file contents do not match a JPEG or PNG image."
      );
    }
    totalBytes += entry.size;
    if (totalBytes > IDENTIFICATION_LIMITS.maxTotalBytes) {
      return errorResponse(
        413,
        "payload_too_large",
        "The selected images exceed the 8 MB request limit."
      );
    }
    parsedImages.push({ file: entry, organ, bytes });
  }

  let remainingRequests: number;
  try {
    remainingRequests = await dependencies.consumeRequest();
  } catch (error) {
    if (error instanceof DailyQuotaExceededError) {
      return errorResponse(
        429,
        "quota_exhausted",
        "This server has reached its 500-request rolling 24-hour analysis limit."
      );
    }
    return errorResponse(
      503,
      "provider_configuration",
      "The request budget could not be checked; analysis is paused to protect the provider quota."
    );
  }

  const upstreamForm = new FormData();
  for (const { file, organ, bytes } of parsedImages) {
    upstreamForm.append("organs", toProviderOrgan(organ));
    upstreamForm.append(
      "images",
      new Blob([bytes], { type: file.type }),
      sanitizeFilename(file.name)
    );
  }

  const providerUrl = new URL(providerEndpoint);
  providerUrl.searchParams.set("api-key", dependencies.apiKey);
  providerUrl.searchParams.set("lang", "en");

  let providerResponse: Response;
  try {
    providerResponse = await (dependencies.fetcher ?? fetch)(providerUrl, {
      method: "POST",
      body: upstreamForm,
      signal: AbortSignal.timeout(IDENTIFICATION_LIMITS.requestTimeoutMs)
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return errorResponse(
        504,
        "analysis_timeout",
        "The image analysis took too long. Try again later."
      );
    }
    return errorResponse(
      502,
      "provider_unavailable",
      "The image analysis service could not be reached. Try again later."
    );
  }

  if (providerResponse.status === 429) {
    return errorResponse(
      429,
      "provider_quota_exhausted",
      "The provider reports its request quota is exhausted. No automatic retry was made."
    );
  }
  if (providerResponse.status === 401 || providerResponse.status === 403) {
    return errorResponse(
      503,
      "provider_configuration",
      "The provider rejected this server's credentials or project access."
    );
  }
  if (!providerResponse.ok) {
    return errorResponse(
      502,
      "provider_unavailable",
      "The image analysis service returned an error. No automatic retry was made."
    );
  }

  let providerPayload: unknown;
  try {
    providerPayload = await providerResponse.json();
  } catch {
    return errorResponse(
      502,
      "analysis_failed",
      "The image analysis service returned an unreadable response."
    );
  }

  const candidates = normalizeCandidates(providerPayload);
  if (!candidates) {
    return errorResponse(
      502,
      "analysis_failed",
      "The image analysis service returned an unsupported response."
    );
  }

  const response: IdentificationSuccess = {
    candidates,
    requestBudget: {
      limit: IDENTIFICATION_LIMITS.dailyProviderRequestLimit,
      remaining: remainingRequests,
      windowMs: IDENTIFICATION_LIMITS.providerQuotaWindowMs
    }
  };
  return Response.json(response, {
    headers: { "cache-control": "no-store" }
  });
}

function normalizeCandidates(payload: unknown): IdentificationCandidate[] | null {
  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    return null;
  }

  const candidates: IdentificationCandidate[] = [];
  for (const result of payload.results) {
    if (!isProviderCandidate(result)) {
      return null;
    }
    const scientificName =
      result.species.scientificNameWithoutAuthor ??
      result.species.scientificName;
    if (typeof scientificName !== "string" || scientificName.trim() === "") {
      return null;
    }

    candidates.push({
      rank: candidates.length + 1,
      score: result.score,
      scientificName: scientificName.trim(),
      authorship: optionalString(result.species.scientificNameAuthorship),
      commonNames: Array.isArray(result.species.commonNames)
        ? result.species.commonNames.filter(
            (name): name is string => typeof name === "string"
          )
        : [],
      family: optionalString(result.species.family?.scientificName),
      gbifId:
        typeof result.gbif?.id === "string" ||
        typeof result.gbif?.id === "number"
          ? String(result.gbif.id)
          : null
    });
  }
  return candidates;
}

function isProviderCandidate(value: unknown): value is ProviderCandidate {
  if (!isRecord(value) || !isRecord(value.species)) {
    return false;
  }
  if (typeof value.score !== "number" || !Number.isFinite(value.score)) {
    return false;
  }
  if (value.score < 0 || value.score > 1) {
    return false;
  }
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function toProviderOrgan(organ: string): string {
  switch (organ) {
    case "leaf":
    case "flower":
    case "fruit":
    case "bark":
      return organ;
    default:
      return "auto";
  }
}

function sanitizeFilename(filename: string): string {
  const basename = filename.split(/[\\/]/).pop() ?? "plant-image.jpg";
  return basename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
}

function hasSupportedImageSignature(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return (
    mimeType === "image/png" &&
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function errorResponse(
  status: number,
  code: IdentificationErrorCode,
  message: string
): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "cache-control": "no-store" } }
  );
}
