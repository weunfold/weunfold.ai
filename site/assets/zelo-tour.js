// /models/zelo/: the "how it works with an AI agent" tour. Four stops, one live Zelo check. Needs zelo-core.js
// (the page language, the labels, the parser, the splitter and the call are shared with the chat and the demos).
//
// Honesty contract:
// - "Live" is shown in one place only (stop 2), and only after a real answer from the endpoint in #zelo-chat's
//   data-zelo-api has been read. Every other state says what it is: a recorded example, or nothing checked.
// - Stops 3 and 4 always carry the "Example of how Alex's cofre works" label. The cofre is Alex's data guard
//   (RFC 0003); this page keeps no cofre, and the agent reply is written, never generated.
// - Only details Zelo reported that appear word for word in the message get a tag and a cofre row.
// - Copy comes from data.json (the page's single source) and goes in through textContent only.
(function () {
  "use strict";
  var Z = window.Zelo, root = document.querySelector("[data-tour]");
  if (!Z || !root) return;
  var REDUCE = Z.REDUCE, has = Z.has, h = Z.h, add = Z.add, fill = Z.fill, key = Z.key, lang = Z.lang;
  var T = null, C = null, sample = null;
  // stop: the stop on screen; check: stop 2's state; flow: what stops 3–4 show
  var S = { stop: 1, busy: false, run: 0, check: null, flow: null, view: "on" };

  var NAMES = { person_name: 1, patient_name: 1, name: 1, person: 1 };
  function label(t) { return Z.label(t, lang); }
  function joinList(items) {
    return items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + C.s4.and + items[items.length - 1];
  }
  function kinds(list) {
    var seen = {}, out = [];
    list.forEach(function (x) { var l = label(x.type); if (!has(seen, l)) { seen[l] = 1; out.push(l); } });
    return joinList(out);
  }

  function recordedSample() { return Z.analyse(sample.text, Z.parseZelo(sample.recorded)); }

  function check(text) {
    text = String(text || "").trim(); if (!text || S.busy) return;
    var isSample = text === sample.text.trim(), run = ++S.run;
    S.check = { state: "wait", text: text, isSample: isSample };
    S.flow = null; S.view = "on";
    go(2);
    S.busy = true; draw();
    Z.check(text, isSample ? sample : null).then(function (res) {
      S.busy = false;
      if (run === S.run) done(res); else draw();
    });
  }
  function done(res) {
    var c = S.check;
    if (res.live) { c.state = "live"; c.ms = res.ms; c.a = res.a; S.flow = { a: res.a, sample: false }; }
    else if (c.isSample) { c.state = "example"; c.why = res.why; c.a = recordedSample(); S.flow = { a: c.a, sample: false }; }
    else { c.state = "nothing"; c.why = res.why; c.a = null; S.flow = { a: recordedSample(), sample: true }; }
    draw();
  }

  // ---------- drawing ----------
  var els = {};
  function msgBox(a, mode) {
    // mode "mark": details marked in place; "tags": swapped for tags; "raw": real details marked as exposed
    var box = h("p", "zt-msg");
    a.parts.forEach(function (p) {
      if (!p.tag) { box.appendChild(document.createTextNode(p.t)); return; }
      if (mode === "tags") { box.appendChild(h("mark", "zt-tag" + (p.tag.length <= 20 ? " zt-nb" : ""), p.tag)); return; }
      var m = h("mark", mode === "raw" ? "zt-raw" : "zt-found");
      // a real space between the label and the value, so the pair can break there (and copies as "E-mail ana@…")
      if (mode === "mark") { var l = label(p.type); m.appendChild(h("small", l.length <= 16 ? "zt-nb" : null, l)); m.appendChild(document.createTextNode(" ")); }
      m.appendChild(p.t.length <= 19 ? h("span", "zt-nb", p.t) : document.createTextNode(p.t)); box.appendChild(m);
    });
    return box;
  }
  function badge(cls, text) { var b = h("p", "zt-badge " + cls, text); return b; }

  function drawStop1(body) {
    add(body, h("p", "zt-lead", C.s1.lead));
    var id = "ztMsg", lab = h("label", "zt-k", C.s1.from); lab.setAttribute("for", id);
    var ta = h("textarea", "zt-input"); ta.id = id; ta.rows = 5; ta.maxLength = 1200; ta.value = els.draft != null ? els.draft : sample.text;
    ta.setAttribute("aria-describedby", "ztNotice"); ta.setAttribute("aria-label", C.s1.input);
    function grow() { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + 2 + "px"; }
    ta.addEventListener("input", function () { els.draft = ta.value; reset.hidden = ta.value.trim() === sample.text.trim(); grow(); });
    var notice = h("p", "zt-notice", C.s1.notice); notice.id = "ztNotice";
    var row = h("div", "zt-row");
    var goB = h("button", "pill zt-go", C.s1.go); goB.type = "button"; goB.disabled = S.busy;
    goB.addEventListener("click", function () { if (!ta.value.trim()) { ta.value = sample.text; els.draft = null; } check(ta.value); });
    var reset = h("button", "pill ghost zt-reset", C.s1.reset); reset.type = "button";
    reset.hidden = ta.value.trim() === sample.text.trim();
    reset.addEventListener("click", function () { ta.value = sample.text; els.draft = null; reset.hidden = true; grow(); ta.focus(); });
    add(body, lab, ta, notice, add(row, goB, reset));
    els.grow = grow; requestAnimationFrame(grow);
  }

  function drawStop2(body) {
    add(body, h("p", "zt-lead", C.s2.lead));
    var c = S.check; if (!c) return;
    if (c.state === "wait") { add(body, h("p", "zt-wait", C.s2.wait)); return; }
    if (c.state === "live") add(body, badge("zt-live", fill(C.s2.live, { s: (c.ms / 1000).toFixed(1).replace(".", lang === "en" ? "." : ",") })));
    else if (c.state === "example") add(body, badge("zt-example", fill(C.s2.example, { why: C.s2.why[c.why] || C.s2.why.error })));
    else { add(body, badge("zt-nothing", fill(C.s2.nothing, { why: C.s2.why[c.why] || C.s2.why.error }))); return; }
    var a = c.a, line;
    add(body, msgBox(a, "mark"));
    if (a.verdict === "MASK") line = a.vault.length ? fill(a.vault.length === 1 ? C.s2.mask1 : C.s2.mask, { n: a.vault.length, kinds: kinds(a.vault) }) : C.s2.maskNone;
    else line = C.s2[a.verdict.toLowerCase()];
    var v = add(h("div", "zt-verdict"), h("p", null, line)); v.setAttribute("data-v", a.verdict);
    var r = Z.reasonText(a.code, lang);
    if ((a.verdict === "BLOCK" || a.verdict === "ESCALATE") && r) add(v, h("p", null, fill(C.s2.why_label, { r: r })));
    if (a.verdict === "MASK" && a.vault.length && a.missed.length) add(v, h("p", "zt-fine", fill(C.s2.missed, { kinds: kinds(a.missed) })));
    var weak = add(h("p", "zt-fine"), document.createTextNode(C.s2.weak + " "));
    var link = h("a", null, C.s2.weakLink); link.href = T.limits; weak.appendChild(link);
    add(body, v, weak);
  }

  function drawStop3(body) {
    add(body, badge("zt-example", C.s3.label));
    var f = S.flow; if (!f) return;
    var a = f.a;
    if (f.sample) add(body, h("p", "zt-k", C.s3.sampleNote));
    if (a.verdict === "MASK" && a.vault.length) {
      add(body, h("p", "zt-lead", C.s3.lead));
      var sw = h("div", "zt-switch"); sw.setAttribute("role", "group"); sw.setAttribute("aria-label", C.s3.switch);
      ["off", "on"].forEach(function (v) {
        var b = h("button", null, C.s3[v]); b.type = "button"; b.setAttribute("data-view", v);
        b.setAttribute("aria-pressed", S.view === v ? "true" : "false");
        b.addEventListener("click", function () { S.view = v; draw(); var n = root.querySelector('.zt-switch [data-view="' + v + '"]'); if (n) n.focus(); });
        sw.appendChild(b);
      });
      var off = S.view === "off";
      add(body, sw, h("p", "zt-k", off ? C.s3.toOff : C.s3.toOn), msgBox(a, off ? "raw" : "tags"));
      return;
    }
    if (a.verdict === "OK") add(body, msgBox(a, "tags"), h("p", "zt-lead", C.s3.ok));
    else if (a.verdict === "MASK") add(body, msgBox(a, "tags"), h("p", "zt-lead", C.s3.maskNone));
    else add(body, h("p", "zt-lead", C.s3[a.verdict.toLowerCase()]), h("p", null, C.s3.stopHere));
    if (!f.sample && (a.verdict === "BLOCK" || a.verdict === "ESCALATE")) {
      var b = h("button", "pill ghost zt-sample", C.s3.sample); b.type = "button";
      b.addEventListener("click", function () { S.flow = { a: recordedSample(), sample: true }; S.view = "on"; draw(); focusStop(); });
      add(body, add(h("div", "zt-row"), b));
    }
  }

  function drawStop4(body) {
    add(body, badge("zt-example", C.s4.label));
    var f = S.flow; if (!f || !hasCofre()) return;
    var a = f.a;
    if (f.sample) add(body, h("p", "zt-k", C.s3.sampleNote));
    var lead = h("p", "zt-lead", C.s4.lead);
    var rfc = h("a", "zt-rfc", C.s4.rfc + " ↗"); rfc.href = T.rfc; rfc.target = "_blank"; rfc.rel = "noopener";
    var vault = h("div", "zt-vault"), dl = h("dl");
    add(vault, h("p", "zt-k", C.s4.vault));
    a.vault.forEach(function (v) { add(dl, add(h("div"), h("dt", null, v.tag), h("dd", null, v.value))); });
    vault.appendChild(dl);
    var name = null, rest = [];
    a.vault.forEach(function (v) { if (!name && has(NAMES, key(v.type))) name = v.tag; else rest.push(v.tag); });
    var reply = (name ? fill(C.s4.replyName, { name: name }) : C.s4.replyHi) + (rest.length ? " " + fill(C.s4.replyGot, { tags: joinList(rest) }) : "") + " " + C.s4.replyEnd;
    var agent = add(h("div", "zt-agent"), h("p", "zt-k", C.s4.reply), h("p", "zt-msg zt-reply", reply));
    add(body, lead, vault, agent, add(h("p", "zt-fine"), rfc), h("p", "zt-fine", C.s4.site));
  }

  function hasCofre() { return !!(S.flow && S.flow.a.verdict === "MASK" && S.flow.a.vault.length); }
  function can(n) {
    if (n === 1) return true;
    if (n === 2) return !!S.check;
    if (n === 3) return !!S.flow;
    return hasCofre();
  }
  function go(n) { if (can(n)) { S.stop = n; draw(); focusStop(); } }
  function focusStop() {
    var t = els.nav; if (!t) return;
    var r = t.getBoundingClientRect(), bar = document.querySelector(".topbar"), top = bar ? bar.getBoundingClientRect().bottom : 0;
    if (r.top < top || r.top > window.innerHeight * 0.6) t.scrollIntoView({ behavior: REDUCE ? "auto" : "smooth", block: "start" });
    if (els.title) els.title.focus({ preventScroll: true });
  }

  function draw() {
    // a check that ends while the visitor edits stop 1 redraws it: keep their focus and cursor
    var ae = document.activeElement, keep = ae && ae.id === "ztMsg" ? [ae.selectionStart, ae.selectionEnd] : null;
    var app = els.app; app.textContent = "";
    var nav = h("ol", "zt-nav"); nav.setAttribute("aria-label", C.nav);
    C.stops.forEach(function (title, i) {
      var n = i + 1, b = h("button", null, String(n)); b.type = "button";
      b.setAttribute("aria-label", fill(C.stepOf, { n: n }) + ": " + title);
      if (n === S.stop) b.setAttribute("aria-current", "step");
      b.disabled = !can(n) || (S.busy && n > 2);
      b.addEventListener("click", function () { go(n); });
      add(nav, add(h("li"), b));
    });
    var card = h("article", "zt-stop"); card.setAttribute("data-stop", String(S.stop));
    var title = h("h3", null, C.stops[S.stop - 1]); title.tabIndex = -1;
    add(card, h("p", "eyebrow zt-step", fill(C.stepOf, { n: S.stop })), title);
    var body = h("div", "zt-body"); card.appendChild(body);
    [drawStop1, drawStop2, drawStop3, drawStop4][S.stop - 1](body);
    var foot = h("div", "zt-foot");
    if (S.stop > 1) { var back = h("button", "pill ghost zt-back", C.back); back.type = "button"; back.addEventListener("click", function () { go(S.stop - 1); }); foot.appendChild(back); }
    if (S.stop > 1 && S.stop < 4 && can(S.stop + 1) && !S.busy) { var next = h("button", "pill zt-next", C.next); next.type = "button"; next.addEventListener("click", function () { go(S.stop + 1); }); foot.appendChild(next); }
    if (foot.children.length) card.appendChild(foot);
    add(app, nav, card);
    els.card = card; els.title = title; els.nav = nav; if (S.stop !== 1) els.grow = null;
    var ta = keep && document.getElementById("ztMsg");
    if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(keep[0], keep[1]); }
  }

  function start(d) {
    T = d && d.tour; if (!T || !has(T, lang) || !d.samples || !has(d.samples, T.sample) || !d.samples[T.sample].recorded) return;
    C = T[lang]; sample = d.samples[T.sample];
    root.setAttribute("lang", lang === "pt" ? "pt-BR" : lang);
    root.querySelector("[data-tour-eyebrow]").textContent = C.eyebrow;
    root.querySelector("[data-tour-title]").textContent = C.title;
    root.querySelector("[data-tour-intro]").textContent = C.intro;
    els.app = root.querySelector("[data-tour-app]"); els.app.hidden = false;
    var fb = root.querySelector("[data-tour-fallback]"); if (fb) fb.hidden = true;
    draw();
  }

  window.addEventListener("resize", function () { if (els.grow) els.grow(); });
  Z.data().then(start, function () {});
})();
