import { useEffect, useRef, useState } from "react";
import { IDENTIFICATION_LIMITS } from "@flora/shared/constants/limits";

type VideoCaptureProps = {
  onVideoRecorded: (video: Blob) => void;
};

const supportedMimeTypes = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm"
];

export default function VideoCapture({ onVideoRecorded }: VideoCaptureProps) {
  const previewRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timeoutRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const discardRecordingRef = useRef(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (previewRef.current && stream) {
      previewRef.current.srcObject = stream;
      void previewRef.current.play().catch(() => {
        setError("The camera preview could not start. Try choosing photos instead.");
      });
    }
  }, [stream]);

  useEffect(() => {
    if (!recording) {
      return;
    }

    const intervalId = window.setInterval(() => {
      const startTime = startTimeRef.current;
      if (startTime !== null) {
        setElapsedMs(
          Math.min(
            Date.now() - startTime,
            IDENTIFICATION_LIMITS.maxVideoDurationMs
          )
        );
      }
    }, 200);

    return () => window.clearInterval(intervalId);
  }, [recording]);

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
      const recorder = recorderRef.current;
      if (recorder?.state === "recording") {
        discardRecordingRef.current = true;
        recorder.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    []
  );

  async function startCamera() {
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia || !("MediaRecorder" in window)) {
      setError(
        "This browser cannot record video here. Choose plant photos instead."
      );
      return;
    }

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        }
      });
      streamRef.current = nextStream;
      setStream(nextStream);
    } catch {
      setError(
        "Camera access was not granted or is unavailable. You can choose plant photos instead."
      );
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
  }

  function finishRecording(discard: boolean) {
    discardRecordingRef.current = discard;
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    const recorder = recorderRef.current;
    if (recorder?.state === "recording") {
      recorder.stop();
    }
  }

  function startRecording() {
    const currentStream = streamRef.current;
    if (!currentStream) {
      return;
    }

    try {
      const mimeType = supportedMimeTypes.find((candidate) =>
        MediaRecorder.isTypeSupported(candidate)
      );
      const recorder = new MediaRecorder(
        currentStream,
        mimeType ? { mimeType } : undefined
      );
      chunksRef.current = [];
      discardRecordingRef.current = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };
      recorder.onerror = () => {
        discardRecordingRef.current = true;
        chunksRef.current = [];
        if (timeoutRef.current !== null) {
          window.clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        setError("The recording stopped unexpectedly. Try again or choose photos.");
        stopCamera();
        setRecording(false);
      };
      recorder.onstop = () => {
        stopCamera();
        setRecording(false);
        if (!discardRecordingRef.current && chunksRef.current.length > 0) {
          const recordedVideo = new Blob(chunksRef.current, {
            type: recorder.mimeType || "video/webm"
          });
          chunksRef.current = [];
          onVideoRecorded(recordedVideo);
        }
      };

      recorderRef.current = recorder;
      startTimeRef.current = Date.now();
      setElapsedMs(0);
      setError(null);
      recorder.start(250);
      setRecording(true);
      timeoutRef.current = window.setTimeout(
        () => finishRecording(false),
        IDENTIFICATION_LIMITS.maxVideoDurationMs
      );
    } catch {
      setError("Video recording could not start. Choose photos or try another browser.");
      stopCamera();
    }
  }

  const remainingSeconds = Math.ceil(
    (IDENTIFICATION_LIMITS.maxVideoDurationMs - elapsedMs) / 1_000
  );

  return (
    <section className="capture-panel" aria-labelledby="video-capture-title">
      <div className="capture-panel-heading">
        <div>
          <p className="eyebrow">Primary capture</p>
          <h2 id="video-capture-title">Record a slow turn around the plant</h2>
        </div>
        <p className="capture-duration">Up to 20 seconds</p>
      </div>

      <p className="capture-guidance">
        Slowly move around the plant for a full turn. Keep it in view and include
        leaves, flowers, fruit, or bark when present. Frames are sampled on this
        device; the video itself is not uploaded.
      </p>

      {stream ? (
        <video
          className="camera-preview"
          ref={previewRef}
          autoPlay
          muted
          playsInline
          aria-label="Live camera preview"
        />
      ) : null}

      <div className="capture-actions">
        {!stream && !recording ? (
          <button className="button-primary" type="button" onClick={startCamera}>
            Start camera
          </button>
        ) : null}
        {stream && !recording ? (
          <>
            <button className="button-primary" type="button" onClick={startRecording}>
              Start 20-second recording
            </button>
            <button className="button-secondary" type="button" onClick={stopCamera}>
              Close camera
            </button>
          </>
        ) : null}
        {recording ? (
          <>
            <p className="sr-only" role="status" aria-live="polite">
              Camera recording is active. Stop when the full turn is complete.
            </p>
            <p className="recording-timer" role="timer" aria-live="off">
              {remainingSeconds} seconds remaining
            </p>
            <button
              className="button-primary"
              type="button"
              onClick={() => finishRecording(false)}
            >
              Stop and review frames
            </button>
            <button
              className="button-secondary"
              type="button"
              onClick={() => finishRecording(true)}
            >
              Cancel recording
            </button>
          </>
        ) : null}
      </div>

      {error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
