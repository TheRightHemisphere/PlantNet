import assert from "node:assert/strict";
import test from "node:test";
import { handleIdentificationRequest } from "./identification.ts";

function identificationRequest(files: File[], organs: string[]): Request {
  const body = new FormData();
  files.forEach((file, index) => {
    body.append("images", file, file.name);
    body.append("organs", organs[index] ?? "unknown");
  });
  return new Request("http://localhost/api/identify", {
    method: "POST",
    body
  });
}

const testFile = () =>
  new File(
    [new Uint8Array([0xff, 0xd8, 0xff, 0x10, 0x20])],
    "leaf.jpg",
    { type: "image/jpeg" }
  );

test("forwards selected image bytes and returns normalized ranked candidates", async () => {
  let submittedImageCount = 0;
  const response = await handleIdentificationRequest(
    identificationRequest([testFile()], ["leaf"]),
    {
      apiKey: "test-only-key",
      consumeRequest: async () => 499,
      fetcher: async (input, init) => {
        assert.equal(new URL(String(input)).searchParams.get("api-key"), "test-only-key");
        const requestBody = init?.body;
        assert.ok(requestBody instanceof FormData);
        submittedImageCount = requestBody.getAll("images").length;
        assert.deepEqual(requestBody.getAll("organs"), ["leaf"]);
        return Response.json({
          results: [
            {
              score: 0.91,
              species: {
                scientificNameWithoutAuthor: "Examplea florens",
                scientificNameAuthorship: "A. Botanist",
                commonNames: ["Example flower"],
                family: { scientificName: "Exampleaceae" }
              },
              gbif: { id: 1234 }
            }
          ]
        });
      }
    }
  );

  assert.equal(response.status, 200);
  assert.equal(submittedImageCount, 1);
  const payload = (await response.json()) as {
    candidates: Array<{ scientificName: string; rank: number }>;
    requestBudget: { remaining: number };
  };
  const firstCandidate = payload.candidates[0];
  assert.ok(firstCandidate);
  assert.equal(firstCandidate.scientificName, "Examplea florens");
  assert.equal(firstCandidate.rank, 1);
  assert.equal(payload.requestBudget.remaining, 499);
});

test("rejects image bytes that do not match the declared MIME type before charging quota", async () => {
  let consumed = false;
  const invalidImage = new File(["not really a jpeg"], "leaf.jpg", {
    type: "image/jpeg"
  });
  const response = await handleIdentificationRequest(
    identificationRequest([invalidImage], ["leaf"]),
    {
      apiKey: "test-only-key",
      consumeRequest: async () => {
        consumed = true;
        return 1;
      },
      fetcher: async () => Response.json({})
    }
  );

  assert.equal(response.status, 415);
  assert.equal(consumed, false);
});

test("does not call the provider when the server credential is missing", async () => {
  let called = false;
  const response = await handleIdentificationRequest(
    identificationRequest([testFile()], ["leaf"]),
    {
      apiKey: undefined,
      consumeRequest: async () => 0,
      fetcher: async () => {
        called = true;
        return Response.json({});
      }
    }
  );
  assert.equal(response.status, 503);
  assert.equal(called, false);
});

test("rejects more than five images before consuming quota or calling provider", async () => {
  let consumed = false;
  const response = await handleIdentificationRequest(
    identificationRequest(
      Array.from({ length: 6 }, testFile),
      Array.from({ length: 6 }, () => "leaf")
    ),
    {
      apiKey: "test-only-key",
      consumeRequest: async () => {
        consumed = true;
        return 1;
      },
      fetcher: async () => Response.json({})
    }
  );
  assert.equal(response.status, 400);
  assert.equal(consumed, false);
});

test("maps provider quota errors to a typed 429 without automatic retry", async () => {
  let calls = 0;
  const response = await handleIdentificationRequest(
    identificationRequest([testFile()], ["leaf"]),
    {
      apiKey: "test-only-key",
      consumeRequest: async () => 1,
      fetcher: async () => {
        calls += 1;
        return Response.json({ error: "quota" }, { status: 429 });
      }
    }
  );
  assert.equal(response.status, 429);
  assert.equal(calls, 1);
  const payload = (await response.json()) as { error: { code: string } };
  assert.equal(payload.error.code, "provider_quota_exhausted");
});

test("rejects malformed provider result scores rather than returning fake success", async () => {
  const response = await handleIdentificationRequest(
    identificationRequest([testFile()], ["leaf"]),
    {
      apiKey: "test-only-key",
      consumeRequest: async () => 1,
      fetcher: async () =>
        Response.json({
          results: [
            {
              score: 1.2,
              species: { scientificNameWithoutAuthor: "Invalid score" }
            }
          ]
        })
    }
  );
  assert.equal(response.status, 502);
  const payload = (await response.json()) as { error: { code: string } };
  assert.equal(payload.error.code, "analysis_failed");
});
