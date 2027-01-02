export type PlantOrgan =
  | "unknown"
  | "whole-plant"
  | "leaf"
  | "flower"
  | "fruit"
  | "bark";

export type IdentificationCandidate = {
  rank: number;
  score: number;
  scientificName: string;
  authorship: string | null;
  commonNames: string[];
  family: string | null;
  gbifId: string | null;
};

export type IdentificationSuccess = {
  candidates: IdentificationCandidate[];
  requestBudget: {
    limit: number;
    remaining: number;
    windowMs: number;
  };
};

export type IdentificationErrorCode =
  | "invalid_request"
  | "unsupported_media"
  | "payload_too_large"
  | "quota_exhausted"
  | "provider_quota_exhausted"
  | "provider_unavailable"
  | "provider_configuration"
  | "analysis_timeout"
  | "analysis_failed"
  | "server_error"
  | "origin_not_allowed"
  | "not_found";

export type IdentificationError = {
  error: {
    code: IdentificationErrorCode;
    message: string;
  };
};
