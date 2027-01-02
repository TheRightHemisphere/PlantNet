import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("application shell", () => {
  it("offers camera and photo capture without showing a fabricated result", () => {
    render(<App />);

    expect(screen.getByRole("button", { name: "Start camera" })).toBeTruthy();
    expect(screen.getByLabelText("Choose photos")).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: /species|candidate/i })
    ).toBeNull();
    expect(screen.getByRole("status").textContent).toContain(
      "Identification is not configured"
    );
  });

  it("validates and locally reviews chosen images without submitting them", async () => {
    const close = vi.fn();
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      { drawImage } as unknown as CanvasRenderingContext2D
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob(["prepared jpeg"], { type: "image/jpeg" }));
    });
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 640, height: 480, close })
    );
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn().mockReturnValue("blob:local-photo"),
      revokeObjectURL: vi.fn()
    });
    render(<App />);

    const photo = new File(["image"], "leaf.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Choose photos"), {
      target: { files: [photo] }
    });

    expect(
      await screen.findByRole("heading", { name: "Review the evidence" })
    ).toBeTruthy();
    expect(
      screen.getByRole("img", { name: "Photo 1 from the plant observation" })
    ).toBeTruthy();
    expect(screen.getByLabelText("Plant part")).toBeTruthy();
    await waitFor(() => expect(close).toHaveBeenCalledTimes(2));
  });

  it("rejects unsupported photo formats with a visible error", () => {
    render(<App />);

    const photo = new File(["image"], "leaf.gif", { type: "image/gif" });
    fireEvent.change(screen.getByLabelText("Choose photos"), {
      target: { files: [photo] }
    });

    expect(screen.getByRole("alert").textContent).toContain("Choose JPEG, PNG, or WebP");
  });

  it("sends selected images only after the user submits and renders returned candidates", async () => {
    const close = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" }));
    });
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 640, height: 480, close })
    );
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn().mockReturnValue("blob:local-photo"),
      revokeObjectURL: vi.fn()
    });
    const fetcher = vi.fn().mockImplementation((input: string) => {
      if (input === "/api/health") {
        return Promise.resolve(
          Response.json({ status: "ok", identificationConfigured: true })
        );
      }
      return Promise.resolve(
        Response.json({
          candidates: [
            {
              rank: 1,
              score: 0.81,
              scientificName: "Examplea florens",
              authorship: null,
              commonNames: ["Example flower"],
              family: "Exampleaceae",
              gbifId: "1234"
            }
          ],
          requestBudget: {
            limit: 500,
            remaining: 499,
            windowMs: 86_400_000
          }
        })
      );
    });
    vi.stubGlobal("fetch", fetcher);
    render(<App />);

    fireEvent.change(screen.getByLabelText("Choose photos"), {
      target: {
        files: [new File(["source"], "flower.png", { type: "image/png" })]
      }
    });
    await screen.findByRole("heading", { name: "Review the evidence" });

    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Analyze selected frames" }));

    expect(await screen.findByRole("heading", { name: "Possible matches" })).toBeTruthy();
    expect(screen.getByText("Examplea florens")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
