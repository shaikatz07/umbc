// Local-only web server: http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const DATA = path.join(__dirname, 'data');
const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const pct = (x) => Number(String(x ?? '0').replace('%', '')) || 0;

function courseKey(c) {
  const num = c.number || c.numberEnd || '';
  return `${c.discipline || ''} ${num}`.trim();
}

function classFromApplied(c) {
  return {
    code: courseKey(c),
    title: c.courseTitle || c.title || '',
    credits: c.credits ?? '',
    grade: c.letterGrade || c.grade || '',
    term: c.termLiteral || c.term || '',
    inProgress: c.inProgress === 'Y' || c.inProgress === true,
  };
}

// Options Degree Works suggests for an unmet rule ("Still needed").
function neededOptions(rule) {
  const src = arr(rule.advice?.classArray).length ? rule.advice.classArray : arr(rule.requirement?.courseArray || rule.requirement?.classArray);
  return src.map((c) => {
    let code = courseKey(c);
    if (c.numberEnd && c.numberEnd !== c.number) code += `-${c.numberEnd}`;
    return { code, title: c.title || c.courseTitle || '', credits: c.credits ?? c.hours ?? '' };
  }).filter((o) => o.code);
}

function walkRules(rules, out, prefix = '') {
  for (const r of arr(rules)) {
    const label = (prefix ? prefix + ' › ' : '') + (r.label || r.ruleType || 'Requirement');
    if (arr(r.ruleArray).length) { walkRules(r.ruleArray, out, label); continue; }
    const applied = arr(r.classesAppliedToRule?.classArray).map(classFromApplied);
    const done = pct(r.percentComplete) >= 100;
    const inProg = !done && applied.some((c) => c.inProgress) && applied.length > 0;
    out.push({
      label,
      percent: pct(r.percentComplete),
      status: done ? 'complete' : inProg ? 'in-progress' : 'needed',
      applied,
      needed: done ? [] : neededOptions(r),
      adviceText: r.advice?.text || r.advice?.stringNoteValue || '',
      neededCredits: r.requirement?.creditsBegin || '',
      neededClasses: r.requirement?.classesBegin || '',
    });
  }
}

function parseAudit(a) {
  const header = a.auditHeader || {};
  const blocks = arr(a.blockArray).map((b) => {
    const rules = [];
    walkRules(b.ruleArray, rules);
    return {
      title: b.title || b.requirementValue || 'Block',
      type: b.requirementType || '',
      percent: pct(b.percentComplete),
      creditsApplied: b.creditsApplied ?? '',
      creditsRequired: b.header?.qualifierArray?.find?.((q) => q.name === 'MINCREDITS')?.credits || b.creditsRequired || '',
      rules,
    };
  });

  const allClasses = arr(a.classInformation?.classArray).map(classFromApplied);
  const deg = arr(a.degreeInformation?.goalArray);
  const name = header.studentName || a.studentName || '';
  return {
    student: name,
    degree: arr(a.degreeInformation?.degreeDataArray)[0]?.degreeLiteral || '',
    goals: deg.map((g) => `${g.codeLiteral || g.code || ''}: ${g.valueLiteral || g.value || ''}`).filter((s) => s.length > 2),
    percentComplete: pct(header.percentComplete ?? a.degreeInformation?.degreeDataArray?.[0]?.percentComplete),
    gpa: header.studentSystemGpa || header.gpa || a.degreeInformation?.degreeDataArray?.[0]?.gpa || '',
    auditDate: header.dateYear ? `${header.dateMonth}/${header.dateDay}/${header.dateYear}` : header.freezeDate || '',
    totalCreditsApplied: header.creditsApplied || header.degreeCredits || '',
    blocks,
    allClasses,
    fallthrough: arr(a.fallThrough?.classArray).map(classFromApplied),
    notCounted: arr(a.overTheLimit?.classArray).concat(arr(a.insufficient?.classArray)).map(classFromApplied),
  };
}

function loadData() {
  const auditPath = path.join(DATA, 'audit.json');
  if (fs.existsSync(auditPath)) return { mode: 'audit', ...parseAudit(JSON.parse(fs.readFileSync(auditPath, 'utf8'))) };
  const snap = path.join(DATA, 'snapshot.txt');
  if (fs.existsSync(snap)) return { mode: 'snapshot', text: fs.readFileSync(snap, 'utf8') };
  return { mode: 'empty' };
}

if (require.main === module) http.createServer((req, res) => {
  if (req.url === '/api/data') {
    try {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(loadData()));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ mode: 'error', error: String(e) }));
    }
  }
  const file = path.join(__dirname, 'public', 'index.html');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Degree tracker running at http://localhost:${PORT}`));

module.exports = { parseAudit };
