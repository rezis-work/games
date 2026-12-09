import { describe, expect, it } from "vitest";
import {
  applyFeudAction,
  calculateFeudEloUpdate,
  computeFeudBotAction,
  createInitialFeudState,
  getPublicFeudView,
} from "../src/logic.js";
import {
  FAST_MONEY_QUESTIONS,
  MAIN_SURVEY_QUESTIONS,
  isFastMoneyDuplicate,
  matchSurveyAnswer,
} from "../src/questions.js";

describe("@casino/game-family-feud TV Game Show Engine", () => {
  const members1 = [{ userId: "u1", username: "Alice", isBot: false }];
  const members2 = [{ userId: "u2", username: "Bob", isBot: false }];

  it("matches survey answers with synonyms, plurals, stopwords, and minor typos", () => {
    const pizzaQ = MAIN_SURVEY_QUESTIONS.find((q) => q.id === "q_pizza_topping")!;
    expect(matchSurveyAnswer(pizzaQ, "peperoni")?.answer.label).toBe("Pepperoni");
    expect(matchSurveyAnswer(pizzaQ, "lots of cheese")?.answer.label).toBe("Extra Cheese");
    expect(matchSurveyAnswer(pizzaQ, "mushroom")?.answer.label).toBe("Mushrooms");
    expect(matchSurveyAnswer(pizzaQ, "spaceship")).toBeNull();

    const morningQ = MAIN_SURVEY_QUESTIONS.find((q) => q.id === "q_morning_first")!;
    expect(matchSurveyAnswer(morningQ, "brush my teeth")?.answer.label).toBe("Brush Teeth");
    expect(matchSurveyAnswer(morningQ, "drink hot coffee")?.answer.label).toBe("Drink Coffee");

    const fruitQ = FAST_MONEY_QUESTIONS.find((q) => q.id === "fm_fruit_peel")!;
    expect(isFastMoneyDuplicate(fruitQ, "banana", "f1", "Bananas")).toBe(true);
    expect(isFastMoneyDuplicate(fruitQ, "banana", "f1", "orange")).toBe(false);
  });

  it("hides unrevealed answers in public view and handles Face-Off #1 top-answer auto-control + Play/Pass", () => {
    let state = createInitialFeudState({
      team1Members: members1,
      team2Members: members2,
      rng: () => 0.1,
    });

    const pub0 = getPublicFeudView(state);
    expect(pub0.round.slots.every((s) => s.label === null && s.points === null)).toBe(true);

    // Team 1 buzzes in first
    state = applyFeudAction(state, "team1", "u1", { type: "buzz" });
    expect(state.phase).toBe("face_off_answer");
    expect(state.round.faceOffBuzzerTeam).toBe("team1");

    // Team 1 nails the #1 top answer -> immediately wins control (play_or_pass)!
    const topLabel = state.round.slots[0]!.label;
    state = applyFeudAction(state, "team1", "u1", { type: "answer", text: topLabel });
    expect(state.phase).toBe("play_or_pass");
    expect(state.round.faceOffWinnerTeam).toBe("team1");
    expect(state.round.slots[0]!.revealed).toBe(true);
    expect(state.round.roundPot).toBe(state.round.slots[0]!.points);

    // Team 1 chooses PASS -> Team 2 takes control of the board!
    state = applyFeudAction(state, "team1", "u1", { type: "play_or_pass", choice: "pass" });
    expect(state.phase).toBe("playing_board");
    expect(state.round.controllingTeam).toBe("team2");
  });

  it("enforces Face-Off lower-answer challenge, 3 strikes, and successful Steal!", () => {
    let state = createInitialFeudState({
      team1Members: members1,
      team2Members: members2,
      rng: () => 0.25,
    });

    // Team 1 buzzes and gives #3 answer -> Team 2 gets challenge shot!
    state = applyFeudAction(state, "team1", "u1", { type: "buzz" });
    const rank3Label = state.round.slots[2]!.label;
    state = applyFeudAction(state, "team1", "u1", { type: "answer", text: rank3Label });
    expect(state.phase).toBe("face_off_challenge");

    // Team 2 tops it with #2 answer -> Team 2 wins face-off!
    const rank2Label = state.round.slots[1]!.label;
    state = applyFeudAction(state, "team2", "u2", { type: "answer", text: rank2Label });
    expect(state.phase).toBe("play_or_pass");
    expect(state.round.faceOffWinnerTeam).toBe("team2");

    // Team 2 chooses PLAY
    state = applyFeudAction(state, "team2", "u2", { type: "play_or_pass", choice: "play" });
    expect(state.phase).toBe("playing_board");

    // Team 2 gets 3 strikes -> shifts immediately to STEAL for Team 1!
    state = applyFeudAction(state, "team2", "u2", { type: "answer", text: "zzzzwrong1" });
    expect(state.round.strikes).toBe(1);
    state = applyFeudAction(state, "team2", "u2", { type: "answer", text: "zzzzwrong2" });
    expect(state.round.strikes).toBe(2);
    state = applyFeudAction(state, "team2", "u2", { type: "answer", text: "zzzzwrong3" });
    expect(state.round.strikes).toBe(3);
    expect(state.phase).toBe("steal");

    // Team 1 hits unrevealed #1 answer -> STEALS the entire round pot!
    const topLabel = state.round.slots[0]!.label;
    const potBeforeSteal = state.round.roundPot;
    const expectedTotal = potBeforeSteal + state.round.slots[0]!.points * state.round.multiplier;
    state = applyFeudAction(state, "team1", "u1", { type: "answer", text: topLabel });
    expect(state.phase).toBe("round_summary");
    expect(state.round.roundWinnerTeam).toBe("team1");
    expect(state.team1Score).toBe(expectedTotal);
    expect(state.team2Score).toBe(0);
    // All remaining answers revealed during summary
    expect(state.round.slots.every((s) => s.revealed)).toBe(true);
  });

  it("escalates multipliers 1x -> 1x -> 2x -> 3x, triggers Sudden Death on tie, and runs Fast Money with duplicate guard", () => {
    let state = createInitialFeudState({
      mode: "classic_4",
      team1Members: members1,
      team2Members: members2,
      rng: () => 0.4,
    });

    // Clear 4 rounds cleanly verifying multipliers: 1, 1, 2, 3
    const expectedMults = [1, 1, 2, 3];
    for (let r = 0; r < 4; r++) {
      expect(state.round.roundNumber).toBe(r + 1);
      expect(state.round.multiplier).toBe(expectedMults[r]);
      state = applyFeudAction(state, "team1", "u1", { type: "buzz" });
      state = applyFeudAction(state, "team1", "u1", {
        type: "answer",
        text: state.round.slots[0]!.label,
      });
      state = applyFeudAction(state, "team1", "u1", { type: "play_or_pass", choice: "play" });
      for (const slot of state.round.slots) {
        if (!slot.revealed && state.phase === "playing_board") {
          state = applyFeudAction(state, "team1", "u1", { type: "answer", text: slot.label });
        }
      }
      expect(state.phase).toBe("round_summary");
      state = applyFeudAction(state, "team1", "u1", { type: "next_round" });
    }

    // After Round 4, Team 1 clearly leads -> advances to Fast Money!
    expect(state.winnerTeam).toBe("team1");
    expect(state.phase).toBe("fast_money_intro");

    state = applyFeudAction(state, "team1", "u1", { type: "start_fast_money" });
    expect(state.phase).toBe("fast_money_p1");

    // Pass 1: answer all 5 questions with #1 answers
    for (let i = 0; i < 5; i++) {
      const qId = state.fastMoney!.questionIds[i]!;
      const fmQ = FAST_MONEY_QUESTIONS.find((q) => q.id === qId)!;
      state = applyFeudAction(state, "team1", "u1", {
        type: "fast_money_answer",
        text: fmQ.answers[0]!.label,
      });
    }
    expect(state.phase).toBe("fast_money_p2");
    expect(state.fastMoney!.pass1Score).toBeGreaterThan(150);

    // Pass 2 Question 0: repeating Pass 1's #1 answer MUST trigger duplicate buzzer!
    const firstFmQ = FAST_MONEY_QUESTIONS.find((q) => q.id === state.fastMoney!.questionIds[0])!;
    state = applyFeudAction(state, "team1", "u1", {
      type: "fast_money_answer",
      text: firstFmQ.answers[0]!.label,
    });
    expect(state.lastEvent).toBe("fast_money_duplicate");
    expect(state.fastMoney!.lastDuplicateWarning).not.toBeNull();
    expect(state.fastMoney!.activeQuestionIndex).toBe(0);

    // Now give #2 answers across Pass 2 -> crosses 200 points & wins Fast Money Bonus!
    for (let i = 0; i < 5 && state.phase === "fast_money_p2"; i++) {
      const qId = state.fastMoney!.questionIds[state.fastMoney!.activeQuestionIndex]!;
      const fmQ = FAST_MONEY_QUESTIONS.find((q) => q.id === qId)!;
      state = applyFeudAction(state, "team1", "u1", {
        type: "fast_money_answer",
        text: fmQ.answers[1]!.label,
      });
    }
    expect(state.phase).toBe("finished");
    expect(state.fastMoney!.totalScore).toBeGreaterThanOrEqual(200);
    expect(state.fastMoney!.wonBonus).toBe(true);
  });

  it("triggers Sudden Death on tied score after Round 4 and computes valid AI bot actions & ELO", () => {
    const state = createInitialFeudState({
      mode: "classic_4",
      team1Members: members1,
      team2Members: [{ userId: "bot:guru", username: "Bot", isBot: true }],
      rng: () => 0.5,
    });
    // Simulate tied score at end of Round 4
    state.round = { ...state.round, roundNumber: 4 };
    state.phase = "round_summary";
    state.team1Score = 180;
    state.team2Score = 180;

    const sd = applyFeudAction(state, "team1", "u1", { type: "next_round" });
    expect(sd.phase).toBe("face_off_buzz");
    expect(sd.round.isSuddenDeath).toBe(true);
    expect(sd.round.multiplier).toBe(3);
    expect(sd.round.slots).toHaveLength(1); // Only #1 top answer on the board!

    const botBuzz = computeFeudBotAction(sd, "guru", () => 0.1);
    expect(botBuzz?.type).toBe("buzz");

    const elo = calculateFeudEloUpdate(1200, 1200);
    expect(elo.winnerNewElo).toBe(1216);
    expect(elo.loserNewElo).toBe(1184);
  });

  it("contains 180+ unique main questions & 80 Fast Money questions and never repeats seen questions first", () => {
    expect(MAIN_SURVEY_QUESTIONS.length).toBeGreaterThanOrEqual(180);
    expect(FAST_MONEY_QUESTIONS.length).toBeGreaterThanOrEqual(80);

    const mainIds = new Set(MAIN_SURVEY_QUESTIONS.map((q) => q.id));
    const fmIds = new Set(FAST_MONEY_QUESTIONS.map((q) => q.id));
    expect(mainIds.size).toBe(MAIN_SURVEY_QUESTIONS.length);
    expect(fmIds.size).toBe(FAST_MONEY_QUESTIONS.length);

    // Exclude the first 120 main questions & first 60 Fast Money questions -> deck MUST start with unseen ones!
    const excludedMain = MAIN_SURVEY_QUESTIONS.slice(0, 120).map((q) => q.id);
    const excludedFm = FAST_MONEY_QUESTIONS.slice(0, 60).map((q) => q.id);
    const excludedMainSet = new Set(excludedMain);
    const excludedFmSet = new Set(excludedFm);

    const state = createInitialFeudState({
      mode: "classic_4",
      team1Members: members1,
      team2Members: members2,
      excludeMainQuestionIds: excludedMain,
      excludeFastMoneyIds: excludedFm,
      rng: () => 0.37,
    });

    // All first 10 main deck questions and all 5 Fast Money questions MUST be unseen!
    for (const qId of state.deckQuestionIds.slice(0, 10)) {
      expect(excludedMainSet.has(qId)).toBe(false);
    }
    for (const fmId of state.fastMoneyQuestionIds) {
      expect(excludedFmSet.has(fmId)).toBe(false);
    }
    expect(excludedMainSet.has(state.round.questionId)).toBe(false);
  });
});
