import { describe, expect, it } from "vitest";
import {
  computeSolvedScore,
  createLobbyState,
  evaluateGuess,
  evaluateNewAchievements,
  finalizeRound,
  getRankForXp,
  resolveModeDefaults,
  startRound,
  submitGuess,
  tickWordBattleState,
  toPublicWordBattleState,
  useHint,
} from "../src/logic.js";
import { WORD_BANK, countVowels, getDailyWordEntry, validateGuessWord } from "../src/words.js";

describe("Word Battle — Dictionary & Multilingual Validation", () => {
  it("contains rich words across English, Georgian, Russian, and Spanish", () => {
    for (const lang of ["en", "ka", "ru", "es"] as const) {
      const words = WORD_BANK.filter((w) => w.lang === lang);
      expect(words.length).toBeGreaterThanOrEqual(70);
      const fiveLetter = words.filter((w) => w.length === 5);
      expect(fiveLetter.length).toBeGreaterThanOrEqual(40);
    }
  });

  it("validates length, alphabet, and rejects gibberish", () => {
    expect(validateGuessWord("tiger", "en", 5).ok).toBe(true);
    expect(validateGuessWord("დათვი", "ka", 5).ok).toBe(true);
    expect(validateGuessWord("акула", "ru", 5).ok).toBe(true);
    expect(validateGuessWord("tigre", "es", 5).ok).toBe(true);

    expect(validateGuessWord("cat", "en", 5).ok).toBe(false);
    expect(validateGuessWord("aaaaa", "en", 5).ok).toBe(false);
    expect(validateGuessWord("bcdfg", "en", 5).ok).toBe(false);
    expect(validateGuessWord("tiger", "ka", 5).ok).toBe(false);
  });

  it("picks deterministic daily word for any given UTC date", () => {
    const a = getDailyWordEntry("en", "2026-12-08");
    const b = getDailyWordEntry("en", "2026-12-08");
    const c = getDailyWordEntry("ka", "2026-12-08");
    expect(a.word).toBe(b.word);
    expect(a.length).toBe(5);
    expect(c.lang).toBe("ka");
    expect(c.length).toBe(5);
  });
});

describe("Word Battle — Evaluation & Scoring Rules", () => {
  it("handles duplicate letters accurately (Wordle rules)", () => {
    // Secret: APPLE, Guess: ALLEY -> A=correct, L=present(only 1 L in APPLE), L=absent, E=present, Y=absent
    expect(evaluateGuess("ALLEY", "APPLE", "en")).toEqual([
      "correct",
      "present",
      "absent",
      "present",
      "absent",
    ]);
    // Secret: PANDA, Guess: PASTA -> P=correct, A=correct, S=absent, T=absent, A=correct
    expect(evaluateGuess("PASTA", "PANDA", "en")).toEqual([
      "correct",
      "correct",
      "absent",
      "absent",
      "correct",
    ]);
  });

  it("scores attempts 1..6 + time bonus - hint penalties per spec", () => {
    expect(computeSolvedScore(1, 120, 120, 0)).toEqual({
      basePoints: 100,
      timeBonus: 20,
      hintPenalty: 0,
      roundScore: 120,
    });
    expect(computeSolvedScore(2, 60, 120, 1)).toEqual({
      basePoints: 80,
      timeBonus: 10,
      hintPenalty: 10,
      roundScore: 80,
    });
    expect(computeSolvedScore(3, 0, 120, 0).basePoints).toBe(60);
    expect(computeSolvedScore(4, 0, 120, 0).basePoints).toBe(40);
    expect(computeSolvedScore(5, 0, 120, 0).basePoints).toBe(25);
    expect(computeSolvedScore(6, 0, 120, 2)).toEqual({
      basePoints: 10,
      timeBonus: 0,
      hintPenalty: 20,
      roundScore: 0,
    });
  });
});

