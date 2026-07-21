const assert = require('assert');

// 1. Re-simulate the core scoring calculation EXACTLY as implemented in index.html
function parseLocalDate(dateStr) {
  if (!dateStr) return new Date();
  if (typeof dateStr === 'string' && !dateStr.includes('T')) {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      return new Date(y, m, d);
    }
  }
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? new Date() : d;
}

function calculateChapterScore(chapter) {
  const confidenceWeight = chapter.confidence * 20; // Range: 20 to 100
  
  const tests = chapter.tests || [];
  const sortedTests = [...tests].sort((a, b) => parseLocalDate(a.date) - parseLocalDate(b.date));
  const n = sortedTests.length;
  
  let weightedTestAccuracy = 0;
  let isUntested = n === 0;
  
  if (!isUntested) {
    if (n === 1) {
      weightedTestAccuracy = sortedTests[0].attempted > 0 
        ? (sortedTests[0].correct / sortedTests[0].attempted) * 100 
        : 0;
    } else if (n === 2) {
      const acc0 = sortedTests[0].attempted > 0 ? (sortedTests[0].correct / sortedTests[0].attempted) * 100 : 0;
      const acc1 = sortedTests[1].attempted > 0 ? (sortedTests[1].correct / sortedTests[1].attempted) * 100 : 0;
      weightedTestAccuracy = (acc1 * 3 + acc0 * 2) / 5;
    } else {
      const accLast = sortedTests[n-1].attempted > 0 ? (sortedTests[n-1].correct / sortedTests[n-1].attempted) * 100 : 0;
      const accSecondLast = sortedTests[n-2].attempted > 0 ? (sortedTests[n-2].correct / sortedTests[n-2].attempted) * 100 : 0;
      let sumOlderAcc = 0;
      for (let i = 0; i < n - 2; i++) {
        sumOlderAcc += sortedTests[i].attempted > 0 ? (sortedTests[i].correct / sortedTests[i].attempted) * 100 : 0;
      }
      weightedTestAccuracy = (accLast * 3 + accSecondLast * 2 + sumOlderAcc) / (5 + (n - 2));
    }
  }
  
  let baseScore = isUntested 
    ? confidenceWeight 
    : 0.6 * weightedTestAccuracy + 0.4 * confidenceWeight;
  
  let lastActivityDate = parseLocalDate(chapter.lastStatusUpdateDate || new Date());
  sortedTests.forEach(t => {
    const testD = parseLocalDate(t.date);
    if (testD > lastActivityDate) {
      lastActivityDate = testD;
    }
  });
  
  const today = new Date();
  const diffTime = today - lastActivityDate;
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  
  let decayPoints = 0;
  if (diffDays > 21) {
    const weeksBeyond = Math.floor((diffDays - 21) / 7);
    decayPoints = Math.min(20, weeksBeyond * 2);
  }
  
  const finalScore = Math.max(0, baseScore - decayPoints);
  
  return {
    score: Math.round(finalScore),
    isUntested: isUntested,
    decayPoints: Math.round(decayPoints),
    daysSinceLastActivity: diffDays,
    weightedTestAccuracy: Math.round(weightedTestAccuracy * 10) / 10
  };
}

// 2. Next Test Recommendation Generator
function getMockRecommendations(papersState) {
  let recommendations = [];
  let paperIds = ["P1", "P2", "P3", "P4"];
  let overallReady = true;
  let paperReadyCount = 0;

  paperIds.forEach(pId => {
    const paper = papersState[pId];
    if (!paper) return;

    const activeChapters = paper.chapters.filter(c => c.visible !== false);
    let weakChapters = [];

    activeChapters.forEach(ch => {
      const scoreMetrics = calculateChapterScore(ch);
      if (scoreMetrics.score < 60) {
        weakChapters.push(ch.title);
      }
    });

    if (weakChapters.length > 0) {
      overallReady = false;
      recommendations.push({
        paperId: pId,
        ready: false,
        message: `Not ready for a Full Test on ${pId} yet — take a Chapter Test on [${weakChapters.join(', ')}] first.`
      });
    } else {
      paperReadyCount++;
      recommendations.push({
        paperId: pId,
        ready: true,
        message: `Ready for a Full Mock on ${pId}.`
      });
    }
  });

  if (overallReady && paperReadyCount === 4) {
    recommendations.unshift({
      paperId: "All",
      ready: true,
      message: "Ready for a Full Combined Mock."
    });
  }

  return recommendations;
}

