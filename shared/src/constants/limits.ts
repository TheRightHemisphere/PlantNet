export const IDENTIFICATION_LIMITS = {
  maxTotalBytes: 8 * 1024 * 1024,
  maxMultipartOverheadBytes: 64 * 1024,
  maxImagesPerRequest: 5,
  dailyProviderRequestLimit: 500,
  providerQuotaWindowMs: 24 * 60 * 60 * 1_000,
  requestTimeoutMs: 12_000,
  maxVideoDurationMs: 20_000,
  frameSampleIntervalMs: 1_000,
  maxFrameDimension: 1_600
} as const;
