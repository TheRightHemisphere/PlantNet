import { IDENTIFICATION_LIMITS } from "@flora/shared/constants/limits";

export type SampledFrame = {
  file: File;
  capturedAtMs: number;
  width: number;
  height: number;
};

export function getFrameSampleTimes(
  durationMs: number,
  intervalMs: number = IDENTIFICATION_LIMITS.frameSampleIntervalMs
): number[] {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new RangeError("Video duration must be a positive finite number.");
  }
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new RangeError("Frame interval must be a positive finite number.");
  }

  const boundedDuration = Math.min(
    durationMs,
    IDENTIFICATION_LIMITS.maxVideoDurationMs
  );
  const frameCount = Math.ceil(boundedDuration / intervalMs);

  return Array.from({ length: frameCount }, (_, index) => {
    const segmentStart = index * intervalMs;
    const segmentEnd = Math.min(segmentStart + intervalMs, boundedDuration);
    return (segmentStart + segmentEnd) / 2;
  });
}

function waitForMediaEvent(
  video: HTMLVideoElement,
  successEvent: "loadedmetadata" | "seeked"
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error("Timed out while reading the recorded video."));
    }, 10_000);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      video.removeEventListener(successEvent, onSuccess);
      video.removeEventListener("error", onError);
    };

    const onSuccess = () => {
      cleanup();
      resolve();
    };

    const onError = () => {
      cleanup();
      reject(new Error("The recorded video could not be decoded."));
    };

    video.addEventListener(successEvent, onSuccess, { once: true });
    video.addEventListener("error", onError, { once: true });
  });
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("A video frame could not be converted to an image."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      0.88
    );
  });
}

export async function extractVideoFrames(videoBlob: Blob): Promise<SampledFrame[]> {
  if (videoBlob.size === 0) {
    throw new RangeError("The recorded video is empty.");
  }

  const video = document.createElement("video");
  const videoUrl = URL.createObjectURL(videoBlob);
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.src = videoUrl;

  try {
    await waitForMediaEvent(video, "loadedmetadata");
    const durationMs = video.duration * 1_000;
    if (durationMs > IDENTIFICATION_LIMITS.maxVideoDurationMs + 250) {
      throw new RangeError("The recorded video exceeds the 20-second limit.");
    }

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: false });
    if (!context) {
      throw new Error("This browser cannot process video frames.");
    }

    const scale = Math.min(
      1,
      IDENTIFICATION_LIMITS.maxFrameDimension /
        Math.max(video.videoWidth, video.videoHeight)
    );
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));

    const sampleTimes = getFrameSampleTimes(durationMs);
    const frames: SampledFrame[] = [];

    for (const capturedAtMs of sampleTimes) {
      const seeked = waitForMediaEvent(video, "seeked");
      video.currentTime = capturedAtMs / 1_000;
      await seeked;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const fileBlob = await canvasToJpeg(canvas);
      const seconds = (capturedAtMs / 1_000).toFixed(1).replace(".", "-");
      frames.push({
        file: new File([fileBlob], `plant-frame-${seconds}s.jpg`, {
          type: "image/jpeg",
          lastModified: Date.now()
        }),
        capturedAtMs,
        width: canvas.width,
        height: canvas.height
      });
    }

    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(videoUrl);
  }
}