describe("Word Battle — Hints, Modes, Anti-Cheat & Bots", () => {
  it("supports all 6 hint types and enforces hint limits / coin purchases", () => {
    const settings = resolveModeDefaults("hint_battle", {
      language: "en",
      hintsPerPlayer: 2,
    });
    let state = createLobbyState(settings, { id: "u1", username: "Alice" }, [
      { id: "u2", username: "Bob", isBot: false },
    ]);
    state = startRound(state, 1_000, { seed: 42 });

    const h1 = useHint(state, "u1", "first_letter");
    expect(h1.ok).toBe(true);
    if (!h1.ok) return;
    expect(h1.hint.letter).toBe(state.secretWord[0]);

    const h2 = useHint(h1.state, "u1", "vowel_count");
    expect(h2.ok).toBe(true);
    if (!h2.ok) return;
    expect(h2.hint.value).toContain(String(countVowels(state.secretWord, "en")));

    // 3rd hint requires coins since hintsPerPlayer=2
    const blocked = useHint(h2.state, "u1", "definition");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.requiresCoins).toBe(true);

    // Allowing coin purchase unlocks 3rd hint
    const coinHint = useHint(h2.state, "u1", "definition", { allowCoinPurchase: true });
    expect(coinHint.ok).toBe(true);
    if (!coinHint.ok) return;
    expect(coinHint.usedCoins).toBe(true);
    expect(coinHint.hint.value).toBe(state.wordDefinition);

    // Remaining hint types work too
    const h4 = useHint(coinHint.state, "u1", "last_letter", { allowCoinPurchase: true });
    const h5 = h4.ok ? useHint(h4.state, "u1", "category", { allowCoinPurchase: true }) : h4;
    const h6 = h5.ok ? useHint(h5.state, "u1", "random_letter", { allowCoinPurchase: true }) : h5;
    expect(h6.ok).toBe(true);
  });

  it("never leaks secretWord or opponent guessed words to active players", () => {
    const settings = resolveModeDefaults("head_to_head", { language: "en" });
    let state = createLobbyState(settings, { id: "u1", username: "Alice" }, [
      { id: "u2", username: "Bob", isBot: false },
    ]);
    state = startRound(state, 1_000, { seed: 7 });

    const guessWord = state.secretWord === "TIGER" ? "APPLE" : "TIGER";
    const gRes = submitGuess(state, "u1", guessWord, 3_000);
    expect(gRes.ok).toBe(true);
    if (!gRes.ok) return;

    const bobView = toPublicWordBattleState(gRes.state, "u2", 3_500);
    expect(bobView.secretWord).toBeNull();
    const aliceInBobView = bobView.players.find((p) => p.id === "u1")!;
    expect(aliceInBobView.guesses[0]!.word).toBe(""); // Hidden mid-round!
    expect(aliceInBobView.guesses[0]!.tiles.length).toBe(5); // Tiles still live!

    const aliceView = toPublicWordBattleState(gRes.state, "u1", 3_500);
    expect(aliceView.players.find((p) => p.id === "u1")!.guesses[0]!.word).toBe(guessWord);
  });

  it("resolves Classic Battle immediately when first player solves & Sudden Death eliminates on 1 miss", () => {
    const classic = resolveModeDefaults("classic", { language: "en" });
    const s1 = startRound(
      createLobbyState(classic, { id: "u1", username: "Alice" }, [
        { id: "u2", username: "Bob", isBot: false },
      ]),
      1_000,
      { seed: 12 },
    );
    const winRes = submitGuess(s1, "u1", s1.secretWord, 6_000);
    expect(winRes.ok).toBe(true);
    if (winRes.ok) {
      expect(winRes.state.phase).toBe("finished");
      expect(winRes.state.matchWinnerId).toBe("u1");
    }

    const sd = resolveModeDefaults("sudden_death", { language: "en" });
    const s2 = startRound(
      createLobbyState(sd, { id: "u1", username: "Alice" }, [
        { id: "u2", username: "Bob", isBot: false },
      ]),
      1_000,
      { seed: 12 },
    );
    const wrongWord = s2.secretWord === "TIGER" ? "APPLE" : "TIGER";
    const elimRes = submitGuess(s2, "u1", wrongWord, 4_000);
    expect(elimRes.ok).toBe(true);
    if (elimRes.ok) {
      expect(elimRes.state.phase).toBe("finished");
      expect(elimRes.state.matchWinnerId).toBe("u2");
    }
  });

  it("runs AI bots automatically via tickWordBattleState and respects Speed Round 30s timer", () => {
    const speed = resolveModeDefaults("speed", { language: "en" });
    expect(speed.roundDurationSec).toBe(30);

    const state = startRound(
      createLobbyState(speed, { id: "u1", username: "Alice" }, [
        { id: "bot-1", username: "LexiBot", isBot: true, botDifficulty: "hard" },
      ]),
      1_000,
      { seed: 99 },
    );

    const after10s = tickWordBattleState(state, 11_000);
    expect(after10s.changed).toBe(true);
    const bot = after10s.state.players.find((p) => p.id === "bot-1")!;
    expect(bot.round.guesses.length).toBeGreaterThanOrEqual(1);

    // Timeout at 32s finalizes the round
    const afterTimeout = tickWordBattleState(after10s.state, 32_000);
    expect(afterTimeout.state.phase).toBe("finished");
  });

  it("handles Team Battle scoring & XP/Achievements progression", () => {
    const teamSettings = resolveModeDefaults("team", { language: "en", totalRounds: 1 });
    const state = startRound(
      createLobbyState(teamSettings, { id: "u1", username: "A1" }, [
        { id: "u2", username: "B1", isBot: false, team: "B" },
      ]),
      1_000,
      { seed: 5 },
    );
    const r1 = submitGuess(state, "u1", state.secretWord, 5_000);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const ended = finalizeRound(r1.state);
    expect(ended.phase).toBe("finished");
    expect(ended.matchWinnerTeam).toBe("A");

    expect(getRankForXp(1600).id).toBe("lexicon");
    const unlocked = evaluateNewAchievements({
      existing: [],
      won: true,
      mode: "team",
      firstAttemptSolve: true,
      fastestSolveMs: 4_000,
      usedAnyHint: false,
      winStreak: 3,
      languagesWonCount: 2,
      survivalStreak: 0,
      solvedDaily: false,
    });
    expect(unlocked).toContain("first_win");
    expect(unlocked).toContain("one_shot");
    expect(unlocked).toContain("speed_demon");
    expect(unlocked).toContain("streak_3");
    expect(unlocked).toContain("no_hints");
    expect(unlocked).toContain("polyglot");
    expect(unlocked).toContain("team_player");
  });
});
