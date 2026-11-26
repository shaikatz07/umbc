// Refreshes data/degree.json from your myUMBC Degree page, using Safari.
// YOU log in to myUMBC in Safari yourself (email, password, text-message code);
// this script never sees your password. It reads the page through your open Safari tab.
//
// One-time Safari setup: Settings > Advanced > "Show features for web developers",
// then Develop menu > "Allow JavaScript from Apple Events".
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const OUT = path.join(DATA_DIR, 'degree.json');
const EXTRACT = path.join(__dirname, 'extract-page.js');
const TIMEOUT_MS = 20 * 60 * 1000;
fs.mkdirSync(DATA_DIR, { recursive: true });

const osa = (...lines) =>
  execFileSync('osascript', lines.flatMap((l) => ['-e', l]), { encoding: 'utf8', maxBuffer: 64 << 20 }).trim();

function umbcTabOpen() {
  return osa('tell application "Safari"',
    'repeat with w in windows', 'repeat with t in tabs of w',
    'if URL of t contains "my.umbc.edu/profile" then return "yes"',
    'end repeat', 'end repeat', 'return "no"', 'end tell') === 'yes';
}

function extract() {
  return osa(`set js to read POSIX file "${EXTRACT}"`, 'tell application "Safari"',
    'repeat with w in windows', 'repeat with t in tabs of w',
    'if URL of t contains "my.umbc.edu/profile" then return do JavaScript js in t',
    'end repeat', 'end repeat', 'end tell');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (!umbcTabOpen()) {
    execFileSync('open', ['-a', 'Safari', 'https://my.umbc.edu/profile/degree']);
    console.log('Safari opened myUMBC. Log in (UMBC email, password, text code) and leave the tab open.');
  }
  const start = Date.now();
  let warned = false;
  while (Date.now() - start < TIMEOUT_MS) {
    try {
      if (umbcTabOpen()) {
        const data = JSON.parse(extract());
        if (data.sections && data.sections.length) {
          fs.writeFileSync(OUT, JSON.stringify(data, null, 2));
          const n = data.sections.reduce((s, x) => s + x.requirements.length, 0);
          console.log(`✅ Saved ${n} requirements (${data.onTrack}% on track) -> data/degree.json`);
          console.log('   Start the site with: npm start  (http://localhost:3000)');
          process.exit(0);
        }
      }
    } catch (e) {
      const msg = String(e.stderr || e.message);
      if (!warned && /Apple Events/i.test(msg)) {
        console.log('⚠️  Turn on Safari > Develop > "Allow JavaScript from Apple Events", then wait.');
        warned = true;
      }
    }
    await sleep(4000);
  }
  console.log('Timed out. Make sure you are logged in to myUMBC in Safari, then run: npm run fetch');
  process.exit(1);
})();
