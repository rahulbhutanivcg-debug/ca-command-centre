const assert = require('assert');

// 1. Hardcoded Syllabus mapped in the application
const SYLLABUS = {
  "Paper 1 – Accounting": [
    "Theoretical Framework",
    "Accounting Process",
    "Bank Reconciliation Statement",
    "Inventories",
    "Depreciation and Amortisation",
    "Bills of Exchange and Promissory Notes",
    "Final Accounts of Sole Proprietors",
    "Financial Statements of Not-for-Profit Organisations",
    "Accounts from Incomplete Records",
    "Partnership and LLP Accounts",
    "Company Accounts"
  ],
  "Paper 2 – Business Laws": [
    "Indian Regulatory Framework",
    "Indian Contract Act 1872",
    "Sale of Goods Act 1930",
    "Indian Partnership Act 1932",
    "LLP Act 2008",
    "Companies Act 2013",
    "Negotiable Instruments Act 1881"
  ],
  "Paper 3 – Quantitative Aptitude": [
    "Ratio, Proportion, Indices, Logarithms",
    "Equations",
    "Linear Inequalities",
    "Mathematics of Finance",
    "Permutations and Combinations",
    "Sequence and Series",
    "Sets, Relations and Functions",
    "Basics of Calculus",
    "Number Series, Coding-Decoding, Odd Man Out",
    "Direction Tests",
    "Seating Arrangements",
    "Blood Relations",
    "Statistical Representation of Data",
    "Central Tendency and Dispersion",
    "Probability",
    "Theoretical Distributions",
    "Correlation and Regression",
    "Index Numbers"
  ],
  "Paper 4 – Business Economics": [
    "Nature and Scope of Business Economics",
    "Theory of Demand and Supply",
    "Theory of Production and Cost",
    "Price Determination in Different Markets",
    "Determination of National Income",
    "Business Cycles",
    "Public Finance",
    "Money Market",
    "International Trade",
    "Indian Economy"
  ]
};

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

// Normalized Paper Name Logic (as fallback)
function normalizePaperName(title) {
  if (!title) return 'Paper 1 – Accounting';
  const upper = title.toUpperCase();
  if (upper.includes('PAPER 1') || upper.includes('ACCOUNTING')) {
    return 'Paper 1 – Accounting';
  }
  if (upper.includes('PAPER 2') || upper.includes('BUSINESS LAWS') || upper.includes('LAW')) {
    return 'Paper 2 – Business Laws';
  }
  if (upper.includes('PAPER 3') || upper.includes('QUANTITATIVE') || upper.includes('APTITUDE')) {
    return 'Paper 3 – Quantitative Aptitude';
  }
  if (upper.includes('PAPER 4') || upper.includes('ECONOMICS') || upper.includes('BUSINESS ECONOMICS')) {
    return 'Paper 4 – Business Economics';
  }
  return title;
}

// Simulator for merge import logic matching rules
function simulateProcessImport(json, trackedChapters) {
  const allSyllabusChapters = new Set();
  for (let paper in SYLLABUS) {
    SYLLABUS[paper].forEach(chap => allSyllabusChapters.add(chap.trim()));
  }

  let importedChapters = [];
  if (json.papers) {
    for (let paperKey in json.papers) {
      const paper = json.papers[paperKey];
      const paperTitle = paper.title || paperKey;
      if (paper.chapters && Array.isArray(paper.chapters)) {
        paper.chapters.forEach(ch => {
          importedChapters.push({
            ...ch,
            paperName: paperTitle
          });
        });
      }
    }
  } else if (Array.isArray(json.chapters)) {
    importedChapters = json.chapters;
  }

  const studiedChapters = importedChapters.filter(ch => {
    const status = ch.status || '';
    return status !== "Not Started" && status !== "";
  });

  const mergeQueue = [];
  let newChaptersCount = 0;
  let alreadyTrackedCount = 0;

  studiedChapters.forEach(importedCh => {
    const importedName = (importedCh.title || importedCh.name || '').trim();
    if (!importedName) return;

    // Skip if not in the official syllabus list
    if (!allSyllabusChapters.has(importedName)) {
      return;
    }

    const isTracked = trackedChapters.some(ourCh => ourCh.name.trim().toLowerCase() === importedName.toLowerCase());

    if (isTracked) {
      alreadyTrackedCount++;
    } else {
      newChaptersCount++;
      let lastActivityDate = null;
      if (importedCh.lastStatusUpdateDate) {
        lastActivityDate = parseLocalDate(importedCh.lastStatusUpdateDate);
      }
      let studyDateStr = getLocalDateString();
      if (lastActivityDate && !isNaN(lastActivityDate.getTime())) {
        studyDateStr = getLocalDateString(lastActivityDate);
      }
      const dueDateStr = addDays(studyDateStr, 1);

      let matchedPaper = null;
      for (let paper in SYLLABUS) {
        if (SYLLABUS[paper].includes(importedName)) {
          matchedPaper = paper;
          break;
        }
      }

      mergeQueue.push({
        id: 'chap_' + Date.now(),
        name: importedName,
        paper: matchedPaper || 'Paper 1 – Accounting',
        studyDate: studyDateStr,
        level: 1,
        dueDate: dueDateStr
      });
    }
  });

  return { mergeQueue, newChaptersCount, alreadyTrackedCount };
}

