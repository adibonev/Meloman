import { gradeAnswer } from "./grading";
import { decadeResultRows, decadeScore } from "./decade-results";

const team = (id: string) => ({
  teamId: id,
  name: `Team ${id}`,
  color: "#fff",
  avatarEmoji: "🎬",
});

describe("decadeScore", () => {
  it("credits the decade alone when the year is wrong", () => {
    // The quiz night case: "Titanic" is 1997, the team typed 1998.
    expect(decadeScore(1997, { decade: 1990, year: 1998 })).toEqual({
      decadeCorrect: true,
      yearCorrect: false,
    });
  });

  it("credits the decade when no year was typed", () => {
    expect(decadeScore(1997, { decade: 1990 })).toEqual({
      decadeCorrect: true,
      yearCorrect: false,
    });
  });

  it("credits both for the exact year, even with another decade picked", () => {
    expect(decadeScore(1975, { decade: 1960, year: 1975 })).toEqual({
      decadeCorrect: true,
      yearCorrect: true,
    });
  });

  it("credits nothing for the wrong decade", () => {
    expect(decadeScore(2011, { decade: 2000, year: 2009 })).toEqual({
      decadeCorrect: false,
      yearCorrect: false,
    });
  });

  it("matches what gradeAnswer awards", () => {
    const cases = [
      { decade: 1990, year: 1998 },
      { decade: 1990 },
      { decade: 1990, year: 1997 },
      { decade: 1980, year: 1997 },
      { decade: 1980, year: 1988 },
    ];
    for (const submitted of cases) {
      const graded = gradeAnswer(
        {
          id: "q",
          questionType: "decade",
          correctAnswer: 1997,
          acceptableAnswers: null,
          pointsBase: 1,
        },
        { questionType: "decade", ...submitted }
      );
      const score = decadeScore(1997, submitted);
      expect(graded?.isCorrect).toBe(score.yearCorrect);
      expect(graded?.pointsAwarded).toBe(
        (score.decadeCorrect ? 1 : 0) + (score.yearCorrect ? 2 : 0)
      );
    }
  });
});

describe("decadeResultRows", () => {
  it("explains every team's points so a wrong year still shows its +1", () => {
    const rows = decadeResultRows(1997, [
      { ...team("a"), submittedAnswer: { decade: 1990, year: 1998 }, pointsAwarded: 1 },
      { ...team("b"), submittedAnswer: { decade: 1990, year: 1997 }, pointsAwarded: 3 },
      { ...team("c"), submittedAnswer: { decade: 1990 }, pointsAwarded: 1 },
      { ...team("d"), submittedAnswer: { decade: 1980, year: 1985 }, pointsAwarded: 0 },
    ]);

    expect(rows).toEqual([
      expect.objectContaining({
        teamId: "a",
        guess: "1998",
        decadeCorrect: true,
        yearCorrect: false,
        pointsAwarded: 1,
      }),
      expect.objectContaining({
        teamId: "b",
        guess: "1997",
        decadeCorrect: true,
        yearCorrect: true,
        pointsAwarded: 3,
      }),
      expect.objectContaining({
        teamId: "c",
        guess: "90s",
        decadeCorrect: true,
        yearCorrect: false,
        pointsAwarded: 1,
      }),
      expect.objectContaining({
        teamId: "d",
        guess: "1985",
        decadeCorrect: false,
        yearCorrect: false,
        pointsAwarded: 0,
      }),
    ]);
  });

  it("skips rows whose stored answer is not a decade answer", () => {
    expect(
      decadeResultRows(1997, [
        { ...team("a"), submittedAnswer: "1997", pointsAwarded: 0 },
        { ...team("b"), submittedAnswer: null, pointsAwarded: 0 },
      ])
    ).toEqual([]);
  });
});
