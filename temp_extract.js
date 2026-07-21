const fs = require('fs');

try {
  const content = fs.readFileSync('D:/AI with Antigtavity/Saving time/ca_foundation_backup_2026_07_21.json', 'utf8');
  const lines = content.split('\n');
  
  let currentPaper = null;
  const syllabus = {};

  lines.forEach(line => {
    // Detect Paper Title
    if (line.includes('"title": "Paper') || line.includes('"title": "Paper')) {
      const match = line.match(/"title":\s*"([^"]+)"/);
      if (match) {
        currentPaper = match[1];
        syllabus[currentPaper] = [];
        return;
      }
    }
    
    // Fallback detection for paper key if title line format is slightly different
    if (line.includes('"P1"') || line.includes('"P2"') || line.includes('"P3"') || line.includes('"P4"')) {
      const match = line.match(/"(P\d)"/);
      if (match) {
        currentPaper = match[1];
        syllabus[currentPaper] = [];
        return;
      }
    }

    // Detect Chapter Title
    if (line.includes('"title":')) {
      const match = line.match(/"title":\s*"([^"]+)"/);
      if (match && currentPaper) {
        // Skip paper title being added as chapter if we matched it before
        if (!match[1].startsWith('Paper ')) {
          syllabus[currentPaper].push(match[1]);
        }
      }
    }
  });

  for (let paper in syllabus) {
    console.log(`\n### ${paper}`);
    syllabus[paper].forEach(chap => {
      console.log(`- ${chap}`);
    });
  }
} catch (e) {
  console.error("Error:", e.message);
}
