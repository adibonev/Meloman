import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { WagerPicker } from "./wager-picker";

// next-intl ships ESM only, which jest does not transform here, so the
// hook is replaced by a tiny lookup in the real Bulgarian messages.
jest.mock("next-intl", () => {
  const all = jest.requireActual("@/messages/bg.json");
  return {
    useTranslations: (namespace: string) => (
      key: string,
      values: Record<string, unknown> = {}
    ) =>
      String(all[namespace][key]).replace(/\{(\w+)\}/g, (_: string, name: string) =>
        String(values[name])
      ),
  };
});


function renderPicker(props: Partial<Parameters<typeof WagerPicker>[0]> = {}) {
  const onChange = jest.fn();
  render(
    createElement(WagerPicker, {
      cap: 10,
      maxWager: 10,
      teamScore: 25,
      value: "",
      onChange,
      disabled: false,
      showMissing: false,
      ...props,
    })
  );
  return onChange;
}

const stakeButtons = () =>
  screen
    .getAllByRole("button")
    .map((button) => button.textContent);

describe("WagerPicker", () => {
  it("shows one button per stake from 0 to the cap", () => {
    renderPicker();
    expect(stakeButtons()).toEqual(
      ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]
    );
  });

  it("caps the buttons at the team's points and says why", () => {
    renderPicker({ cap: 3, teamScore: 3 });
    expect(stakeButtons()).toEqual(["0", "1", "2", "3"]);
    expect(
      screen.getByText(/Не можете да заложите повече точки/)
    ).toBeInTheDocument();
  });

  it("picks a stake on tap and marks it", () => {
    const onChange = renderPicker({ value: "4" });
    expect(screen.getByRole("button", { name: "4" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(screen.getByRole("button", { name: "0" }));
    expect(onChange).toHaveBeenCalledWith("0");
  });

  it("tells the captain to pick a stake first", () => {
    renderPicker({ showMissing: true });
    expect(
      screen.getByText("Изберете залог, за да изпратите отговора.")
    ).toBeInTheDocument();
  });

  it("falls back to a number field for very large caps", () => {
    renderPicker({ cap: 50, maxWager: 50, teamScore: 80 });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("spinbutton")).toBeInTheDocument();
  });
});
