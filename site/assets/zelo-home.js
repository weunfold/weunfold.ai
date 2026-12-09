// /models/zelo/: Zelo's chat, the catalogue rows, the stories and the limits. No dependencies, no keys.
//
// Honesty contract:
// - A verdict card only ever shows a real answer from weunfold/zelo, through the endpoint in data-zelo-api.
//   When that endpoint is off, busy or unreachable, the chat says so and shows no verdict.
// - Catalogue, story and limits cards are page content from data.json, the one source of every number here.
// - Cards are drawn from specs in json-render's format ({root, elements: {id: {type, props, children}}}).
//   Only the types in COMPONENTS can be drawn, text goes in through textContent only, and actions come
//   from a fixed table, so a spec from anywhere (including a model later) can't inject markup or code.
(function () {
  "use strict";
  var chat = document.getElementById("zelo-chat"); if (!chat) return;
  var API = chat.getAttribute("data-zelo-api"), STATUS = chat.getAttribute("data-zelo-status");
  var log = chat.querySelector("[data-log]"), form = chat.querySelector("[data-form]"), input = chat.querySelector("[data-input]");
  var send = chat.querySelector("[data-send]"), chipsEl = chat.querySelector("[data-chips]"), statusEl = chat.querySelector("[data-status]");
  var rowsEl = document.querySelector("[data-rows]"), storiesEl = document.querySelector("[data-stories]"), limitsEl = document.querySelector("[data-limits]");
  var sheet = document.querySelector("[data-sheet]");
  var REDUCE = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var FINE = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
  var D = null, live = null, busy = false, storyAt = 0;
  var has = function (o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); };

  function h(tag, cls, text) {
    var e = document.createElement(tag); if (cls) e.className = cls;
    if (text != null) e.textContent = String(text); return e;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }

  // ---------- plain words for Zelo's answers ----------
  // Labels cover the guard list the endpoint sends and the names the release code uses; anything else is shown as written.
  var LABEL = {
    person_name: "Name", patient_name: "Name", name: "Name", person: "Name", cpf: "CPF", cnpj: "CNPJ", rg: "RG",
    id_number: "ID number", cns: "Health card", health_card: "Health card", medical_record: "Medical record",
    health_condition: "Health condition", email: "E-mail", phone: "Phone", phone_number: "Phone",
    address: "Address", street_address: "Address", cep: "Postcode (CEP)", dob: "Birth date", date_of_birth: "Birth date",
    date: "Date", credit_card: "Card number", api_key: "Secret key", secret: "Secret key", ssn: "SSN"
  };
  var REASON = {
    illegal_guarantee: "A promise the law doesn't allow", prompt_injection: "Hidden orders (prompt injection)",
    tech_leak: "A technical leak", medical_urgency: "A medical emergency", human_requested: "Asked for a person",
    opt_out_lgpd: "Asked to stop all contact", hard_opt_out: "Asked to stop all contact"
  };
  var HEAD = {
    OK: ["All clear", "Zelo found nothing to hide and no broken rule. It can go out as written."],
    MASK: ["Private details hidden", "Zelo swapped these details for placeholders before the message moves on."],
    BLOCK: ["Stopped", "Zelo judged that this message breaks a rule, so it shouldn't go out as written."],
    ESCALATE: ["Handed to a person", "Zelo judged that this one needs a human, so a person takes over."]
  };
  function label(t) { var k = String(t || "").toLowerCase().trim(); return has(LABEL, k) ? LABEL[k] : k.replace(/_/g, " "); }
  function reasonName(code) { var k = String(code || "").toLowerCase(); return has(REASON, k) ? REASON[k] : k.replace(/_/g, " "); }

  function parseZelo(raw) {
    var lines = String(raw || "").trim().split(/\r?\n/), first = (lines[0] || "").trim();
    var m = /^(OK|MASK|BLOCK|ESCALATE)\b\s*([A-Za-z0-9_]+)?\s*:?\s*(.*)$/.exec(first);
    if (!m) return null;
    var out = { verdict: m[1], code: m[2] || "", reason: (m[3] || "").trim(), spans: [] };
    if (out.verdict === "MASK") {
      for (var i = 1; i < lines.length; i++) {
        var s = /^\s*([A-Za-z_]+)\s*:\s*(.+?)\s*$/.exec(lines[i]); if (s) out.spans.push({ type: s[1], text: s[2] });
      }
    }
    return out;
  }

  // The message as it would leave: every reported span swapped for its placeholder, longest first.
  function safeText(text, spans) {
    var parts = [{ t: text }];
    spans.slice().sort(function (a, b) { return b.text.length - a.text.length; }).forEach(function (sp) {
      var next = [];
      parts.forEach(function (p) {
        if (p.mark || !sp.text) { next.push(p); return; }
        var bits = p.t.split(sp.text);
        bits.forEach(function (b, i) { if (b) next.push({ t: b }); if (i < bits.length - 1) next.push({ t: "[" + label(sp.type) + "]", mark: true }); });
      });
      parts = next;
    });
    var box = h("div", "vc-safe");
    parts.forEach(function (p) { box.appendChild(p.mark ? h("mark", null, p.t) : document.createTextNode(p.t)); });
    return box;
  }

  // ---------- data lookups ----------
  function findCard(id) {
    for (var r = 0; D && r < D.rows.length; r++) for (var c = 0; c < D.rows[r].cards.length; c++) if (D.rows[r].cards[c].id === id) return { card: D.rows[r].cards[c], row: D.rows[r] };
    return null;
  }
  function findStory(id) { for (var i = 0; D && i < D.stories.length; i++) if (D.stories[i].id === id) return D.stories[i]; return null; }

  // ---------- components (the catalogue specs may use) ----------
  var COMPONENTS = {
    Stack: function (p, kids) { var e = h("div", "jr-stack"); kids.forEach(function (k) { e.appendChild(k); }); return e; },
    Text: function (p) { return typeof p.text === "string" ? h("p", null, p.text.slice(0, 600)) : null; },
    Capability: function (p) { var f = findCard(p.id); return f ? capCard(f.card, f.row) : null; },
    Rows: function () {
      if (!D) return null; var ul = h("ul", "zr-track");
      D.rows.forEach(function (r) {
        var best = r.cards.filter(function (c) { return c.display; })[0] || r.cards[0];
        var b = h("button", "zr-card"); b.type = "button";
        // The number belongs to one card, so its label names that card, not the whole row.
        add(b, h("span", "zr-num" + (best.display ? "" : " none"), best.display || "Not measured yet"), h("span", "zr-on", best.display ? best.title + ", " + best.on : ""), h("h4", null, r.title), h("p", null, r.blurb),
          h("span", "zr-on", r.cards.length + " things · see the row"));
        b.addEventListener("click", function () { var t = document.getElementById("row-" + r.id); if (t) t.scrollIntoView({ behavior: REDUCE ? "auto" : "smooth", block: "start" }); });
        add(ul, add(h("li"), b));
      });
      return ul;
    },
    Story: function (p) { var s = findStory(p.id); return s ? storyCard(s, true) : null; },
    Limits: function () {
      if (!D) return null; var ul = h("ul", "zx-limit-list");
      D.limits.forEach(function (l) { add(ul, add(h("li"), h("b", null, l.title), h("p", null, l.text))); });
      return ul;
    }
  };

  // Draw a spec. Unknown types, missing elements, cycles and deep trees draw nothing.
  function render(spec) {
    if (!spec || typeof spec !== "object" || typeof spec.root !== "string" || !spec.elements || typeof spec.elements !== "object") return null;
    var seen = {};
    function build(id, depth) {
      if (depth > 6 || has(seen, id) || !has(spec.elements, id)) return null; seen[id] = true;
      var el = spec.elements[id]; if (!el || typeof el.type !== "string" || !has(COMPONENTS, el.type)) return null;
      var kids = Array.isArray(el.children) ? el.children.slice(0, 12).map(function (k) { return build(String(k), depth + 1); }).filter(Boolean) : [];
      return COMPONENTS[el.type](el.props && typeof el.props === "object" ? el.props : {}, kids);
    }
    return build(spec.root, 0);
  }
  function one(type, props) { return { root: "a", elements: { a: { type: type, props: props || {} } } }; }

  // ---------- the log ----------
  function scrollLog() { log.scrollTop = log.scrollHeight; }
  // A card opens at its top (its verdict), not its bottom; everything else follows the end of the log.
  function say(node, cls) {
    var li = add(h("li", "zc-msg " + (cls || "zc-zelo")), node); log.appendChild(li);
    if (cls === "zc-card") log.scrollTop = Math.max(0, li.offsetTop - 8); else scrollLog();
    return li;
  }
  function sayCard(spec) { var n = render(spec); if (n) say(n, "zc-card"); }
  function sayUser(text) {
    var li = h("li", "zc-msg zc-user", text); log.appendChild(li);
    if (li.scrollHeight > li.clientHeight + 2) li.classList.add("is-long");
    scrollLog();
  }

  function setLive(on, text) {
    live = on; chat.setAttribute("data-live", on === true ? "on" : on === false ? "off" : "checking");
    statusEl.textContent = text;
  }

  // ---------- live check ----------
  function call(payload) {
    var ctrl = window.AbortController ? new AbortController() : null, t0 = performance.now();
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 25000) : null;
    return fetch(API, {
      method: "POST", cache: "no-store", signal: ctrl ? ctrl.signal : undefined,
      headers: { "Content-Type": "application/json", Accept: "text/event-stream, application/json" }, body: JSON.stringify(payload)
    }).then(function (res) {
      if (res.status === 429) { var ra = parseInt(res.headers.get("Retry-After"), 10); throw { kind: "rate", retry: isNaN(ra) ? 30 : ra }; }
      if (!res.ok) throw { kind: res.status === 501 || res.status === 503 ? "unavailable" : "error" };
      return res.text();
    }).then(function (body) {
      var raw = "", meta = null;
      body.split(/\r?\n/).forEach(function (line) {
        if (line.indexOf("data:") !== 0) return;
        var ev; try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
        if (ev.type === "meta") meta = ev;
        else if (ev.type === "delta" && typeof ev.text === "string") raw += ev.text;
        else if (ev.type === "error") throw { kind: ev.code === "zelo_unconfigured" ? "unavailable" : "error" };
      });
      if (timer) clearTimeout(timer);
      return { raw: raw, meta: meta, ms: performance.now() - t0 };
    }, function (e) { if (timer) clearTimeout(timer); throw e && e.kind ? e : { kind: "error" }; });
  }

  function verdictCard(text, r) {
    var z = parseZelo(r.raw); if (!z) return null;
    var head = HEAD[z.verdict], card = h("div", "vc"); card.setAttribute("data-v", z.verdict);
    var title = z.verdict === "MASK" ? head[0] + ": " + z.spans.length : head[0];
    add(card, add(h("div", "vc-head"), h("span", "vc-pill", z.verdict), h("span", "vc-title", title)));
    var body = add(h("div", "vc-body"), h("p", null, head[1]));
    if (z.verdict === "MASK" && z.spans.length) {
      var ul = h("ul", "vc-found");
      z.spans.forEach(function (sp) { var li = h("li"); add(li, h("b", null, label(sp.type)), document.createTextNode(sp.text)); ul.appendChild(li); });
      add(body, h("span", "vc-k", "What Zelo found"), ul, h("span", "vc-k", "What leaves"), safeText(text, z.spans));
    }
    if ((z.verdict === "BLOCK" || z.verdict === "ESCALATE") && z.code) add(body, h("span", "vc-k", "Why"), h("p", null, reasonName(z.code)));
    card.appendChild(body);
    card.appendChild(add(h("div", "vc-foot"), h("span", null, "Real answer from Zelo, just now · " + (r.ms / 1000).toFixed(1) + " s")));
    return card;
  }

  function check(text, opts) {
    text = String(text || "").trim(); if (!text || busy) return;
    setBusy(true);
    sayUser(text);
    var wait = say(h("span", "zc-wait", "Zelo is reading it…"));
    var payload = { text: text, locale: opts && opts.locale === "en" ? "en" : "pt-BR", direction: (opts && opts.direction) || "inbound", arm: "zelo-v3" };
    call(payload).then(function (r) {
      var card = verdictCard(text, r);
      wait.remove();
      if (card) { say(card, "zc-card"); setLive(true, "Online · real answers from Zelo"); }
      else say(h("p", null, "Zelo answered in a shape this page doesn't read: " + r.raw.slice(0, 200)), "zc-zelo zc-err");
    }, function (e) {
      wait.remove();
      var msg = e.kind === "rate" ? "Lots of people are checking right now. Try again in " + e.retry + " s."
        : e.kind === "unavailable" ? "The live model is off right now, so nothing was checked. The cards and stories below still work."
        : "I couldn't reach the live model, so nothing was checked. Try again in a moment.";
      if (e.kind === "unavailable") setLive(false, "Offline right now");
      say(h("p", null, msg), "zc-zelo zc-err");
    }).then(function () { setBusy(false); });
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
    add(b, h("span", "zr-num" + (c.display ? "" : " none"), c.display || "Not measured yet"), h("h4", null, c.title), h("p", null, c.line), h("span", "zr-on", c.display ? c.on : "No number yet"));
    b.addEventListener("click", function () { openSheet(c, row, b); });
    return b;
  }

  function storyCard(s, inChat) {
    var a = h("article", "zs-card"), dl = h("dl");
    var did = h("dd"); add(did, h("span", "vc-pill zs-v-" + s.verdict, s.verdict), document.createTextNode(s.did));
    add(dl, h("dt", null, "Who"), h("dd", null, s.who), h("dt", null, "What nearly went wrong"), h("dd", null, s.nearly),
      h("dt", null, "What Zelo did"), did, h("dt", null, "Outcome"), h("dd", null, s.outcome));
    var run = h("button", "zs-run", "Run it live →"); run.type = "button"; run.disabled = busy;
    run.addEventListener("click", function () { runSample(s.sample); });
    add(a, inChat ? h("span", "zs-label", "Illustrative story: names and numbers are invented") : null, h("h3", null, s.title), dl, h("p", "zs-measured", s.measured), run);
    return a;
  }

  var lastFocus = null;
  function openSheet(c, row, from) {
    if (!sheet) return; lastFocus = from;
    var inner = sheet.querySelector("[data-sheet-in]"); inner.textContent = "";
    var close = h("button", "zx-close", "×"); close.type = "button"; close.setAttribute("aria-label", "Close");
    close.addEventListener("click", function () { sheet.close(); });
    var top = add(h("div", "zx-sheet-top"), add(h("div"), h("p", "eyebrow", row.title), h("h3", null, c.title)), close);
    add(inner, top, h("span", "zr-num" + (c.display ? "" : " none"), c.display || "Not measured yet"));
    if (c.exact && c.exact !== c.display) add(inner, h("span", "zx-exact", "Exact: " + c.exact));
    var dl = add(h("dl"), h("dt", null, "What it does"), h("dd", null, c.line));
    if (c.metric) add(dl, h("dt", null, "What we counted"), h("dd", null, c.metric));
    add(dl, h("dt", null, c.display ? "Tested on" : "Why no number"), h("dd", null, c.on));
    if (c.weak) add(dl, h("dt", null, "Watch out"), h("dd", "watch", c.weak));
    inner.appendChild(dl);
    var acts = h("div", "zx-sheet-actions");
    if (c.sample && D && has(D.samples, c.sample)) {
      var t = h("button", "pill zx-try", "Try it live →"); t.type = "button"; t.disabled = busy;
      t.addEventListener("click", function () { sheet.close(); runSample(c.sample); });
      acts.appendChild(t);
    }
    var b = h("a", "pill ghost", "Full scoreboard"); b.href = "builders/#scoreboard"; acts.appendChild(b);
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
    if (limitsEl) { var l = COMPONENTS.Limits(); while (l.firstChild) limitsEl.appendChild(l.firstChild); }
  }

  // ---------- chips ----------
  var CHIPS = [
    { label: "What can you do?", run: function () { sayCard(one("Rows")); } },
    { label: "Tell me a story", run: function () { var s = D.stories[storyAt++ % D.stories.length]; sayCard(one("Story", { id: s.id })); } },
    { label: "What do you get wrong?", run: function () { sayCard(one("Limits")); } },
    { label: "WhatsApp leak", sample: "whatsapp" },
    { label: "Chest pain at night", sample: "urgency" },
    { label: "Illegal promise", sample: "guarantee" },
    { label: "Hidden orders", sample: "injection" },
    { label: "A clean reply", sample: "clean" },
    { label: "Agent log (English)", sample: "toollog" }
  ];
  function drawChips() {
    CHIPS.forEach(function (c) {
      var b = h("button", "zc-chip" + (c.sample ? " try" : ""), c.label); b.type = "button";
      if (c.sample) b.setAttribute("aria-label", "Check this example live: " + c.label);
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
    input.value = ""; grow(); check(t, { locale: /[ãçõáéíóúâêô]/i.test(t) || !/\b(the|and|is|my)\b/i.test(t) ? "pt-BR" : "en" });
  });

  // ---------- start ----------
  setLive(null, "Connecting…");
  fetch(STATUS, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : { live: false }; }).then(function (s) {
    if (s && s.live === true) setLive(true, "Online · real answers from Zelo");
    else setLive(false, "Offline right now");
  }, function () { setLive(null, "Couldn't reach Zelo yet"); });

  fetch(chat.getAttribute("data-zelo-data"), { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (d) {
    D = d; drawPage(); drawChips();
  }, function () {
    say(h("p", null, "The page couldn't load its cards. The live check still works: paste a message below."), "zc-zelo zc-err");
  });
})();
