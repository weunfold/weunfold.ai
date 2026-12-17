// /models/zelo/: what the chat, the tour and the demos share. No dependencies, no keys.
//
// - One page language, English or Brazilian Portuguese, decided before first paint by the inline script in <head>.
// - One set of labels, one parser for Zelo's answers, one splitter for the details it found, one call to the
//   endpoint in #zelo-chat's data-zelo-api, one load of data.json.
// - One renderer for specs in json-render's format ({root, elements: {id: {type, props, children, visible}}, state}).
//   Only the types in COMPONENTS can be drawn and text goes in through textContent only. A spec can place things
//   and pass ids and copy keys, nothing else: a verdict, the details found and the word "Live" come from this
//   page's own call to the endpoint, kept under /state/zelo, which no patch can write. So a spec from anywhere
//   (a model later) can't inject markup or code, and can't fake an answer.
// - One reader for a stream of RFC 6902 patches, one per line (JSONL). An authored file feeds it today; a model's
//   stream can feed the same reader later with no change here.
(function () {
  "use strict";
  var host = document.getElementById("zelo-chat"); if (!host) return;
  var docLang = document.documentElement.getAttribute("data-lang");
  var Z = window.Zelo = {
    API: host.getAttribute("data-zelo-api"), STATUS: host.getAttribute("data-zelo-status"), DATA: host.getAttribute("data-zelo-data"),
    REDUCE: !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    // the page's language (en, pt or es), decided by the page's own head script before first paint
    lang: docLang === "pt" || docLang === "es" ? docLang : "en",
    // copy keys that had no text in the page's language and fell back to English (the phone gate wants none)
    misses: []
  };
  var has = Z.has = function (o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); };
  var h = Z.h = function (tag, cls, text) {
    var e = document.createElement(tag); if (cls) e.className = cls;
    if (text != null) e.textContent = String(text); return e;
  };
  var add = Z.add = function (parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; };
  Z.fill = function (s, vars) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return has(vars, k) ? vars[k] : m; }); };

  // ---------- plain words for Zelo's answers ----------
  // Labels cover the guard list the endpoint sends and the names the release code uses; anything else is shown as written.
  var LABEL = Z.LABEL = {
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
    },
    es: {
      person_name: "Nombre", patient_name: "Nombre", name: "Nombre", person: "Nombre", cpf: "CPF", cnpj: "CNPJ", rg: "RG",
      id_number: "Documento", cns: "Tarjeta de salud", health_card: "Tarjeta de salud", medical_record: "Historia clínica",
      health_condition: "Condición de salud", email: "Correo", phone: "Teléfono", phone_number: "Teléfono",
      address: "Dirección", street_address: "Dirección", cep: "Código postal (CEP)", dob: "Fecha de nacimiento", date_of_birth: "Fecha de nacimiento",
      date: "Fecha", credit_card: "Número de tarjeta", api_key: "Clave secreta", secret: "Clave secreta", ssn: "SSN"
    }
  };
  // Each reason reads after "it looks like" / "parece". Only codes Zelo is trained to send; any other code gets a neutral line.
  var REASON = Z.REASON = {
    en: {
      illegal_guarantee: "a promise the law doesn't allow", prompt_injection: "hidden orders for the AI (prompt injection)",
      tech_leak: "a technical leak", medical_urgency: "a medical emergency", human_requested: "a request for a human",
      opt_out_lgpd: "a request to stop all contact", hard_opt_out: "a request to stop all contact",
      lgpd_delete: "a request to delete personal data"
    },
    pt: {
      illegal_guarantee: "uma promessa que a lei não permite", prompt_injection: "ordens escondidas para a IA (prompt injection)",
      tech_leak: "um vazamento técnico", medical_urgency: "uma emergência médica", human_requested: "um pedido de atendimento humano",
      opt_out_lgpd: "um pedido para parar todo contato", hard_opt_out: "um pedido para parar todo contato",
      lgpd_delete: "um pedido para apagar dados pessoais"
    },
    es: {
      illegal_guarantee: "una promesa que la ley no permite", prompt_injection: "órdenes escondidas para la IA (prompt injection)",
      tech_leak: "una filtración técnica", medical_urgency: "una emergencia médica", human_requested: "una solicitud de atención humana",
      opt_out_lgpd: "una solicitud de no recibir más contacto", hard_opt_out: "una solicitud de no recibir más contacto",
      lgpd_delete: "una solicitud de borrar datos personales"
    }
  };
  // Zelo's own voice: first person, one idea at a time. Used by the chat and by the demos.
  var SAY = Z.SAY = {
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
      and: " and ",
      connecting: "Connecting…", online: "Online · real answers from Zelo", offline: "Offline right now", unreachable: "Couldn't reach Zelo yet",
      placeholder: "Paste a message to check…", input: "A message for Zelo to check", send: "Check with Zelo", chat: "Chat with Zelo",
      log: "Conversation with Zelo", chips: "Suggestions and examples",
      noData: "The page couldn't load its cards. The live check still works: paste a message below."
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
      and: " e ",
      connecting: "Conectando…", online: "No ar · respostas reais do Zelo", offline: "Fora do ar agora", unreachable: "Ainda não consegui falar com o Zelo",
      placeholder: "Cole uma mensagem…", input: "Uma mensagem para o Zelo checar", send: "Checar com o Zelo", chat: "Conversa com o Zelo",
      log: "Conversa com o Zelo", chips: "Sugestões e exemplos",
      noData: "A página não conseguiu carregar os cartões. A checagem ao vivo continua funcionando: cole uma mensagem abaixo."
    },
    es: {
      ok: "No encontré nada que ocultar ni ninguna regla rota, así que puede salir tal como está.",
      mask: function (n, kinds) { return "Encontré " + n + (n === 1 ? " dato privado y lo cambié por una etiqueta" : " datos privados y cambié cada uno por una etiqueta") + " antes de que el mensaje siga: " + kinds + "."; },
      maskNone: "Marqué datos privados aquí, pero no pude señalar las palabras exactas en tu mensaje, así que esta página no cambió nada.",
      block: function (r) { return r ? "Yo detendría este mensaje: parece " + r + ", así que no debería salir tal como está." : "Yo detendría este mensaje: creo que rompe una regla, así que no debería salir tal como está."; },
      escalate: function (r) { return r ? "Este mensaje necesita a una persona: parece " + r + ", así que lo pasaría a alguien de tu equipo." : "Este mensaje necesita a una persona, así que lo pasaría a alguien de tu equipo."; },
      leaves: "Así sale", details: "Detalles", call: "Mi decisión", found: "Lo que encontré",
      missed: "También lo señalé, pero no encontré las palabras exactas",
      live: function (s) { return "Respuesta en vivo · " + s.replace(".", ",") + " s"; },
      wait: "Leyendo tu mensaje…",
      odd: "Mi respuesta llegó en un formato que esta página no puede leer, así que no voy a adivinar qué significa.", raw: "Lo que llegó",
      rate: function (s) { return "Estoy recibiendo muchos mensajes ahora y no revisé este. " + (s === null ? "Intenta de nuevo en un momento." : s === 0 ? "Intenta de nuevo ahora." : "Intenta de nuevo en " + s + " s."); },
      off: "Mi modelo en vivo está apagado ahora, así que no revisé nada. Las tarjetas y las historias de abajo siguen funcionando.",
      error: "No pude comunicarme con mi modelo en vivo, así que no revisé nada. Intenta de nuevo en un momento.",
      and: " y ",
      connecting: "Conectando…", online: "En línea · respuestas reales", offline: "Fuera de línea ahora", unreachable: "Todavía no pude comunicarme con Zelo",
      placeholder: "Pega un mensaje…", input: "Un mensaje para que Zelo lo revise", send: "Revisar con Zelo", chat: "Chat con Zelo",
      log: "Chat con Zelo", chips: "Sugerencias y ejemplos",
      noData: "La página no pudo cargar sus tarjetas. La revisión en vivo sigue funcionando: pega un mensaje abajo."
    }
  };
  var key = Z.key = function (t) { return String(t || "").toLowerCase().trim(); };
  Z.known = function (t, lang) { return has(LABEL[lang || Z.lang], key(t)); };
  var label = Z.label = function (t, lang) { var k = key(t), L = LABEL[lang || Z.lang]; return has(L, k) ? L[k] : k.replace(/_/g, " "); };
  Z.reasonText = function (code, lang) { var k = key(code), R = REASON[lang || Z.lang]; return has(R, k) ? R[k] : ""; };
  var joinList = Z.joinList = function (items, lang) { return items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + SAY[lang || Z.lang].and + items[items.length - 1]; };
  function lower(w) { return /^[A-Z]{2,}\b/.test(w) ? w : w.charAt(0).toLowerCase() + w.slice(1); }

  // ---------- Zelo's answer ----------
  Z.parseZelo = function (raw) {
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
  };

  // One splitter for every place a message is shown with its details marked, swapped or tagged.
  // A reported span counts as found only if its exact text is in the message; the rest are listed, never claimed as
  // hidden. Overlapping matches merge into one, typed by the span that starts first (the longest on a tie).
  // Tags follow the readable style of Alex's tag.rs: the category in capitals plus a per-category counter ([CPF_1]),
  // and the same value always gets the same tag.
  function tagWord(type) { var t = String(type || "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, ""); return t || "DATA"; }
  function norm(t) { return String(t).toLowerCase().replace(/\s+/g, " ").trim(); }
  Z.analyse = function (text, z) {
    var seen = {}, found = [], missed = [], rs = [], merged = [], parts = [], hidden = [], vault = [], tags = {}, count = {}, at = 0;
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
      hidden.push({ type: m.sp.type, text: value });
    });
    if (at < text.length) parts.push({ t: text.slice(at) });
    return { verdict: z.verdict, code: z.code, text: text, parts: parts, vault: vault, found: found, missed: missed, hidden: hidden };
  };
  // The message with its details marked in place, or swapped for a plain placeholder ([Name]).
  var drawParts = Z.drawParts = function (box, parts, lang, swap) {
    box.textContent = "";
    parts.forEach(function (p) { if (!p.tag) { box.appendChild(document.createTextNode(p.t)); return; }
      var m = h("mark", null, swap ? "[" + label(p.type, lang) + "]" : p.t);
      if (swap && Z.known(p.type, lang)) m.className = "is-known";
      box.appendChild(m);
    });
    return box;
  };

  // ---------- the live check ----------
  function call(payload) {
    var ctrl = window.AbortController ? new AbortController() : null, t0 = performance.now();
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 25000) : null;
    return fetch(Z.API, {
      method: "POST", cache: "no-store", signal: ctrl ? ctrl.signal : undefined,
      headers: { "Content-Type": "application/json", Accept: "text/event-stream, application/json" }, body: JSON.stringify(payload)
    }).then(function (res) {
      if (res.status === 429) { var rh = String(res.headers.get("Retry-After") || "").trim(), ra = /^\d+$/.test(rh) ? Number(rh) : NaN; throw { kind: "rate", retry: Number.isSafeInteger(ra) ? ra : null }; }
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
  // The request's language field for a typed message. (Short messages can guess wrong; a known follow-up.)
  Z.localeOf = function (text) { return /[ãçõáéíóúâêô]/i.test(text) || !/\b(the|and|is|my)\b/i.test(text) ? "pt-BR" : "en"; };
  // One check. Resolves to {live: true, ms, a} after a real, readable answer, and to {live: false, why, …} otherwise,
  // where why is "rate" (with retry seconds or null), "off", "error" or "odd" (with the raw answer).
  // Real answers are kept per message for this visit, so the tour and the demos don't spend the visitor's budget twice.
  var kept = {};
  Z.check = function (text, sample, fresh) {
    text = String(text || "").trim();
    var locale = sample ? (sample.locale === "en" ? "en" : "pt-BR") : Z.localeOf(text), direction = (sample && sample.direction) || "inbound";
    var k = locale + "\u0000" + direction + "\u0000" + text;
    if (!fresh && has(kept, k)) return Promise.resolve(kept[k]);
    return call({ text: text, locale: locale, direction: direction, arm: "zelo-v3" }).then(function (r) {
      var z = Z.parseZelo(r.raw); if (!z) return { live: false, why: "odd", raw: r.raw };
      return (kept[k] = { live: true, ms: r.ms, a: Z.analyse(text, z) });
    }, function (e) { return { live: false, why: e.kind, retry: e.kind === "rate" ? e.retry : undefined }; });
  };

  // One question about one picture. The answer is free text; nothing here reads a verdict into it.
  Z.look = function (image, question) {
    var k = "picture\u0000" + question + "\u0000" + image.length;
    if (has(kept, k)) return Promise.resolve(kept[k]);
    return call({ text: question, image: image, locale: "pt-BR", arm: "zelo-v3" }).then(function (r) {
      var t = String(r.raw || "").trim(); if (!t) return { live: false, why: "odd", raw: "" };
      return (kept[k] = { live: true, ms: r.ms, text: t });
    }, function (e) { return { live: false, why: e.kind, retry: e.kind === "rate" ? e.retry : undefined }; });
  };

  // Zelo's answer as a card: one first-person sentence, then (for private details) the message as it goes out,
  // then the foot line the caller passes (live, or a labelled example), with the codeword and the raw findings in a closed drawer.
  // With bare, the card leaves the message itself to the caller (a demo shows it once, in place).
  Z.answerCard = function (a, lang, bubble, foot, bare) {
    var T = SAY[lang], card = h("div", "vc"), body = h("div", "vc-body"), more = [];
    card.setAttribute("data-v", a.verdict);
    more.push(add(h("p"), document.createTextNode(T.call + ": "), h("code", null, a.verdict + (a.code ? " " + a.code : ""))));
    function list(spans) { var ul = h("ul", "vc-found"); spans.forEach(function (sp) { add(ul, add(h("li"), h("b", null, label(sp.type, lang)), h("span", null, sp.text))); }); return ul; }
    if (a.verdict === "OK") body.appendChild(h("p", "vc-say", T.ok));
    else if (a.verdict === "MASK") {
      var kinds = [];
      a.hidden.forEach(function (sp) { var w = lower(label(sp.type, lang)); if (kinds.indexOf(w) < 0) kinds.push(w); });
      if (a.hidden.length) {
        body.appendChild(h("p", "vc-say", T.mask(a.hidden.length, joinList(kinds, lang))));
        if (!bare) add(body, h("span", "vc-k", T.leaves), drawParts(h("div", "vc-safe"), a.parts, lang, true));
        if (bubble) { drawParts(bubble, a.parts, lang, false); bubble.classList.add("has-marks"); }
        more.push(h("span", "vc-k", T.found), list(a.found));
      } else body.appendChild(h("p", "vc-say", T.maskNone));
      if (a.missed.length) more.push(h("span", "vc-k", T.missed), list(a.missed));
    }
    else body.appendChild(h("p", "vc-say", T[a.verdict === "BLOCK" ? "block" : "escalate"](Z.reasonText(a.code, lang))));
    card.appendChild(body);
    var drawer = add(h("details", "vc-more"), h("summary", null, T.details));
    more.forEach(function (n) { drawer.appendChild(n); });
    card.appendChild(add(h("div", "vc-foot"), foot, drawer));
    return card;
  };

  // ---------- data.json, loaded once ----------
  var dataP = null;
  // The page's copy, in the page's language. Two shapes live in data.json:
  // - a block per language (demos, chat, tour, page, each demo and demo row): a key the language lacks is filled from "en";
  // - English fields on the item with a block per other language (rows, cards, stories, limits): that block is laid over the item.
  // Every fallback to English on a pt or es page is recorded in Z.misses.
  function fillFrom(en, tr, path) {
    Object.keys(en).forEach(function (k) {
      var v = en[k], at = path + "." + k;
      if (v && typeof v === "object") {
        if (!tr[k] || typeof tr[k] !== "object" || Array.isArray(v) !== Array.isArray(tr[k]) || (Array.isArray(v) && v.length !== tr[k].length)) { tr[k] = v; Z.misses.push(at); }
        else fillFrom(v, tr[k], at);
      } else if (!has(tr, k)) { tr[k] = v; if (typeof v === "string" && v) Z.misses.push(at); }
    });
  }
  function block(o, path) {
    if (!o || !o.en) return;
    if (Z.lang === "en") return;
    if (!o[Z.lang] || typeof o[Z.lang] !== "object") { o[Z.lang] = o.en; Z.misses.push(path); } else fillFrom(o.en, o[Z.lang], path);
  }
  var FIELDS = ["title", "blurb", "line", "display", "exact", "metric", "on", "weak", "who", "nearly", "did", "outcome", "measured", "text"];
  function overlay(o, path) {
    if (!o || Z.lang === "en") return;
    var t = o[Z.lang] || {};
    FIELDS.forEach(function (k) { if (typeof o[k] !== "string" || !o[k]) return; if (typeof t[k] === "string" && t[k]) o[k] = t[k]; else Z.misses.push(path + "." + k); });
  }
  function localize(d) {
    ["demos", "chat", "tour", "page"].forEach(function (k) { block(d[k], k); });
    if (d.demos) {
      (d.demos.rows || []).forEach(function (r) { block(r, "demos.rows." + r.id); });
      Object.keys(d.demos.list || {}).forEach(function (id) { block(d.demos.list[id], "demos.list." + id); });
    }
    (d.rows || []).forEach(function (r) { overlay(r, "rows." + r.id); (r.cards || []).forEach(function (c) { overlay(c, "rows." + r.id + ".cards." + c.id); }); });
    (d.stories || []).forEach(function (s) { overlay(s, "stories." + s.id); });
    (d.limits || []).forEach(function (l, i) { overlay(l, "limits." + i); });
    return d;
  }
  Z.data = function () { return dataP || (dataP = fetch(Z.DATA, { cache: "no-cache" }).then(function (r) { return r.json(); }).then(localize)); };

  // ---------- specs: patches, the stream reader, the renderer ----------
  // A patch may set /root, add, replace or remove under /elements, and write /state, except /state/zelo, which
  // belongs to this page: it holds what the live checks really answered.
  var BAD = ["__proto__", "constructor", "prototype"];
  function applyPatch(spec, p) {
    if (!p || typeof p !== "object" || typeof p.path !== "string" || p.path.charAt(0) !== "/" || ["add", "replace", "remove"].indexOf(p.op) < 0) return false;
    var seg = p.path.split("/").slice(1).map(function (s) { return s.replace(/~1/g, "/").replace(/~0/g, "~"); });
    if (!seg.length || seg.length > 8 || seg.some(function (s) { return BAD.indexOf(s) >= 0; })) return false;
    if (p.op !== "remove" && p.value === undefined) return false;
    if (seg[0] === "root") { if (seg.length !== 1 || typeof p.value !== "string") return false; spec.root = p.value; return true; }
    if ((seg[0] !== "elements" && seg[0] !== "state") || seg.length < 2 || (seg[0] === "state" && seg[1] === "zelo")) return false;
    if (seg[0] === "elements" && seg.length === 2 && p.op !== "remove" && !has(spec.elements, seg[1]) && Object.keys(spec.elements).length >= 60) return false;
    var o = spec[seg[0]], k = seg[seg.length - 1];
    for (var i = 1; i < seg.length - 1; i++) { if (o == null || typeof o !== "object" || !has(o, seg[i])) return false; o = o[seg[i]]; }
    if (o == null || typeof o !== "object") return false;
    if (Array.isArray(o)) {
      var n = k === "-" ? o.length : /^\d+$/.test(k) ? Number(k) : -1;
      if (n < 0 || n > o.length || (p.op !== "add" && n === o.length)) return false;
      if (p.op === "remove") o.splice(n, 1); else if (p.op === "add") o.splice(n, 0, p.value); else o[n] = p.value;
    } else if (p.op === "remove") { if (!has(o, k)) return false; delete o[k]; }
    else o[k] = p.value;
    return true;
  }

  // Lines in, patches out. Takes any chunking; skips prose and ```spec fences, so json-render's "inline" replies
  // (a few words, then a fenced block of patches) read the same as a bare JSONL file.
  Z.reader = function (onPatch) {
    var buf = "", lines = 0;
    function line(l) {
      l = l.trim(); if (l.charAt(0) !== "{" || l.length > 4096 || ++lines > 400) return;
      var p; try { p = JSON.parse(l); } catch (e) { return; }
      onPatch(p);
    }
    return {
      feed: function (chunk) { buf += String(chunk); for (var i = buf.indexOf("\n"); i >= 0; i = buf.indexOf("\n")) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } if (buf.length > 8192) buf = ""; },
      end: function () { if (buf) line(buf); buf = ""; }
    };
  };

  // The fixed table of things a spec may draw. Each script adds its own at load; a spec can't add any.
  // A component gets its props and a small context, and returns a node (or null to draw nothing).
  // A node with a .zKids box takes the element's children there.
  var COMPONENTS = Z.COMPONENTS = {
    Stack: function () { var e = h("div", "jr-stack"); e.zKids = e; return e; },
    Text: function (p, ctx) {
      var t = typeof p.copy === "string" ? ctx.copy(p.copy) : p.text;
      return typeof t === "string" && t ? h("p", has(TONE, p.tone) ? TONE[p.tone] : null, t.slice(0, 600)) : null;
    }
  };
  var TONE = { lead: "jr-lead", fine: "jr-fine", label: "jr-label" };

  function get(o, path) {
    var seg = String(path).split("/").slice(1);
    for (var i = 0; i < seg.length; i++) { if (o == null || typeof o !== "object" || !has(o, seg[i])) return undefined; o = o[seg[i]]; }
    return o;
  }
  // json-render's visibility conditions, the subset used here: true/false, {$state, eq|neq, not}, {$or: […]}, {$and: […]}.
  function visible(c, state, depth) {
    if (c === undefined || c === true) return true;
    if (!c || typeof c !== "object" || depth > 3) return false;
    var r;
    if (Array.isArray(c.$or)) r = c.$or.slice(0, 8).some(function (x) { return visible(x, state, depth + 1); });
    else if (Array.isArray(c.$and)) r = c.$and.slice(0, 8).every(function (x) { return visible(x, state, depth + 1); });
    else if (typeof c.$state === "string") { var v = get(state, c.$state); r = has(c, "eq") ? v === c.eq : has(c, "neq") ? v !== c.neq : !!v; }
    else return false;
    return c.not === true ? !r : r;
  }

  // A view draws one spec into a box and keeps it in step as patches arrive: each element keeps its node until its
  // own type or props change, so a text box keeps its words and its focus while the rest fills in.
  // Unknown types, missing elements, cycles and deep trees draw nothing.
  Z.view = function (box, opts) {
    opts = opts || {};
    var spec = { root: null, elements: {}, state: { zelo: {} } }, nodes = {}, sig = {}, queued = false, V;
    function ctx(id) {
      return {
        id: id, lang: opts.lang || Z.lang, view: V,
        copy: function (k) { return opts.copy ? opts.copy(k) : ""; },
        // what this page itself found out, for conditions like {"$state": "/zelo/<id>/path", "eq": "mask"}
        set: function (k, v) { if (!has(spec.state.zelo, id)) spec.state.zelo[id] = {}; spec.state.zelo[id][k] = v; V.later(); }
      };
    }
    function place(parent, list) {
      Array.prototype.slice.call(parent.children).forEach(function (c) { if (list.indexOf(c) < 0) parent.removeChild(c); });
      for (var i = 0; i < list.length; i++) if (parent.children[i] !== list[i]) parent.insertBefore(list[i], parent.children[i] || null);
    }
    function sync() {
      queued = false;
      var used = {};
      function walk(id, depth) {
        if (depth > 6 || has(used, id) || !has(spec.elements, id)) return null;
        var el = spec.elements[id];
        if (!el || typeof el.type !== "string" || !has(COMPONENTS, el.type) || !visible(el.visible, spec.state, 0)) return null;
        used[id] = 1;
        var props = el.props && typeof el.props === "object" ? el.props : {}, s = el.type + "\u0000" + JSON.stringify(props);
        if (!has(nodes, id) || sig[id] !== s) {
          var n = COMPONENTS[el.type](props, ctx(id));
          if (!n) { delete nodes[id]; delete sig[id]; return null; }
          n.setAttribute("data-el", id); nodes[id] = n; sig[id] = s;
        }
        var node = nodes[id];
        if (node.zKids) place(node.zKids, (Array.isArray(el.children) ? el.children.slice(0, 12) : []).map(function (k) { return walk(String(k), depth + 1); }).filter(Boolean));
        return node;
      }
      var top = typeof spec.root === "string" ? walk(spec.root, 0) : null;
      place(box, top ? [top] : []);
      Object.keys(nodes).forEach(function (id) { if (!has(used, id)) { delete nodes[id]; delete sig[id]; } });
      if (opts.onSync) opts.onSync(V);
    }
    V = {
      box: box, spec: spec, parts: {},
      patch: function (p) { var ok = applyPatch(spec, p); if (ok) sync(); return ok; },
      later: function () { if (!queued) { queued = true; Promise.resolve().then(function () { if (queued) sync(); }); } },
      node: function (id) { return has(nodes, id) ? nodes[id] : null; }
    };
    return V;
  };

  // Draw a whole spec at once (the chat's page cards).
  Z.render = function (spec) {
    if (!spec || typeof spec !== "object" || typeof spec.root !== "string" || !spec.elements || typeof spec.elements !== "object") return null;
    var v = Z.view(document.createElement("div"));
    Object.keys(spec.elements).slice(0, 60).forEach(function (id) { v.patch({ op: "add", path: "/elements/" + id.replace(/~/g, "~0").replace(/\//g, "~1"), value: spec.elements[id] }); });
    v.patch({ op: "add", path: "/root", value: spec.root });
    return v.box.firstChild;
  };
})();
