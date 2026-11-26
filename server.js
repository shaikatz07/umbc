// Local-only web server: http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const DATA_FILE = path.join(__dirname, 'data', 'degree.json');
const PAGE = path.join(__dirname, 'public', 'index.html');

http.createServer((req, res) => {
  if (req.url === '/api/data') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE) : '{"empty":true}');
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  fs.createReadStream(PAGE).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Degree tracker running at http://localhost:${PORT}`));
