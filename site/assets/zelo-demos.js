// /models/zelo/: the demo catalogue (the page's hero) and the stage a picked demo builds itself on. Needs zelo-core.js.
//
// How a demo is made:
// - Each demo is a file of json-render patches authored ahead of time, one per line (models/zelo/demos/<id>.jsonl).
//   The file is fed to the core's stream reader line by line, so the demo appears piece by piece. Nothing in it is
//   written by a model while you watch; the same reader can take a model's stream later.
// - A stream only places things and names copy keys and ids from data.json. It carries no verdict and no number.
//
// Honesty contract:
// - The check inside a demo is a real call to the endpoint in #zelo-chat's data-zelo-api. "Live" is shown only after
//   a real, readable answer. When the live model can't answer, a sample shows its recorded answer under an
//   "Example" label, and the visitor's own text shows "Nothing was checked".
// - The demo follows the real verdict: marks only on details found word for word in the message; OK, BLOCK and
//   ESCALATE each get their own words, and an answer the demo did not expect is said as it is ("this time I let it through").
// - A number comes from the card the stream names, with the demo's own sentence saying what was counted and on what.
//   A demo with no number of its own says "Not measured yet". A written example sits under its own label.
// - Every made-up message is labelled as an illustrative example, and the notice sits beside the box that sends text.
(function () {
  "use strict";
  var Z = window.Zelo, cat = document.querySelector("[data-catalogue]"), stage = document.querySelector("[data-stage]"), intro = document.querySelector("[data-intro]");
  if (!Z || !cat || !stage) return;
  var h = Z.h, add = Z.add, has = Z.has, fill = Z.fill, lang = Z.lang;
  var D = null, M = null, U = null, open = null, pushed = false, texts = {};

  function demo(id) { return M && has(M.list, id) ? M.list[id] : null; }
  function built(id) { var d = demo(id); return !!(d && d.stream && D.samples && has(D.samples, d.sample)); }
  function findCard(id) {
    for (var r = 0; r < D.rows.length; r++) for (var c = 0; c < D.rows[r].cards.length; c++) if (D.rows[r].cards[c].id === id) return D.rows[r].cards[c];
    return null;
  }
  function pathOf(a) { return a.verdict === "MASK" ? (a.hidden.length ? "mask" : "masknone") : a.verdict.toLowerCase(); }
  // The weak-spot line and the way to the limits. Beside a number, on a page whose language was never tested, the
  // line that says so comes first.
  function weakLine(box, number) {
    var link = h("a", null, U.weakLink); link.href = "#limits";
    return add(box, number && U.langNote ? h("span", "zd-langnote", U.langNote + " ") : null, document.createTextNode(U.weak), link);
  }
  function numbers(line, c) { return fill(line, { display: c.display, exact: c.exact || c.display }); }

  // ---------- what a demo's stream may place ----------
  Z.COMPONENTS.Scene = function (p, ctx) {
    var title = ctx.copy(typeof p.title === "string" ? p.title : "title"), lead = ctx.copy(typeof p.lead === "string" ? p.lead : "scene");
    return title ? add(h("header", "zd-scene"), h("h2", null, title), lead ? h("p", "zd-lead", lead) : null) : null;
  };

  // The made-up message, under the illustrative-example label, shown once: after a check the details Zelo found are
  // underlined where they stand, then swapped for placeholders in place, with a switch between the two.
  // The visitor can put in their own made-up text; the notice sits right under that box.
  Z.COMPONENTS.Message = function (p, ctx) {
    var s = typeof p.sample === "string" && has(D.samples, p.sample) ? D.samples[p.sample] : null; if (!s) return null;
    var box = h("div", "zd-message"), bubble = h("p", "zd-msg", s.text), label = h("p", "zd-label", U.label); bubble.tabIndex = -1;
    var part = { sample: s, text: s.text, bubble: bubble, onRun: null, onEdit: null, busy: false, editButton: null };
    var sw = h("div", "zd-switch"), shown = null, timer = null; sw.hidden = true; sw.setAttribute("role", "group"); sw.setAttribute("aria-label", U.view);
    function paint(out) {
      Z.drawParts(bubble, shown.parts, ctx.lang, out); bubble.classList.toggle("is-out", out);
      Array.prototype.forEach.call(bubble.querySelectorAll("mark"), function (m, i) { m.style.setProperty("--i", i); });
      Array.prototype.forEach.call(sw.children, function (b) { b.setAttribute("aria-pressed", (b.getAttribute("data-view") === "out") === out ? "true" : "false"); });
    }
    [["typed", U.asTyped], ["out", U.asOut]].forEach(function (v) {
      var b = h("button", null, v[1]); b.type = "button"; b.setAttribute("data-view", v[0]);
      b.addEventListener("click", function () { if (timer) clearTimeout(timer); if (shown) paint(v[0] === "out"); });
      sw.appendChild(b);
    });
    // a: what the check found (or null). Only details found word for word are marked or swapped.
    part.show = function (a) {
      if (timer) clearTimeout(timer);
      shown = a && a.verdict === "MASK" && a.hidden.length ? a : null; sw.hidden = !shown;
      if (!shown) { bubble.textContent = part.text; bubble.classList.remove("is-out"); return; }
      paint(false);
      if (Z.REDUCE) paint(true); else timer = setTimeout(function () { paint(true); }, 1500);
    };
    var form = h("div", "zd-form"); form.hidden = true;
    var ta = h("textarea", "zd-input"); ta.id = "zdMsg-" + ctx.id; ta.rows = 5; ta.maxLength = 1200;
    ta.setAttribute("aria-label", U.input); ta.setAttribute("aria-describedby", "zdNotice-" + ctx.id);
    var notice = h("p", "zd-notice", U.notice); notice.id = "zdNotice-" + ctx.id;
    var go = h("button", "pill zd-go", U.go); go.type = "button";
    var reset = h("button", "pill ghost zd-reset", U.reset); reset.type = "button";
    function grow() { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + 2 + "px"; }
    function editing(on) {
      form.hidden = !on; bubble.hidden = on; if (part.editButton) part.editButton.hidden = on;
      // the label speaks for the page's own sample, not for what a visitor types
      label.hidden = on || part.text !== s.text;
    }
    function run(text) {
      part.text = text; part.show(null); editing(false);
      bubble.focus({ preventScroll: true });
      if (part.onRun) part.onRun(text);
    }
    ta.addEventListener("input", grow);
    go.addEventListener("click", function () { run(ta.value.trim() || s.text); });
    reset.addEventListener("click", function () { run(s.text); });
    // the old answer goes away as soon as the text can change, so nothing on screen is about a message that is gone
    part.edit = function () {
      if (part.busy) return;
      if (form.hidden) { ta.value = part.text; part.show(null); editing(true); if (part.onEdit) part.onEdit(); }
      grow(); box.scrollIntoView({ behavior: "auto", block: "start" }); ta.focus({ preventScroll: true });
    };
    ctx.view.parts[ctx.id] = part;
    add(form, ta, notice, U.langNote ? h("p", "zd-langline zd-langnote", U.langNote) : null, add(h("div", "zd-row"), go, reset));
    return add(box, bubble, sw, form, label);
  };

  // The live check of that message. Everything shown here comes from this page's own call, never from the stream.
  Z.COMPONENTS.Check = function (p, ctx) {
    var part = typeof p.message === "string" && has(ctx.view.parts, p.message) ? ctx.view.parts[p.message] : null; if (!part) return null;
    var box = h("div", "zd-check"), run = 0; box.setAttribute("aria-live", "polite");
    function clear() { box.textContent = ""; box.removeAttribute("data-check"); }
    function go(text) {
      var n = ++run, isSample = text === part.sample.text.trim();
      clear(); box.appendChild(h("p", "zc-wait", U.wait));
      part.busy = true; ctx.set("done", false); ctx.set("path", "");
      Z.check(text, isSample ? part.sample : null).then(function (r) {
        if (n !== run || !box.isConnected) return;
        var a = null, why = r.live ? "" : (has(U.why, r.why) ? U.why[r.why] : U.why.error);
        clear();
        if (r.live) { a = r.a; box.setAttribute("data-check", "live"); }
        else if (isSample && part.sample.recorded) {
          a = Z.analyse(text, Z.parseZelo(part.sample.recorded)); box.setAttribute("data-check", "example");
          box.appendChild(h("p", "zd-badge", fill(U.example, { why: why })));
        } else { box.setAttribute("data-check", "nothing"); box.appendChild(h("p", "zd-badge zd-nothing", fill(U.nothing, { why: why }))); }
        if (a) box.appendChild(Z.answerCard(a, ctx.lang, null, r.live ? h("span", "vc-live", Z.SAY[ctx.lang].live((r.ms / 1000).toFixed(1))) : null, true));
        part.show(a);
        part.busy = false; ctx.set("path", a ? pathOf(a) : "nothing"); ctx.set("done", true);
      });
    }
    part.onRun = go; part.onEdit = function () { run++; clear(); ctx.set("path", "edit"); };
    go(part.text);
    return box;
  };

  // The measured line: the demo's own sentence, which says what was counted and on what, with the number taken from
  // the card the stream names. A demo with no number of its own says so. Then the weak-spot line and the way to the limits.
  Z.COMPONENTS.Proof = function (p, ctx) {
    var c = typeof p.card === "string" ? findCard(p.card) : null, line;
    if (p.copy === "unmeasured") { line = ctx.copy("unmeasured"); if (!line) return null; line = U.notMeasured + " " + line; }
    else { line = ctx.copy("measured"); if (!line || !c || !c.display) return null; line = numbers(line, c); }
    return weakLine(add(h("p", "zd-proof"), document.createTextNode(line + " ")), p.copy !== "unmeasured");
  };
  // Zelo is not perfect: the line and the way to the limits, on the paths that show no number.
  Z.COMPONENTS.Weak = function () { return weakLine(h("p", "zd-proof")); };

  // A written example (a fixed draft, a safety reply): never a live answer, and labelled as such. Its note may cite a
  // number from another kind of test, taken from the card the stream names; the note's own words say which test.
  Z.COMPONENTS.Example = function (p, ctx) {
    var text = ctx.copy("exampleText"), note = ctx.copy("exampleNote"), c = typeof p.card === "string" ? findCard(p.card) : null;
    if (!text) return null;
    if (/\{(display|exact)\}/.test(note)) note = c && c.display ? numbers(note, c) : ""; // a note may cite a number from the card the stream names
    return add(h("div", "zd-example"), h("p", "zd-label", U.exampleLabel), h("p", "zd-msg", text), note ? h("p", "zd-fine", note) : null);
  };

  // A made-up picture, drawn here, and one question about it. The answer is the model's own free text, shown word for
  // word; when the live model can't answer, the recorded answer shows under an "Example" label.
  Z.COMPONENTS.Picture = function (p, ctx) {
    var s = typeof p.sample === "string" && has(D.samples, p.sample) ? D.samples[p.sample] : null; if (!s || !s.lines || !s.question) return null;
    var box = h("div", "zd-picture"), c = h("canvas", "zd-canvas"), out = h("div", "zd-check"), url = "";
    c.width = 640; c.height = 260; c.setAttribute("role", "img"); c.setAttribute("aria-label", U.picAlt); out.setAttribute("aria-live", "polite");
    try {
      var g = c.getContext("2d"); g.fillStyle = "#ffffff"; g.fillRect(0, 0, 640, 260);
      g.font = "bold 28px 'DejaVu Sans', 'Liberation Sans', Arial, sans-serif"; g.textBaseline = "top"; g.fillStyle = "#0f0f0f";
      s.lines.forEach(function (line, i) { g.fillText(line, 28, 32 + 46 * i); }); url = c.toDataURL("image/png");
    } catch (e) { url = ""; }
    add(box, add(h("div", "zd-canvas-box"), c), h("p", "zd-label", U.picLabel), add(h("p", "zd-asked"), h("span", "zd-k", U.picAsked), document.createTextNode(" " + s.question)), out);
    out.appendChild(h("p", "zc-wait", U.picWait)); ctx.set("done", false); ctx.set("path", "");
    (url ? Z.look(url, s.question) : Promise.resolve({ live: false, why: "error" })).then(function (r) {
      if (!out.isConnected) return;
      var why = r.live ? "" : (has(U.why, r.why) ? U.why[r.why] : U.why.error);
      out.textContent = ""; out.setAttribute("data-check", r.live ? "live" : "example");
      if (!r.live) out.appendChild(h("p", "zd-badge", fill(U.picExample, { why: why })));
      add(out, h("p", "zd-k", U.picAnswer), h("p", "zd-msg zd-answer", r.live ? r.text : s.recorded),
        r.live ? h("p", "vc-live zd-live", Z.SAY[ctx.lang].live((r.ms / 1000).toFixed(1))) : null);
      ctx.set("path", "seen"); ctx.set("done", true);
    });
    return box;
  };

  // The way back, the visitor's own text, and the next demo when there is one.
  Z.COMPONENTS.Next = function (p, ctx) {
    var row = h("div", "zd-next"), back = h("button", "zd-back zd-back2", "← " + U.back); back.type = "button";
    back.addEventListener("click", leave);
    var part = typeof p.message === "string" && has(ctx.view.parts, p.message) ? ctx.view.parts[p.message] : null;
    row.appendChild(back);
    // the picture demo has no text box: its "your own" goes to the builders workbench, which takes a picture
    if (p.more === "picture") { var pic = h("a", "pill ghost zd-piclink", U.picOwn); pic.href = "builders/"; row.appendChild(pic); }
    if (part) { var e = h("button", "pill ghost zd-edit", U.edit); e.type = "button"; e.addEventListener("click", function () { part.edit(); }); part.editButton = e; row.appendChild(e); }
    if (typeof p.next === "string" && built(p.next)) {
      var n = h("button", "pill ghost", fill(U.next, { title: demo(p.next)[lang].title }) + " →"); n.type = "button";
      // replaces this history step, so the way back still lands on the catalogue
      n.addEventListener("click", function () { location.replace("#demo-" + p.next); }); row.appendChild(n);
    }
    return row;
  };

  // ---------- the stage ----------
  function setState(s) { stage.setAttribute("data-state", s); }
  function play(id) {
    var d = demo(id), me = { id: id, ended: false, timer: null };
    open = me; cat.hidden = true; if (intro) intro.hidden = true; stage.hidden = false; stage.textContent = ""; setState("building");
    stage.setAttribute("aria-label", d[lang].title);
    var back = h("button", "zd-back", "← " + U.back); back.type = "button"; back.addEventListener("click", leave);
    var box = h("div", "zd-view");
    add(stage, add(h("div", "zd-bar"), back), box);
    var view = Z.view(box, {
      lang: lang,
      copy: function (k) { return has(d[lang], k) ? d[lang][k] : has(U, k) && typeof U[k] === "string" ? U[k] : ""; },
      onSync: function (v) {
        if (open !== me) return;
        var z = v.spec.state.zelo, waiting = Object.keys(z).some(function (k) { return !z[k].done; });
        setState(!me.ended ? "building" : waiting ? "checking" : "ready");
      }
    });
    var reader = Z.reader(function (p) { view.patch(p); });
    function end() { me.ended = true; reader.end(); view.later(); }
    function feed(lines) {
      if (open !== me) return;
      if (Z.REDUCE) { lines.forEach(function (l) { reader.feed(l + "\n"); }); end(); return; }
      var i = 0;
      (function step() {
        if (open !== me) return;
        if (i >= lines.length) { end(); return; }
        reader.feed(lines[i++] + "\n"); me.timer = setTimeout(step, 170);
      })();
    }
    (has(texts, id) ? Promise.resolve(texts[id]) : fetch(d.stream, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw 0; return r.text(); }))
      .then(function (t) { texts[id] = t; feed(t.split(/\r?\n/).filter(function (l) { return l.trim(); })); },
        function () { if (open !== me) return; me.ended = true; box.appendChild(h("p", "zd-badge zd-nothing", U.noStream)); setState("ready"); });
    window.scrollTo(0, 0);
    stage.focus({ preventScroll: true });
  }
  function close() {
    var was = open; if (!was) return;
    if (was.timer) clearTimeout(was.timer);
    open = null; stage.hidden = true; stage.textContent = ""; stage.removeAttribute("data-state"); cat.hidden = false; if (intro) intro.hidden = false;
    var target = location.hash && document.getElementById(location.hash.slice(1));
    if (target) { target.scrollIntoView({ behavior: "auto", block: "start" }); return; }
    var tile = cat.querySelector('[data-demo="' + was.id + '"]');
    window.scrollTo(0, 0);
    if (!tile) return;
    var r = tile.getBoundingClientRect(); if (r.bottom > window.innerHeight) tile.scrollIntoView({ behavior: "auto", block: "center", inline: "center" });
    tile.focus({ preventScroll: true });
  }
  // The way back is a real history step, so the phone's back gesture returns to the catalogue too.
  function leave() {
    if (pushed) { pushed = false; history.back(); }
    else { history.replaceState(null, "", location.pathname + location.search); close(); }
  }
  function route() {
    var m = /^#demo-([a-z0-9-]+)$/.exec(location.hash);
    if (m && built(m[1])) { if (!open || open.id !== m[1]) { if (open) close(); play(m[1]); } }
    else { pushed = false; close(); }
  }

  // ---------- the catalogue ----------
  // A tile's poster is a piece of the made-up message itself, with the words Zelo looks for marked.
  // The underlines are the details in that sample's recorded answer, so a tile never marks what Zelo did not report.
  function poster(d) {
    var p = h("span", "zd-poster"), t = h("span"), s = has(D.samples, d.sample) ? D.samples[d.sample] : null;
    var text = typeof d.poster === "string" ? d.poster : s && typeof s.text === "string" ? s.text : "";
    var z = s && typeof s.text === "string" && s.recorded ? Z.parseZelo(s.recorded) : null;
    var spans = d.marks ? d.marks.map(function (x) { return { type: "mark", text: x }; }) : z && z.verdict === "MASK" ? z.spans : [];
    if (text) {
      var a = Z.analyse(text, { verdict: "MASK", code: "", spans: spans });
      // a short marked value stays in one piece, so a line never starts in the middle of an e-mail
      a.parts.forEach(function (x) { t.appendChild(x.tag ? h("mark", x.t.length <= 24 ? "is-short" : null, x.t) : document.createTextNode(x.t)); });
    }
    return add(p, t);
  }
  function tile(id, featured) {
    var d = demo(id); if (!d) return null;
    var live = built(id), t = h(live ? "button" : d.href ? "a" : "div", "zd-tile" + (featured ? " zd-feature" : ""));
    t.setAttribute("data-family", d.family || "mask"); t.setAttribute("data-demo", id);
    if (live) { t.type = "button"; t.addEventListener("click", function () { pushed = true; location.hash = "demo-" + id; }); }
    else if (d.href) t.href = d.href;
    else t.classList.add("is-soon");
    // a tile that cannot be played yet is its title and "Soon", nothing more
    return add(t, live || d.href ? poster(d) : null, h("span", "zd-tile-t", d[lang].title),
      add(h("span", "zd-tile-f"), featured ? null : h("span", null, d[lang].tag), h("span", "zd-tile-go", live || d.href ? (featured ? U.watchFull : U.watch) : U.soon)));
  }
  function draw() {
    var rows = cat.querySelector("[data-catalogue-rows]"); rows.textContent = "";
    add(rows, tile(M.featured, true));
    M.rows.forEach(function (r) {
      var ul = h("ul", "zd-track"); ul.setAttribute("aria-label", r[lang].title);
      r.demos.forEach(function (id) { var t = tile(id); if (t) add(ul, add(h("li"), t)); });
      add(rows, add(h("div", "zd-rowx"), h("h2", null, r[lang].title), ul));
    });
    cat.setAttribute("data-ready", "");
  }

  Z.data().then(function (d) {
    if (!d || !d.demos || !has(d.demos, lang)) return;
    D = d; M = d.demos; U = M[lang];
    draw(); window.addEventListener("hashchange", route); route();
  }, function () {});
})();
