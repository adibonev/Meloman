import {
  createRoundSchema,
  normalizeRoundRules,
  questionFirstFromForm,
  ROUND_RULES_MAX_LENGTH,
} from "./round";

const BASE_ROUND = {
  title: "Познай песента",
  roundType: "standard",
  advancementTopN: "0",
};

function parseRules(introSlideText: string | undefined) {
  return createRoundSchema.safeParse({ ...BASE_ROUND, introSlideText });
}

describe("round rules (introSlideText)", () => {
  it("keeps line breaks and turns Windows line endings into \\n", () => {
    const result = parseRules("Ред 1\r\nРед 2\r\n\r\nРед 4");
    expect(result.success).toBe(true);
    expect(result.data?.introSlideText).toBe("Ред 1\nРед 2\n\nРед 4");
  });

  it("trims space around the text but not inside it", () => {
    expect(parseRules("  \n 5 въпроса,  по 1 точка \n ").data?.introSlideText)
      .toBe("5 въпроса,  по 1 точка");
  });

  it("treats a missing, empty or blank field as no rules", () => {
    expect(parseRules(undefined).data?.introSlideText).toBeUndefined();
    expect(parseRules("").data?.introSlideText).toBeUndefined();
    expect(parseRules(" \r\n\t ").data?.introSlideText).toBeUndefined();
  });

  it("keeps markup as plain text (it is rendered as text, never as HTML)", () => {
    expect(parseRules("<b>Бонус</b> & още").data?.introSlideText).toBe(
      "<b>Бонус</b> & още"
    );
  });

  it(`accepts up to ${ROUND_RULES_MAX_LENGTH} characters and rejects more`, () => {
    expect(parseRules("а".repeat(ROUND_RULES_MAX_LENGTH)).success).toBe(true);
    const tooLong = parseRules("а".repeat(ROUND_RULES_MAX_LENGTH + 1));
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0]?.message).toBe("descriptionMax");
  });
});

describe("normalizeRoundRules", () => {
  it("handles old Mac line endings too", () => {
    expect(normalizeRoundRules("a\rb")).toBe("a\nb");
  });
});

describe("question first (questionFirst)", () => {
  it("reads the form's checkbox: only an explicit \"false\" turns it off", () => {
    expect(questionFirstFromForm("false")).toBe(false);
    expect(questionFirstFromForm("true")).toBe(true);
    // Missing (an older form or a REST caller): question first, as before.
    expect(questionFirstFromForm(null)).toBe(true);
  });

  it("is optional, so REST callers that don't send it still validate", () => {
    const result = createRoundSchema.safeParse(BASE_ROUND);
    expect(result.success).toBe(true);
    expect(result.success && result.data.questionFirst).toBeUndefined();
  });

  it("accepts either setting", () => {
    for (const questionFirst of [true, false]) {
      const result = createRoundSchema.safeParse({ ...BASE_ROUND, questionFirst });
      expect(result.success && result.data.questionFirst).toBe(questionFirst);
    }
  });
});
