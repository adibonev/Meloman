import { createElement } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DECADE_CELL_PX } from "@/components/live/decade-timeline";
import { DECADES } from "@/components/live/decades";
import { DecadeAnswerForm } from "./decade-answer-form";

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


function renderForm(onSubmit = jest.fn()) {
  render(
    createElement(DecadeAnswerForm, {
      disabled: false,
      isPending: false,
      onSubmit,
    })
  );
  return onSubmit;
}

function sent(onSubmit: jest.Mock) {
  const formData = onSubmit.mock.calls[0][0] as FormData;
  return { decade: formData.get("decade"), year: formData.get("year") };
}

const submitButton = () => screen.getByRole("button", { name: "Изпрати отговор" });

describe("DecadeAnswerForm", () => {
  afterEach(() => jest.useRealTimers());

  it("can't be sent before a decade is picked", () => {
    renderForm();
    expect(submitButton()).toBeDisabled();
  });

  it("a swipe picks the decade that settles in the middle", () => {
    jest.useFakeTimers();
    const onSubmit = renderForm();
    const strip = screen.getByTestId("decade-strip");
    const index = DECADES.indexOf(1960);

    fireEvent.touchStart(strip);
    strip.scrollLeft = index * DECADE_CELL_PX;
    fireEvent.scroll(strip);
    act(() => jest.advanceTimersByTime(200));

    expect(screen.getByRole("button", { name: "1960-те" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.change(screen.getByLabelText("Напишете година"), {
      target: { value: "1967" },
    });
    fireEvent.click(submitButton());
    expect(sent(onSubmit)).toEqual({ decade: "1960", year: "1967" });
  });

  it("a swipe still counts after our own scroll fired no scroll event", () => {
    jest.useFakeTimers();
    renderForm();
    const strip = screen.getByTestId("decade-strip");
    // The tap slides the strip itself; jsdom (like a browser already at
    // that spot) fires no scroll event for it.
    fireEvent.click(screen.getByRole("button", { name: "1980-те" }));

    strip.scrollLeft = DECADES.indexOf(1950) * DECADE_CELL_PX;
    fireEvent.scroll(strip);
    act(() => jest.advanceTimersByTime(200));

    expect(screen.getByRole("button", { name: "1950-те" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("asks before sending without a year, then sends on confirm", () => {
    const onSubmit = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "1980-те" }));
    fireEvent.click(submitButton());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Сигурни ли сте, че искате да изпратите отговора без точна година?"
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Изпрати без година" }));
    expect(sent(onSubmit)).toEqual({ decade: "1980", year: "" });
  });

  it("asks the same on Enter in the year field", () => {
    const onSubmit = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "1990-те" }));
    fireEvent.submit(screen.getByLabelText("Напишете година"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("goes back to the year field instead of sending", () => {
    const onSubmit = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "1980-те" }));
    fireEvent.click(submitButton());
    fireEvent.click(screen.getByRole("button", { name: "Ще напиша година" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Напишете година")).toHaveFocus();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("a typed year picks its decade and sends without asking", () => {
    const onSubmit = renderForm();
    fireEvent.change(screen.getByLabelText("Напишете година"), {
      target: { value: "1975" },
    });
    expect(screen.getByRole("button", { name: "1970-те" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(submitButton());
    expect(sent(onSubmit)).toEqual({ decade: "1970", year: "1975" });
  });

  it("clears a year that no longer fits a newly picked decade", () => {
    renderForm();
    const year = screen.getByLabelText("Напишете година");
    fireEvent.change(year, { target: { value: "1975" } });
    fireEvent.click(screen.getByRole("button", { name: "1980-те" }));
    expect(year).toHaveValue(null);
  });

  it("the arrows step one decade", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "1970-те" }));
    fireEvent.click(screen.getByRole("button", { name: "Следващо десетилетие" }));
    expect(screen.getByRole("button", { name: "1980-те" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });
});
