import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App";

afterEach(cleanup);

describe("application shell", () => {
  it("states that identification is not configured without showing a result", () => {
    render(<App />);

    expect(
      screen.getByRole("heading", {
        name: "Identification is not configured yet"
      })
    ).toBeTruthy();
    expect(screen.queryByText(/species|candidate/i)).toBeNull();
  });
});
