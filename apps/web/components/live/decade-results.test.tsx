import { createElement } from "react";
import { render, within } from "@testing-library/react";
import { DecadeResults } from "./decade-results";
import { decadeResultRows } from "@/lib/live-quiz/decade-results";

const team = (id: string, name: string) => ({
  teamId: id,
  name,
  color: "#fff",
  avatarEmoji: "🎬",
});

describe("DecadeResults", () => {
  it("shows why a wrong year still scored", () => {
    const rows = decadeResultRows(1997, [
      { ...team("a", "Колана"), submittedAnswer: { decade: 1990, year: 1998 }, pointsAwarded: 1 },
      { ...team("b", "Bobcho"), submittedAnswer: { decade: 1980, year: 1985 }, pointsAwarded: 0 },
    ]);
    const { getAllByRole } = render(
      createElement(DecadeResults, {
        rows,
        decadeLabel: "Decade",
        yearLabel: "Exact year",
      })
    );

    const [first, second] = getAllByRole("listitem");
    const a = within(first);
    expect(a.getByText("Колана")).toBeInTheDocument();
    expect(a.getByText("1998")).toBeInTheDocument();
    expect(a.getByText("Decade ✓")).toBeInTheDocument();
    expect(a.getByText("Exact year ✗")).toBeInTheDocument();
    expect(a.getByText("+1")).toBeInTheDocument();

    const b = within(second);
    expect(b.getByText("Decade ✗")).toBeInTheDocument();
    expect(b.getByText("0")).toBeInTheDocument();
  });

  it("renders nothing without answers", () => {
    const { container } = render(
      createElement(DecadeResults, {
        rows: [],
        decadeLabel: "Decade",
        yearLabel: "Exact year",
      })
    );
    expect(container).toBeEmptyDOMElement();
  });
});
