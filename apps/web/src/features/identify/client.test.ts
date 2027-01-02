import { describe, expect, it, vi } from "vitest";
import { identifyImages } from "./client";

function candidatePayload() {
  return {
    candidates: [
      {
        rank: 1,
        score: 0.74,
        scientificName: "Examplea florens",
        authorship: null,
        commonNames: [],
        family: null,
        gbifId: null
      }
    ],
    requestBudget: { limit: 500, remaining: 499, windowMs: 86_400_000 }
  };
}

describe("identifyImages", () => {
  it("sends reviewed files and their organ labels to the same-origin endpoint", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      Response.json(candidatePayload())
    );
    const file = new File(["image"], "leaf.jpg", { type: "image/jpeg" });

    const result = await identifyImages([{ file, organ: "leaf" }], fetcher);

    expect(result.candidates[0]?.scientificName).toBe("Examplea florens");
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, options] = fetcher.mock.calls[0] as [
      string,
      RequestInit
    ];
    expect(url).toBe("/api/identify");
    expect(options.method).toBe("POST");
    expect(options.body).toBeInstanceOf(FormData);
    expect((options.body as FormData).getAll("organs")).toEqual(["leaf"]);
  });

  it("does not submit more than five images", async () => {
    const fetcher = vi.fn();
    const file = new File(["image"], "leaf.jpg", { type: "image/jpeg" });
    const inputs = Array.from({ length: 6 }, () => ({
      file,
      organ: "leaf" as const
    }));

    await expect(identifyImages(inputs, fetcher)).rejects.toThrow(
      "Choose between one and five frames"
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("surfaces the server quota error without retrying", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      Response.json(
        {
          error: {
            code: "quota_exhausted",
            message: "Daily request budget reached."
          }
        },
        { status: 429 }
      )
    );
    const file = new File(["image"], "leaf.jpg", { type: "image/jpeg" });

    await expect(
      identifyImages([{ file, organ: "leaf" }], fetcher)
    ).rejects.toMatchObject({
      code: "quota_exhausted",
      status: 429
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
