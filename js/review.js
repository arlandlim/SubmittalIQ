/* SubmittalIQ — Review a submittal (Option C): 4-step guided review ending in a comment sheet. */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const A = () => window.SIQApp;
  const esc = (s) => A().esc(s);

  const SUB_TYPES = ['Material / product data', 'Shop drawings', 'O&M manual', 'Method statement', 'Test report / certificates', 'Calculations', 'Samples / mock-up', 'As-built drawings', 'Other'];
  const DISCIPLINES = ['Architectural', 'Structural', 'Civil', 'MEP — HVAC', 'MEP — Plumbing & drainage', 'MEP — Fire protection', 'Electrical', 'ELV / low current', 'Landscape', 'Interior / fit-out', 'Other'];
  const TYPE_HINTS = {
    'Material / product data': 'product data manufacturer materials approved performance samples',
    'Shop drawings': 'shop drawings dimensions details coordination clearances connections',
    'O&M manual': 'operation maintenance manuals closeout spare parts warranty maintenance schedule',
    'Method statement': 'method statement procedure execution installation sequence safety',
    'Test report / certificates': 'test certificates testing commissioning results',
    'Calculations': 'calculations design criteria loads sizing',
    'Samples / mock-up': 'samples mock-up approval finish',
    'As-built drawings': 'as-built records drawings',
    'Other': ''
  };
  const STEPS = ['Upload documents', 'Review setup', 'AI findings', 'Comment sheet & export'];
  const SEV = ['Major', 'Minor', 'Note'];
  const R = { list: [], cur: null, busy: false };

  /* ---------------- data ---------------- */
  function S() { return A().S; }
  function newReview() {
    const s = S();
    const subs = s.docs.filter((d) => d.type === 'Submittal');
    const latest = subs[subs.length - 1];
    const meta = latest ? sampleMeta(latest) : {};
    return {
      id: DB.uid('rev'), projectId: s.project.id, created: Date.now(), updated: Date.now(), step: 0,
      ref: meta.ref || '', title: meta.title || '', rev: meta.rev || '0', subType: meta.type || 'O&M manual', discipline: meta.discipline || 'MEP — HVAC', contractor: meta.contractor || '',
      submittalDocIds: latest ? [latest.id] : [], checkDocIds: s.docs.filter((d) => d.type !== 'Submittal' && d.type !== 'Correspondence').map((d) => d.id),
      focus: '', tone: 'Polite / Diplomatic', model: s.settings.model === 'compare' ? 'search' : (s.settings.model || 'search'), crossModel: '',
      reviewer: s.settings.reviewer || '', comments: [], code: '', aiCode: '', codeReason: '', summary: '', sources: ''
    };
  }
  function sampleMeta(doc) {
    const sd = (window.SampleProject.docs || []).find((d) => d.short === doc.short && d.submittal);
    if (sd) return sd.submittal;
    const n = doc.name.replace(/\.[a-z0-9]+$/i, '');
    const ref = (n.match(/\b[A-Z]{2,5}[-_ ][A-Z]{2,5}[-_ ]?\d{2,5}\b/) || n.match(/\bSUB[-_ ]?\d+\b/i) || [''])[0];
    return { ref: ref.replace(/_/g, '-'), title: n.replace(ref, '').replace(/^[\s\-_–]+/, '').trim() || n };
  }
  async function save() { if (!R.cur) return; R.cur.updated = Date.now(); await DB.put('reviews', R.cur); const i = R.list.findIndex((x) => x.id === R.cur.id); if (i < 0) R.list.unshift(R.cur); else R.list[i] = R.cur; }
  async function load() {
    R.list = (await DB.byProject('reviews', S().project.id)).sort((a, b) => b.updated - a.updated);
    R.cur = R.list[0] || newReview();
  }
  const docById = (id) => S().docs.find((d) => d.id === id);
  const clauseById = (id) => S().byId[id];

  /* ---------------- engine ---------------- */
  function submittalUnits(rv) {
    const units = [];
    rv.submittalDocIds.forEach((id) => { const d = docById(id); if (d) (d.clauses || []).forEach((c) => { if ((c.text || '').trim() || c.title) units.push({ c, d }); }); });
    return units;
  }
  function topTerms(text, n) {
    const f = {}; Search.tokens(text).forEach((t) => { if (t.length > 3 && !/^\d+$/.test(t)) f[t] = (f[t] || 0) + 1; });
    return Object.keys(f).sort((a, b) => f[b] - f[a]).slice(0, n);
  }
  function findRequirements(rv, units) {
    const s = S(); const lim = (s.settings.maxExcerpts || 12) + 4;
    const allow = (c) => rv.checkDocIds.includes(c.docId) && (c.text || '').length > 25;
    const subText = units.map((u) => u.c.title + ' ' + u.c.text).join(' ');
    const q1 = [rv.title, rv.subType, rv.discipline, rv.focus, topTerms(subText, 25).join(' ')].join(' ');
    const q2 = [TYPE_HINTS[rv.subType] || '', rv.title, rv.focus].join(' ');
    const q3 = 'review of contractor documents status code approved revise resubmit';
    const seen = new Map();
    [[q1, lim], [q2, 8], [q3, 2]].forEach(([q, l]) => s.index.search(q, { limit: l, filter: allow }).forEach((r) => { const prev = seen.get(r.clause.id); if (!prev || prev < r.score) seen.set(r.clause.id, r.score); }));
    // amendments with the same clause number
    Array.from(seen.keys()).forEach((id) => {
      const c = clauseById(id); if (/§|^p\./.test(c.ref)) return;
      s.clauses.forEach((x) => { if (!seen.has(x.id) && allow(x) && A().num(x) === A().num(c) && !/§/.test(x.ref)) seen.set(x.id, seen.get(id) * 0.9); });
    });
    return Array.from(seen.entries()).sort((a, b) => b[1] - a[1]).slice(0, lim + 4).map(([id]) => clauseById(id));
  }
  function pickSubmittal(units, reqs) {
    const reqTok = new Set(Search.tokens(reqs.map((c) => c.title + ' ' + c.text).join(' ')));
    const scored = units.map((u, i) => {
      const toks = Search.tokens(u.c.title + ' ' + u.c.text);
      const hit = toks.filter((t) => reqTok.has(t)).length;
      return { u, i, score: (i < 2 ? 1000 : 0) + hit / Math.sqrt(toks.length + 4) };
    }).sort((a, b) => b.score - a.score);
    let total = 0; const out = [];
    scored.forEach((x) => { const len = Math.min(1200, x.u.c.text.length + 60); if (total + len < 18000 && out.length < 24) { out.push(x); total += len; } });
    return out.sort((a, b) => a.i - b.i).map((x) => x.u);
  }

  function buildPrompt(rv, reqs, subs) {
    const s = S(); const codes = s.settings.codes;
    const system = [
      'You are a senior consultant reviewing a contractor submittal against the contract documents on a construction project.',
      'Compare the SUBMITTAL extracts [S#] with the CONTRACT requirement extracts [C#]. Identify where the submittal does not comply, is incomplete, or needs clarification.',
      'Use ONLY the extracts provided. Do not invent requirements. Every comment must cite at least one [C#] requirement it is based on.',
      'Write each comment as a review comment addressed to the Contractor, tone: ' + rv.tone + '. Be specific about what must be provided or corrected.',
      'Severity: "Major" = non-compliance that prevents approval; "Minor" = must be corrected but approval may proceed with comments; "Note" = clarification or advice.',
      'Approval codes: A = ' + codes.A + '; B = ' + codes.B + '; C = ' + codes.C + '; D = ' + codes.D + '. Suggest one code.',
      'Where documents conflict, the order of precedence is: ' + (s.project.precedence || []).join(' > ') + '.',
      'Reply with JSON only, no other text, in exactly this shape:',
      '{"summary":"2-3 sentence overall assessment","code":"A|B|C|D","codeReason":"one sentence","comments":[{"comment":"text","refs":["C1"],"evidence":["S2"],"severity":"Major|Minor|Note"}]}',
      'Give between 3 and 15 comments, most important first. If the submittal fully complies, return an empty comments list and code A.'
    ].join('\n');
    const head = 'SUBMITTAL: ' + (rv.ref || '(no ref)') + ' Rev ' + (rv.rev || '0') + ' — ' + (rv.title || '') + '\nType: ' + rv.subType + ' · Discipline: ' + rv.discipline + (rv.contractor ? ' · Contractor: ' + rv.contractor : '') + (rv.focus ? '\nReviewer focus: ' + rv.focus : '');
    const cx = reqs.map((c, i) => { const d = A().docOf(c); return '[C' + (i + 1) + '] ' + d.short + ' (' + d.type + ') ' + A().refLabel(c) + (c.title ? ' "' + c.title + '"' : '') + ' — p.' + c.page + '\n' + c.text.slice(0, 1500); }).join('\n\n');
    const sx = subs.map((u, i) => '[S' + (i + 1) + '] ' + u.d.short + ' ' + (u.c.title || '') + ' — p.' + u.c.page + '\n' + u.c.text.slice(0, 1200)).join('\n\n');
    const user = head + '\n\nCONTRACT REQUIREMENTS:\n\n' + cx + '\n\nSUBMITTAL EXTRACTS:\n\n' + sx;
    return { system, user, full: system + '\n\n' + user };
  }

  function parseReply(text, reqs, subs, source) {
    let data = null;
    const t = (text || '').replace(/```(?:json)?/gi, '');
    const a = t.indexOf('{'); const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) { try { data = JSON.parse(t.slice(a, b + 1)); } catch (e) { data = null; } }
    if (!data) {
      // Fallback: numbered or bulleted lines become comments.
      const lines = t.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^(\d+[.)]|[-*•])\s+/.test(l));
      data = { summary: '', code: (t.match(/\bCode\s+([ABCD])\b/i) || [])[1] || '', comments: lines.map((l) => ({ comment: l.replace(/^(\d+[.)]|[-*•])\s+/, ''), severity: /major|non-?complian|reject/i.test(l) ? 'Major' : 'Minor' })) };
    }
    const comments = (data.comments || []).map((c) => {
      let txt = String(c.comment || c.text || '').trim();
      const refsRaw = [].concat(c.refs || [], (txt.match(/\bC\d+\b/g) || []));
      const refs = []; let bad = 0;
      refsRaw.forEach((r) => { const n = parseInt(String(r).replace(/\D/g, ''), 10); if (n >= 1 && n <= reqs.length) { if (!refs.includes(reqs[n - 1].id)) refs.push(reqs[n - 1].id); } else bad++; });
      const ev = [].concat(c.evidence || []).map((r) => { const n = parseInt(String(r).replace(/\D/g, ''), 10); return subs[n - 1] ? 'p.' + subs[n - 1].c.page : null; }).filter(Boolean);
      txt = txt.replace(/\s*\[(?:C|S)\d+\](?:\s*\[(?:C|S)\d+\])*/g, '').trim();
      const sev = SEV.find((x) => x.toLowerCase() === String(c.severity || '').toLowerCase()) || 'Minor';
      return { id: DB.uid('cm'), text: txt, refs, evidence: Array.from(new Set(ev)).join(', '), severity: sev, keep: true, source, unverified: !refs.length || bad > 0 };
    }).filter((c) => c.text);
    return { summary: String(data.summary || ''), code: String(data.code || '').toUpperCase().replace(/[^ABCD]/g, '').slice(0, 1), codeReason: String(data.codeReason || ''), comments };
  }

  /* No-AI check: look for each requirement's key phrases in the submittal text. */
  function keywordCheck(rv, reqs, units) {
    const subTokens = Search.tokens(units.map((u) => u.c.title + ' ' + u.c.text).join(' '));
    const bigrams = new Set(); for (let i = 0; i < subTokens.length - 1; i++) bigrams.add(subTokens[i] + ' ' + subTokens[i + 1]);
    const tokSet = new Set(subTokens);
    const comments = [];
    const SPEC = ['Specification', "Employer's Requirements", 'Addenda & Tender Queries', 'Drawings'];
    let pool = reqs.filter((c) => SPEC.includes(A().docOf(c).type));
    if (!pool.length) pool = reqs;
    pool = pool.filter((c) => !/^p\./.test(A().num(c)) && !/summary|general|scope|related doc|definition|review of contractor/i.test(c.title || '') && c.text.length > 40);
    const PROC = /\bsubmit\b|refer to|in accordance with|this section|\bdays?\b|\bweeks?\b|shall be submitted|^add\b|^delete\b/i;
    pool.slice(0, 10).forEach((c) => {
      const items = c.text.split(/\n|;|(?<=[a-z]),\s+(?:and\s+)?|\s+and\s+(?=[a-z]+\s+[a-z]+)|(?<=\.)\s+(?=[A-Z])/).map((x) => x.replace(/^[A-Z]\.\s*/, '').trim()).filter((x) => x.length > 8 && !PROC.test(x));
      const missing = [];
      items.forEach((it) => {
        const tk = Search.tokens(it).filter((t) => t.length > 2 && !/^\d+$/.test(t));
        if (tk.length < 3) return;
        const bg = []; for (let i = 0; i < tk.length - 1; i++) bg.push(tk[i] + ' ' + tk[i + 1]);
        const bgCov = bg.filter((x) => bigrams.has(x)).length / bg.length;
        const tkCov = tk.filter((x) => tokSet.has(x)).length / tk.length;
        if ((bgCov < 0.2 && tkCov < 0.6) || (bgCov === 0 && tkCov < 0.8)) missing.push({ it, sev: tkCov < 0.4 ? 'Major' : 'Minor' });
      });
      if (!missing.length) return;
      const d = A().docOf(c);
      const list = missing.slice(0, 4).map((m) => '“' + (m.it.length > 110 ? m.it.slice(0, 110) + '…' : m.it) + '”').join('; ');
      comments.push({ id: DB.uid('cm'), text: 'Please confirm compliance with ' + d.short + ' ' + A().refLabel(c) + (c.title ? ' (' + c.title + ')' : '') + '. The following could not be found in the submittal: ' + list + '.', refs: [c.id], evidence: '', severity: missing.some((m) => m.sev === 'Major') ? 'Major' : 'Minor', keep: true, source: 'Keyword check', unverified: false });
    });
    const code = comments.some((c) => c.severity === 'Major') ? 'C' : comments.length ? 'B' : 'A';
    return { summary: 'Automatic keyword check (no AI): ' + comments.length + ' requirement' + (comments.length === 1 ? '' : 's') + ' may not be covered by the submittal. Verify each item manually — this check looks for wording, not meaning.', code, codeReason: comments.length ? 'Based on possibly missing items.' : 'No missing wording detected.', comments };
  }

  function merge(primary, second, label2) {
    const out = primary.comments.slice();
    second.comments.forEach((c2) => {
      const match = out.find((c1) => c1.refs.some((r) => c2.refs.includes(r)));
      if (match) { if (!/Both|\+/.test(match.source)) match.source = match.source + ' + ' + label2; }
      else { c2.keep = false; c2.source = label2 + ' only'; out.push(c2); }
    });
    return out;
  }

  async function run() {
    const rv = R.cur; const s = S();
    if (!rv.submittalDocIds.length) { A().toast('Add or select the submittal first (step 1).', { error: true }); return go(0); }
    if (!rv.checkDocIds.length) { A().toast('Select at least one contract document to check against (step 1).', { error: true }); return go(0); }
    const units = submittalUnits(rv);
    const reqs = findRequirements(rv, units);
    if (!reqs.length) { A().toast('No related contract clauses found. Check the documents selected in step 1.', { error: true }); return; }
    const subs = pickSubmittal(units, reqs);
    rv.reqIds = reqs.map((c) => c.id); rv.subUnitIds = subs.map((u) => u.c.id);
    const label = modelLabel(rv.model);
    if (rv.model === 'search') {
      const res = keywordCheck(rv, reqs, units);
      Object.assign(rv, { summary: res.summary, aiCode: res.code, codeReason: res.codeReason, code: rv.code || res.code, comments: res.comments, sources: label });
      await save(); return go(2);
    }
    const prompt = buildPrompt(rv, reqs, subs);
    if (rv.model.startsWith('manual:')) { R.pending = { reqs, subs }; openPaste(prompt, rv.model.slice(7)); return; }
    R.busy = true; render();
    try {
      const calls = [AI.call(rv.model, s.settings, prompt)];
      if (rv.crossModel && rv.crossModel !== rv.model) calls.push(AI.call(rv.crossModel, s.settings, prompt).catch((e) => { A().toast(modelLabel(rv.crossModel) + ' cross-check failed: ' + e.message, { error: true, ms: 7000 }); return null; }));
      const [t1, t2] = await Promise.all(calls);
      const p1 = parseReply(t1, reqs, subs, AI.PROVIDERS[rv.model].label);
      let comments = p1.comments; let reason = p1.codeReason; let sources = label;
      if (t2) {
        const p2 = parseReply(t2, reqs, subs, AI.PROVIDERS[rv.crossModel].label);
        comments = merge(p1, p2, AI.PROVIDERS[rv.crossModel].label);
        sources += ', cross-checked by ' + modelLabel(rv.crossModel);
        if (p2.code && p2.code !== p1.code) reason += ' (' + AI.PROVIDERS[rv.crossModel].label + ' suggested Code ' + p2.code + '.)';
      }
      Object.assign(rv, { summary: p1.summary, aiCode: p1.code, codeReason: reason, code: p1.code || rv.code, comments, sources });
      await save(); R.busy = false; go(2);
    } catch (e) {
      R.busy = false; render();
      A().toast(label + ' could not complete the review: ' + e.message, { error: true, sticky: true });
    }
  }

  function modelLabel(m) {
    if (m === 'search') return 'Keyword check (no AI)';
    if (m && m.startsWith('manual:')) return AI.MANUAL[m.slice(7)].label + ' (copy-paste)';
    if (AI.PROVIDERS[m]) return AI.PROVIDERS[m].label + ' · ' + S().settings.providers[m].model;
    return m || '';
  }

  function openPaste(prompt, key) {
    const m = AI.MANUAL[key];
    $('#pastePrompt').value = prompt.full + '\n\n(Reply with the JSON only.)';
    $('#pasteReply').value = '';
    $('#pasteSite').textContent = 'Opens ' + m.site;
    $('#pasteTitle').textContent = 'Copy-paste review · ' + m.label;
    S().pendingPaste = { key, review: true };
    A().openDialog('#dlgPaste');
  }
  async function finishPaste(text) {
    const rv = R.cur; const p = R.pending; if (!p) return false;
    const res = parseReply(text, p.reqs, p.subs, AI.MANUAL[rv.model.slice(7)].label);
    Object.assign(rv, { summary: res.summary, aiCode: res.code, codeReason: res.codeReason, code: res.code || rv.code, comments: res.comments, sources: modelLabel(rv.model) });
    R.pending = null; await save(); go(2); return true;
  }

  /* ---------------- rendering ---------------- */
  function go(step) { R.cur.step = step; save(); render(); window.scrollTo(0, 0); }

  function modelOptions(val, allowNone) {
    const conf = AI.configured(S().settings);
    let h = allowNone ? '<option value="">None</option>' : '<option value="search">Keyword check (no AI, offline)</option>';
    if (conf.length) h += '<optgroup label="Connected AI">' + conf.map((k) => '<option value="' + k + '">' + esc(modelLabel(k)) + '</option>').join('') + '</optgroup>';
    if (!allowNone) h += '<optgroup label="Copy-paste (your own account)">' + Object.keys(AI.MANUAL).map((k) => '<option value="manual:' + k + '">' + esc(AI.MANUAL[k].label) + '</option>').join('') + '</optgroup>';
    return h.replace('value="' + val + '"', 'value="' + val + '" selected');
  }
  const opt = (list, val) => list.map((x) => '<option' + (x === val ? ' selected' : '') + '>' + esc(x) + '</option>').join('');

  function renderSide() {
    const rv = R.cur;
    const steps = STEPS.map((n, i) => {
      const done = i < rv.step || (i === 2 && rv.comments.length && rv.step !== 2) ; const cur = i === rv.step;
      return '<li><button class="rv-step' + (cur ? ' cur' : '') + (done && !cur ? ' done' : '') + '" data-rgo="' + i + '"><span class="rv-num">' + (done && !cur ? '✓' : i + 1) + '</span><span>' + n + '</span></button></li>';
    }).join('');
    const recent = R.list.slice(0, 8).map((x) => '<button class="rv-recent' + (x.id === rv.id ? ' cur' : '') + '" data-ropen="' + x.id + '"><b>' + esc(x.ref || 'Untitled') + '</b> · ' + esc(x.title || '') + '<span>' + (x.code ? 'Code ' + x.code + ' · ' : '') + new Date(x.updated).toLocaleDateString() + '</span></button>').join('');
    $('#rvSide').innerHTML = '<ol class="rv-steps">' + steps + '</ol>' +
      '<button class="btn" data-ract="new" style="width:100%;justify-content:center">+ New review</button>' +
      '<div class="rv-recents"><div class="label">Recent reviews</div>' + (recent || '<div class="small muted">None yet.</div>') + '</div>';
  }

  function stepUpload() {
    const rv = R.cur; const s = S();
    const subs = s.docs.filter((d) => d.type === 'Submittal');
    const others = s.docs.filter((d) => d.type !== 'Submittal');
    return '<div class="rv-head"><div class="label">Step 1 of 4</div><h1>Upload documents</h1></div>' +
      '<div class="card"><div class="label" style="margin-bottom:8px">Submittal under review</div>' +
      '<button class="dropzone" data-ract="addsub" type="button"><b>Add submittal files</b>Drag &amp; drop or click — PDF, Word, Excel, PowerPoint (several files allowed)</button>' +
      (subs.length ? '<div class="rv-checks">' + subs.map((d) => '<label><input type="checkbox" data-rsub="' + d.id + '"' + (rv.submittalDocIds.includes(d.id) ? ' checked' : '') + '> <span class="tag">' + esc(d.short) + '</span> ' + esc(d.name) + ' <span class="small muted">· ' + (d.pageCount || 0) + ' pages</span></label>').join('') + '</div>' : '<div class="small muted" style="margin-top:8px">No submittals in this project yet.</div>') +
      '</div>' +
      '<div class="card"><div class="label" style="margin-bottom:8px">Check against these contract documents</div>' +
      (others.length ? '<div class="rv-checks">' + others.map((d) => '<label><input type="checkbox" data-rchk="' + d.id + '"' + (rv.checkDocIds.includes(d.id) ? ' checked' : '') + '> <span class="tag">' + esc(d.short) + '</span> ' + esc(d.name) + ' <span class="small muted">· ' + esc(d.type) + '</span></label>').join('') + '</div>' : '<div class="small muted">No contract documents yet — add them in <button class="linkbtn" data-mode="ask" style="color:var(--gold)">Ask the contract</button> (Add documents).</div>') +
      '<div class="actions" style="margin-top:10px"><button class="btn" data-ract="addcontract">Add contract documents</button></div></div>' +
      '<div class="card rv-grid">' +
      field('Submittal no.', '<input class="input" data-rf="ref" value="' + esc(rv.ref) + '" placeholder="e.g. SUB-MEP-001">') +
      field('Revision', '<input class="input" data-rf="rev" value="' + esc(rv.rev) + '">') +
      field('Title', '<input class="input" data-rf="title" value="' + esc(rv.title) + '" placeholder="e.g. Chiller O&amp;M Manual">', true) +
      field('Contractor (optional)', '<input class="input" data-rf="contractor" value="' + esc(rv.contractor) + '">', true) +
      '</div><div class="rv-nav"><span></span><button class="btn primary" data-rgo="1">Next: review setup →</button></div>';
  }
  function field(label, input, wide) { return '<label class="field' + (wide ? ' wide' : '') + '"><span class="small muted">' + label + '</span>' + input + '</label>'; }

  function stepSetup() {
    const rv = R.cur; const tones = ['Professional / Formal', 'Polite / Diplomatic', 'Concise / Direct', 'Assertive / Urgent', 'Collaborative / Inclusive', 'Informative / Objective (Neutral)', 'Friendly / Casual', 'Persuasive / Confident', 'Empathetic / Supportive', 'Academic / Analytical'];
    const conf = AI.configured(S().settings);
    return '<div class="rv-head"><div class="label">Step 2 of 4</div><h1>Review setup</h1></div>' +
      '<div class="card rv-grid">' +
      field('Submittal type', '<select class="input" data-rf="subType">' + opt(SUB_TYPES, rv.subType) + '</select>') +
      field('Discipline', '<select class="input" data-rf="discipline">' + opt(DISCIPLINES, rv.discipline) + '</select>') +
      field('Tone of comments', '<select class="input" data-rf="tone">' + opt(tones, rv.tone) + '</select>') +
      field('Reviewer', '<input class="input" data-rf="reviewer" value="' + esc(rv.reviewer) + '" placeholder="Your name">') +
      field('Anything to focus on? (optional)', '<textarea class="input" data-rf="focus" placeholder="e.g. check warranty period and wiring diagrams; compare with approved equipment schedule">' + esc(rv.focus) + '</textarea>', true) +
      '</div><div class="card rv-grid">' +
      field('AI that reviews', '<select class="input" data-rf="model">' + modelOptions(rv.model) + '</select>') +
      field('Cross-check with a second AI (optional)', '<select class="input" data-rf="crossModel"' + (conf.length < 2 ? ' disabled' : '') + '>' + modelOptions(rv.crossModel, true) + '</select>') +
      '<div class="note wide">' + (conf.length ? 'The AI receives only the related contract clauses and the relevant parts of the submittal. Every reference it gives is checked against your documents.' : 'No AI connected yet. <b>Keyword check</b> works offline and flags requirement wording missing from the submittal. For written comments, connect an AI in <button class="linkbtn" data-act="settings" style="color:var(--gold)">Settings</button> or pick a copy-paste option.') + '</div>' +
      '</div><div class="rv-nav"><button class="btn" data-rgo="0">← Back</button><button class="btn primary" data-ract="run"' + (R.busy ? ' disabled' : '') + '>' + (R.busy ? '<span class="spinner"></span> Reviewing…' : 'Run review →') + '</button></div>';
  }

  function refChips(c) {
    return c.refs.map((id) => { const cl = clauseById(id); return cl ? '<button class="refchip" data-rclause="' + id + '">' + esc(A().fullRef(cl)) + '</button>' : ''; }).join(' ');
  }
  function sevSelect(c) { return '<select class="sev sev-' + c.severity.toLowerCase() + '" data-rsev="' + c.id + '" aria-label="Severity">' + opt(SEV, c.severity) + '</select>'; }

  function stepFindings() {
    const rv = R.cur;
    if (R.busy) return '<div class="card"><span class="spinner"></span> Reviewing…</div>';
    const kept = rv.comments.filter((c) => c.keep).length;
    const rows = rv.comments.map((c, i) => '<tr class="' + (c.keep ? '' : 'off') + '">' +
      '<td class="no">' + (i + 1) + '<div class="mv"><button data-rup="' + c.id + '" aria-label="Move up">↑</button><button data-rdown="' + c.id + '" aria-label="Move down">↓</button></div></td>' +
      '<td><textarea class="cm-text" data-rtext="' + c.id + '" rows="3" aria-label="Comment ' + (i + 1) + '">' + esc(c.text) + '</textarea>' +
      '<div class="cm-meta">' + (c.source ? '<span>' + esc(c.source) + '</span>' : '') + (c.evidence ? '<span>Submittal ' + esc(c.evidence) + '</span>' : '') + (c.unverified ? '<span style="color:var(--warn)">⚠ reference not verified</span>' : '') + '</div></td>' +
      '<td>' + (refChips(c) || '<span class="small muted">—</span>') + '<button class="linkbtn" data-raddref="' + c.id + '">+ ref</button></td>' +
      '<td class="pg">' + esc(c.refs.map((id) => (clauseById(id) || {}).page).filter(Boolean).join(', ')) + '</td>' +
      '<td>' + sevSelect(c) + '</td>' +
      '<td class="keep"><label><input type="checkbox" data-rkeep="' + c.id + '"' + (c.keep ? ' checked' : '') + '><span class="hidden">Keep</span></label><button class="linkbtn danger" data-rdel="' + c.id + '" aria-label="Delete comment">✕</button></td></tr>').join('');
    return '<div class="rv-head"><div class="label">Step 3 of 4</div><h1>Review findings — ' + esc((rv.ref ? rv.ref + ' ' : '') + rv.title) + '</h1></div>' +
      '<div class="rv-chips"><span><b>Type:</b> ' + esc(rv.subType) + '</span><span><b>Discipline:</b> ' + esc(rv.discipline) + '</span><span><b>Checked against:</b> ' + rv.checkDocIds.length + ' documents</span><span><b>Tone:</b> ' + esc(rv.tone) + '</span><span><b>By:</b> ' + esc(rv.sources || '—') + '</span></div>' +
      (rv.summary ? '<div class="card"><div class="label" style="margin-bottom:6px">Summary</div>' + esc(rv.summary) + '</div>' : '') +
      (rv.comments.length ? '<div class="rv-table-wrap"><table class="rv-table"><thead><tr><th>No.</th><th>Comment (draft — edit freely)</th><th>Contract ref.</th><th>Page</th><th>Severity</th><th>Keep</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="card muted">No comments yet. Run the review in step 2, or add comments manually.</div>') +
      '<div class="actions"><button class="btn" data-ract="addcomment">+ Add comment</button><button class="btn" data-rgo="1">Re-run with other settings</button><span class="small muted" style="align-self:center">' + kept + ' of ' + rv.comments.length + ' comments kept · click a reference to read the clause</span></div>' +
      '<div class="rv-nav"><button class="btn" data-rgo="1">← Back</button><button class="btn primary" data-rgo="3">Build comment sheet →</button></div>';
  }

  function sheetMeta() {
    const rv = R.cur; const s = S(); const codes = s.settings.codes;
    return [['Project', s.project.name], ['Submittal no.', rv.ref || '—'], ['Revision', rv.rev || '0'], ['Title', rv.title || '—'], ['Type', rv.subType], ['Discipline', rv.discipline], ['Contractor', rv.contractor || '—'], ['Reviewed by', rv.reviewer || '—'], ['Review date', new Date().toLocaleDateString()], ['Approval code', rv.code ? rv.code + ' — ' + codes[rv.code] : 'Not selected']];
  }
  function keptRows() {
    return R.cur.comments.filter((c) => c.keep).map((c, i) => ({ no: i + 1, text: c.text, ref: c.refs.map((id) => clauseById(id) ? A().fullRef(clauseById(id)) : '').filter(Boolean).join('; '), page: c.refs.map((id) => (clauseById(id) || {}).page).filter(Boolean).join(', '), sev: c.severity }));
  }

  function stepSheet() {
    const rows = keptRows();
    return '<div class="rv-head"><div class="label">Step 4 of 4</div><h1>Comment sheet &amp; export</h1></div>' +
      '<div class="card sheet"><div class="sheet-title">CONSULTANT REVIEW COMMENT SHEET</div><div class="sheet-meta">' +
      sheetMeta().map(([k, v]) => '<div><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>').join('') + '</div>' +
      '<div class="rv-table-wrap"><table class="rv-table sheet-t"><thead><tr><th>No.</th><th>Comment</th><th>Contract reference</th><th>Page</th><th>Severity</th><th>Contractor response</th></tr></thead><tbody>' +
      (rows.length ? rows.map((r) => '<tr><td>' + r.no + '</td><td>' + esc(r.text) + '</td><td>' + esc(r.ref) + '</td><td>' + esc(r.page) + '</td><td>' + esc(r.sev) + '</td><td></td></tr>').join('') : '<tr><td colspan="6" class="muted">No comments kept.</td></tr>') +
      '</tbody></table></div></div>' +
      '<div class="rv-nav"><button class="btn" data-rgo="2">← Back to findings</button><span></span></div>';
  }

  function renderRight() {
    const rv = R.cur; const codes = S().settings.codes; const el = $('#rvRight');
    if (rv.step < 2) {
      el.innerHTML = '<div class="card"><div class="label" style="margin-bottom:8px">How it works</div><ol class="small" style="padding-left:18px;margin:0;line-height:1.7"><li>Add the submittal and pick the contract documents.</li><li>Choose type, discipline, tone and AI.</li><li>The AI drafts comments with contract references — edit, reorder or drop them.</li><li>Pick the approval code and export the comment sheet.</li></ol></div>';
      return;
    }
    el.innerHTML = '<div class="card"><div class="label" style="margin-bottom:6px">Approval code</div>' +
      (rv.aiCode ? '<div class="small muted" style="margin-bottom:8px">Suggested: <b style="color:var(--gold)">Code ' + esc(rv.aiCode) + '</b>' + (rv.codeReason ? ' — ' + esc(rv.codeReason) : '') + '</div>' : '') +
      '<fieldset class="codes"><legend class="hidden">Approval code</legend>' + ['A', 'B', 'C', 'D'].map((k) => '<label class="code' + (rv.code === k ? ' on' : '') + '"><input type="radio" name="rvcode" value="' + k + '"' + (rv.code === k ? ' checked' : '') + '> <b>' + k + '</b> — ' + esc(codes[k]) + '</label>').join('') + '</fieldset></div>' +
      '<div class="card"><div class="label" style="margin-bottom:8px">Export</div><div class="exp-list">' +
      '<button class="btn primary" data-rexp="xlsx">Comment sheet — Excel</button><button class="btn" data-rexp="docx">Response letter — Word</button><button class="btn" data-rexp="pdf">Review report — PDF</button><button class="btn" data-rexp="pptx">Summary slides — PowerPoint</button><button class="btn" data-rexp="copy">Copy all comments</button></div>' +
      '<div class="small muted" style="margin-top:8px">Copied comments paste straight into an Excel comment sheet (tab-separated).</div></div>' +
      '<form class="card rv-ask" data-rask><label class="hidden" for="rvAsk">Ask the contract</label><input class="input" id="rvAsk" placeholder="Ask the contract a follow-up…"><button class="btn" type="submit">Ask</button></form>';
  }

  function render() {
    if (!R.cur || !$('#reviewApp')) return;
    renderSide();
    $('#rvMain').innerHTML = [stepUpload, stepSetup, stepFindings, stepSheet][R.cur.step]();
    renderRight();
    $$('#rvMain .cm-text').forEach(autoGrow);
  }
  function autoGrow(t) { t.style.height = 'auto'; t.style.height = Math.min(400, t.scrollHeight + 2) + 'px'; }

  function showClause(id) {
    const c = clauseById(id); if (!c) return;
    const d = A().docOf(c);
    $('#rcTitle').textContent = d.short + ' ' + A().refLabel(c) + (c.title ? ' — ' + c.title : '');
    $('#rcBody').innerHTML = '<div class="small muted">' + esc(d.name) + ' · ' + esc(d.type) + ' · p.' + esc(c.page) + '</div><div class="vtext" style="white-space:pre-wrap;margin-top:10px;line-height:1.7">' + esc(c.text) + '</div>';
    $('#rcBody').dataset.clause = id;
    A().openDialog('#dlgReviewClause');
  }
  function pickRef(commentId) {
    const ids = R.cur.reqIds && R.cur.reqIds.length ? R.cur.reqIds : S().clauses.filter((c) => R.cur.checkDocIds.includes(c.docId) && c.text).map((c) => c.id).slice(0, 80);
    $('#rcTitle').textContent = 'Add a contract reference';
    $('#rcBody').innerHTML = '<input class="input" id="rcFilter" placeholder="Filter by number or words…" style="margin-bottom:10px"><div class="list" id="rcList">' + ids.map((id) => { const c = clauseById(id); return c ? '<button class="rel" data-rpick="' + id + '" data-rfor="' + commentId + '"><span class="rh"><span>' + esc(A().fullRef(c)) + '</span><span class="small muted">p.' + esc(c.page) + '</span></span><span class="small muted">' + esc(c.title || c.text.slice(0, 80)) + '</span></button>' : ''; }).join('') + '</div>';
    A().openDialog('#dlgReviewClause');
    $('#rcFilter').addEventListener('input', (e) => {
      const f = e.target.value.toLowerCase();
      if (f.length > 1) {
        const hits = S().index.search(f, { limit: 30, filter: (c) => R.cur.checkDocIds.includes(c.docId) });
        $('#rcList').innerHTML = hits.map((h) => '<button class="rel" data-rpick="' + h.clause.id + '" data-rfor="' + commentId + '"><span class="rh"><span>' + esc(A().fullRef(h.clause)) + '</span><span class="small muted">p.' + esc(h.clause.page) + '</span></span><span class="small muted">' + esc(h.clause.title || '') + '</span></button>').join('') || '<div class="muted small">No matches.</div>';
      }
    });
  }

  /* ---------------- exports ---------------- */
  function stamp() { return new Date().toISOString().slice(0, 10); }
  function fname(ext) { return ((R.cur.ref || 'Review') + '_Rev' + (R.cur.rev || '0') + '_CommentSheet_' + stamp()).replace(/[^A-Za-z0-9_\-]+/g, '_') + '.' + ext; }

  async function exportSheet(fmt) {
    const rv = R.cur; const rows = keptRows(); const meta = sheetMeta(); const codes = S().settings.codes;
    if (fmt === 'copy') {
      const head = meta.map(([k, v]) => k + '\t' + v).join('\n');
      const tbl = ['No.\tComment\tContract reference\tPage\tSeverity'].concat(rows.map((r) => [r.no, r.text.replace(/\s+/g, ' '), r.ref, r.page, r.sev].join('\t'))).join('\n');
      await Exporter.copy(head + '\n\n' + tbl); A().toast('Comments copied — paste into Excel or Word.'); return;
    }
    if (fmt === 'xlsx') {
      await Parse.loadScript('lib/xlsx.full.min.js'); const X = window.XLSX;
      const aoa = [['CONSULTANT REVIEW COMMENT SHEET'], []];
      meta.forEach(([k, v]) => aoa.push([k, v]));
      aoa.push([]); aoa.push(['No.', 'Comment', 'Contract reference', 'Page', 'Severity', 'Contractor response', 'Consultant remarks']);
      const start = aoa.length;
      rows.forEach((r) => aoa.push([r.no, r.text, r.ref, r.page, r.sev, '', '']));
      aoa.push([]); aoa.push(['Codes: A — ' + codes.A + ';  B — ' + codes.B + ';  C — ' + codes.C + ';  D — ' + codes.D]);
      const ws = X.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [{ wch: 16 }, { wch: 70 }, { wch: 28 }, { wch: 8 }, { wch: 10 }, { wch: 40 }, { wch: 30 }];
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }].concat(meta.map((m, i) => ({ s: { r: 2 + i, c: 1 }, e: { r: 2 + i, c: 6 } })));
      ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: start - 1, c: 0 }, e: { r: start - 1 + rows.length, c: 6 } }) };
      const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Comment Sheet');
      const ws2 = X.utils.aoa_to_sheet([['Summary', rv.summary || ''], ['Suggested code', rv.aiCode || ''], ['Reason', rv.codeReason || ''], ['Prepared with', 'SubmittalIQ · ' + (rv.sources || '')]]);
      ws2['!cols'] = [{ wch: 18 }, { wch: 100 }]; X.utils.book_append_sheet(wb, ws2, 'Summary');
      Exporter.download(new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fname('xlsx'));
    }
    if (fmt === 'docx') {
      const W = Exporter.W; const s = S();
      let b = W.para(new Date().toLocaleDateString(), { size: 20, color: '555555' });
      b += W.para('Attention: ' + (rv.contractor || 'The Contractor'), { size: 22 });
      b += W.para('Project: ' + s.project.name, { size: 22 });
      b += W.para('Subject: Review of ' + (rv.ref || 'submittal') + ' Rev ' + (rv.rev || '0') + ' — ' + (rv.title || ''), { bold: true, size: 24 });
      b += W.para('Status: Code ' + (rv.code || '—') + (rv.code ? ' — ' + codes[rv.code] : ''), { bold: true, size: 24, color: rv.code === 'A' ? '15803D' : rv.code === 'B' ? 'A16207' : 'B91C1C' });
      b += W.para('We have reviewed the above submittal against the contract documents. ' + (rows.length ? 'Please address the following comments' + (rv.code === 'C' || rv.code === 'D' ? ' and resubmit' : '') + ', responding to each comment in your next submission.' : 'We have no comments.'), {});
      if (rows.length) {
        const w = [700, 5600, 2700];
        let tr = '<w:tr>' + W.cell('No.', true, w[0], 'F2F2F2') + W.cell('Comment', true, w[1], 'F2F2F2') + W.cell('Contract reference', true, w[2], 'F2F2F2') + '</w:tr>';
        rows.forEach((r) => { tr += '<w:tr>' + W.cell(String(r.no), false, w[0]) + W.cell(r.text, false, w[1]) + W.cell(r.ref + (r.page ? ' (p.' + r.page + ')' : ''), false, w[2]) + '</w:tr>'; });
        b += W.table(tr);
      }
      b += W.para('', {}) + W.para('Regards,', {}) + W.para(rv.reviewer || '', { bold: true });
      Exporter.download(await W.buildDocx(b), fname('docx').replace('CommentSheet', 'ResponseLetter'));
    }
    if (fmt === 'pdf') {
      await Parse.loadScript('lib/jspdf.umd.min.js');
      const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
      const Wd = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight(); const M = 36; let y = M;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('CONSULTANT REVIEW COMMENT SHEET', M, y); y += 22;
      doc.setFontSize(9.5);
      meta.forEach(([k, v], i) => { const col = i % 2; const x = M + col * (Wd - 2 * M) / 2; if (col === 0 && i) y += 14; doc.setFont('helvetica', 'bold'); doc.text(k + ':', x, y); doc.setFont('helvetica', 'normal'); doc.text(doc.splitTextToSize(String(v), (Wd - 2 * M) / 2 - 90)[0], x + 85, y); });
      y += 22;
      const cols = [{ h: 'No.', w: 34 }, { h: 'Comment', w: 380 }, { h: 'Contract reference', w: 150 }, { h: 'Page', w: 40 }, { h: 'Severity', w: 56 }, { h: 'Contractor response', w: Wd - 2 * M - 660 }];
      const drawHead = () => { doc.setFillColor(240, 240, 240); doc.rect(M, y - 11, Wd - 2 * M, 16, 'F'); doc.setFont('helvetica', 'bold'); let x = M; cols.forEach((c) => { doc.text(c.h, x + 3, y); x += c.w; }); y += 14; doc.setFont('helvetica', 'normal'); };
      drawHead();
      rows.forEach((r) => {
        const cells = [String(r.no), r.text, r.ref, r.page, r.sev, ''].map((t, i) => doc.splitTextToSize(String(t || ''), cols[i].w - 6));
        const h = Math.max.apply(null, cells.map((c) => c.length)) * 11.5 + 6;
        if (y + h > H - M) { doc.addPage(); y = M + 10; drawHead(); }
        let x = M; cells.forEach((c, i) => { doc.text(c, x + 3, y); x += cols[i].w; });
        doc.setDrawColor(210); doc.line(M, y + h - 10, Wd - M, y + h - 10); y += h;
      });
      y += 8; if (y > H - M) { doc.addPage(); y = M; }
      doc.setFontSize(8.5); doc.setTextColor(90); doc.text('Codes: A — ' + codes.A + ';  B — ' + codes.B + ';  C — ' + codes.C + ';  D — ' + codes.D, M, y);
      Exporter.download(doc.output('blob'), fname('pdf').replace('CommentSheet', 'ReviewReport'));
    }
    if (fmt === 'pptx') {
      await Parse.loadScript('lib/pptxgen.bundle.js');
      const p = new window.PptxGenJS(); p.layout = 'LAYOUT_WIDE';
      const t = p.addSlide(); t.background = { color: '121212' };
      t.addText((rv.ref || 'Submittal') + ' Rev ' + (rv.rev || '0'), { x: 0.7, y: 2.0, w: 12, h: 0.8, fontSize: 36, bold: true, color: 'FFFFFF' });
      t.addText(rv.title || '', { x: 0.7, y: 2.8, w: 12, h: 0.6, fontSize: 22, color: 'D4D4D4' });
      t.addText('Code ' + (rv.code || '—') + (rv.code ? ' — ' + codes[rv.code] : ''), { x: 0.7, y: 3.7, w: 12, h: 0.6, fontSize: 22, bold: true, color: 'FACC15' });
      t.addText(S().project.name + ' · ' + (rv.reviewer || '') + ' · ' + new Date().toLocaleDateString(), { x: 0.7, y: 6.6, w: 12, h: 0.4, fontSize: 12, color: '999999' });
      if (rv.summary) { const sm = p.addSlide(); sm.addText('Summary', { x: 0.6, y: 0.4, w: 12, h: 0.7, fontSize: 26, bold: true, color: '111111' }); sm.addText(rv.summary, { x: 0.6, y: 1.3, w: 12, h: 4, fontSize: 18, color: '333333', valign: 'top' }); }
      for (let i = 0; i < rows.length; i += 6) {
        const sl = p.addSlide();
        sl.addText('Review comments' + (rows.length > 6 ? ' (' + (i / 6 + 1) + ')' : ''), { x: 0.6, y: 0.3, w: 12, h: 0.6, fontSize: 22, bold: true, color: '111111' });
        const hdr = ['No.', 'Comment', 'Reference', 'Severity'].map((h) => ({ text: h, options: { bold: true, fill: { color: 'FACC15' } } }));
        sl.addTable([hdr].concat(rows.slice(i, i + 6).map((r) => [String(r.no), r.text.length > 260 ? r.text.slice(0, 260) + '…' : r.text, r.ref, r.sev])), { x: 0.6, y: 1.05, w: 12.1, colW: [0.6, 7.8, 2.6, 1.1], fontSize: 11, border: { type: 'solid', color: 'CCCCCC', pt: 0.5 }, valign: 'top' });
      }
      Exporter.download(await p.write({ outputType: 'blob' }), fname('pptx').replace('CommentSheet', 'Summary'));
    }
  }

  /* ---------------- events (called from app.js) ---------------- */
  function findC(id) { return R.cur.comments.find((c) => c.id === id); }
  async function click(e, t) {
    const d = t.dataset; const rv = R.cur;
    if (d.rgo !== undefined) { const st = parseInt(d.rgo, 10); if (st === 2 && !rv.comments.length && rv.step < 2) { A().toast('Run the review first (step 2).'); return true; } go(st); return true; }
    if (d.ract === 'new') { R.cur = newReview(); render(); return true; }
    if (d.ropen) { R.cur = R.list.find((x) => x.id === d.ropen); render(); return true; }
    if (d.ract === 'addsub') { pickFiles('Submittal'); return true; }
    if (d.ract === 'addcontract') { pickFiles(null); return true; }
    if (d.ract === 'run') { await run(); return true; }
    if (d.ract === 'addcomment') { rv.comments.push({ id: DB.uid('cm'), text: '', refs: [], evidence: '', severity: 'Minor', keep: true, source: 'Manual' }); await save(); render(); const ts = $$('#rvMain .cm-text'); if (ts.length) ts[ts.length - 1].focus(); return true; }
    if (d.rup || d.rdown) { const id = d.rup || d.rdown; const i = rv.comments.findIndex((c) => c.id === id); const j = i + (d.rup ? -1 : 1); if (j >= 0 && j < rv.comments.length) { [rv.comments[i], rv.comments[j]] = [rv.comments[j], rv.comments[i]]; await save(); render(); } return true; }
    if (d.rdel) { if (confirm('Delete this comment?')) { rv.comments = rv.comments.filter((c) => c.id !== d.rdel); await save(); render(); } return true; }
    if (d.rclause) { showClause(d.rclause); return true; }
    if (d.raddref) { pickRef(d.raddref); return true; }
    if (d.rpick) { const c = findC(d.rfor); if (c && !c.refs.includes(d.rpick)) { c.refs.push(d.rpick); c.unverified = false; } await save(); A().closeDialog($('#dlgReviewClause')); render(); return true; }
    if (d.rexp) { try { await exportSheet(d.rexp); if (d.rexp !== 'copy') A().toast('Exported.'); } catch (err) { A().toast('Export failed: ' + err.message, { error: true }); } return true; }
    return false;
  }
  async function change(e, t) {
    const d = t.dataset; const rv = R.cur;
    if (d.rf) { rv[d.rf] = t.value; if (d.rf === 'reviewer') { S().settings.reviewer = t.value; A().saveSettings(); } await save(); if (d.rf === 'model' || d.rf === 'ref' || d.rf === 'title') renderSide(); return; }
    if (d.rsub) { rv.submittalDocIds = toggle(rv.submittalDocIds, d.rsub, t.checked); if (t.checked) { const m = sampleMeta(docById(d.rsub)); if (!rv.ref && m.ref) rv.ref = m.ref; if (!rv.title && m.title) rv.title = m.title; } await save(); render(); return; }
    if (d.rchk) { rv.checkDocIds = toggle(rv.checkDocIds, d.rchk, t.checked); await save(); return; }
    if (d.rkeep) { const c = findC(d.rkeep); c.keep = t.checked; await save(); render(); return; }
    if (d.rsev) { const c = findC(d.rsev); c.severity = t.value; await save(); render(); return; }
    if (d.rtext) { const c = findC(d.rtext); c.text = t.value; await save(); return; }
    if (t.name === 'rvcode') { rv.code = t.value; await save(); renderRight(); return; }
  }
  function toggle(arr, id, on) { const s = new Set(arr); if (on) s.add(id); else s.delete(id); return Array.from(s); }
  function pickFiles(type) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = '.pdf,.docx,.xlsx,.xls,.xlsm,.csv,.pptx,.txt,.md,.jpg,.jpeg,.png,.webp';
    inp.onchange = () => A().processFiles(inp.files, { type: type || null, after: (ids) => {
      if (type === 'Submittal') { R.cur.submittalDocIds = ids; const m = sampleMeta(docById(ids[0]) || { name: '' }); R.cur.ref = R.cur.ref || m.ref; R.cur.title = R.cur.title || m.title; }
      else ids.forEach((id) => { const dd = docById(id); if (dd && dd.type !== 'Submittal') R.cur.checkDocIds.push(id); else if (dd) R.cur.submittalDocIds.push(id); });
      save(); render();
    } });
    inp.click();
  }

  function bind() {
    document.addEventListener('input', (e) => { const t = e.target; if (t.classList && t.classList.contains('cm-text')) { autoGrow(t); const c = findC(t.dataset.rtext); if (c) { c.text = t.value; clearTimeout(R._st); R._st = setTimeout(save, 400); } } });
    document.addEventListener('submit', (e) => { if (e.target.matches('[data-rask]')) { e.preventDefault(); const q = $('#rvAsk').value.trim(); if (q) A().askInContract(q); } });
    // Paste-mode completion for reviews.
    document.addEventListener('click', async (e) => {
      if (e.target.id === 'pasteDone' && S().pendingPaste && S().pendingPaste.review) {
        e.stopImmediatePropagation();
        const txt = $('#pasteReply').value.trim(); if (!txt) { A().toast('Paste the AI reply first.', { error: true }); return; }
        A().closeDialog($('#dlgPaste')); S().pendingPaste = null; await finishPaste(txt);
      }
    }, true);
    // drag & drop onto the step-1 dropzone adds submittals
    document.addEventListener('drop', (e) => {
      if (e.target.closest && e.target.closest('#reviewApp [data-ract="addsub"]') && e.dataTransfer.files.length) {
        e.preventDefault(); e.stopImmediatePropagation(); $('#dropOverlay').classList.add('hidden');
        A().processFiles(e.dataTransfer.files, { type: 'Submittal', after: (ids) => { R.cur.submittalDocIds = ids; const m = sampleMeta(docById(ids[0]) || { name: '' }); R.cur.ref = R.cur.ref || m.ref; R.cur.title = R.cur.title || m.title; save(); render(); } });
      }
    }, true);
  }

  window.Review = {
    async onProject() { await load(); render(); },
    show() { render(); },
    click, change
  };
  bind();
})();