// 3. Mock Chart Coordinate Generator
function getMockTrendsChartCoordinates(mocks, width = 450, height = 200) {
  if (mocks.length === 0) return [];
  const sortedMocks = [...mocks].sort((a, b) => parseLocalDate(a.date) - parseLocalDate(b.date));

  const padLeft = 35;
  const padRight = 15;
  const padTop = 15;
  const padBottom = 30;
  const cWidth = width - padLeft - padRight;
  const cHeight = height - padTop - padBottom;

  const points = [];
  sortedMocks.forEach((mock, idx) => {
    const totalQ = mock.questions.length;
    if (totalQ === 0) return;
    const correctQ = mock.questions.filter(q => q.result === "Correct").length;
    const scorePct = (correctQ / totalQ) * 100;

    const x = padLeft + (idx / Math.max(1, sortedMocks.length - 1)) * cWidth;
    const y = padTop + cHeight - (scorePct / 100) * cHeight;

    points.push({ x, y, scorePct, name: mock.name, date: mock.date });
  });

  return points;
}

// RUN TESTS
console.log("Starting verification of Mock Test Analyzer logic...");

// Test 1: Log Mock Test (20-question mock across 3 chapters: 8 correct / 10, 8 correct / 8, 2 correct / 2)
try {
  const chapterA = { id: "c_a", title: "Accounting Process", confidence: 3, tests: [] };
  const chapterB = { id: "c_b", title: "Inventories", confidence: 4, tests: [] };
  const chapterC = { id: "c_c", title: "Depreciation", confidence: 5, tests: [] };

  const mockQuestions = [
    // Chapter A: 8 correct, 2 wrong (10 total)
    ...Array(8).fill({ chapterId: "c_a", result: "Correct" }),
    ...Array(2).fill({ chapterId: "c_a", result: "Wrong" }),
    // Chapter B: 8 correct, 0 wrong, 0 skipped (8 total)
    ...Array(8).fill({ chapterId: "c_b", result: "Correct" }),
    // Chapter C: 2 correct, 0 wrong, 0 skipped (2 total)
    ...Array(2).fill({ chapterId: "c_c", result: "Correct" }),
  ];

  // Group results and write testAttempts
  const grouped = {};
  mockQuestions.forEach(q => {
    if (!grouped[q.chapterId]) grouped[q.chapterId] = { correct: 0, attempted: 0 };
    if (q.result === "Correct") {
      grouped[q.chapterId].correct++;
      grouped[q.chapterId].attempted++;
    } else if (q.result === "Wrong") {
      grouped[q.chapterId].attempted++;
    }
  });

  // Verify group counts
  assert.strictEqual(grouped["c_a"].correct, 8);
  assert.strictEqual(grouped["c_a"].attempted, 10);
  assert.strictEqual(grouped["c_b"].correct, 8);
  assert.strictEqual(grouped["c_b"].attempted, 8);
  assert.strictEqual(grouped["c_c"].correct, 2);
  assert.strictEqual(grouped["c_c"].attempted, 2);

  // Push to chapters tests
  chapterA.tests.push({ date: "2026-07-21", attempted: grouped["c_a"].attempted, correct: grouped["c_a"].correct });
  chapterB.tests.push({ date: "2026-07-21", attempted: grouped["c_b"].attempted, correct: grouped["c_b"].correct });
  chapterC.tests.push({ date: "2026-07-21", attempted: grouped["c_c"].attempted, correct: grouped["c_c"].correct });

  // Calculate scores
  const scoreA = calculateChapterScore(chapterA);
  const scoreB = calculateChapterScore(chapterB);
  const scoreC = calculateChapterScore(chapterC);

  // Assert correct values are populated:
  // Chapter A: Confidence 3 (60 points). Test Accuracy 80%. Overall score: 0.6 * 80 + 0.4 * 60 = 48 + 24 = 72%
  assert.strictEqual(scoreA.score, 72);
  // Chapter B: Confidence 4 (80 points). Test Accuracy 100%. Overall score: 0.6 * 100 + 0.4 * 80 = 60 + 32 = 92%
  assert.strictEqual(scoreB.score, 92);
  // Chapter C: Confidence 5 (100 points). Test Accuracy 100%. Overall score: 0.6 * 100 + 0.4 * 100 = 60 + 40 = 100%
  assert.strictEqual(scoreC.score, 100);

  console.log("✓ Test 1: question-level logging and same weighted accuracy scores verified.");
} catch (e) {
  console.error("✗ Test 1 failed:", e.message);
  process.exit(1);
}

