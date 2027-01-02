import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { IDENTIFICATION_LIMITS } from "@flora/shared/constants/limits";
import VideoCapture from "../components/camera/VideoCapture";
import {
  extractVideoFrames,
  type SampledFrame
} from "../features/capture/videoFrames";
import type { IdentificationCandidate, PlantOrgan } from "@flora/shared/contracts/identification";
import {
  checkIdentificationAvailability,
  identifyImages,
  IdentificationClientError
} from "../features/identify/client";
import { prepareImageForAnalysis } from "../features/capture/prepareImage";

type ReviewFrame = SampledFrame & {
  id: string;
  previewUrl: string;
  included: boolean;
  source: "video" | "photo";
  organ: PlantOrgan;
};

const acceptedPhotoTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

function parsePlantOrgan(value: string): PlantOrgan {
  switch (value) {
    case "whole-plant":
    case "leaf":
    case "flower":
    case "fruit":
    case "bark":
      return value;
    default:
      return "unknown";
  }
}

export default function App() {
  const [frames, setFrames] = useState<ReviewFrame[]>([]);
  const [processing, setProcessing] = useState(false);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisConfigured, setAnalysisConfigured] = useState<boolean | null>(null);
  const [candidates, setCandidates] = useState<IdentificationCandidate[] | null>(null);
  const [remainingRequests, setRemainingRequests] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState(
    "Identification is not configured. Captured frames stay on this device."
  );
  const [inputError, setInputError] = useState<string | null>(null);
  const framesRef = useRef<ReviewFrame[]>([]);

  useEffect(
    () => () => {
      framesRef.current.forEach((frame) => URL.revokeObjectURL(frame.previewUrl));
    },
    []
  );

  useEffect(() => {
    let active = true;
    void checkIdentificationAvailability().then((available) => {
      if (active) {
        setAnalysisConfigured(available);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleVideoRecorded(video: Blob) {
    setProcessing(true);
    setInputError(null);
    setAnnouncement("Extracting one review frame per second on this device.");

    try {
      const sampledFrames = await extractVideoFrames(video);
      const nextFrames = sampledFrames.map((frame, index) => ({
        ...frame,
        id: `video-${frame.capturedAtMs}-${index}`,
        previewUrl: URL.createObjectURL(frame.file),
        included: true,
        source: "video" as const,
        organ: "unknown" as const
      }));
      const combinedFrames = [...framesRef.current, ...nextFrames];
      framesRef.current = combinedFrames;
      setFrames(combinedFrames);
      setAnnouncement(
        `${nextFrames.length} frames extracted locally. Review or remove frames before identification.`
      );
    } catch (error) {
      setInputError(
        error instanceof Error
          ? error.message
          : "Frames could not be extracted from this recording."
      );
      setAnnouncement("Frame extraction failed. You can record again or choose photos.");
    } finally {
      setProcessing(false);
    }
  }

  async function handlePhotoSelection(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    setInputError(null);

    const supportedFiles = files.filter((file) => acceptedPhotoTypes.has(file.type));
    const unsupportedCount = files.length - supportedFiles.length;
    if (unsupportedCount > 0) {
      setInputError(
        `${unsupportedCount} file${unsupportedCount === 1 ? "" : "s"} skipped. Choose JPEG, PNG, or WebP images.`
      );
    }
    if (supportedFiles.length === 0) {
      return;
    }

      const rawAddedBytes = supportedFiles.reduce((total, file) => total + file.size, 0);
      if (rawAddedBytes > IDENTIFICATION_LIMITS.maxTotalBytes) {
      setInputError(
          "The selected source photos exceed the 8 MB preparation limit. Choose smaller images."
      );
      return;
    }

    setProcessing(true);
    try {
      const preparedPhotos = await Promise.all(
        supportedFiles.map(async (file) => {
          const preparedFile = await prepareImageForAnalysis(file);
          const bitmap = await createImageBitmap(preparedFile);
          const metadata = {
            file: preparedFile,
            width: bitmap.width,
            height: bitmap.height
          };
          bitmap.close();
          return metadata;
        })
      );
      const loadedFiles = preparedPhotos.map((metadata, index) => {
        const { file, width, height } = metadata;
        return {
          file,
          width,
          height,
          id: `photo-${Date.now()}-${index}-${file.name}`,
          capturedAtMs: 0,
          previewUrl: URL.createObjectURL(file),
          included: true,
          source: "photo" as const,
          organ: "unknown" as const
        };
      });
      const nextFrames = [...frames, ...loadedFiles];
      const includedSize = nextFrames.reduce(
        (total, frame) => total + (frame.included ? frame.file.size : 0),
        0
      );
      if (includedSize > IDENTIFICATION_LIMITS.maxTotalBytes) {
        loadedFiles.forEach((frame) => URL.revokeObjectURL(frame.previewUrl));
        setInputError(
          "The prepared photos exceed the 8 MB evidence limit. Remove frames or choose fewer photos."
        );
        return;
      }
      framesRef.current = nextFrames;
      setFrames(nextFrames);
      setAnnouncement(
        `${loadedFiles.length} photo${loadedFiles.length === 1 ? "" : "s"} added for local review.`
      );
    } catch {
      setInputError(
        "At least one selected image could not be decoded. Choose a different image file."
      );
    } finally {
      setProcessing(false);
    }
  }

  function toggleFrame(id: string) {
    const frame = frames.find((item) => item.id === id);
    if (
      frame &&
      !frame.included &&
      includedFrameCount >= IDENTIFICATION_LIMITS.maxImagesPerRequest
    ) {
      setInputError(
        "Choose up to five frames for one analysis. Remove or exclude a selected frame before including another."
      );
      return;
    }
    setInputError(null);
    const nextFrames = frames.map((frame) =>
      frame.id === id ? { ...frame, included: !frame.included } : frame
    );
    framesRef.current = nextFrames;
    setFrames(nextFrames);
  }

  function setFrameOrgan(id: string, organ: PlantOrgan) {
    const nextFrames = frames.map((frame) =>
      frame.id === id ? { ...frame, organ } : frame
    );
    framesRef.current = nextFrames;
    setFrames(nextFrames);
  }

  function removeFrame(id: string) {
    const frameToRemove = frames.find((frame) => frame.id === id);
    if (frameToRemove) {
      URL.revokeObjectURL(frameToRemove.previewUrl);
    }
    const nextFrames = frames.filter((frame) => frame.id !== id);
    framesRef.current = nextFrames;
    setFrames(nextFrames);
    setAnnouncement(
      `${nextFrames.length} frame${nextFrames.length === 1 ? "" : "s"} remain in review.`
    );
  }

  async function submitAnalysis() {
    const selectedFrames = frames.filter((frame) => frame.included);
    if (
      selectedFrames.length === 0 ||
      selectedFrames.length > IDENTIFICATION_LIMITS.maxImagesPerRequest ||
      includedBytes > IDENTIFICATION_LIMITS.maxTotalBytes
    ) {
      setAnalysisError("Select one to five frames within the 8 MB limit before analysis.");
      return;
    }

    setAnalysisError(null);
    setCandidates(null);
    setAnalysisLoading(true);
    setAnnouncement("Sending the frames you selected for plant identification.");
    try {
      const result = await identifyImages(
        selectedFrames.map((frame) => ({
          file: frame.file,
          organ: frame.organ
        }))
      );
      setCandidates(result.candidates);
      setRemainingRequests(result.requestBudget.remaining);
      setAnnouncement(
        result.candidates.length > 0
          ? `${result.candidates.length} ranked plant candidates received.`
          : "The provider returned no candidate plants for these images."
      );
    } catch (error) {
      setAnalysisError(
        error instanceof IdentificationClientError
          ? error.message
          : "Identification failed. Your selected images remain on this device."
      );
      setAnnouncement("Identification could not be completed. Your selected images remain on this device.");
    } finally {
      setAnalysisLoading(false);
    }
  }

  const includedFrameCount = frames.filter((frame) => frame.included).length;
  const includedBytes = frames.reduce(
    (total, frame) => total + (frame.included ? frame.file.size : 0),
    0
  );
  const includedEvidenceOverLimit =
    includedBytes > IDENTIFICATION_LIMITS.maxTotalBytes;

  return (
    <div className="page-shell">
      <header className="site-header">
        <p className="wordmark">Fieldnote</p>
      </header>

      <main aria-labelledby="page-title">
        <p className="eyebrow">Plant field notes</p>
        <h1 className="page-title" id="page-title">
          Show the whole plant, not just one view.
        </h1>
        <p className="intro">
          Record a slow turn around the plant. We sample frames on your device so
          you can review the evidence before anything is sent.
        </p>

        {analysisConfigured !== true && candidates === null ? (
          <section className="status-panel" aria-labelledby="setup-status-title">
            <h2 id="setup-status-title">
              {analysisConfigured === false
                ? "Image identification is not connected yet"
                : "Checking identification service"}
            </h2>
            <p>
              {analysisConfigured === false
                ? "No configured analysis server is available. Capture and review remain local; no result is fabricated."
                : "Checking whether a server-side image analysis provider is configured."}
            </p>
          </section>
        ) : null}

        <VideoCapture onVideoRecorded={handleVideoRecorded} />

        <section className="photo-fallback" aria-labelledby="photo-fallback-title">
          <h2 id="photo-fallback-title">Prefer still photos?</h2>
          <p>
            Choose close, well-lit views of different plant parts. Supported
            formats: JPEG, PNG, and WebP; total evidence limit: 8 MB.
          </p>
          <label className="button-secondary file-picker" htmlFor="photo-input">
            Choose photos
          </label>
          <input
            className="visually-hidden"
            id="photo-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={(event) => void handlePhotoSelection(event)}
          />
        </section>

        <p className="sr-only" role="status" aria-live="polite">
          {announcement}
        </p>

        {inputError ? (
          <p className="inline-error" role="alert">
            {inputError}
          </p>
        ) : null}

        {processing ? (
          <p className="processing-note" role="status" aria-live="polite">
            Preparing images locally…
          </p>
        ) : null}

        {frames.length > 0 ? (
          <section className="review-section" aria-labelledby="review-title">
            <div className="review-heading">
              <div>
                <p className="eyebrow">Local review</p>
                <h2 id="review-title">Review the evidence</h2>
              </div>
              <p className="review-count">
                {includedFrameCount} of {IDENTIFICATION_LIMITS.maxImagesPerRequest} selected ·{" "}
                {(includedBytes / 1_000_000).toFixed(1)} MB
              </p>
            </div>
            <p className="review-note">
              One frame is sampled per second of video. Remove duplicate or unclear
              views, or uncheck frames you do not want included. Nothing has been
              uploaded.
            </p>
            <ul className="frame-grid">
              {frames.map((frame, index) => {
                const timeLabel =
                  frame.source === "video"
                    ? `${(frame.capturedAtMs / 1_000).toFixed(1)} seconds`
                    : `Photo ${index + 1}`;
                return (
                  <li className="frame-card" key={frame.id}>
                    <img
                      className="frame-preview"
                      src={frame.previewUrl}
                      alt={`${timeLabel} from the plant observation`}
                    />
                    <div className="frame-card-body">
                      <p className="frame-time">{timeLabel}</p>
                      <label className="frame-include">
                        <input
                          type="checkbox"
                          checked={frame.included}
                          disabled={
                            !frame.included &&
                            includedFrameCount >= IDENTIFICATION_LIMITS.maxImagesPerRequest
                          }
                          onChange={() => toggleFrame(frame.id)}
                        />
                        Include for identification
                      </label>
                      <label className="organ-label">
                        Plant part
                        <select
                          value={frame.organ}
                          onChange={(event) =>
                            setFrameOrgan(
                              frame.id,
                              parsePlantOrgan(event.currentTarget.value)
                            )
                          }
                        >
                          <option value="unknown">Not sure</option>
                          <option value="whole-plant">Whole plant</option>
                          <option value="leaf">Leaf</option>
                          <option value="flower">Flower</option>
                          <option value="fruit">Fruit or seed</option>
                          <option value="bark">Bark or stem</option>
                        </select>
                      </label>
                      <button
                        className="text-button"
                        type="button"
                        onClick={() => removeFrame(frame.id)}
                      >
                        Remove this frame
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {includedEvidenceOverLimit ? (
              <p className="inline-error" role="alert">
                Included frames exceed the 8 MB preparation limit. Exclude or remove
                frames before identification can be connected.
              </p>
            ) : null}
            <button
              className="button-primary analyze-button"
              type="button"
              disabled={
                analysisLoading ||
                processing ||
                includedFrameCount === 0 ||
                includedFrameCount > IDENTIFICATION_LIMITS.maxImagesPerRequest ||
                includedEvidenceOverLimit
              }
              onClick={() => void submitAnalysis()}
            >
              {analysisLoading ? "Analyzing selected frames…" : "Analyze selected frames"}
            </button>
            <p className="analysis-consent">
              Selecting Analyze uploads only the checked, labeled JPEG frames to the
              configured Pl@ntNet service. The original video is not uploaded.
            </p>
            {analysisError ? (
              <p className="inline-error" role="alert">
                {analysisError}
              </p>
            ) : null}
            {remainingRequests !== null ? (
              <p className="processing-note">
                This server&apos;s rolling 24-hour request budget has {remainingRequests}{" "}
                requests remaining. Provider usage outside this server may also count
                against your account allowance.
              </p>
            ) : null}
            {candidates ? (
              <section className="results-panel" aria-labelledby="results-title">
                <h2 id="results-title">Possible matches</h2>
                <p className="review-note">
                  Provider ranking scores are not calibrated probabilities. Plant
                  identifications can be wrong; do not use these results to decide
                  whether a plant is safe to eat or touch.
                </p>
                {candidates.length === 0 ? (
                  <p>No candidate plants were returned for these images.</p>
                ) : (
                  <ol className="candidate-list">
                    {candidates.map((candidate) => (
                      <li className="candidate-card" key={`${candidate.rank}-${candidate.scientificName}`}>
                        <p className="candidate-rank">Candidate {candidate.rank}</p>
                        <h3>
                          <i>{candidate.scientificName}</i>
                          {candidate.authorship ? ` ${candidate.authorship}` : ""}
                        </h3>
                        {candidate.commonNames.length > 0 ? (
                          <p>{candidate.commonNames.join(", ")}</p>
                        ) : null}
                        {candidate.family ? <p>Family: {candidate.family}</p> : null}
                        <p>
                          Provider ranking score: {(candidate.score * 100).toFixed(1)}%
                        </p>
                        {candidate.gbifId ? (
                          <a
                            href={`https://www.gbif.org/species/${encodeURIComponent(candidate.gbifId)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            View taxonomy at GBIF
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
