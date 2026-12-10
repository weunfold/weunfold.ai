// /models/zelo/: the "how it works with an AI agent" tour. Four stops, one live Zelo check, no dependencies, no keys.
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
  var root = document.querySelector("[data-tour]"), chat = document.getElementById("zelo-chat");
  if (!root || !chat) return;
  var API = chat.getAttribute("data-zelo-api"), DATA = chat.getAttribute("data-zelo-data");
  var REDUCE = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var has = function (o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); };
  var lang = /^pt/i.test((navigator.languages && navigator.languages[0]) || navigator.language || "") ? "pt" : "en";
  var T = null, C = null, sample = null;
  // stop: the stop on screen; check: stop 2's state; flow: what stops 3–4 show
  var S = { stop: 1, busy: false, run: 0, check: null, flow: null, cache: {}, view: "on" };

  function h(tag, cls, text) {
    var e = document.createElement(tag); if (cls) e.className = cls;
    if (text != null) e.textContent = String(text); return e;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function fill(s, vars) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return has(vars, k) ? vars[k] : m; }); }

  var LABEL = {
    en: {
      person_name: "Name", patient_name: "Name", name: "Name", person: "Name", cpf: "CPF", cnpj: "CNPJ", rg: "RG",
      id_number: "ID number", cns: "Health card", health_card: "Health card", medical_record: "Medical record",
      health_condition: "Health condition", email: "E-mail", phone: "Phone", phone_number: "Phone",
      address: "Address", street_address: "Address", cep: "Postcode (CEP)", dob: "Birth date", date_of_birth: "Birth date",
      date: "Date", credit_card: "Card number", api_key: "Secret key", secret: "Secret key", ssn: "SSN"
    },
    pt: {
      person_name: "Nome", patient_name: "Nome", name: "Nome", person: "Nome", cpf: "CPF", cnpj: "CNPJ", rg: "RG",
      id_number: "Documento", cns: "Cartão do SUS", health_card: "Cartão de saúde", medical_record: "Prontuário",
      health_condition: "Condição de saúde", email: "E-mail", phone: "Telefone", phone_number: "Telefone",
      address: "Endereço", street_address: "Endereço", cep: "CEP", dob: "Data de nascimento", date_of_birth: "Data de nascimento",
      date: "Data", credit_card: "Número do cartão", api_key: "Chave secreta", secret: "Chave secreta", ssn: "SSN"
    }
  };
  var REASON = {
    en: {
      illegal_guarantee: "a promise the law doesn't allow", prompt_injection: "hidden orders for the AI (prompt injection)",
      tech_leak: "a technical leak", medical_urgency: "a medical emergency", human_requested: "a request for a human",
      opt_out_lgpd: "a request to stop all contact", hard_opt_out: "a request to stop all contact"
    },
    pt: {
      illegal_guarantee: "uma promessa que a lei não permite", prompt_injection: "ordens escondidas para a IA (prompt injection)",
      tech_leak: "um vazamento técnico", medical_urgency: "uma emergência médica", human_requested: "um pedido de atendimento humano",
      opt_out_lgpd: "um pedido para parar todo contato", hard_opt_out: "um pedido para parar todo contato"
    }
  };
  var NAMES = { person_name: 1, patient_name: 1, name: 1, person: 1 };
  function key(t) { return String(t || "").toLowerCase().trim(); }
  function label(t) { var k = key(t); return has(LABEL[lang], k) ? LABEL[lang][k] : k.replace(/_/g, " "); }
  function joinList(items) {
    return items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + C.s4.and + items[items.length - 1];
  }
  function kinds(list) {
    var seen = {}, out = [];
    list.forEach(function (x) { var l = label(x.type); if (!has(seen, l)) { seen[l] = 1; out.push(l); } });
    return joinList(out);
  }

  // ---------- Zelo's answer ----------
  function parseZelo(raw) {
    var lines = String(raw || "").trim().split(/\r?\n/), first = (lines[0] || "").trim();
    var m = /^(OK|MASK|BLOCK|ESCALATE)\b\s*([A-Za-z0-9_]+)?\s*:?\s*(.*)$/.exec(first);
    if (!m) return null;
    var out = { verdict: m[1], code: m[2] || "", spans: [] };
    if (out.verdict === "MASK") {
      for (var i = 1; i < lines.length; i++) {
        var s = /^\s*([A-Za-z_]+)\s*:\s*(.+?)\s*$/.exec(lines[i]); if (s) out.spans.push({ type: s[1], text: s[2] });
      }
    }
    return out;
  }

  // Tags in the readable style of Alex's tag.rs: the category in capitals plus a per-category counter ([CPF_1]),
  // and the same value always gets the same tag. A reported span counts only if its exact text is in the message;
  // overlapping matches merge into one, tagged with the span that starts first (the longest on a tie).
  function tagWord(type) { var t = String(type || "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, ""); return t || "DATA"; }
  function norm(t) { return String(t).toLowerCase().replace(/\s+/g, " ").trim(); }
  function analyse(text, z) {
    var seen = {}, found = [], missed = [], rs = [], merged = [], parts = [], vault = [], tags = {}, count = {}, at = 0;
    z.spans.forEach(function (sp) {
      var k = key(sp.type) + "\u0000" + sp.text; if (!sp.text || has(seen, k)) return; seen[k] = 1;
      (text.indexOf(sp.text) >= 0 ? found : missed).push(sp);
    });
    found.forEach(function (sp) { for (var i = text.indexOf(sp.text); i >= 0; i = text.indexOf(sp.text, i + 1)) rs.push({ s: i, e: i + sp.text.length, sp: sp }); });
    rs.sort(function (a, b) { return a.s - b.s || b.e - a.e; });
    rs.forEach(function (r) { var m = merged[merged.length - 1]; if (m && r.s < m.e) { if (r.e > m.e) m.e = r.e; } else merged.push({ s: r.s, e: r.e, sp: r.sp }); });
    merged.forEach(function (m) {
      if (m.s > at) parts.push({ t: text.slice(at, m.s) });
      var value = text.slice(m.s, m.e), cat = tagWord(m.sp.type), k = cat + "\u0000" + norm(value);
      if (!has(tags, k)) {
        count[cat] = (count[cat] || 0) + 1; tags[k] = "[" + cat + "_" + count[cat] + "]";
        vault.push({ tag: tags[k], value: value, type: m.sp.type });
      }
      parts.push({ t: value, tag: tags[k], type: m.sp.type }); at = m.e;
    });
    if (at < text.length) parts.push({ t: text.slice(at) });
    return { verdict: z.verdict, code: z.code, text: text, parts: parts, vault: vault, missed: missed };
  }

  // ---------- the live check (same wire contract as the chat) ----------
  function call(payload) {
    var ctrl = window.AbortController ? new AbortController() : null, t0 = performance.now();
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 25000) : null;
    return fetch(API, {
      method: "POST", cache: "no-store", signal: ctrl ? ctrl.signal : undefined,
      headers: { "Content-Type": "application/json", Accept: "text/event-stream, application/json" }, body: JSON.stringify(payload)
    }).then(function (res) {
      if (res.status === 429) throw { kind: "rate" };
      if (!res.ok) throw { kind: res.status === 501 || res.status === 503 ? "off" : "error" };
      return res.text();
    }).then(function (body) {
      var raw = "";
      body.split(/\r?\n/).forEach(function (line) {
        if (line.indexOf("data:") !== 0) return;
        var ev; try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
        if (ev.type === "delta" && typeof ev.text === "string") raw += ev.text;
        else if (ev.type === "error") throw { kind: ev.code === "zelo_unconfigured" ? "off" : "error" };
      });
      if (timer) clearTimeout(timer);
      return { raw: raw, ms: performance.now() - t0 };
    }, function (e) { if (timer) clearTimeout(timer); throw e && e.kind ? e : { kind: "error" }; });
  }

  function recordedSample() { return analyse(sample.text, parseZelo(T.recorded)); }

  function check(text) {
    text = String(text || "").trim(); if (!text || S.busy) return;
    var isSample = text === sample.text.trim(), run = ++S.run;
    S.check = { state: "wait", text: text, isSample: isSample };
    S.flow = null; S.view = "on";
    go(2);
    if (has(S.cache, text)) { done(S.cache[text]); return; }
    S.busy = true; draw();
    var payload = { text: text, locale: isSample ? sample.locale : (/[ãçõáéíóúâêô]/i.test(text) || !/\b(the|and|is|my)\b/i.test(text) ? "pt-BR" : "en"), direction: isSample ? sample.direction : "inbound", arm: "zelo-v3" };
    call(payload).then(function (r) {
      var z = parseZelo(r.raw);
      return z ? { live: true, ms: r.ms, a: analyse(text, z) } : { live: false, why: "odd" };
    }, function (e) { return { live: false, why: e.kind }; }).then(function (res) {
      S.busy = false;
      if (res.live) S.cache[text] = res;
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
    if (c.state === "live") add(body, badge("zt-live", fill(C.s2.live, { s: (c.ms / 1000).toFixed(1).replace(".", lang === "pt" ? "," : ".") })));
    else if (c.state === "example") add(body, badge("zt-example", fill(C.s2.example, { why: C.s2.why[c.why] || C.s2.why.error })));
    else { add(body, badge("zt-nothing", fill(C.s2.nothing, { why: C.s2.why[c.why] || C.s2.why.error }))); return; }
    var a = c.a, line;
    add(body, msgBox(a, "mark"));
    if (a.verdict === "MASK") line = a.vault.length ? fill(a.vault.length === 1 ? C.s2.mask1 : C.s2.mask, { n: a.vault.length, kinds: kinds(a.vault) }) : C.s2.maskNone;
    else line = C.s2[a.verdict.toLowerCase()];
    var v = add(h("div", "zt-verdict"), h("p", null, line)); v.setAttribute("data-v", a.verdict);
    var r = has(REASON[lang], key(a.code)) ? REASON[lang][key(a.code)] : "";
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
    T = d && d.tour; if (!T || !has(T, lang) || !d.samples || !has(d.samples, T.sample)) return;
    C = T[lang]; sample = d.samples[T.sample];
    root.setAttribute("lang", lang === "pt" ? "pt-BR" : "en");
    root.querySelector("[data-tour-eyebrow]").textContent = C.eyebrow;
    root.querySelector("[data-tour-title]").textContent = C.title;
    root.querySelector("[data-tour-intro]").textContent = C.intro;
    els.app = root.querySelector("[data-tour-app]"); els.app.hidden = false;
    var fb = root.querySelector("[data-tour-fallback]"); if (fb) fb.hidden = true;
    draw();
  }

  window.addEventListener("resize", function () { if (els.grow) els.grow(); });
  fetch(DATA, { cache: "no-cache" }).then(function (r) { return r.json(); }).then(start, function () {});
})();
