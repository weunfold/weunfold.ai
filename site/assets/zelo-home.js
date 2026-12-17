// /models/zelo/: Zelo's chat, the catalogue rows, the stories and the limits. Needs zelo-core.js.
//
// Honesty contract:
// - A verdict card only ever shows a real answer from weunfold/zelo, through the endpoint in data-zelo-api.
//   When that endpoint is off, busy or unreachable, the chat says so and shows no verdict.
// - Catalogue, story and limits cards are page content from data.json, the one source of every number here.
// - Cards are drawn from specs by the one renderer in zelo-core.js; this file adds the page's own card types to
//   its fixed table.
(function () {
  "use strict";
  var Z = window.Zelo, chat = document.getElementById("zelo-chat"); if (!Z || !chat) return;
  var h = Z.h, add = Z.add, has = Z.has, SAY = Z.SAY, UI = SAY[Z.lang];
  var log = chat.querySelector("[data-log]"), form = chat.querySelector("[data-form]"), input = chat.querySelector("[data-input]");
  var send = chat.querySelector("[data-send]"), chipsEl = chat.querySelector("[data-chips]"), statusEl = chat.querySelector("[data-status]");
  var rowsEl = document.querySelector("[data-rows]"), storiesEl = document.querySelector("[data-stories]"), limitsEl = document.querySelector("[data-limits]");
  var sheet = document.querySelector("[data-sheet]");
  var REDUCE = Z.REDUCE;
  var FINE = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
  var D = null, P = null, live = null, busy = false, storyAt = 0;

  function findCard(id) {
    for (var r = 0; D && r < D.rows.length; r++) for (var c = 0; c < D.rows[r].cards.length; c++) if (D.rows[r].cards[c].id === id) return { card: D.rows[r].cards[c], row: D.rows[r] };
    return null;
  }
  function findStory(id) { for (var i = 0; D && i < D.stories.length; i++) if (D.stories[i].id === id) return D.stories[i]; return null; }
  Z.COMPONENTS.Capability = function (p) { var f = findCard(p.id); return f ? capCard(f.card, f.row) : null; };
  Z.COMPONENTS.Rows = function () {
    if (!D) return null; var ul = h("ul", "zr-track");
    D.rows.forEach(function (r) {
      var best = r.cards.filter(function (c) { return c.display; })[0] || r.cards[0];
      var b = h("button", "zr-card"); b.type = "button";
      // The number belongs to one card, so its label names that card, not the whole row.
      add(b, h("span", "zr-num" + (best.display ? "" : " none"), best.display || P.notMeasured), h("span", "zr-on", best.display ? best.title + ", " + best.on : ""), h("h4", null, r.title), h("p", null, r.blurb),
        h("span", "zr-on", Z.fill(P.things, { n: r.cards.length })));
      b.addEventListener("click", function () { var t = document.getElementById("row-" + r.id); if (t) t.scrollIntoView({ behavior: REDUCE ? "auto" : "smooth", block: "start" }); });
      add(ul, add(h("li"), b));
    });
    return ul;
  };
  Z.COMPONENTS.Story = function (p) { var s = findStory(p.id); return s ? storyCard(s, true) : null; };
  Z.COMPONENTS.Limits = function () {
    if (!D) return null; var ul = h("ul", "zx-limit-list");
    D.limits.forEach(function (l) { add(ul, add(h("li"), h("b", null, l.title), h("p", null, l.text))); });
    return ul;
  };
  function one(type, props) { return { root: "a", elements: { a: { type: type, props: props || {} } } }; }

  // ---------- the log ----------
  function scrollLog() { log.scrollTop = log.scrollHeight; }
  // A card opens at its top (its verdict), not its bottom; everything else follows the end of the log.
  function say(node, cls) {
    var li = add(h("li", "zc-msg " + (cls || "zc-zelo")), node); log.appendChild(li);
    if (cls === "zc-card") log.scrollTop = Math.max(0, li.offsetTop - 8); else scrollLog();
    return li;
  }
  function sayCard(spec) { var n = Z.render(spec); if (n) say(n, "zc-card"); }
  function sayUser(text) {
    var li = h("li", "zc-msg zc-user", text); log.appendChild(li);
    if (li.scrollHeight > li.clientHeight + 2) li.classList.add("is-long");
    scrollLog();
    return li;
  }

  function setLive(on, text) {
    live = on; chat.setAttribute("data-live", on === true ? "on" : on === false ? "off" : "checking");
    statusEl.textContent = text;
  }

  // ---------- live check ----------
  // Zelo answers in the page's language (en, pt or es), whatever language the message is in.
  function check(text, sample) {
    text = String(text || "").trim(); if (!text || busy) return;
    var lang = Z.lang, T = SAY[lang];
    setBusy(true);
    var bubble = sayUser(text);
    var wait = say(h("span", "zc-wait", T.wait));
    Z.check(text, sample, true).then(function (r) {
      wait.remove();
      if (r.live) { say(Z.answerCard(r.a, lang, bubble, h("span", "vc-live", T.live((r.ms / 1000).toFixed(1)))), "zc-card"); setLive(true, UI.online); }
      else if (r.why === "odd") {
        var odd = add(h("div"), h("p", null, T.odd));
        if (r.raw) odd.appendChild(add(h("details", "vc-more"), h("summary", null, T.raw), h("pre", null, r.raw.slice(0, 400))));
        say(odd, "zc-zelo zc-err");
      } else {
        if (r.why === "off") setLive(false, UI.offline);
        say(h("p", null, r.why === "rate" ? T.rate(r.retry) : r.why === "off" ? T.off : T.error), "zc-zelo zc-err");
      }
      setBusy(false);
    });
  }

  // While a check runs, the buttons that start one are disabled, so a tap is never silently dropped.
  function setBusy(on) {
    busy = on; send.disabled = on;
    Array.prototype.forEach.call(document.querySelectorAll(".zc-chip.try, .zs-run, .zx-try"), function (b) { b.disabled = on; });
  }

  function runSample(id) {
    if (!D || !has(D.samples, id)) return;
    var s = D.samples[id];
    chat.scrollIntoView({ behavior: REDUCE ? "auto" : "smooth", block: "start" });
    check(s.text, s);
  }

  // ---------- cards on the page ----------
  function capCard(c, row) {
    var b = h("button", "zr-card"); b.type = "button";
    add(b, h("span", "zr-num" + (c.display ? "" : " none"), c.display || P.notMeasured), h("h4", null, c.title), h("p", null, c.line), h("span", "zr-on", c.display ? c.on : P.noNumber));
    b.addEventListener("click", function () { openSheet(c, row, b); });
    return b;
  }

  function storyCard(s, inChat) {
    var a = h("article", "zs-card"), dl = h("dl");
    var did = h("dd"); add(did, h("span", "vc-pill zs-v-" + s.verdict, has(P.verdict, s.verdict) ? P.verdict[s.verdict] : s.verdict), document.createTextNode(s.did));
    add(dl, h("dt", null, P.who), h("dd", null, s.who), h("dt", null, P.nearly), h("dd", null, s.nearly),
      h("dt", null, P.did), did, h("dt", null, P.outcome), h("dd", null, s.outcome));
    var run = h("button", "zs-run", P.run); run.type = "button"; run.disabled = busy;
    run.addEventListener("click", function () { runSample(s.sample); });
    add(a, inChat ? h("span", "zs-label", P.storyLabel) : null, h("h3", null, s.title), dl, h("p", "zs-measured", s.measured), run);
    return a;
  }

  var lastFocus = null;
  function openSheet(c, row, from) {
    if (!sheet) return; lastFocus = from;
    var inner = sheet.querySelector("[data-sheet-in]"); inner.textContent = "";
    var close = h("button", "zx-close", "×"); close.type = "button"; close.setAttribute("aria-label", P.close);
    close.addEventListener("click", function () { sheet.close(); });
    var top = add(h("div", "zx-sheet-top"), add(h("div"), h("p", "eyebrow", row.title), h("h3", null, c.title)), close);
    add(inner, top, h("span", "zr-num" + (c.display ? "" : " none"), c.display || P.notMeasured));
    if (c.exact && c.exact !== c.display) add(inner, h("span", "zx-exact", Z.fill(P.exact, { x: c.exact })));
    var dl = add(h("dl"), h("dt", null, P.does), h("dd", null, c.line));
    if (c.metric) add(dl, h("dt", null, P.counted), h("dd", null, c.metric));
    add(dl, h("dt", null, c.display ? P.testedOn : P.whyNone), h("dd", null, c.on));
    if (c.weak) add(dl, h("dt", null, P.watch), h("dd", "watch", c.weak));
    inner.appendChild(dl);
    var acts = h("div", "zx-sheet-actions");
    if (c.sample && D && has(D.samples, c.sample)) {
      var t = h("button", "pill zx-try", P.tryLive); t.type = "button"; t.disabled = busy;
      t.addEventListener("click", function () { sheet.close(); runSample(c.sample); });
      acts.appendChild(t);
    }
    var b = h("a", "pill ghost", P.scoreboard); b.href = "builders/#scoreboard"; acts.appendChild(b);
    inner.appendChild(acts);
    sheet.showModal();
  }
  if (sheet) {
    sheet.addEventListener("click", function (e) { if (e.target === sheet) sheet.close(); });
    sheet.addEventListener("close", function () { if (lastFocus) lastFocus.focus(); });
  }

  function drawPage() {
    if (rowsEl) D.rows.forEach(function (r) {
      var sec = h("section", "zr"); sec.id = "row-" + r.id; sec.setAttribute("aria-labelledby", "row-" + r.id + "-t");
      var t = h("h3", null, r.title); t.id = "row-" + r.id + "-t";
      var ul = h("ul", "zr-track"); ul.setAttribute("aria-label", r.title);
      r.cards.forEach(function (c) { add(ul, add(h("li"), capCard(c, r))); });
      add(sec, add(h("div", "zr-head"), t, h("p", null, r.blurb)), ul);
      rowsEl.appendChild(sec);
    });
    if (storiesEl) D.stories.forEach(function (s) { add(storiesEl, add(h("li"), storyCard(s))); });
    if (limitsEl) { var l = Z.COMPONENTS.Limits(); while (l.firstChild) limitsEl.appendChild(l.firstChild); }
  }

  // ---------- chips (labels from data.json "chat", in the page's language) ----------
  var CHIPS = [
    { id: "rows", run: function () { sayCard(one("Rows")); } },
    { id: "story", run: function () { var s = D.stories[storyAt++ % D.stories.length]; sayCard(one("Story", { id: s.id })); } },
    { id: "limits", run: function () { sayCard(one("Limits")); } },
    { id: "whatsapp", sample: "whatsapp" }, { id: "urgency", sample: "urgency" }, { id: "guarantee", sample: "guarantee" },
    { id: "injection", sample: "injection" }, { id: "clean", sample: "clean" }, { id: "toollog", sample: "toollog" }
  ];
  function drawChips() {
    var C = D.chat[Z.lang];
    CHIPS.forEach(function (c) {
      var b = h("button", "zc-chip" + (c.sample ? " try" : ""), C.chips[c.id]); b.type = "button";
      if (c.sample) b.setAttribute("aria-label", Z.fill(C.tryLabel, { label: C.chips[c.id] }));
      b.addEventListener("click", function () { if (c.sample) runSample(c.sample); else c.run(); });
      chipsEl.appendChild(b);
    });
  }

  // ---------- composer ----------
  function grow() { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight + 2, 140) + "px"; }
  input.addEventListener("input", grow);
  input.addEventListener("keydown", function (e) {
    if (FINE && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { cancelable: true })); }
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault(); var t = input.value; if (!t.trim() || busy) return;
    input.value = ""; grow(); check(t, null);
  });

  // ---------- start ----------
  // The chat's own words follow the page's language (the notice and the first bubble are in the HTML, in both).
  input.placeholder = UI.placeholder; send.setAttribute("aria-label", UI.send); chat.setAttribute("aria-label", UI.chat);
  log.setAttribute("aria-label", UI.log); chipsEl.setAttribute("aria-label", UI.chips);
  var inputLabel = chat.querySelector('label[for="' + input.id + '"]'); if (inputLabel) inputLabel.textContent = UI.input;

  setLive(null, UI.connecting);
  fetch(Z.STATUS, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : { live: false }; }).then(function (s) {
    if (s && s.live === true) setLive(true, UI.online);
    else setLive(false, UI.offline);
  }, function () { setLive(null, UI.unreachable); });

  Z.data().then(function (d) {
    D = d; P = d.page[Z.lang];
    // the labels only screen readers hear, in the page's language
    [[".crumbs", P.crumbs], ["[data-sheet]", P.sheet], ["[data-stories]", P.stories], ["[data-langs]", P.language]].forEach(function (x) { var e = document.querySelector(x[0]); if (e) e.setAttribute("aria-label", x[1]); });
    drawPage(); drawChips();
  }, function () {
    say(h("p", null, UI.noData), "zc-zelo zc-err");
  });
})();