// Run Tests
console.log("Starting verification tests...");

// Test 1: Syllabus integrity
try {
  assert.strictEqual(Object.keys(SYLLABUS).length, 4);
  assert.strictEqual(SYLLABUS["Paper 1 – Accounting"].length, 11);
  assert.strictEqual(SYLLABUS["Paper 2 – Business Laws"].length, 7);
  assert.strictEqual(SYLLABUS["Paper 3 – Quantitative Aptitude"].length, 18);
  assert.strictEqual(SYLLABUS["Paper 4 – Business Economics"].length, 10);
  console.log("✓ Test 1: Syllabus structural integrity verified successfully.");
} catch (e) {
  console.error("✗ Test 1 failed:", e.message);
  process.exit(1);
}

// Test 2: Simplified exact-match JSON import logic
try {
  const mockCommandCentreData = {
    papers: {
      "P1": {
        title: "Paper 1 – Accounting",
        chapters: [
          // Valid chapter, studied
          { title: "Bank Reconciliation Statement", status: "Revised 1x", lastStatusUpdateDate: "2026-07-20T00:00:00.000Z" },
          // Valid chapter, NOT studied -> should be ignored
          { title: "Inventories", status: "Not Started" },
          // Invalid chapter name (not in official syllabus) -> should be ignored
          { title: "Custom Chapter Name", status: "Revised 1x" }
        ]
      },
      "P2": {
        title: "Paper 2 – Business Laws",
        chapters: [
          // Valid chapter, studied
          { title: "Indian Contract Act 1872", status: "Studied Once", lastStatusUpdateDate: "2026-07-15T00:00:00.000Z" }
        ]
      }
    }
  };

  // Case A: No chapters are currently tracked in our app
  const resultA = simulateProcessImport(mockCommandCentreData, []);
  assert.strictEqual(resultA.newChaptersCount, 2);
  assert.strictEqual(resultA.alreadyTrackedCount, 0);
  assert.strictEqual(resultA.mergeQueue.length, 2);
  
  // Verify details of imported chapters
  const bres = resultA.mergeQueue.find(c => c.name === "Bank Reconciliation Statement");
  assert.ok(bres);
  assert.strictEqual(bres.paper, "Paper 1 – Accounting");
  assert.strictEqual(bres.studyDate, "2026-07-20");
  assert.strictEqual(bres.dueDate, "2026-07-21"); // studyDate + 1 day

  // Case B: One of the valid chapters is already tracked in our app
  const alreadyTrackedList = [{ name: "Indian Contract Act 1872" }];
  const resultB = simulateProcessImport(mockCommandCentreData, alreadyTrackedList);
  assert.strictEqual(resultB.newChaptersCount, 1);
  assert.strictEqual(resultB.alreadyTrackedCount, 1); // "Indian Contract Act 1872" skipped
  assert.strictEqual(resultB.mergeQueue.length, 1); // only Bank Reconciliation imported
  assert.strictEqual(resultB.mergeQueue[0].name, "Bank Reconciliation Statement");

  console.log("✓ Test 2: Simplified exact-match JSON import logic verified successfully.");
} catch (e) {
  console.error("✗ Test 2 failed:", e.message);
  process.exit(1);
}

console.log("All syllabus-specific verification tests passed successfully!");
