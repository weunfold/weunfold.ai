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
  // Zelo answers in the visitor's language, in the first person, one idea at a time.
  // Labels cover the guard list the endpoint sends and the names the release code uses; anything else is shown as written.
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
  // Each reason reads after "it looks like" / "parece". Only codes Zelo is trained to send; any other code gets a neutral line.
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
  var SAY = {
    en: {
      ok: "I found nothing to hide and no broken rule, so it can go out as written.",
      mask: function (n, kinds) { return "I found " + n + " private detail" + (n === 1 ? " and swapped it for a placeholder" : "s and swapped them for placeholders") + " before the message moves on: " + kinds + "."; },
      maskNone: "I flagged private details here, but I couldn't point to them word for word in your message, so this page swapped nothing.",
      block: function (r) { return r ? "I'd stop this one: it looks like " + r + ", so it shouldn't go out as written." : "I'd stop this one: I think it breaks a rule, so it shouldn't go out as written."; },
      escalate: function (r) { return r ? "This one needs a person: it looks like " + r + ", so I'd hand it to someone on your team." : "This one needs a person, so I'd hand it to someone on your team."; },
      leaves: "How it goes out", details: "Details", call: "My call", found: "What I found",
      missed: "Also reported, but not found word for word",
      live: function (s) { return "Live answer · " + s + " s"; },
      wait: "Reading your message…",
      odd: "My answer came back in a shape this page can't read, so I won't guess what it means.", raw: "What came back",
      rate: function (s) { return "I'm getting a lot of messages right now, so I didn't check this one. " + (s === null ? "Try again in a moment." : s === 0 ? "Try again now." : "Try again in " + s + " s."); },
      off: "My live model is off right now, so I didn't check this. The cards and stories below still work.",
      error: "I couldn't reach my live model, so I didn't check this. Try again in a moment.",
      and: " and "
    },
    pt: {
      ok: "Não achei nada para esconder nem regra quebrada, então pode seguir como está.",
      mask: function (n, kinds) { return "Achei " + n + (n === 1 ? " dado privado e troquei por uma etiqueta" : " dados privados e troquei cada um por uma etiqueta") + " antes de a mensagem seguir: " + kinds + "."; },
      maskNone: "Marquei dados privados aqui, mas não consegui apontar as palavras exatas na sua mensagem, então esta página não trocou nada.",
      block: function (r) { return r ? "Eu seguraria esta: parece " + r + ", então ela não deveria sair como está." : "Eu seguraria esta: acho que ela quebra uma regra, então não deveria sair como está."; },
      escalate: function (r) { return r ? "Esta precisa de uma pessoa: parece " + r + ", então eu passaria para alguém da sua equipe." : "Esta precisa de uma pessoa, então eu passaria para alguém da sua equipe."; },
      leaves: "Assim ela segue", details: "Detalhes", call: "Minha decisão", found: "O que eu achei",
      missed: "Também apontei, mas não achei as palavras exatas",
      live: function (s) { return "Resposta ao vivo · " + s.replace(".", ",") + " s"; },
      wait: "Lendo sua mensagem…",
      odd: "Minha resposta voltou num formato que esta página não lê, então não vou adivinhar o que ela quer dizer.", raw: "O que voltou",
      rate: function (s) { return "Estou recebendo muitas mensagens agora e não chequei esta. " + (s === null ? "Tente de novo daqui a pouco." : s === 0 ? "Tente de novo agora." : "Tente de novo em " + s + " s."); },
      off: "Meu modelo ao vivo está desligado agora, então não chequei nada. Os cartões e histórias abaixo continuam funcionando.",
      error: "Não consegui falar com meu modelo ao vivo, então não chequei nada. Tente de novo daqui a pouco.",
      and: " e "
    }
  };
  // The visitor's language: the words of a typed message first, then the browser. Brazilian Portuguese or English.
  function browserLang() { var l = (navigator.languages && navigator.languages[0]) || navigator.language || ""; return /^pt/i.test(l) ? "pt" : "en"; }
  // Cue words only; a word that is valid in both languages (do, me, for, sim, a, no…) is in neither list, and a tie follows the browser.
  var PT_WORDS = "oi olá ola sou meu minha meus minhas você voce vocês não nao quero queria gostaria obrigado obrigada por bom boa dia tarde noite para pra com uma está esta estou aqui pedido cancelar preciso seu sua pode posso falar comigo ajuda tudo bem quando onde como porque também então tenho mas agora hoje amanhã da dos das na".split(" ");
  var EN_WORDS = "hi hello hey i i'm im my the is are and please want need you your this that with order cancel to can could would what how talk help again thanks thank today in our of it on at we be have not yes was will".split(" ");
  function langOf(text) {
    var t = String(text || "").toLowerCase().replace(/\S+@\S+|(?:https?:\/\/|www\.)\S+|\S+\.(?:com|br|net|org|io)(?:\.br)?\b\S*/g, " ");
    var pt = (t.match(/[ãõçáéíóúâêô]/g) || []).length, en = 0;
    t.split(/[^a-zà-ÿ']+/).forEach(function (w) { if (!w) return; if (PT_WORDS.indexOf(w) >= 0) pt++; if (EN_WORDS.indexOf(w) >= 0) en++; });
    return pt > en ? "pt" : en > pt ? "en" : browserLang();
  }
  function label(t, lang) { var k = String(t || "").toLowerCase().trim(), L = LABEL[lang || "en"]; return has(L, k) ? L[k] : k.replace(/_/g, " "); }
  function reasonText(code, lang) { var k = String(code || "").toLowerCase(), R = REASON[lang]; return has(R, k) ? R[k] : ""; }
  function joinList(items, lang) { return items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + SAY[lang].and + items[items.length - 1]; }
  function lower(w) { return /^[A-Z]{2,}\b/.test(w) ? w : w.charAt(0).toLowerCase() + w.slice(1); }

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

  // One splitter for both the marks in the visitor's bubble and the message as it would leave.
  // A reported span counts as found only if its exact text is in the message; the rest are listed, never claimed as hidden.
  function splitSpans(text, spans) {
    var seen = {}, found = [], missed = [], rs = [], merged = [], parts = [], hidden = [], at = 0;
    spans.forEach(function (sp) {
      var key = sp.type + "\u0000" + sp.text; if (!sp.text || has(seen, key)) return; seen[key] = 1;
      (text.indexOf(sp.text) >= 0 ? found : missed).push(sp);
    });
    found.forEach(function (sp) { for (var i = text.indexOf(sp.text); i >= 0; i = text.indexOf(sp.text, i + 1)) rs.push({ s: i, e: i + sp.text.length, sp: sp }); });
    rs.sort(function (a, b) { return a.s - b.s || b.e - a.e; });
    rs.forEach(function (r) { var m = merged[merged.length - 1]; if (m && r.s < m.e) { if (r.e > m.e) m.e = r.e; } else merged.push({ s: r.s, e: r.e, sp: r.sp }); });
    merged.forEach(function (m) {
      if (m.s > at) parts.push({ t: text.slice(at, m.s) });
      var t = text.slice(m.s, m.e); parts.push({ t: t, sp: m.sp }); at = m.e;
      hidden.push({ type: m.sp.type, text: t });
    });
    if (at < text.length) parts.push({ t: text.slice(at) });
    return { parts: parts, found: found, missed: missed, hidden: hidden };
  }
  function drawParts(box, parts, lang, swap) {
    box.textContent = "";
    parts.forEach(function (p) { if (!p.sp) { box.appendChild(document.createTextNode(p.t)); return; }
      var m = h("mark", null, swap ? "[" + label(p.sp.type, lang) + "]" : p.t);
      if (swap && has(LABEL[lang], String(p.sp.type || "").toLowerCase().trim())) m.className = "is-known";
      box.appendChild(m);
    });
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
    return li;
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
      if (res.status === 429) { var rh = String(res.headers.get("Retry-After") || "").trim(), ra = /^\d+$/.test(rh) ? Number(rh) : NaN; throw { kind: "rate", retry: Number.isSafeInteger(ra) ? ra : null }; }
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

  // Zelo's answer: one first-person sentence, then (for private details) the message as it goes out,
  // then a quiet line that says the answer is live, with the codeword and the raw findings in a closed drawer.
  function verdictCard(text, r, lang, bubble) {
    var z = parseZelo(r.raw); if (!z) return null;
    var T = SAY[lang], card = h("div", "vc"), body = h("div", "vc-body"), more = [];
    card.setAttribute("data-v", z.verdict);
    more.push(add(h("p"), document.createTextNode(T.call + ": "), h("code", null, z.verdict + (z.code ? " " + z.code : ""))));
    if (z.verdict === "OK") body.appendChild(h("p", "vc-say", T.ok));
    else if (z.verdict === "MASK") {
      var cut = splitSpans(text, z.spans), kinds = [];
      cut.hidden.forEach(function (sp) { var w = lower(label(sp.type, lang)); if (kinds.indexOf(w) < 0) kinds.push(w); });
      if (cut.hidden.length) {
        add(body, h("p", "vc-say", T.mask(cut.hidden.length, joinList(kinds, lang))),
          h("span", "vc-k", T.leaves), drawParts(h("div", "vc-safe"), cut.parts, lang, true));
        if (bubble) { drawParts(bubble, cut.parts, lang, false); bubble.classList.add("has-marks"); }
        var ul = h("ul", "vc-found");
        cut.found.forEach(function (sp) { add(ul, add(h("li"), h("b", null, label(sp.type, lang)), h("span", null, sp.text))); });
        more.push(h("span", "vc-k", T.found), ul);
      } else body.appendChild(h("p", "vc-say", T.maskNone));
      if (cut.missed.length) {
        var ml = h("ul", "vc-found");
        cut.missed.forEach(function (sp) { add(ml, add(h("li"), h("b", null, label(sp.type, lang)), h("span", null, sp.text))); });
        more.push(h("span", "vc-k", T.missed), ml);
      }
    }
    else body.appendChild(h("p", "vc-say", T[z.verdict === "BLOCK" ? "block" : "escalate"](reasonText(z.code, lang))));
    card.appendChild(body);
    var drawer = add(h("details", "vc-more"), h("summary", null, T.details));
    more.forEach(function (n) { drawer.appendChild(n); });
    card.appendChild(add(h("div", "vc-foot"), h("span", "vc-live", T.live((r.ms / 1000).toFixed(1))), drawer));
    return card;
  }

  function check(text, opts) {
    text = String(text || "").trim(); if (!text || busy) return;
    var lang = opts && opts.typed ? langOf(text) : browserLang(), T = SAY[lang];
    setBusy(true);
    var bubble = sayUser(text);
    var wait = say(h("span", "zc-wait", T.wait));
    var payload = { text: text, locale: opts && opts.locale === "en" ? "en" : "pt-BR", direction: (opts && opts.direction) || "inbound", arm: "zelo-v3" };
    call(payload).then(function (r) {
      var card = verdictCard(text, r, lang, bubble);
      wait.remove();
      if (card) { say(card, "zc-card"); setLive(true, "Online · real answers from Zelo"); }
      else {
        var odd = add(h("div"), h("p", null, T.odd));
        if (r.raw) odd.appendChild(add(h("details", "vc-more"), h("summary", null, T.raw), h("pre", null, r.raw.slice(0, 400))));
        say(odd, "zc-zelo zc-err");
      }
    }, function (e) {
      wait.remove();
      var msg = e.kind === "rate" ? T.rate(e.retry) : e.kind === "unavailable" ? T.off : T.error;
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
    input.value = ""; grow(); check(t, { typed: true, locale: /[ãçõáéíóúâêô]/i.test(t) || !/\b(the|and|is|my)\b/i.test(t) ? "pt-BR" : "en" });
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
