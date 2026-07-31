import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App.svelte";

afterEach(cleanup);

describe("Loopback application shell", () => {
  it("never labels an absent refund transaction as verified", () => {
    render(App);
    expect(screen.getByText("Refund follows the return")).toBeInTheDocument();
    expect(screen.queryByText("Refund verified")).not.toBeInTheDocument();
  });

  it("provides a manual return path and validation feedback", async () => {
    render(App);
    await fireEvent.click(
      screen.getByRole("button", { name: "Explore the customer flow" }),
    );
    await fireEvent.click(
      screen.getByRole("button", { name: "Start item return" }),
    );
    const input = screen.getByLabelText("Receipt code");
    await fireEvent.input(input, { target: { value: "NOPE" } });
    await fireEvent.click(
      screen.getByRole("button", { name: "Check receipt" }),
    );
    expect(await screen.findByText(/Receipt not found/)).toBeInTheDocument();
  });

  it("keeps real issue action disabled outside a ready provider", async () => {
    render(App);
    await fireEvent.click(
      screen.getByRole("button", { name: "Explore the merchant workspace" }),
    );
    expect(
      screen.getByRole("button", { name: "Open inside Nimiq Pay" }),
    ).toBeDisabled();
  });
});
