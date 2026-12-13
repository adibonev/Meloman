import { decadeSubmitStep, isYearOutsideDecade } from "./decade-answer";

describe("isYearOutsideDecade", () => {
  it("is false without a decade or a year", () => {
    expect(isYearOutsideDecade(null, "1985")).toBe(false);
    expect(isYearOutsideDecade(1980, "")).toBe(false);
  });

  it("accepts the first and the last year of the decade", () => {
    expect(isYearOutsideDecade(1970, "1970")).toBe(false);
    expect(isYearOutsideDecade(1970, "1979")).toBe(false);
  });

  it("flags a year from another decade", () => {
    expect(isYearOutsideDecade(1970, "1985")).toBe(true);
    expect(isYearOutsideDecade(1970, "1969")).toBe(true);
  });
});

describe("decadeSubmitStep", () => {
  it("needs a decade first", () => {
    expect(
      decadeSubmitStep({ decade: null, year: "", noYearConfirmed: false })
    ).toBe("needDecade");
  });

  it("asks before sending without a year", () => {
    expect(
      decadeSubmitStep({ decade: 1980, year: "", noYearConfirmed: false })
    ).toBe("confirmNoYear");
    expect(
      decadeSubmitStep({ decade: 1980, year: "  ", noYearConfirmed: false })
    ).toBe("confirmNoYear");
  });

  it("sends without a year once confirmed (never blocks)", () => {
    expect(
      decadeSubmitStep({ decade: 1980, year: "", noYearConfirmed: true })
    ).toBe("send");
  });

  it("sends straight away with a year inside the decade", () => {
    expect(
      decadeSubmitStep({ decade: 1980, year: "1985", noYearConfirmed: false })
    ).toBe("send");
  });

  it("stops a year outside the decade", () => {
    expect(
      decadeSubmitStep({ decade: 1970, year: "1985", noYearConfirmed: true })
    ).toBe("yearOutsideDecade");
  });
});
