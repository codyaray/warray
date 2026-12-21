// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MappingSelect } from "@/app/settings/accounts/MappingSelect";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/app/settings/accounts/actions", () => ({ saveAccount: save }));

const options = { escrow: "Escrow cash", rent: "Rent" };
const show = (value = "") => <MappingSelect number="100" field="role" value={value} options={options} emptyLabel="None" label="Role of 100 Example Cash" />;

beforeEach(() => save.mockReset());

describe("MappingSelect", () => {
  it("saves the choice as soon as it is made", async () => {
    save.mockResolvedValue({ ok: true });
    render(show());
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Role of 100 Example Cash" }), "escrow");
    expect(save).toHaveBeenCalledWith("100", "role", "escrow");
    expect(screen.getByRole("combobox")).toHaveValue("escrow");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("puts the old value back and says so when the save fails", async () => {
    save.mockResolvedValue({ ok: false, error: "Could not save." });
    render(show("rent"));
    await userEvent.selectOptions(screen.getByRole("combobox"), "escrow");
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save.");
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("rent"));
  });

  it("follows the server's value when it changes", () => {
    const { rerender } = render(show("rent"));
    rerender(show("escrow"));
    expect(screen.getByRole("combobox")).toHaveValue("escrow");
  });
});
