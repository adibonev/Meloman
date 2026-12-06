// Ready-made quiz skeletons for "Create from template" in /admin/quizzes.
// A template makes the quiz and its rounds (plus empty blocks); the admin
// then adds the questions through the normal forms. No placeholder
// questions are made: a question can't be edited after it is saved, and an
// unfilled one would be played as is.

export type QuizTemplate = {
  title: string;
  description: string;
  rounds: {
    title: string;
    introSlideText: string;
    // Blocks to create in the round, e.g. R1 question 6 with 4 parts.
    blocks?: string[];
  }[];
};

// "Кино и музика 2026" (Christmas). Plan per round: points 13/6/12/18/9/9
// (+ R7), timers 40/40/60/60/40/40 s, R1 sub-questions 10 s / 2 pts.
export const XMAS_2026_TEMPLATE: QuizTemplate = {
  title: "Кино и музика 2026",
  description: "Коледен куиз: филми, сериали и музиката им.",
  rounds: [
    {
      title: "Филм или сериал по музиката",
      introSlideText: "Чуйте музиката и познайте филма или сериала.",
      blocks: ["Въпрос 6: Познайте филма по кадъра"],
    },
    {
      title: "Детектив",
      introSlideText: "Разгледайте уликите и изберете верния отговор.",
    },
    {
      title: "Изгубени в превода",
      introSlideText: "Познайте оригиналното заглавие по превода.",
    },
    {
      title: "Десетилетие и година",
      introSlideText:
        "Познайте десетилетието (1 т.) и точната година (+2 т.).",
    },
    {
      title: "Емоджи",
      introSlideText: "Кой филм се крие зад емоджитата?",
    },
    {
      title: "Куиз въпроси",
      introSlideText: "Класически въпроси за кино и музика.",
    },
    {
      title: "Голям залог",
      introSlideText:
        "Заложете от точките си: верен отговор печели залога, грешен го губи.",
    },
  ],
};
