// Runs inside your logged-in myUMBC tab in Safari (via AppleScript).
// Loads /profile/degree and returns your degree progress as JSON.
(function () {
  function get(url) { var x = new XMLHttpRequest(); x.open('GET', url, false); x.send(); return x.status === 200 ? x.responseText : ''; }
  var doc = new DOMParser().parseFromString(get('/profile/degree'), 'text/html');
  var txt = function (el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; };
  var out = { fetchedAt: new Date().toISOString(), programs: [], legend: {}, sections: [], colors: {} };

  // Student name from the page title: "Name / Degree / Requirements - myUMBC"
  out.student = (doc.title || '').split(' / ')[0];

  // Overall donut
  var big = doc.querySelector('svg.pie-chart:not(.pie-chart--small-donut)');
  var m = big && (big.getAttribute('aria-label') || '').match(/(\d+)%/);
  out.onTrack = m ? +m[1] : null;
  doc.querySelectorAll('.profile-requirements__legend-item').forEach(function (li) {
    out.legend[txt(li.querySelector('.profile-requirements__legend-title')).toLowerCase()] =
      parseInt(txt(li.querySelector('.profile-requirements__legend-desc')), 10) || 0;
  });
  out.updated = txt(doc.querySelector('.profile-requirements__donut-updated-at'));

  // Majors / advisors: text between "Degree and Advisors" and "Overall Progress"
  var h2s = Array.prototype.slice.call(doc.querySelectorAll('h2'));
  var lines = doc.body.innerText ? doc.body.innerText : doc.body.textContent;
  var dm = (doc.body.textContent || '').match(/Degree and Advisors([\s\S]*?)Overall Progress/);
  out.programsRaw = dm ? dm[1].replace(/\s+/g, ' ').trim() : '';

  // Requirement sections: Unplanned / Planned / Registered / Completed
  h2s.forEach(function (h) {
    var name = txt(h);
    if (!/^(Unplanned|Planned|Registered|Completed)$/.test(name)) return;
    var wrap = h.parentElement;
    var sec = { name: name, requirements: [] };
    wrap.querySelectorAll('._requirement_leaf').forEach(function (leaf) {
      var head = leaf.querySelector('._requirement_header');
      var parts = head ? head.querySelectorAll(':scope > div:nth-child(2) > div') : [];
      var svg = leaf.querySelector('svg.pie-chart');
      var pm = svg && (svg.getAttribute('aria-label') || '').match(/(\d+)%/);
      var slices = svg ? Array.prototype.map.call(svg.querySelectorAll('path.pie-chart__slice'), function (p) {
        return { kind: (p.getAttribute('class').match(/--(\w+)/) || [])[1], d: p.getAttribute('d') };
      }) : [];
      var body = leaf.querySelector('._requirement_body');
      var req = {
        program: txt(parts[0]), title: txt(parts[1]), status: txt(parts[2]),
        percent: pm ? +pm[1] : null, slices: slices,
        description: '', available: [], courses: [], partOf: ''
      };
      if (body) {
        var d = body.querySelector(':scope > .peoplesoft__html');
        req.description = d ? d.textContent.trim() : '';
        body.querySelectorAll(':scope > div').forEach(function (blk) {
          var label = txt(blk.querySelector('.font-bold'));
          if (/Courses Available/i.test(label)) {
            req.available = txt(blk.querySelector('.flex-none')).split(/,\s*/).filter(Boolean);
          } else if (/^Courses$/i.test(label)) {
            blk.querySelectorAll('.display-flex').forEach(function (row) {
              var c = row.querySelectorAll(':scope > div');
              req.courses.push({ code: txt(c[0]), status: txt(c[1]), grade: txt(c[2]), term: txt(c[3]) });
            });
          } else if (/part of/i.test(label)) {
            req.partOf = txt(blk.querySelector('.font-medium'));
          }
        });
      }
      sec.requirements.push(req);
    });
    out.sections.push(sec);
  });

  // Donut slice colors from the site's stylesheet
  try {
    var css = Array.prototype.map.call(document.querySelectorAll('link[rel=stylesheet]'), function (l) { return get(l.href); }).join('\n');
    ['unplanned', 'planned', 'registered', 'completed'].forEach(function (k) {
      var re = new RegExp('pie-chart__slice--' + k + '[^{]*\\{([^}]*)\\}', 'g'), mm, found = [];
      while ((mm = re.exec(css))) found.push(mm[1]);
      var re2 = new RegExp('legend-item--' + k + '[^{]*\\{([^}]*)\\}', 'g');
      while ((mm = re2.exec(css))) found.push(mm[1]);
      out.colors[k] = found.join(' | ');
    });
  } catch (e) { out.colors.error = String(e); }

  return JSON.stringify(out);
})()
