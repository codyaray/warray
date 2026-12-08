// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ShortcutsLayout from "@/components/shortcuts/ShortcutsPanel";
import ShortcutsProvider from "@/components/shortcuts/ShortcutsProvider";
import { ShortcutsHelpButton } from "@/components/ShortcutsHelpButton";

function hasKeyboard(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((media: string) => ({ matches, media, addEventListener() {}, removeEventListener() {} })) as never;
}

function renderShell() {
  render(
    <ShortcutsProvider>
      <ShortcutsHelpButton />
      <input aria-label="Notes" />
      <ShortcutsLayout>
        <main>Page</main>
      </ShortcutsLayout>
    </ShortcutsProvider>,
  );
}

const panel = () => screen.queryByRole("complementary", { name: "Keyboard shortcuts" });

beforeEach(() => hasKeyboard(true));
afterEach(() => cleanup());

describe("keyboard shortcuts panel", () => {
  it("opens and closes with ?, and closes with Escape", () => {
    renderShell();
    expect(panel()).toBeNull();
    fireEvent.keyDown(window, { key: "?" });
    expect(panel()).not.toBeNull();
    fireEvent.keyDown(window, { key: "?" });
    expect(panel()).toBeNull();
    fireEvent.keyDown(window, { key: "?" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(panel()).toBeNull();
  });

  it("ignores ? while the user is typing", () => {
    renderShell();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Notes" }), { key: "?" });
    expect(panel()).toBeNull();
  });

  it("opens from the button, searches, and closes from its own close button", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Shortcuts" }));
    expect(panel()).not.toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzzz" } });
    expect(screen.getByRole("status").textContent).toContain("No shortcuts match");
    fireEvent.click(screen.getByRole("button", { name: "Close keyboard shortcuts" }));
    expect(panel()).toBeNull();
  });

  it("offers nothing on a device without a keyboard", () => {
    hasKeyboard(false);
    renderShell();
    expect(screen.queryByRole("button", { name: "Shortcuts" })).toBeNull();
    fireEvent.keyDown(window, { key: "?" });
    expect(panel()).toBeNull();
  });
});