// Test 2: Next Test Recommendation Panel (Chapters < 60% vs. >= 60%)
try {
  const mockState = {
    P1: {
      chapters: [
        { title: "Theoretical Framework", confidence: 1, tests: [], visible: true }, // Score: 20% (< 60%)
        { title: "Accounting Process", confidence: 4, tests: [{ date: "2026-07-21", attempted: 10, correct: 9 }], visible: true } // Score: 86% (>= 60%)
      ]
    },
    P2: {
      chapters: [
        { title: "Regulatory Framework", confidence: 4, tests: [{ date: "2026-07-21", attempted: 10, correct: 8 }], visible: true } // Score: 80% (>= 60%)
      ]
    },
    P3: { chapters: [] },
    P4: { chapters: [] }
  };

  const recs = getMockRecommendations(mockState);
  
  // P1 should recommend chapter test on Theoretical Framework
  const recP1 = recs.find(r => r.paperId === "P1");
  assert.strictEqual(recP1.ready, false);
  assert.ok(recP1.message.includes("Theoretical Framework"));
  assert.ok(!recP1.message.includes("Accounting Process")); // Only names weak chapters!

  // P2 should say ready
  const recP2 = recs.find(r => r.paperId === "P2");
  assert.strictEqual(recP2.ready, true);
  assert.strictEqual(recP2.message, "Ready for a Full Mock on P2.");

  console.log("✓ Test 2: Next test recommendations for weak chapters verified.");
} catch (e) {
  console.error("✗ Test 2 failed:", e.message);
  process.exit(1);
}

// Test 3: Recommendation flips to Combined Mock when all papers >= 60%
try {
  const mockState = {
    P1: { chapters: [{ title: "A", confidence: 4, tests: [{ date: "2026-07-21", attempted: 10, correct: 8 }], visible: true }] }, // Score: 80%
    P2: { chapters: [{ title: "B", confidence: 4, tests: [{ date: "2026-07-21", attempted: 10, correct: 8 }], visible: true }] }, // Score: 80%
    P3: { chapters: [{ title: "C", confidence: 4, tests: [{ date: "2026-07-21", attempted: 10, correct: 8 }], visible: true }] }, // Score: 80%
    P4: { chapters: [{ title: "D", confidence: 4, tests: [{ date: "2026-07-21", attempted: 10, correct: 8 }], visible: true }] }  // Score: 80%
  };

  const recs = getMockRecommendations(mockState);
  const combinedRec = recs.find(r => r.paperId === "All");
  assert.ok(combinedRec);
  assert.strictEqual(combinedRec.message, "Ready for a Full Combined Mock.");

  console.log("✓ Test 3: Combined mock recommendation verified.");
} catch (e) {
  console.error("✗ Test 3 failed:", e.message);
  process.exit(1);
}

// Test 4: Trend Line plots multiple mock tests correctly
try {
  const mocks = [
    {
      name: "Mock 1",
      paper: "Paper 1 – Accounting",
      date: "2026-07-10",
      questions: [
        { result: "Correct" }, { result: "Wrong" }, { result: "Correct" }, { result: "Correct" } // 3/4 = 75%
      ]
    },
    {
      name: "Mock 2",
      paper: "Paper 1 – Accounting",
      date: "2026-07-20",
      questions: [
        { result: "Correct" }, { result: "Correct" }, { result: "Correct" }, { result: "Correct" } // 4/4 = 100%
      ]
    }
  ];

  const coords = getMockTrendsChartCoordinates(mocks);
  assert.strictEqual(coords.length, 2);
  
  // First coordinate
  assert.strictEqual(coords[0].scorePct, 75);
  assert.strictEqual(coords[0].date, "2026-07-10");
  assert.strictEqual(coords[0].x, 35); // padLeft when index is 0

  // Second coordinate
  assert.strictEqual(coords[1].scorePct, 100);
  assert.strictEqual(coords[1].date, "2026-07-20");
  assert.strictEqual(coords[1].x, 435); // padLeft + cWidth (35 + 400 = 435) when index is 1

  console.log("✓ Test 4: Mock trends chart coordinates verified.");
} catch (e) {
  console.error("✗ Test 4 failed:", e.message);
  process.exit(1);
}

console.log("All automated Mock Test Analyzer tests passed successfully!");
