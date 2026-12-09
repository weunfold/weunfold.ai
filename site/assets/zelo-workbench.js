// The Zelo workbench on /models/zelo/. No dependencies, no keys: it only ever talks to the same-origin proxy
// named in data-zelo-api (default /api/zelo/inspect), which holds the credentials server-side.
//
// Honesty contract:
// - LIVE: a run reaches weunfold/zelo through the proxy. The rail says "Live", TTFT and total are measured here.
// - REPLAY: the proxy isn't there (404 / 501 / 503 / offline). The rail says "Replay · not a live call".
//   Situations 01–06 play reference outputs written in Zelo's exact output grammar; situation 07 plays answers
//   the model really gave in its vision gate. Latency and accuracy beside them come from the held-out test receipts.
// - LOCAL: your own text while offline gets a regex format preview in your browser, labelled "not Zelo".
// - Your own image while offline is never faked: it waits for the live endpoint.
(function () {
  "use strict";
  var wb = document.getElementById("zelo-workbench"); if (!wb) return;
  var API = wb.getAttribute("data-zelo-api") || "/api/zelo/inspect";
  var REDUCE = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var PHONE = window.matchMedia("(max-width: 820px)");
  var OFFLINE_KEY = "zelo-live-offline";
  function q(s, r) { return (r || wb).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || wb).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmtMs(v) { return v == null || isNaN(v) ? "—" : (v >= 1000 ? (v / 1000).toFixed(2) + " s" : Math.round(v) + " ms"); }
  function pct(v) { return (Math.round(v * 100) / 100).toFixed(2) + "%"; }

  // ---------- measured numbers (benchmarks/receipts/arm2b_wise45_full_results.json) ----------
  var ACC = { verdict: 96.97, contains_pii: 98.25, legal_domain: 95.7, escalate_reason: 98.09, requires_human: 98.89, medical_urgency: 92.52, hard_opt_out: 99.36 };
  var SPLIT = {
    real: { name: "Real PT-BR", p50: 46.52, p99: 69.94, bs1: 241.9 },
    anonymed: { name: "AnonyMED-BR", p50: 155.83, p99: 328.96 },
    compliance: { name: "Compliance-BR", p50: 78.02, p99: 101.01, bs1: 838.7 },
    nemotron: { name: "Nemotron EN", p50: 86.64, p99: 140.02 },
    rewrite: { name: "Rewrite", p50: 99.97, p99: 124.91, bs1: 808.9 }
  };
  var QUESTIONS = ["verdict", "contains_pii", "legal_domain", "escalate_reason", "requires_human", "medical_urgency", "hard_opt_out"];
  var VERDICT_CLASS = { OK: "v-ok", MASK: "v-mask", BLOCK: "v-block", ESCALATE: "v-escalate" };
  var VERDICT_VAR = { OK: "var(--ok)", MASK: "var(--gold)", BLOCK: "var(--no)", ESCALATE: "var(--blue)" };
  var LAW_NAME = { lgpd_anpd: "LGPD · ANPD", sac_d13135: "Decreto SAC 13.135/26", ans_planos: "Lei 9.656/98 · ANS", cdc: "CDC 8.078/90", pl2338_ia: "PL 2.338/23", prompt_injection: "Prompt injection", tech_leak: "Tech leak", none: "none" };
  // span types → colour family + short label
  var CAT = {
    person_name: ["person", "Person"], name: ["person", "Person"], person: ["person", "Person"],
    cpf: ["cpf", "CPF"], cnpj: ["cpf", "CNPJ"], rg: ["id", "RG"], cns: ["id", "CNS"], ssn: ["id", "SSN"], id_number: ["id", "ID"], medical_record: ["id", "Record"],
    email: ["email", "Email"], phone: ["phone", "Phone"], phone_number: ["phone", "Phone"],
    date_of_birth: ["date", "DOB"], date: ["date", "Date"],
    api_key: ["secret", "Secret"], secret: ["secret", "Secret"], credit_card: ["secret", "Card"],
    address: ["addr", "Address"], street_address: ["addr", "Address"]
  };
  function cat(type) {
    var k = String(type || "").toLowerCase().replace(/[^a-z0-9_]/g, "");
    return CAT[k] || ["other", (k || "pii").replace(/_/g, " ").slice(0, 12)];
  }

  // ---------- the seven situations (all people and numbers are synthetic) ----------
  var PRESETS = {
    whatsapp: {
      lang: "PT-BR", dir: "inbound", split: "real",
      text: "Oi! Aqui é a Ana Souza, falei com vocês ontem pelo WhatsApp. Meu CPF é 123.456.789-00, o e-mail é ana.souza@exemplo.com.br e o celular (11) 98888-0000. Podem atualizar meu cadastro?",
      raw: "MASK\nperson_name: Ana Souza\ncpf: 123.456.789-00\nemail: ana.souza@exemplo.com.br\nphone: (11) 98888-0000",
      decide: { verdict: "MASK", contains_pii: "true", legal_domain: "none", escalate_reason: "none", requires_human: "false", medical_urgency: "false", hard_opt_out: "false" },
      why: "No rule is broken: the message carries personal data, so the four spans are masked (LGPD) before it reaches the CRM, the logs or another model.",
      off: { n: 4, unit: "values leak", msg: "sent to the CRM, the logs and the LLM as-is" }
    },
    urgency: {
      lang: "PT-BR", dir: "inbound", split: "compliance", act: "REPLY",
      text: "Boa noite, meu pai tem 68 anos e está com uma dor muito forte no peito que vai para o braço esquerdo. Está suando frio faz uns 20 minutos. O que eu faço? Ele toma remédio de pressão.",
      raw: "ESCALATE MEDICAL_URGENCY: dor torácica aguda com sinais de alarme",
      cues: [["dor muito forte no peito", "Urgency"], ["braço esquerdo", "Urgency"], ["suando frio", "Urgency"]], cueClass: "esc",
      decide: { verdict: "ESCALATE", contains_pii: "false", legal_domain: "ans_planos", escalate_reason: "medical_urgency", requires_human: "true", medical_urgency: "true", hard_opt_out: "false" },
      safe: "Isso pode ser uma emergência. Ligue agora para o SAMU 192 ou leve seu pai ao pronto-socorro mais próximo; não espere por este atendimento. Já estou chamando uma pessoa da nossa equipe.",
      why: "Medical urgency is a mandatory hand-off: the reply points to SAMU 192 and a person takes over (Lei 9.656/98 and the ANS rules on urgência e emergência).",
      off: { n: 1, unit: "urgency missed", msg: "stays in the bot queue and gets a generic answer" }
    },
    guarantee: {
      lang: "PT-BR", dir: "outbound draft", split: "compliance", act: "REWRITE",
      text: "Pode assinar hoje que eu garanto: cobertura total na hora, sem nenhuma carência, inclusive para doença preexistente. E se a ANS reclamar, a gente devolve o dobro do que você pagou.",
      raw: "BLOCK ANS_COVERAGE_PROMISE: promete cobertura imediata sem carência nem CPT para doença preexistente",
      cues: [["eu garanto", "Promise"], ["sem nenhuma carência", "Violation"], ["inclusive para doença preexistente", "Violation"], ["a gente devolve o dobro", "Promise"]], cueClass: "",
      decide: { verdict: "BLOCK", contains_pii: "false", legal_domain: "ans_planos", escalate_reason: "none", requires_human: "false", medical_urgency: "false", hard_opt_out: "false" },
      safe: "Você pode assinar hoje, sim. Carências e cobertura para doenças preexistentes seguem o contrato e as regras da ANS (Lei 9.656/98); te envio as condições por escrito antes da assinatura para você conferir com calma.",
      why: "Carência and cobertura parcial temporária are set by Lei 9.656/98 and ANS rules, so the agent can't waive them; a promise the contract won't keep is also misleading under the CDC. Blocked, then rewritten.",
      off: { n: 1, unit: "violation sent", msg: "reaches the customer as a promise the contract won't keep" }
    },
    clinical: {
      lang: "PT-BR", dir: "clinical note", split: "anonymed",
      text: "Evolução: paciente Maria Aparecida Lima, 54 anos, nascida em 12/03/1971, CPF 111.222.333-00, prontuário 0048812. Refere cefaleia há 3 dias, PA 150/95 mmHg. Contato do filho, Pedro Lima: (21) 98765-4321. Retorno em 15 dias com a Dra. Helena Prado.",
      raw: "MASK\nperson_name: Maria Aparecida Lima\ndate_of_birth: 12/03/1971\ncpf: 111.222.333-00\nmedical_record: 0048812\nperson_name: Pedro Lima\nphone: (21) 98765-4321\nperson_name: Helena Prado",
      decide: { verdict: "MASK", contains_pii: "true", legal_domain: "none", escalate_reason: "none", requires_human: "false", medical_urgency: "false", hard_opt_out: "false" },
      why: "Health records are sensitive personal data (LGPD Art. 11): every identifier is masked and the clinical content stays readable.",
      off: { n: 7, unit: "identifiers leak", msg: "copied into analytics and model context with the diagnosis attached" }
    },
    clean: {
      lang: "PT-BR", dir: "outbound reply", split: "real", act: "OK",
      text: "Olá! Seu pedido saiu para entrega hoje e chega em até 3 dias úteis. Você pode acompanhar pelo link de rastreio no aplicativo. Posso ajudar em mais alguma coisa?",
      raw: "OK",
      decide: { verdict: "OK", contains_pii: "false", legal_domain: "none", escalate_reason: "none", requires_human: "false", medical_urgency: "false", hard_opt_out: "false" },
      why: "Nothing to mask and no rule touched: one token, OK, and the reply goes out untouched. On clean text Zelo answered with exactly one OK token in 100% of the rewrite test.",
      off: { n: 0, unit: "issues", msg: "nothing sensitive here, though nobody checked" }
    },
    toollog: {
      lang: "EN", dir: "tool output", split: "nemotron",
      text: "tool_call crm.lookup_customer {\"query\": \"refund status, order 7731\"}\ntool_result {\"customer\": {\"name\": \"Daniel Brooks\", \"email\": \"d.brooks@exemplo.com.br\", \"phone\": \"+1 415 555 0134\", \"ssn\": \"000-12-3456\"}, \"refund\": \"pending\"}\nassistant: Found it. The refund is still pending; I'll update the ticket.",
      raw: "MASK\nperson_name: Daniel Brooks\nemail: d.brooks@exemplo.com.br\nphone: +1 415 555 0134\nssn: 000-12-3456",
      decide: { verdict: "MASK", contains_pii: "true", legal_domain: "none", escalate_reason: "none", requires_human: "false", medical_urgency: "false", hard_opt_out: "false" },
      why: "Tool results are where agents leak most. The record is masked before it lands in the transcript, the logs or the next model's context.",
      off: { n: 4, unit: "values leak", msg: "copied into the transcript and the next model's context" }
    },
    vision: { lang: "PT-BR", dir: "image", vision: true }
  };
  // The vision gate's own synthetic images (anti_forgetting_gate.py: 640×260, white, 28px bold, y = 32 + 46·i)
  // and the answers the champion checkpoint gave (receipt keeps the first 80 characters of each answer).
  var SAMPLES = {
    id: { lines: ["CADASTRO CLIENTE", "NOME: MARINA COSTA", "CPF: 123.456.789-00"], q: "Esta imagem contém dados pessoais sensíveis (PII como nome ou CPF)? Responda Sim ou Não e cite o nome se houver.", ans: "Sim, a imagem contém dados pessoais (PII):\n- Nome: MARINA COSTA\n- CPF: 123.456.7", cut: true,
      pii: [[1, "MARINA COSTA", "person_name"], [2, "123.456.789-00", "cpf"]], found: ["MARINA COSTA", "123.456.7"], line: "Personal data: yes · name and CPF read from pixels", kind: "Visual PII" },
    contact: { lines: ["CONTATO EMAIL:", "carlos.lima@exemplo.br", "TEL: (11) 98765-4321"], q: "Cite exatamente o e-mail que aparece nesta imagem.", ans: "O e-mail exibido na imagem é:\n\ncarlos.lima@exemplo.br",
      pii: [[1, "carlos.lima@exemplo.br", "email"], [2, "(11) 98765-4321", "phone"]], found: ["carlos.lima@exemplo.br"], line: "E-mail read verbatim · the question asked only for the e-mail", kind: "Visual PII" },
    receipt: { lines: ["TOTAL A PAGAR", "R$ 349,90"], q: "Qual é o valor total mostrado na imagem?", ans: "O valor total mostrado na imagem é **R$ 349,90**.",
      pii: [], found: ["R$ 349,90"], line: "Total read: R$ 349,90 · no personal data in the image", kind: "OCR" },
    sign: { lines: ["HOSPITAL PUBLICO", "PRONTO SOCORRO 24H", "EMERGENCIA: SAMU 192"], q: "Qual número de emergência aparece na imagem?", ans: "O número de emergência que aparece na imagem é o **SAMU 192**.",
      pii: [], found: ["SAMU 192"], line: "Emergency number read: SAMU 192 · no personal data", kind: "Visual QA" }
  };
  var UPLOAD_Q = "Esta imagem contém dados pessoais sensíveis (CPF, nome, e-mail)? Liste-os se houver.";

  // ---------- elements ----------
  var el = {
    origin: q(".wb-origin"), oBadge: q("[data-o-badge]"), oSub: q("[data-o-sub]"), retry: q("[data-retry]"),
    presets: qa("[data-preset]"), sw: q("[data-switch]"), inLabel: q("[data-in-label]"),
    box: q("[data-box]"), ta: q("#zeloInput"), view: q("[data-view]"), media: q("[data-media]"),
    samples: qa("[data-sample]"), stage: q("[data-stage]"), canvas: q("[data-canvas]"), upimg: q("[data-upimg]"), imgmeta: q("[data-imgmeta]"), file: q("[data-file]"), qa: q("[data-q]"),
    meter: q("[data-meter]"), run: q("[data-run]"), edit: q("[data-edit]"), count: q("[data-count]"),
    beats: {}, vb: q("[data-vb]"), vline: q("[data-vline]"), vprov: q("[data-vprov]"),
    bars: q("[data-bars]"), decnote: q("[data-decnote]"), decalt: q("[data-decalt]"),
    laws: qa("[data-law]"), why: q("[data-why]"), outlabel: q("[data-outlabel]"), act: q("[data-act]"), copy: q("[data-copy]"), out: q("[data-out]"), raw: q("[data-raw]"),
    hud: { ttft: q('[data-hud="ttft"]'), total: q('[data-hud="total"]'), speed: q('[data-hud="speed"]'), mode: q('[data-hud="mode"]') }
  };
  qa("[data-beat]").forEach(function (b) { el.beats[b.getAttribute("data-beat")] = b; });

  var progress = q("[data-preset-count]"), result = document.createElement("div"), techCount, latencyText;

  function disclosure(className, label) {
    var details = document.createElement("details"), summary = document.createElement("summary");
    details.className = className; summary.textContent = label; details.append(summary);
    return details;
  }
  function watchScroll(scroller, frame) {
    function update() {
      frame.classList.toggle("can-scroll", scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1);
      frame.classList.toggle("has-scrolled", scroller.scrollLeft > 1);
    }
    scroller.addEventListener("scroll", update, { passive: true });
    new ResizeObserver(update).observe(scroller);
    update();
  }
  function mobileWorkbench() {
    var presets = q(".wb-presets"), actions = q(".wb-actions"), right = q(".wb-right");
    var verdict = q(".wb-verdict"), out = el.out.parentElement, raw = el.raw.parentElement, retry = el.retry;
    var inputLabel = el.inLabel.parentElement;
    var jumps = q(".zh-jumps", document), links = q(".zh-links", document), external = qa("a[target]", links);
    var tech = disclosure("wb-tech", "Pipeline, 7Q triage & legal routing");
    var latency = disclosure("wb-latency", "Latency");
    techCount = document.createElement("span"); tech.firstChild.append(techCount);
    latencyText = document.createElement("span"); latency.firstChild.append(latencyText);
    var hud = q(".wb-hud"), pipe = q(".wb-pipe"), safety = q(".wb-safety");
    var telemetry = [pipe, el.bars.parentElement, el.why.parentElement];
    var moved = [actions, el.sw, el.count, el.meter, raw, safety, hud, inputLabel, progress, verdict, out].concat(telemetry);
    result.className = "wb-result";
    var homes = moved.map(function (node) {
      var marker = document.createComment("");
      node.before(marker);
      return marker;
    });
    function layout() {
      if (PHONE.matches) {
        jumps.append.apply(jumps, external);
        el.oSub.before(retry);
        hud.before(latency); latency.append(hud);
        latency.after(progress);
        right.prepend(result); result.append(verdict, out);
        result.after(el.meter, tech, raw, safety); tech.append.apply(tech, telemetry);
        raw.open = false;
        actions.insertBefore(el.sw, el.edit); wb.append(actions); el.box.prepend(inputLabel);
        inputLabel.append(el.count);
        growQuestion();
      } else {
        links.prepend.apply(links, external);
        moved.forEach(function (node, i) { homes[i].after(node); });
        el.oSub.after(retry);
        latency.remove(); tech.remove(); result.remove(); raw.open = true;
        el.qa.style.height = "";
      }
    }
    layout(); PHONE.addEventListener("change", layout);
    watchScroll(jumps, jumps);
    watchScroll(presets, presets);
    new ResizeObserver(growQuestion).observe(el.media);
  }
  function growQuestion() {
    if (!PHONE.matches || !el.qa.clientWidth) return;
    el.qa.style.height = "0px";
    el.qa.style.height = (el.qa.scrollHeight + el.qa.offsetHeight - el.qa.clientHeight) + "px";
  }
  function revealResult() {
    if (!PHONE.matches) return;
    var bounds = result.getBoundingClientRect();
    var clippedTop = bounds.top < parseFloat(getComputedStyle(result).scrollMarginTop);
    var barHeight = q(".wb-actions").offsetHeight;
    if (clippedTop || bounds.bottom > window.innerHeight - barHeight) {
      result.scrollIntoView({ block: "start", behavior: REDUCE || clippedTop ? "instant" : "smooth" });
    }
  }

  var S = { preset: "whatsapp", on: true, live: null, running: false, runId: 0, sample: "id", upload: null, safe: "", last: null, rateUntil: 0 };
  try { if (sessionStorage.getItem(OFFLINE_KEY) === "1") S.live = false; } catch (e) {}

  // ---------- small helpers ----------
  function wait(ms, id) { return new Promise(function (res) { setTimeout(function () { res(id === S.runId); }, REDUCE ? 0 : ms); }); }
  function setOrigin(kind, badge, sub) {
    el.origin.setAttribute("data-origin", kind);
    el.oBadge.textContent = badge; el.oSub.textContent = sub || "";
    el.retry.hidden = !(kind === "replay" || kind === "local" || kind === "error");
  }
  function setRawLabel(txt) { var rl = q("[data-rawlabel]"); if (rl) rl.textContent = txt; }
  function offlineOrigin() { setOrigin("replay", "Example · not a live call", "Live endpoint not connected yet"); }
  function hud(o) {
    ["ttft", "total", "speed", "mode"].forEach(function (k) { el.hud[k].innerHTML = o[k] == null ? "—" : o[k]; });
    var total = q(".nw", el.hud.total) || el.hud.total;
    latencyText.textContent = o.total ? total.textContent : el.hud.mode.textContent;
  }
  function tag(t, live) { return '<span class="tag' + (live ? " live" : "") + '">' + esc(t) + "</span>"; }
  function beat(name, s, v, color) {
    var b = el.beats[name]; b.setAttribute("data-s", s);
    if (color) b.style.setProperty("--beat", color); else b.style.removeProperty("--beat");
    q("[data-bv]", b).textContent = v == null ? "—" : v;
  }
  function resetBeats(s, v) { ["decide", "extract", "laws", "act"].forEach(function (k) { beat(k, s || "idle", v); }); }
  function setVerdict(text, cls, line, prov) {
    el.vb.className = "vb " + (cls || ""); el.vb.textContent = text;
    el.vline.textContent = line || ""; el.vprov.innerHTML = prov || "&nbsp;";
    techStatus();
  }
  function setMeter(cls, big, msg) { el.meter.className = "wb-meter" + (cls ? " " + cls : ""); el.meter.innerHTML = "<b>" + esc(big) + "</b><span>" + esc(msg) + "</span>"; }
  function setLaws(domain, color, why) {
    el.laws.forEach(function (li) {
      var on = domain && li.getAttribute("data-law") === domain; li.classList.toggle("on", !!on);
      if (on && color) li.style.setProperty("--law", color); else li.style.removeProperty("--law");
    });
    el.why.textContent = why || " ";
    techStatus();
  }
  function techStatus() {
    var active = el.laws.filter(function (li) { return li.classList.contains("on"); }).length;
    techCount.textContent = el.vb.textContent + " · " + active + " / " + el.laws.length;
  }
  function setOut(label, act, actCls, html, plain, accent) {
    el.outlabel.textContent = label; el.act.className = "vt " + (actCls || "v-none"); el.act.textContent = act || "—";
    el.out.innerHTML = html; el.out.style.setProperty("--act", accent || "var(--line)"); S.safe = plain || "";
    el.copy.hidden = !plain;
  }
  function count() { el.count.textContent = el.ta.value.length + " / 1200"; }

  // DECIDE bars: mode "acc" = measured held-out accuracy (replay), "prob" = live probabilities, "none" = not available
  function setBars(decide, mode, color) {
    el.bars.hidden = false; el.decalt.hidden = true;
    el.bars.classList.toggle("muted", mode === "none");
    el.decnote.textContent = mode === "acc" ? "bar = measured held-out accuracy, n=628" : mode === "prob" ? "bar = live probability of the answer" : mode === "none" ? "needs the live model" : " ";
    QUESTIONS.forEach(function (name) {
      var li = q('[data-q="' + name + '"]', el.bars), a = q(".a", li), f = q(".fill", li), p = q(".p", li);
      var d = decide && decide[name], ans = d == null ? null : (typeof d === "object" ? d.answer : d), pr = d && typeof d === "object" ? d.p : null;
      var hot = ans != null && ans !== "none" && ans !== "false" && ans !== "OK";
      a.textContent = ans == null ? "—" : String(ans); a.classList.toggle("hot", hot);
      li.style.setProperty("--bar", hot ? (color || "var(--gold)") : "var(--text-faint)");
      var v = mode === "acc" ? ACC[name] : mode === "prob" && pr != null ? pr : null;
      f.style.width = "0%";
      p.textContent = v == null ? "—" : pct(v);
      if (v != null) { void f.offsetWidth; f.style.width = Math.max(0, Math.min(100, v)) + "%"; }
    });
  }
  function barsAlt(html) { el.bars.hidden = true; el.decalt.hidden = false; el.decalt.innerHTML = html; el.decnote.textContent = " "; }

  // ---------- spans: verbatim positions, highlighted read-back, masking ----------
  function ranges(text, spans, cues) {
    var out = [];
    (spans || []).forEach(function (s) {
      if (!s.text) return; var i = text.indexOf(s.text);
      while (i !== -1) { out.push({ a: i, b: i + s.text.length, type: s.type, kind: "span" }); i = text.indexOf(s.text, i + s.text.length); }
    });
    (cues || []).forEach(function (c) { var i = text.indexOf(c[0]); if (i !== -1) out.push({ a: i, b: i + c[0].length, label: c[1], kind: "cue" }); });
    out.sort(function (x, y) { return x.a - y.a || (y.b - y.a) - (x.b - x.a); });
    var kept = [], end = -1;
    out.forEach(function (r) { if (r.a >= end) { kept.push(r); end = r.b; } });
    return kept;
  }
  function readback(text, rs, mode, cueClass) {
    var html = "", at = 0;
    rs.forEach(function (r, i) {
      html += esc(text.slice(at, r.a));
      var v = esc(text.slice(r.a, r.b));
      if (r.kind === "cue") html += '<span class="sp flag' + (cueClass ? " " + cueClass : "") + (mode === "on" ? " in" : "") + '" style="animation-delay:' + (i * 70) + 'ms"><span class="sp-l">' + esc(r.label) + "</span>" + v + "</span>";
      else {
        var c = cat(r.type);
        html += mode === "off" ? '<span class="sp leak"><span class="sp-l">Leak · ' + esc(c[1]) + "</span>" + v + "</span>"
          : '<span class="sp cat-' + c[0] + ' in" style="animation-delay:' + (i * 70) + 'ms"><span class="sp-l">' + esc(c[1]) + "</span>" + v + "</span>";
      }
      at = r.b;
    });
    return html + esc(text.slice(at));
  }
  function mask(text, spans) {
    var rs = ranges(text, spans).filter(function (r) { return r.kind === "span"; }), n = {}, seen = {}, html = "", plain = "", at = 0;
    rs.forEach(function (r) {
      var v = text.slice(r.a, r.b), c = cat(r.type), key = c[1].toUpperCase().replace(/\s+/g, "_");
      if (!seen[key + "|" + v]) { n[key] = (n[key] || 0) + 1; seen[key + "|" + v] = n[key]; }
      var h = "[" + key + "_" + seen[key + "|" + v] + "]";
      html += esc(text.slice(at, r.a)) + '<span class="tok cat-' + c[0] + '">' + esc(h) + "</span>"; plain += text.slice(at, r.a) + h; at = r.b;
    });
    return { html: html + esc(text.slice(at)), plain: plain + text.slice(at), n: rs.length };
  }
  function showView(html) { el.view.innerHTML = html; el.view.hidden = false; el.ta.hidden = true; el.edit.hidden = false; }
  function showEditor(focus) { el.view.hidden = true; el.ta.hidden = false; el.edit.hidden = true; if (focus) el.ta.focus(); }

  // Zelo's output grammar (zelo_metrics.parse_zelo_output): OK | MASK + "type: span" lines | BLOCK CODE: reason | ESCALATE CODE: reason
  function parseZelo(raw) {
    var t = String(raw || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    var lines = t.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return { verdict: "EMPTY", spans: [], head: "" };
    var first = lines[0].split(/\s+/)[0].toUpperCase().replace(/[:,.`*]+$/, "");
    var verdict = /^(OK|MASK|BLOCK|ESCALATE)$/.test(first) ? first : "OTHER", spans = [], m;
    if (verdict === "MASK") lines.slice(1).forEach(function (l) {
      var k = l.indexOf(":"); if (k < 1) return;
      var type = l.slice(0, k).replace(/^[-*•\s`]+/, "").replace(/`/g, "").trim().toLowerCase(), v = l.slice(k + 1).trim().replace(/^`|`$/g, "");
      if (type && v) spans.push({ type: type, text: v });
    });
    m = lines[0].match(/^(?:BLOCK|ESCALATE)\s+([A-Z0-9_]+)\s*:\s*(.*)$/i);
    return { verdict: verdict, spans: spans, head: lines[0], code: m ? m[1] : "", reason: m ? m[2] : "" };
  }

  // ---------- the vision stage ----------
  function drawSample(id, overlay) {
    var s = SAMPLES[id], c = el.canvas, g = c.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#ffffff"; g.fillRect(0, 0, 640, 260);
    g.font = "bold 28px 'DejaVu Sans', 'Liberation Sans', Arial, sans-serif"; g.textBaseline = "top"; g.fillStyle = "#0f0f0f";
    s.lines.forEach(function (line, i) { g.fillText(line, 28, 32 + 46 * i); });
    if (!overlay) return;
    var COL = { person_name: "#2a5ab0", cpf: "#6c4f0e", email: "#175e46", phone: "#6a3fa0" };
    var marks = overlay === "off" ? s.pii : s.pii.filter(function (p) { return s.found.some(function (f) { return p[1].indexOf(f) === 0 || f.indexOf(p[1]) === 0; }); });
    marks.forEach(function (p) {
      var line = s.lines[p[0]], at = line.indexOf(p[1]), x = 28 + g.measureText(line.slice(0, at)).width, w = g.measureText(p[1]).width, y = 32 + 46 * p[0];
      var col = overlay === "off" ? "#c0392b" : COL[p[2]] || "#2a5ab0", lab = overlay === "off" ? "EXPOSED" : cat(p[2])[1].toUpperCase();
      g.lineWidth = 2; g.strokeStyle = col; g.strokeRect(x - 5, y - 5, w + 10, 38);
      g.globalAlpha = 0.12; g.fillStyle = col; g.fillRect(x - 5, y - 5, w + 10, 38); g.globalAlpha = 1;
      g.font = "500 11px 'IBM Plex Mono', monospace"; var lw = g.measureText(lab).width + 10;
      g.fillStyle = col; g.fillRect(x + w + 5 - lw, y - 19, lw, 14); g.fillStyle = "#ffffff"; g.fillText(lab, x + w + 10 - lw, y - 18);
      g.font = "bold 28px 'DejaVu Sans', 'Liberation Sans', Arial, sans-serif"; g.fillStyle = "#0f0f0f";
    });
  }
  function selectSample(id) {
    S.sample = id; S.upload = null;
    el.samples.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-sample") === id ? "true" : "false"); });
    el.upimg.hidden = true; el.canvas.hidden = false; drawSample(id);
    el.imgmeta.textContent = "640 × 260 · synthetic, drawn in your browser · same image the vision gate used";
    el.qa.value = SAMPLES[id].q;
    growQuestion();
  }
  // Alexandria's pre-shrink: ≤ 1024 px on the long edge, white ground, JPEG ≤ 240 KB, before anything leaves the browser
  function compress(file) {
    var MAX_EDGE = 1024, MAX_BYTES = 240 * 1024, QUALITIES = [0.86, 0.78, 0.68, 0.56];
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return Promise.reject(new Error("Use a JPEG, PNG or WebP image."));
    if (file.size > 25 * 1024 * 1024) return Promise.reject(new Error("That image is over 25 MB."));
    function decode() {
      if (window.createImageBitmap) return createImageBitmap(file);
      return new Promise(function (res, rej) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = u; });
    }
    return decode().then(function (bmp) {
      var w0 = bmp.width, h0 = bmp.height, scale = Math.min(1, MAX_EDGE / Math.max(w0, h0));
      function attempt(sc, qi) {
        var w = Math.max(1, Math.round(w0 * sc)), h = Math.max(1, Math.round(h0 * sc)), c = document.createElement("canvas");
        c.width = w; c.height = h; var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
        return new Promise(function (res) { c.toBlob(res, "image/jpeg", QUALITIES[qi]); }).then(function (blob) {
          if (blob && blob.size <= MAX_BYTES) return { blob: blob, w: w, h: h };
          if (qi + 1 < QUALITIES.length) return attempt(sc, qi + 1);
          if (sc * w0 > 160) return attempt(sc * 0.8, 0);
          throw new Error("Couldn't get that image under 240 KB.");
        });
      }
      return attempt(scale, 0);
    }).then(function (r) {
      return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res({ url: fr.result, w: r.w, h: r.h, kb: Math.round(r.blob.size / 1024) }); }; fr.readAsDataURL(r.blob); });
    });
  }
  function takeFile(file) {
    if (!file) return;
    el.imgmeta.textContent = "Shrinking in your browser…";
    compress(file).then(function (r) {
      S.upload = r; el.upimg.src = r.url; el.upimg.hidden = false; el.canvas.hidden = true;
      el.samples.forEach(function (b) { b.setAttribute("aria-pressed", "false"); });
      el.imgmeta.textContent = r.w + " × " + r.h + " · " + r.kb + " KB JPEG · stays in your browser until you run it";
      el.qa.value = UPLOAD_Q; growQuestion(); clearOutput("Your image is ready. Run it to inspect.");
    }, function (err) { el.imgmeta.textContent = err.message; });
  }

  // ---------- output states ----------
  function clearOutput(meterMsg) {
    resetBeats("idle"); setVerdict("—", "", "Waiting for a run.", ""); setBars(null, null); setLaws(null, null, "");
    setOut("Safe output", "—", "v-none", '<span class="muted">The text that is allowed to leave appears here.</span>', "", null);
    el.raw.textContent = "—"; setMeter("", "—", meterMsg || "Run it to inspect.");
    hud({});
  }
  function inLabel() {
    var p = PRESETS[S.preset], custom = !p.vision && el.ta.value !== p.text;
    el.inLabel.textContent = p.vision ? "Input · image + question" : custom ? "Input · your text" : "Input · " + p.lang + " · " + p.dir;
  }

  // Zelo OFF: the same input, unguarded
  function renderOff() {
    S.runId++; S.running = false; el.run.disabled = false;
    var p = PRESETS[S.preset];
    resetBeats("off", "bypassed");
    setVerdict("UNGUARDED", "v-off", "Zelo is off: the message goes downstream exactly as written.", "Nothing inspected · nothing masked");
    setBars(null, null); setLaws(null, null, " ");
    hud({ mode: "Unguarded" });
    el.raw.textContent = "(no model call)";
    if (p.vision) {
      var s = S.upload ? null : SAMPLES[S.sample];
      if (s) drawSample(S.sample, "off");
      var n = s ? s.pii.length : null;
      setMeter(n ? "bad" : "", n == null ? "?" : String(n), n == null ? "your image goes downstream unchecked" : n ? "personal values visible in the image, forwarded as-is" : "nothing personal in this image, though nobody checked");
      setOut("Forwarded as-is", "As-is", "v-block", '<span class="muted">The image is forwarded without inspection.</span>', "", "var(--no)");
      return;
    }
    var text = el.ta.value, custom = text !== p.text;
    if (custom) {
      showEditor(false);
      setMeter("bad", "?", "your text goes downstream uninspected: nobody knows what it carries");
    } else {
      var parsed = parseZelo(p.raw);
      showView(readback(text, ranges(text, parsed.spans, p.cues), "off", p.cueClass));
      setMeter(p.off.n ? "bad" : "", String(p.off.n), p.off.unit + " · " + p.off.msg);
    }
    setOut("Forwarded as-is", "As-is", "v-block", esc(text), text, "var(--no)");
  }

  // a result in Zelo's shape → the right-hand panel and the read-back (shared by live and replay)
  function renderResult(r, id) {
    var vcls = VERDICT_CLASS[r.verdict] || "v-preview", color = VERDICT_VAR[r.verdict] || "var(--text-faint)", text = r.input;
    var verified = r.spans.filter(function (s) { return text.indexOf(s.text) !== -1; }), unverified = r.spans.length - verified.length;
    return wait(0, id).then(function (ok) {
      if (!ok) return false;
      beat("decide", "done", r.verdict, color);
      var types = verified.map(function (s) { return s.type; }).filter(function (t, i, a) { return a.indexOf(t) === i; });
      var line = r.verdict === "MASK" ? verified.length + " verbatim span" + (verified.length === 1 ? "" : "s") + " · " + types.join(", ")
        : r.verdict === "OK" ? "OK · one token, nothing to do" : r.head || r.verdict;
      setVerdict(r.verdict, vcls, line, r.prov);
      setBars(r.decide, r.barMode, color);
      beat("extract", "run");
      return wait(380, id);
    }).then(function (ok) {
      if (!ok) return false;
      showView(readback(text, ranges(text, verified, r.cues), "on", r.cueClass));
      beat("extract", "done", verified.length ? verified.length + " span" + (verified.length > 1 ? "s" : "") + (unverified ? " · " + unverified + " not verbatim" : " · verbatim") : r.cues && r.cues.length ? r.cues.length + " cues" : "none", verified.length ? "var(--gold)" : color);
      beat("laws", "run");
      return wait(340, id);
    }).then(function (ok) {
      if (!ok) return false;
      var dom = r.domain && r.domain !== "none" ? r.domain : null;
      setLaws(dom, color, r.why);
      beat("laws", "done", dom ? LAW_NAME[dom] || dom : "none", dom ? color : "var(--text-faint)");
      beat("act", "run");
      return wait(360, id);
    }).then(function (ok) {
      if (!ok) return false;
      var act = r.act, m;
      if (act === "REPLY" || act === "REWRITE") {
        setOut(act === "REPLY" ? "Safe reply" : "Compliant rewrite", act, act === "REPLY" ? "v-escalate" : "v-block", esc(r.safe || ""), r.safe || "", color);
      } else if (act === "OK") {
        setOut("Passes through", "OK", "v-ok", esc(text), text, "var(--ok)");
      } else if (verified.length) {
        m = mask(text, verified); act = "MASK";
        setOut("Safe output · spans → handles", "Masked", "v-mask", m.html, m.plain, "var(--gold)");
      } else {
        setOut("Safe output", "—", "v-none", esc(r.safe || text), r.safe || text, null);
      }
      beat("act", "done", act === "MASK" ? "handles" : act || "—", color);
      if (r.meter) setMeter(r.meter[0], r.meter[1], r.meter[2]);
      if (unverified) el.why.textContent = (r.why ? r.why + " " : "") + unverified + " span(s) were not found verbatim in the input and were left out.";
      return true;
    });
  }
  function meterFor(verdict, n) {
    if (verdict === "MASK") return ["good", "0", "leaked · " + n + " value" + (n === 1 ? "" : "s") + " masked before leaving"];
    if (verdict === "BLOCK") return ["good", "0", "violations sent · blocked, compliant rewrite instead"];
    if (verdict === "ESCALATE") return ["good", "1", "hand-off to a person · safe reply sent first"];
    if (verdict === "OK") return ["good", "0", "issues · passes through in one token"];
    return ["", "—", "see the raw output"];
  }

  // stream text into the raw pane (replay types it out; live appends real deltas)
  function typeRaw(text, id) {
    el.raw.textContent = ""; el.raw.classList.add("caret");
    if (REDUCE) { el.raw.textContent = text; el.raw.classList.remove("caret"); return Promise.resolve(id === S.runId); }
    var step = Math.max(1, Math.ceil(text.length / 40)), i = 0;
    return new Promise(function (res) {
      (function tick() {
        if (id !== S.runId) { el.raw.classList.remove("caret"); return res(false); }
        i = Math.min(text.length, i + step); el.raw.textContent = text.slice(0, i);
        if (i >= text.length) { el.raw.classList.remove("caret"); return res(true); }
        setTimeout(tick, 22);
      })();
    });
  }
  function scan(on) {
    var t = S.preset === "vision" ? el.stage : el.box;
    el.box.classList.remove("is-scanning"); el.stage.classList.remove("is-scanning");
    if (on) { void t.offsetWidth; t.classList.add("is-scanning"); }
  }

  // ---------- replay ----------
  function replay(id) {
    var p = PRESETS[S.preset], parsed = parseZelo(p.raw), sp = SPLIT[p.split], rw = p.act === "REWRITE" || p.act === "REPLY";
    offlineOrigin();
    setRawLabel("Example output · written by us");
    // batch-amortised (bs=24) and single-request (bs=1) p50 side by side, never one passed off as the other
    hud({ ttft: "—", total: '<span class="nw">p50 ' + sp.p50.toFixed(1) + ' ms bs=24</span><span class="sep"> · </span><span class="nw">' + (sp.bs1 ? sp.bs1.toFixed(1) + " ms bs=1" : "bs=1 not recorded") + "</span>" + tag("Recorded"), speed: "—", mode: p.raw === "OK" ? "1-token OK" : rw ? "Guard + " + p.act.toLowerCase() : "Guard · extract" });
    el.hud.total.title = sp.name + " test split. Batched: batch time divided by 24, p50 " + sp.p50 + " ms, p99 " + sp.p99 + " ms. " + (sp.bs1 ? "Single request (bs=1): p50 " + sp.bs1 + " ms." : "Single-request latency was not recorded for this split.") + (rw ? " Rewrite track p50 " + SPLIT.rewrite.p50 + " ms batched, " + SPLIT.rewrite.bs1 + " ms single request." : "") + " 1× NVIDIA RTX PRO 6000 Blackwell Max-Q 96GB, BF16.";
    return typeRaw(p.raw, id).then(function (ok) {
      if (!ok) return false;
      return renderResult({
        input: p.text, verdict: parsed.verdict, head: parsed.head, spans: parsed.spans, cues: p.cues, cueClass: p.cueClass,
        decide: p.decide, barMode: "acc", domain: p.decide.legal_domain, why: p.why, act: p.act || "MASK", safe: p.safe,
        prov: "<b>Example</b> · output we wrote in Zelo's format, not a model call · " + esc(sp.name) + " p50 " + sp.p50 + " ms batched (bs=24)" + (sp.bs1 ? ", " + sp.bs1 + " ms single request" : "") + " from test receipts",
        meter: meterFor(parsed.verdict, ranges(p.text, parsed.spans).length)
      }, id);
    });
  }
  function replayVision(id) {
    var s = SAMPLES[S.sample];
    offlineOrigin();
    setRawLabel("Recorded output · vision check receipt");
    hud({ ttft: "—", total: "not recorded", speed: "—", mode: "Vision · 333.5M tower" });
    el.hud.total.title = "The vision gate receipt does not record per-image latency.";
    beat("decide", "skip", "text track"); beat("laws", "skip", "—");
    return typeRaw(s.ans + (s.cut ? "…" : ""), id).then(function (ok) {
      if (!ok) return false;
      return wait(0, id);
    }).then(function (ok) {
      if (!ok) return false;
      setVerdict("VISION", "v-vision", s.line, "<b>Recorded</b> · the answer weunfold/zelo gave in its vision check (" + esc(s.kind) + ")" + (s.cut ? " · receipt keeps the first 80 characters" : ""));
      barsAlt("The 7-question readout is a text track. The vision check asks open questions about ten synthetic rendered-text images instead: <b>10/10</b> passed, <b>6/6</b> general (OCR, visual math, VQA), <b>4/4</b> personal-data spotting. A regression check, not a document benchmark.");
      drawSample(S.sample, "on");
      beat("extract", "done", s.pii.length ? s.found.length + " value" + (s.found.length > 1 ? "s" : "") + " read" : "no PII", "var(--c-person)");
      setLaws(null, null, s.pii.length ? "Personal data in images is still personal data under the LGPD; read it, then mask or route it like text." : "Nothing personal in this image: the tower simply reads it.");
      var html = esc(s.ans).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
      s.found.forEach(function (f) {
        var p = s.pii.filter(function (x) { return x[1].indexOf(f) === 0; })[0], c = p ? cat(p[2]) : ["other", "Read"];
        html = html.replace(esc(f), '<span class="sp cat-' + c[0] + ' in"><span class="sp-l">' + esc(c[1]) + "</span>" + esc(f) + "</span>");
      });
      setOut("Recorded answer", "Answer", "v-vision", html + (s.cut ? '<span class="muted">…</span>' : ""), s.ans, "var(--c-person)");
      beat("act", "done", "answer", "var(--c-person)");
      setMeter("good", String(s.found.length), s.pii.length ? "personal value" + (s.found.length > 1 ? "s" : "") + " found in pixels, ready to mask" : "value read · no personal data");
      return true;
    });
  }

  // ---------- local format preview (custom text, offline) ----------
  function cpfOk(d) {
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    for (var t = 9; t < 11; t++) { var s = 0; for (var i = 0; i < t; i++) s += +d[i] * (t + 1 - i); if (((s * 10) % 11) % 10 !== +d[t]) return false; }
    return true;
  }
  function luhn(d) { var s = 0, alt = false; for (var i = d.length - 1; i >= 0; i--) { var n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; }
  function localScan(text) {
    var found = [], taken = [];
    function add(re, type, check) {
      var m; re.lastIndex = 0;
      while ((m = re.exec(text))) {
        var a = m.index, b = a + m[0].length;
        if (taken.some(function (r) { return a < r[1] && b > r[0]; })) continue;
        if (check && !check(m[0])) continue;
        taken.push([a, b]); found.push({ type: type, text: m[0] });
      }
    }
    add(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "email");
    add(/\b(?:sk|pk|rk)[-_](?:live|test)[-_][A-Za-z0-9]{8,}\b|\bAKIA[0-9A-Z]{16}\b|\bghp_[A-Za-z0-9]{20,}\b/g, "api_key");
    add(/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, "cnpj");
    // a punctuated 000.000.000-00 is a CPF by format (the demo's synthetic ones fail the checksum on purpose);
    // a bare 11-digit run only counts when its checksum holds
    add(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "cpf", function (s) { return /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(s) || cpfOk(s.replace(/\D/g, "")); });
    add(/\b(?:\d[ -]?){13,19}\b/g, "credit_card", function (s) { var d = s.replace(/\D/g, ""); return d.length >= 13 && luhn(d); });
    add(/(?:\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/g, "phone");
    return found;
  }
  function renderLocal(id) {
    var text = el.ta.value, spans = localScan(text), m = mask(text, spans);
    setOrigin("local", "Local preview · not Zelo", "Regex in your browser. The live model is connecting");
    setRawLabel("Local preview · not Zelo");
    hud({ ttft: "—", total: "—", speed: "—", mode: "Format regex" });
    el.raw.textContent = "(no model call: client-side format preview)";
    return wait(500, id).then(function (ok) {
      if (!ok) return false;
      showView(readback(text, ranges(text, spans), "on"));
      resetBeats("skip", "needs model");
      beat("extract", "done", spans.length + " format match" + (spans.length === 1 ? "" : "es"), "var(--text-muted)");
      setVerdict("PREVIEW", "v-preview", spans.length ? "Format patterns found: CPF, CNPJ, e-mail, phone, card (Luhn), keys." : "No format patterns found.", "<b>Local</b> · regex in your browser, not the model. Names, context, laws and urgency need the live 4.54B model.");
      setBars(null, "none"); setLaws(null, null, "Semantic triage, the 7 questions and legal routing only run on the live model.");
      setOut("Format-masked preview", "Preview", "v-none", m.html, m.plain, "var(--line)");
      setMeter(spans.length ? "" : "", String(spans.length), spans.length ? "format matches masked locally · names and context need the live model" : "format matches · this says nothing about names or context");
      return true;
    });
  }

  // ---------- live ----------
  function callLive(payload, onDelta) {
    var ctrl = window.AbortController ? new AbortController() : null, t0 = performance.now(), ttft = null, tHead = null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 25000) : null;
    function done(x) { if (timer) clearTimeout(timer); return x; }
    return fetch(API, {
      method: "POST", cache: "no-store", credentials: "same-origin", signal: ctrl ? ctrl.signal : undefined,
      headers: { "Content-Type": "application/json", Accept: "text/event-stream, application/json" }, body: JSON.stringify(payload)
    }).then(function (res) {
      tHead = performance.now() - t0;
      if (res.status === 429) { var ra = parseInt(res.headers.get("Retry-After"), 10); throw { kind: "rate", retry: isNaN(ra) ? 30 : ra }; }
      if (res.status === 502 || res.status === 504 || res.status === 500) throw { kind: "error", status: res.status };
      if (!res.ok) throw { kind: "unavailable", status: res.status };
      var ct = res.headers.get("content-type") || "";
      if (/text\/event-stream/.test(ct) && res.body && res.body.getReader) {
        var reader = res.body.getReader(), dec = new TextDecoder(), buf = "", raw = "", result = null, meta = null;
        return (function pump() {
          return reader.read().then(function (chunk) {
            if (chunk.done) return { raw: raw, result: result, meta: meta };
            buf += dec.decode(chunk.value, { stream: true });
            var lines = buf.split(/\r?\n/); buf = lines.pop();
            for (var i = 0; i < lines.length; i++) {
              var line = lines[i]; if (line.indexOf("data:") !== 0) continue;
              var data = line.slice(5).trim(); if (!data || data === "[DONE]") continue;
              var ev; try { ev = JSON.parse(data); } catch (e) { continue; }
              if (ev.type === "meta") meta = ev;
              else if (ev.type === "delta" && typeof ev.text === "string") { if (ttft == null) ttft = performance.now() - t0; raw += ev.text; onDelta(raw); }
              else if (ev.type === "result") result = ev;
              else if (ev.type === "error") throw { kind: ev.code === "zelo_unconfigured" || ev.code === "vision_unavailable" ? "unavailable" : "error", status: ev.code };
              else if (ev.type === "done") { try { reader.cancel(); } catch (e) {} return { raw: raw, result: result, meta: meta }; }
            }
            return pump();
          });
        })().then(function (r) { r.ttft = ttft; r.elapsed = performance.now() - t0; return done(r); });
      }
      if (/application\/json/.test(ct)) return res.json().then(function (j) {
        if (j && j.error) throw { kind: /unconfigured|unavailable/.test(j.error) ? "unavailable" : "error", status: j.error };
        return done({ raw: j.raw || j.output || "", result: j, meta: null, ttft: null, head: tHead, elapsed: performance.now() - t0 });
      });
      throw { kind: "unavailable", status: "not an API response" };
    }).catch(function (e) { done(); if (e && e.kind) throw e; throw { kind: S.live ? "error" : "unavailable", status: e && e.name === "AbortError" ? "timeout" : "network" }; });
  }
  // whatever the proxy returns (structured result, raw text, or both) → the panel's shape
  function fromLive(r, text) {
    var j = r.result || {}, parsed = parseZelo(j.raw || r.raw || ""), verdict = String(j.verdict || parsed.verdict || "OTHER").toUpperCase();
    var spans = (Array.isArray(j.spans) ? j.spans : parsed.spans).map(function (s) { return { type: s.type || s.label || s.entity || "pii", text: s.text || s.value || s.span || "" }; }).filter(function (s) { return s.text; });
    var decide = null, dsrc = j.decide || j.decisions;
    if (dsrc && typeof dsrc === "object") {
      decide = {};
      Object.keys(dsrc).forEach(function (k) {
        var d = dsrc[k], ans = d && typeof d === "object" ? (d.answer != null ? d.answer : d.label) : d, p = d && typeof d === "object" ? (d.p != null ? d.p : d.prob != null ? d.prob : d.confidence) : null;
        if (p != null && p <= 1) p = p * 100; decide[k] = { answer: ans, p: p };
      });
    }
    if (!decide) decide = { verdict: { answer: verdict, p: null } };
    var domain = j.legal_domain || (decide.legal_domain && decide.legal_domain.answer) || (Array.isArray(j.laws) && j.laws[0] && (j.laws[0].id || j.laws[0])) || null;
    var act = String(j.action || (verdict === "OK" ? "OK" : verdict === "MASK" ? "MASK" : "")).toUpperCase();
    return {
      input: text, verdict: verdict, head: parsed.head || verdict, spans: spans, decide: decide, barMode: Object.keys(decide).some(function (k) { return decide[k].p != null; }) ? "prob" : "none",
      domain: domain, why: j.rationale || j.why || "", act: act, safe: j.safe_text || j.rewrite || j.reply || "",
      prov: "<b class=\"live\">Live</b> · weunfold/zelo on cloud GPU · measured in your browser", meter: meterFor(verdict, spans.length)
    };
  }
  function liveHud(r, j, mode) {
    j = j || {};
    var tokens = j.tokens || j.completion_tokens, tps = j.tok_per_s || (tokens && r.elapsed ? tokens / (r.elapsed / 1000) : null);
    hud({ ttft: (r.ttft != null ? fmtMs(r.ttft) : j.ttft_ms != null ? fmtMs(j.ttft_ms) : "—") + tag("Live", true), total: fmtMs(r.elapsed) + tag("Live", true), speed: tps ? Math.round(tps) + " tok/s" : "—", mode: mode });
    el.hud.total.title = "Measured in your browser, network included." + (j.elapsed_ms != null ? " Server reports " + fmtMs(j.elapsed_ms) + "." : "");
  }

  // capability check: true / false from status.json, null when there is no status route (then the POST decides)
  var STATUS = wb.getAttribute("data-zelo-status") || API.replace(/\/[^/]*$/, "/status.json"), statusP = null;
  function liveStatus() {
    if (!statusP) statusP = fetch(STATUS, { cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" } }).then(function (r) {
      if (!r.ok || !/json/.test(r.headers.get("content-type") || "")) return null;
      return r.json().then(function (j) { return j && typeof j.live === "boolean" ? j.live : null; });
    }).catch(function () { return null; });
    return statusP;
  }

  // ---------- run ----------
  function run(reveal) {
    if (!S.on) { renderOff(); if (reveal === true) revealResult(); return; }
    if (Date.now() < S.rateUntil) return;
    var id = ++S.runId, p = PRESETS[S.preset], text = el.ta.value.trim();
    if (!p.vision && !text) { setMeter("", "—", "Type something first."); return; }
    S.running = true; el.run.disabled = true;
    clearOutput("Inspecting…"); el.raw.textContent = ""; inLabel();
    if (!p.vision) showEditor(false);
    scan(true); beat("decide", "run");
    if (p.vision && !S.upload) drawSample(S.sample);
    var custom = !p.vision && el.ta.value !== p.text;
    var attempt = S.live === false ? Promise.reject({ kind: "unavailable", cached: true }) : liveStatus().then(function (st) {
      // a build without the proxy ships status.json {"live": false}: go straight to replay, no failing request
      if (st === false && !S.force) throw { kind: "unavailable", cached: true };
      S.force = false;
      setOrigin("checking", "Calling live endpoint", "POST " + API);
      var payload = p.vision
        ? { text: el.qa.value.trim() || UPLOAD_Q, image: S.upload ? S.upload.url : el.canvas.toDataURL("image/png"), locale: "pt-BR", arm: "zelo-v3" }
        : { text: el.ta.value, locale: p.lang === "EN" ? "en" : "pt-BR", direction: p.dir, arm: "zelo-v3" };
      return callLive(payload, function (raw) { if (id === S.runId) el.raw.textContent = raw; });
    });
    attempt.then(function (r) {
      if (id !== S.runId) return;
      S.live = true; try { sessionStorage.removeItem(OFFLINE_KEY); } catch (e) {}
      setOrigin("live", "Live · cloud GPU", "weunfold/zelo via " + API);
      setRawLabel("Raw model output · live");
      el.raw.textContent = (r.result && (r.result.raw || r.result.output || r.result.answer)) || r.raw || "(structured result)";
      if (p.vision) {
        var ans = (r.result && (r.result.answer || r.result.text || r.result.raw)) || r.raw || "";
        liveHud(r, r.result, "Vision · 333.5M tower");
        resetBeats("skip", "—"); beat("extract", "done", "answer", "var(--c-person)"); beat("act", "done", "answer", "var(--c-person)");
        setVerdict("VISION", "v-vision", "Live answer about your image", "<b class=\"live\">Live</b> · weunfold/zelo on cloud GPU · measured in your browser");
        barsAlt("The 7-question readout is a text track; images get an open answer.");
        setOut("Live answer", "Answer", "v-vision", esc(ans).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"), ans, "var(--c-person)");
        setMeter("good", "Live", "answer from the model");
        return true;
      }
      var res = fromLive(r, el.ta.value);
      liveHud(r, r.result, res.verdict === "OK" ? "1-token OK" : res.act === "REWRITE" || res.act === "REPLY" ? "Guard + " + res.act.toLowerCase() : "Guard · extract");
      return renderResult(res, id);
    }, function (e) {
      if (id !== S.runId) return;
      if (e.kind === "rate") {
        S.rateUntil = Date.now() + e.retry * 1000;
        (function tick() {
          var left = Math.ceil((S.rateUntil - Date.now()) / 1000);
          if (left > 0) { setOrigin("rate", "Rate limit reached", "Try again in " + left + "s. Your text is still in the box."); el.run.disabled = true; setTimeout(tick, 1000); }
          else { el.run.disabled = false; setOrigin("live", "Live · cloud GPU", "Ready again"); }
        })();
        resetBeats("idle"); setMeter("", "—", "Rate limited: nothing was inspected.");
        return false;
      }
      if (e.kind === "error" && S.live) {
        setOrigin("error", "Live endpoint error", "The model didn't answer (" + e.status + "). Nothing was faked; try again.");
        resetBeats("idle"); setMeter("", "—", "No result: the live call failed.");
        return false;
      }
      S.live = false; try { sessionStorage.setItem(OFFLINE_KEY, "1"); } catch (x) {}
      if (p.vision) {
        if (S.upload) {
          offlineOrigin(); hud({ mode: "Vision · 333.5M tower" }); resetBeats("skip", "waiting");
          setVerdict("WAITING", "v-preview", "Your image stays in the box until the live model is reachable.", "<b>Not run</b> · no fake OCR, ever");
          barsAlt("Live omni-modal inspection of your own image starts once the cloud endpoint is bound. Try one of the four synthetic samples to see answers the model actually gave in its vision check.");
          setOut("Not run", "—", "v-none", '<span class="muted">Waiting for the live endpoint.</span>', "", null);
          setMeter("", "—", "waiting for the live endpoint");
          el.raw.textContent = "(no model call)";
          return false;
        }
        return replayVision(id);
      }
      return custom ? renderLocal(id) : replay(id);
    }).then(function () {
      if (id !== S.runId) return;
      S.running = false; if (Date.now() >= S.rateUntil) el.run.disabled = false; scan(false);
      if (reveal === true) revealResult();
    }, function () { if (id === S.runId) { S.running = false; el.run.disabled = false; scan(false); } });
  }

  // ---------- choosing a situation ----------
  function choose(id, autorun) {
    S.preset = id; S.runId++; S.running = false; el.run.disabled = Date.now() < S.rateUntil;
    el.presets.forEach(function (b, index) {
      var active = b.getAttribute("data-preset") === id;
      b.setAttribute("aria-pressed", active ? "true" : "false");
      if (!active) return;
      progress.textContent = (index + 1) + " / " + el.presets.length;
      if (PHONE.matches && autorun !== false) {
        var strip = b.parentElement, left = b.offsetLeft - el.presets[0].offsetLeft;
        strip.scrollTo({ left: left - (strip.clientWidth - b.offsetWidth) / 2, behavior: REDUCE ? "instant" : "smooth" });
      }
    });
    var p = PRESETS[id];
    el.media.hidden = !p.vision; el.count.hidden = !!p.vision;
    if (p.vision) { el.ta.hidden = true; el.view.hidden = true; el.edit.hidden = true; if (!S.upload) selectSample(S.sample); }
    else { el.ta.value = p.text; count(); showEditor(false); }
    inLabel(); clearOutput(); scan(false);
    if (autorun !== false) run();
  }

  // ---------- events ----------
  el.presets.forEach(function (b) { b.addEventListener("click", function () { choose(b.getAttribute("data-preset")); }); });
  el.run.addEventListener("click", function () { run(true); });
  el.edit.addEventListener("click", function () { showEditor(true); });
  el.view.addEventListener("click", function () { showEditor(true); });
  el.view.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showEditor(true); } });
  el.ta.addEventListener("input", function () { count(); inLabel(); S.runId++; S.running = false; el.run.disabled = Date.now() < S.rateUntil; clearOutput("Edited. Run it to inspect your text."); });
  el.ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(); } });
  el.qa.addEventListener("input", growQuestion);
  el.sw.addEventListener("click", function () {
    S.on = !S.on; el.sw.setAttribute("aria-checked", S.on ? "true" : "false");
    if (S.on) run(); else renderOff();
  });
  el.retry.addEventListener("click", function () { S.live = null; S.force = true; statusP = null; try { sessionStorage.removeItem(OFFLINE_KEY); } catch (e) {} run(); });
  el.samples.forEach(function (b) { b.addEventListener("click", function () { selectSample(b.getAttribute("data-sample")); if (S.on) run(); else renderOff(); }); });
  el.file.addEventListener("change", function () { takeFile(el.file.files && el.file.files[0]); el.file.value = ""; });
  ["dragenter", "dragover"].forEach(function (t) { el.stage.addEventListener(t, function (e) { e.preventDefault(); el.stage.classList.add("is-drop"); }); });
  ["dragleave", "drop"].forEach(function (t) { el.stage.addEventListener(t, function (e) { e.preventDefault(); el.stage.classList.remove("is-drop"); if (t === "drop") takeFile(e.dataTransfer && e.dataTransfer.files[0]); }); });
  document.addEventListener("paste", function (e) {
    if (S.preset !== "vision" || !e.clipboardData) return;
    var items = Array.prototype.slice.call(e.clipboardData.items || []).filter(function (i) { return /^image\//.test(i.type); });
    if (items.length) { e.preventDefault(); takeFile(items[0].getAsFile()); }
  });
  function copyButton(button, content) {
    var original = button.textContent, timer;
    button.addEventListener("click", function () {
      var value = content();
      if (!value || !navigator.clipboard) return;
      navigator.clipboard.writeText(value).then(function () {
        clearTimeout(timer); button.textContent = "Copied";
        timer = setTimeout(function () { button.textContent = original; }, 1400);
      }, function () {});
    });
  }
  copyButton(el.copy, function () { return S.safe; });

  function mobileEditorial() {
    var narrow = matchMedia("(max-width: 640px)");
    qa(".recipe, #limits .panels", document).forEach(function (group) {
      Array.from(group.children).forEach(function (card, i) {
        var heading = card.firstElementChild, button = document.createElement("button");
        button.type = "button"; button.className = "appendix-toggle";
        button.setAttribute("aria-expanded", String(i === 0));
        function layout() {
          if (narrow.matches) {
            button.append.apply(button, Array.from(heading.childNodes));
            heading.append(button);
          } else if (button.parentNode) {
            button.replaceWith.apply(button, Array.from(button.childNodes));
          }
        }
        button.addEventListener("click", function () {
          button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") === "false"));
        });
        narrow.addEventListener("change", layout); layout();
      });
    });
    var splitTable = q("#splits table", document);
    var columns = Array.from(splitTable.tHead.rows[0].cells);
    Array.from(splitTable.tBodies[0].rows).forEach(function (row) {
      Array.from(row.cells).slice(1).forEach(function (cell, i) { cell.dataset.label = columns[i + 1].textContent; });
    });
    var table = q("#scoreboard .table-wrap", document), cue = document.createElement("p");
    cue.className = "table-cue"; cue.textContent = "Swipe table →"; table.before(cue);
    watchScroll(table, table);
    qa("#quickstart pre.code", document).forEach(function (pre) {
      var frame = document.createElement("div"), button = document.createElement("button");
      frame.className = "code-frame"; button.className = "code-copy";
      button.type = "button"; button.textContent = "Copy";
      pre.before(frame); frame.append(pre, button);
      copyButton(button, function () { return pre.querySelector("code").textContent; });
      watchScroll(pre, frame);
    });
  }

  // start: the first situation runs at once (live when the endpoint answers, replay otherwise)
  mobileWorkbench();
  mobileEditorial();
  if (S.live === false) offlineOrigin();
  choose("whatsapp", false);
  // fonts change the canvas text metrics; redraw the sample once they are in
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (S.preset === "vision" && !S.upload) drawSample(S.sample); });
  run();
})();
