// Opens myUMBC in Safari (your normal browser). YOU log in there yourself
// (skatz1@umbc.edu, password, text-message code) and open Degree Works.
// This script then reads your audit from the open Degree Works tab via AppleScript
// and saves it to data/audit.json. It never sees your password.
//
// One-time Safari setup: Safari > Settings > Advanced > "Show features for web developers",
// then menu Develop > "Allow JavaScript from Apple Events".
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const START_URL = 'https://my.umbc.edu/';
const POLL_MS = 4000;
const TIMEOUT_MS = 20 * 60 * 1000;
fs.mkdirSync(DATA_DIR, { recursive: true });

function osa(script) {
  return execFileSync('osascript', ['-e', script], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
}

// Runs in the Degree Works page: finds the audit request the page already made,
// re-requests it with your existing session, and returns the JSON (or page text as fallback).
const PAGE_JS = `(function(){
  var urls = performance.getEntriesByType('resource').map(function(e){return e.name;})
    .filter(function(u){return /\\/api\\/audit/i.test(u);});
  for (var i = urls.length - 1; i >= 0; i--) {
    try {
      var x = new XMLHttpRequest(); x.open('GET', urls[i], false);
      x.setRequestHeader('Accept', 'application/json'); x.send();
      if (x.status === 200 && x.responseText.indexOf('blockArray') !== -1) return 'JSON:' + x.responseText;
    } catch (e) {}
  }
  return 'TEXT:' + document.body.innerText;
})()`;

function findDegreeWorksTab() {
  const script = `tell application "Safari"
    repeat with w in windows
      repeat with t in tabs of w
        if URL of t contains "degreeworks" or URL of t contains "responsiveDashboard" then
          return (URL of t)
        end if
      end repeat
    end repeat
    return ""
  end tell`;
  return osa(script);
}

function grabFromTab() {
  const js = JSON.stringify(PAGE_JS); // AppleScript string literal uses the same escaping for " and \\
  const script = `tell application "Safari"
    repeat with w in windows
      repeat with t in tabs of w
        if URL of t contains "degreeworks" or URL of t contains "responsiveDashboard" then
          return do JavaScript ${js} in t
        end if
      end repeat
    end repeat
  end tell`;
  return osa(script);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  execFileSync('open', ['-a', 'Safari', START_URL]);
  console.log(`
==============================================================
 Safari opened at myUMBC.
 1. Log in with skatz1@umbc.edu and your password.
 2. Choose "Text" and enter the code sent to your phone.
 3. Open Degree Works and wait for your audit to load.
 This script checks Safari every few seconds and saves the audit.
==============================================================
`);

  const start = Date.now();
  let warned = false;
  while (Date.now() - start < TIMEOUT_MS) {
    await sleep(POLL_MS);
    let tab;
    try { tab = findDegreeWorksTab(); } catch (e) { continue; }
    if (!tab) continue;

    let out;
    try { out = grabFromTab(); } catch (e) {
      if (!warned && /JavaScript|Apple Events|not allowed/i.test(String(e.stderr || e.message))) {
        console.log('⚠️  Safari is blocking the script. Turn on: Develop menu > "Allow JavaScript from Apple Events".\n' +
          '   (If there is no Develop menu: Safari > Settings > Advanced > "Show features for web developers".)');
        warned = true;
      }
      continue;
    }

    if (out.startsWith('JSON:')) {
      const json = JSON.parse(out.slice(5));
      fs.writeFileSync(path.join(DATA_DIR, 'audit.json'), JSON.stringify(json, null, 2));
      console.log('✅ Degree Works audit captured -> data/audit.json. Now run: npm start');
      process.exit(0);
    }
    // Audit still loading: wait a bit longer before falling back to the page text.
    if (Date.now() - start > 90 * 1000 && out.length > 500 && /still needed|degree progress/i.test(out)) {
      fs.writeFileSync(path.join(DATA_DIR, 'snapshot.txt'), out.slice(5));
      console.log('⚠️  Saved the audit page text to data/snapshot.txt (structured data not found). Now run: npm start');
      process.exit(0);
    }
  }
  console.log('Timed out after 20 minutes without finding a Degree Works tab. Run npm run fetch to try again.');
  process.exit(1);
})();
