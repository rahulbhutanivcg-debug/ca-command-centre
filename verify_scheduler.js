const assert = require('assert');

// 1. Re-simulate the merged data structure and logic
const LEVEL_INTERVALS = {
  1: 1,
  2: 3,
  3: 7,
  4: 21,
  5: 30
};

// Fixed timezone-safe date utilities
function parseLocalDate(dateStr) {
  if (!dateStr) return new Date();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return new Date(dateStr + 'T00:00:00');
  }
  const parsed = new Date(dateStr);
  if (isNaN(parsed.getTime())) return new Date();
  return parsed;
}

function getLocalDateString(date) {
  let d;
  if (!date) {
    d = new Date();
  } else if (typeof date === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return date;
    }
    d = new Date(date);
  } else {
    d = date;
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(dateStr, days) {
  const date = parseLocalDate(dateStr);
  date.setDate(date.getDate() + days);
  return getLocalDateString(date);
}

function getDaysBetween(dateStr1, dateStr2) {
  const d1 = parseLocalDate(dateStr1);
  const d2 = parseLocalDate(dateStr2);
  const diffTime = d2.getTime() - d1.getTime();
  return Math.round(diffTime / (1000 * 60 * 60 * 24));
}

// Recalculates first schedule after studying or modifying the study date picker
function recalculateSyllabusSchedule(chapter) {
  if (!chapter.lastStudiedDate || chapter.status === "Not Started") {
    chapter.revisionStage = 0;
    chapter.nextRevisionDueDate = null;
    chapter.lastDifficultyRating = null;
    chapter.consecutiveEasy = 0;
    return;
  }
  chapter.revisionStage = 1;
  chapter.nextRevisionDueDate = addDays(chapter.lastStudiedDate, 1);
  chapter.lastDifficultyRating = null;
  chapter.consecutiveEasy = 0;
}

// Database schema upgrade migrations
function migrateStateForScheduler(state) {
  for (const pId in state.papers) {
    state.papers[pId].chapters.forEach(ch => {
      if (ch.lastStudiedDate === undefined) {
        ch.lastStudiedDate = null;
        ch.revisionStage = 0;
        ch.nextRevisionDueDate = null;
        ch.lastDifficultyRating = null;
        ch.consecutiveEasy = 0;
        
        // Bootstrap schedule if already studied in Command Centre
        if (ch.status && ch.status !== "Not Started") {
          const activityDate = ch.lastStatusUpdateDate ? getLocalDateString(parseLocalDate(ch.lastStatusUpdateDate)) : getLocalDateString();
          ch.lastStudiedDate = activityDate;
          ch.revisionStage = 1;
          ch.nextRevisionDueDate = addDays(activityDate, 1);
        }
      }
    });
  }
}

// Check overdue revisions beyond 7 days and degrade stage level
function applyOverdueDecay(state, todayStr) {
  let decayedCount = 0;
  for (const pId in state.papers) {
    state.papers[pId].chapters.forEach(ch => {
      if (ch.nextRevisionDueDate && ch.status !== "Not Started" && ch.visible !== false) {
        const daysOverdue = getDaysBetween(ch.nextRevisionDueDate, todayStr);
        if (daysOverdue > 7) {
          const oldStage = ch.revisionStage || 1;
          ch.revisionStage = Math.max(1, oldStage - 1);
          ch.nextRevisionDueDate = todayStr; // reset due date to today
          ch.consecutiveEasy = 0;
          ch.lastDifficultyRating = "Decayed";
          ch.lastStatusUpdateDate = new Date().toISOString(); // resets score decay countdown
          decayedCount++;
        }
      }
    });
  }
  return decayedCount;
}

// Rate difficulty and schedule next interval
function rateRevision(chapter, rating, todayStr) {
  const currentStage = chapter.revisionStage || 1;
  let newStage = currentStage;
  let newConsecutiveEasy = chapter.consecutiveEasy || 0;
  
  if (rating === 'Hard') {
    newConsecutiveEasy = 0;
  } else if (rating === 'OK') {
    newStage = Math.min(5, currentStage + 1);
    newConsecutiveEasy = 0;
  } else if (rating === 'Easy') {
    newConsecutiveEasy += 1;
    if (newConsecutiveEasy === 2) {
      newStage = Math.min(5, currentStage + 2);
      newConsecutiveEasy = 0;
    } else {
      newStage = Math.min(5, currentStage + 1);
    }
  }
  
  const interval = LEVEL_INTERVALS[newStage];
  const newDueDate = addDays(todayStr, interval);
  
  chapter.revisionStage = newStage;
  chapter.nextRevisionDueDate = newDueDate;
  chapter.consecutiveEasy = newConsecutiveEasy;
  chapter.lastDifficultyRating = rating;
  
  // Update study status logic
  if (chapter.status === "Studied Once") {
    chapter.status = "Revised 1x";
  } else if (chapter.status === "Revised 1x") {
    chapter.status = "Revised 2x+";
  }
  
  // Reset decay countdown by updating activity date
  chapter.lastStatusUpdateDate = new Date().toISOString();
}

// Run Tests
console.log("Starting verification of merged app logic...");

// Test 1: Data Migration Bootstrapping
try {
  const mockState = {
    papers: {
      P1: {
        chapters: [
          { id: "c1", title: "Theoretical Framework", status: "Not Started" },
          { id: "c2", title: "Inventories", status: "Studied Once", lastStatusUpdateDate: "2026-07-10T12:00:00.000Z" }
        ]
      }
    }
  };

  migrateStateForScheduler(mockState);

  const c1 = mockState.papers.P1.chapters[0];
  assert.strictEqual(c1.lastStudiedDate, null);
  assert.strictEqual(c1.revisionStage, 0);

  const c2 = mockState.papers.P1.chapters[1];
  assert.strictEqual(c2.lastStudiedDate, "2026-07-10");
  assert.strictEqual(c2.revisionStage, 1);
  assert.strictEqual(c2.nextRevisionDueDate, "2026-07-11"); // lastStudiedDate + 1 day
  
  console.log("✓ Test 1: Merged database migration and bootstrapping verified.");
} catch (e) {
  console.error("✗ Test 1 failed:", e.message);
  process.exit(1);
}

// Test 2: Recalculate schedule on study date change
try {
  const chapter = {
    title: "Accounting Process",
    status: "Studied Once",
    lastStudiedDate: "2026-07-21",
    revisionStage: 3,
    consecutiveEasy: 1,
    lastDifficultyRating: "Easy"
  };

  // Change study date to 2026-07-19 (past date)
  chapter.lastStudiedDate = "2026-07-19";
  recalculateSyllabusSchedule(chapter);

  assert.strictEqual(chapter.revisionStage, 1); // resets back to stage 1
  assert.strictEqual(chapter.nextRevisionDueDate, "2026-07-20"); // 19 + 1 = 20
  assert.strictEqual(chapter.consecutiveEasy, 0); // discards stale difficulty stats
  assert.strictEqual(chapter.lastDifficultyRating, null);

  console.log("✓ Test 2: Study date edit and schedule recalculation verified.");
} catch (e) {
  console.error("✗ Test 2 failed:", e.message);
  process.exit(1);
}

// Test 3: Scheduling Math (Hard, OK, Easy-skips) and Status changes
try {
  const todayStr = "2026-07-21";
  const chapter = {
    title: "Inventories",
    status: "Studied Once",
    lastStudiedDate: todayStr,
    revisionStage: 1,
    nextRevisionDueDate: "2026-07-22",
    consecutiveEasy: 0
  };

  // Revision 1: Rate Hard
  rateRevision(chapter, "Hard", todayStr);
  assert.strictEqual(chapter.revisionStage, 1); // Stage repeats
  assert.strictEqual(chapter.nextRevisionDueDate, "2026-07-22"); // today (21) + 1 = 22
  assert.strictEqual(chapter.status, "Revised 1x");
  assert.strictEqual(chapter.consecutiveEasy, 0);

  // Revision 2: Rate OK
  rateRevision(chapter, "OK", todayStr);
  assert.strictEqual(chapter.revisionStage, 2); // Stage advances by 1 (1 -> 2)
  assert.strictEqual(chapter.nextRevisionDueDate, "2026-07-24"); // today (21) + 3 = 24
  assert.strictEqual(chapter.status, "Revised 2x+");
  assert.strictEqual(chapter.consecutiveEasy, 0);

  // Reset to Stage 1 to test Easy twice
  chapter.revisionStage = 1;
  chapter.consecutiveEasy = 0;
  
  // Revision 3: Rate Easy (first time)
  rateRevision(chapter, "Easy", todayStr);
  assert.strictEqual(chapter.revisionStage, 2); // Stage advances by 1 (1 -> 2)
  assert.strictEqual(chapter.nextRevisionDueDate, "2026-07-24"); // today (21) + 3 = 24
  assert.strictEqual(chapter.consecutiveEasy, 1);

  // Revision 4: Rate Easy (second time consecutive)
  rateRevision(chapter, "Easy", todayStr);
  assert.strictEqual(chapter.revisionStage, 4); // Skips one stage ahead (2 -> 4)
  assert.strictEqual(chapter.nextRevisionDueDate, "2026-08-11"); // today (21) + 21 = 11th Aug (July has 31 days)
  assert.strictEqual(chapter.consecutiveEasy, 0); // resets count

  console.log("✓ Test 3: OK, Hard, and double-Easy skip intervals scheduling math verified.");
} catch (e) {
  console.error("✗ Test 3 failed:", e.message);
  process.exit(1);
}

// Test 4: Overdue Memory Decay Stage Degradation (> 7 days overdue)
try {
  const todayStr = "2026-07-30";
  const mockState = {
    papers: {
      P1: {
        chapters: [
          // Due 2026-07-21. Today is 30. Diff is 9 days (> 7 days overdue). Stage should drop 3 -> 2.
          { id: "c1", status: "Studied Once", revisionStage: 3, nextRevisionDueDate: "2026-07-21", consecutiveEasy: 1, visible: true },
          // Due 2026-07-27. Today is 30. Diff is 3 days. Should NOT decay.
          { id: "c2", status: "Studied Once", revisionStage: 3, nextRevisionDueDate: "2026-07-27", consecutiveEasy: 1, visible: true }
        ]
      }
    }
  };

  const decayedCount = applyOverdueDecay(mockState, todayStr);
  assert.strictEqual(decayedCount, 1);

  const c1 = mockState.papers.P1.chapters[0];
  assert.strictEqual(c1.revisionStage, 2); // dropped by 1 stage level
  assert.strictEqual(c1.nextRevisionDueDate, todayStr); // due date pinned to today
  assert.strictEqual(c1.consecutiveEasy, 0); // easy stats cleared
  assert.strictEqual(c1.lastDifficultyRating, "Decayed");

  const c2 = mockState.papers.P1.chapters[1];
  assert.strictEqual(c2.revisionStage, 3); // unchanged
  assert.strictEqual(c2.nextRevisionDueDate, "2026-07-27"); // unchanged
  assert.strictEqual(c2.consecutiveEasy, 1);

  console.log("✓ Test 4: Overdue decay drop-back level logic verified.");
} catch (e) {
  console.error("✗ Test 4 failed:", e.message);
  process.exit(1);
}

console.log("All merged verification tests passed successfully!");
