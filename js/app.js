/* SubmittalIQ — Contract Navigator app (Option H). */
(function () {
  const APP_VERSION = '1.2.0';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const TONES = ['Professional / Formal', 'Friendly / Casual', 'Concise / Direct', 'Polite / Diplomatic', 'Persuasive / Confident', 'Empathetic / Supportive', 'Collaborative / Inclusive', 'Informative / Objective (Neutral)', 'Assertive / Urgent', 'Academic / Analytical'];
  const OUTPUTS = ['Direct answer', 'Review comment(s)', 'Summary', 'Checklist', 'Response letter'];
  const LENGTHS = ['Brief', 'Standard', 'Detailed'];
  const DEFAULT_PREC = ['Contract Agreement', 'Particular Conditions', 'General Conditions', "Employer's Requirements", 'Specification', 'Drawings', 'Addenda & Tender Queries'];

  const S = {
    settings: null, projects: [], project: null, docs: [], clauses: [], byId: {}, index: null,
    current: null, lastQuery: '', answer: null, library: [], history: [], pendingImport: [], pendingPaste: null, installEvt: null
  };

  /* ---------------- helpers ---------------- */
  function toast(msg, opts) {
    opts = opts || {};
    const t = document.createElement('div');
    t.className = 'toast' + (opts.error ? ' err' : '');
    t.innerHTML = '<span style="flex:1">' + esc(msg) + '</span>';
    if (opts.action) {
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = opts.action;
      b.onclick = () => { opts.onAction(); t.remove(); }; t.appendChild(b);
    }
    $('#toasts').appendChild(t);
    if (!opts.sticky) setTimeout(() => t.remove(), opts.ms || 4200);
    return t;
  }
  function saveSettings() { Settings.save(S.settings); }
  function docOf(c) { return S.docs.find((d) => d.id === c.docId) || {}; }
  function num(c) { return c.ref.split(' §').pop(); }
  function refLabel(c) { return AI.refLabel(c, (docOf(c) || {}).short); }
  function fullRef(c) { const d = docOf(c); return d.short + ' ' + refLabel(c); }
  function closeMenus(except) { $$('.menu').forEach((m) => { if (m !== except) m.classList.add('hidden'); }); }
  function openDialog(id) { const d = $(id); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  function closeDialog(d) { if (d.close) d.close(); else d.removeAttribute('open'); }
  function isMobile() { return window.matchMedia('(max-width: 900px)').matches; }

  function fmtAnswer(text, excerptsCount) {
    // Light markdown: paragraphs, bullets, bold, [Cn] citation chips.
    const lines = esc(text || '').split(/\r?\n/);
    let html = ''; let list = null;
    const inline = (s) => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
      .replace(/\[C(\d+)\]/g, (m, n) => '<button class="cite' + (parseInt(n, 10) > excerptsCount ? ' bad' : '') + '" data-cite="' + n + '" title="Open source clause">C' + n + '</button>');
    const flush = () => { if (list) { html += '</' + list + '>'; list = null; } };
    lines.forEach((ln) => {
      const t = ln.trim();
      if (!t) { flush(); return; }
      let m;
      if ((m = t.match(/^[-*•]\s+(.*)/))) { if (list !== 'ul') { flush(); html += '<ul>'; list = 'ul'; } html += '<li>' + inline(m[1]) + '</li>'; return; }
      if ((m = t.match(/^\d+[.)]\s+(.*)/))) { if (list !== 'ol') { flush(); html += '<ol>'; list = 'ol'; } html += '<li>' + inline(m[1]) + '</li>'; return; }
      flush();
      if ((m = t.match(/^#{1,4}\s+(.*)/))) { html += '<p><b>' + inline(m[1]) + '</b></p>'; return; }
      html += '<p>' + inline(t) + '</p>';
    });
    flush();
    return html;
  }

  /* ---------------- project loading ---------------- */
  async function createSampleProject() {
    const p = { id: DB.uid('prj'), name: SampleProject.name, created: Date.now(), precedence: DEFAULT_PREC.slice(), scopeExcluded: [], sample: true };
    await DB.put('projects', p);
    for (const sd of SampleProject.docs) {
      const doc = { id: DB.uid('doc'), projectId: p.id, name: sd.name, type: sd.type, short: sd.short, fileType: 'sample', pageCount: sd.pages.length, added: Date.now() };
      doc.clauses = Parse.segment(sd.pages, doc);
      doc.terms = Parse.findTerms(doc.clauses);
      if (sd.type === 'Submittal') { p.scopeExcluded.push(doc.id); await DB.put('projects', p); }
      await DB.put('docs', doc);
    }
    return p;
  }

  async function loadProjects() {
    S.projects = (await DB.all('projects')).sort((a, b) => a.created - b.created);
    if (!S.projects.length) { S.projects = [await createSampleProject()]; }
    for (const p of S.projects.filter((x) => x.sample && !x.hasSampleSubmittal)) {
      const sd = SampleProject.docs.find((d) => d.type === 'Submittal');
      const docs = await DB.byProject('docs', p.id);
      if (sd && !docs.some((d) => d.type === 'Submittal')) {
        const doc = { id: DB.uid('doc'), projectId: p.id, name: sd.name, type: sd.type, short: sd.short, fileType: 'sample', pageCount: sd.pages.length, added: Date.now() };
        doc.clauses = Parse.segment(sd.pages, doc); doc.terms = {};
        await DB.put('docs', doc);
        p.scopeExcluded = (p.scopeExcluded || []).concat(doc.id);
      }
      p.hasSampleSubmittal = true; await DB.put('projects', p);
    }
    let id = S.settings.currentProjectId;
    if (!S.projects.find((p) => p.id === id)) id = S.projects[0].id;
    await loadProject(id);
  }

  async function loadProject(id) {
    S.project = S.projects.find((p) => p.id === id);
    S.settings.currentProjectId = id; saveSettings();
    S.docs = (await DB.byProject('docs', id)).sort((a, b) => precRank(a.type) - precRank(b.type) || a.added - b.added);
    S.clauses = []; S.byId = {};
    S.docs.forEach((d) => (d.clauses || []).forEach((c) => {
      c.xrefs = Parse.findCrossRefs(c.text);
      S.clauses.push(c); S.byId[c.id] = c;
    }));
    S.index = new Search.Index(S.clauses);
    S.library = (await DB.byProject('library', id)).sort((a, b) => b.created - a.created);
    S.history = (await DB.byProject('history', id)).sort((a, b) => b.created - a.created);
    S.current = null; S.answer = null;
    renderHeader(); renderScope(); renderTree(); renderTerms(); renderPrec(); renderRelated(null);
    renderWelcome(); renderLibrary(); renderHistory(); renderClause();
    if (window.Review) await Review.onProject();
  }

  function precRank(type) {
    const p = (S.project && S.project.precedence) || DEFAULT_PREC;
    const i = p.indexOf(type); return i < 0 ? 50 + Parse.DOC_TYPES.indexOf(type) : i;
  }

  /* ---------------- header + workspace menu ---------------- */
  function renderHeader() {
    $('#wsName').textContent = S.settings.workspaceName || 'My Workspace';
    $('#projName').textContent = S.project ? S.project.name : '';
    $('#stats').textContent = S.docs.length + ' documents indexed · ' + S.clauses.length.toLocaleString() + ' clauses';
    document.title = (S.project ? S.project.name + ' — ' : '') + 'SubmittalIQ';
  }

  function renderWsMenu() {
    const m = $('#wsMenu');
    let h = '<div class="mh">Projects in ' + esc(S.settings.workspaceName) + '</div>';
    S.projects.forEach((p) => {
      h += '<button data-proj="' + p.id + '">' + (p.id === S.project.id ? '● ' : '○ ') + esc(p.name) + '</button>';
    });
    h += '<hr><button data-act="new">+ New project</button><button data-act="rename">Rename this project</button><button data-act="delete" class="danger">Delete this project</button>';
    h += '<hr><button data-act="wsrename">Rename workspace</button><button data-act="export">Export backup (move to another device)</button><button data-act="import">Import backup</button>';
    m.innerHTML = h;
  }

  async function wsAction(act) {
    if (act === 'new') {
      const name = prompt('Name of the new project:', 'My Project ' + (S.projects.length + 1));
      if (!name) return;
      const p = { id: DB.uid('prj'), name: name.trim(), created: Date.now(), precedence: DEFAULT_PREC.slice(), scopeExcluded: [] };
      await DB.put('projects', p); S.projects.push(p); await loadProject(p.id);
      toast('Project created. Add your contract documents to start.');
    } else if (act === 'rename') {
      const name = prompt('Rename project:', S.project.name); if (!name) return;
      S.project.name = name.trim(); await DB.put('projects', S.project); renderHeader();
    } else if (act === 'delete') {
      if (!confirm('Delete "' + S.project.name + '" and all its documents, saved clauses and history from this device? This cannot be undone.')) return;
      await DB.deleteProject(S.project.id);
      S.projects = S.projects.filter((p) => p.id !== S.project.id);
      if (!S.projects.length) S.projects = [await createSampleProject()];
      await loadProject(S.projects[0].id);
    } else if (act === 'wsrename') {
      const name = prompt('Workspace name:', S.settings.workspaceName); if (!name) return;
      S.settings.workspaceName = name.trim(); saveSettings(); renderHeader();
    } else if (act === 'export') {
      const data = await DB.exportAll();
      Exporter.download(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'SubmittalIQ_backup_' + new Date().toISOString().slice(0, 10) + '.json');
      toast('Backup saved. Open SubmittalIQ on the other device → Workspace menu → Import backup. (API keys are not included.)');
    } else if (act === 'import') {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = async () => {
        try {
          const data = JSON.parse(await inp.files[0].text());
          const replace = confirm('Replace everything on this device with the backup?\n\nOK = replace all · Cancel = merge (keep both)');
          await DB.importAll(data, replace);
          S.settings.currentProjectId = null; await loadProjects();
          toast('Backup imported.');
        } catch (e) { toast(e.message, { error: true }); }
      };
      inp.click();
    }
  }

  /* ---------------- scope ---------------- */
  function inScope(c) { return !(S.project.scopeExcluded || []).includes(c.docId); }
  function renderScope() {
    const ex = S.project.scopeExcluded || [];
    const n = S.docs.length - ex.filter((id) => S.docs.some((d) => d.id === id)).length;
    $('#scopeBtn').textContent = 'Scope: ' + (n === S.docs.length ? 'All documents' : n + ' of ' + S.docs.length + ' documents') + ' ▾';
    let h = '<button data-scope="all">Select all</button><button data-scope="contract">Contract documents only (exclude submittals)</button><hr>';
    let lastType = '';
    S.docs.forEach((d) => {
      if (d.type !== lastType) { h += '<div class="mh">' + esc(d.type) + '</div>'; lastType = d.type; }
      h += '<label><input type="checkbox" data-doc="' + d.id + '"' + (ex.includes(d.id) ? '' : ' checked') + '> ' + esc(d.short) + ' — ' + esc(d.name) + '</label>';
    });
    if (!S.docs.length) h += '<div class="mh">No documents yet</div>';
    $('#scopeMenu').innerHTML = h;
  }
  async function saveScope() { await DB.put('projects', S.project); renderScope(); }

  /* ---------------- tree ---------------- */
  function buildTree(clauses) {
    const root = []; const stack = [];
    clauses.forEach((c) => {
      const node = { c, kids: [] };
      while (stack.length && stack[stack.length - 1].c.level >= c.level) stack.pop();
      if (stack.length) stack[stack.length - 1].kids.push(node); else root.push(node);
      stack.push(node);
    });
    return root;
  }
  function nodeHtml(n) {
    const c = n.c; const active = S.current === c.id ? ' active' : '';
    const label = '<span class="ref">' + esc(num(c).replace(/^p\./, 'p.')) + '</span> <span>' + esc(c.title || '') + '</span>';
    if (!n.kids.length) return '<li><button class="node' + active + '" data-clause="' + c.id + '"><span class="caret"></span>' + label + '</button></li>';
    return '<li><details' + (n.open ? ' open' : '') + '><summary><span class="node' + active + '" data-clause="' + c.id + '"><span class="caret">▸</span>' + label + '</span></summary><ul>' + n.kids.map(nodeHtml).join('') + '</ul></details></li>';
  }
  function renderTree() {
    const f = $('#treeFilter').value.trim().toLowerCase();
    const el = $('#tree');
    if (!S.docs.length) { el.innerHTML = '<div class="muted small" style="padding:8px">No documents in this project yet. Drag &amp; drop your contract files below, or use <b>Add documents</b>.</div>'; return; }
    let h = ''; let lastType = '';
    S.docs.forEach((d) => {
      if (d.type !== lastType) { h += '<div class="group-title">' + esc(d.type) + '</div>'; lastType = d.type; }
      const cl = d.clauses || [];
      let inner;
      if (f) {
        const hits = cl.filter((c) => (c.ref + ' ' + c.title).toLowerCase().includes(f) || c.text.toLowerCase().includes(f)).slice(0, 80);
        if (!hits.length) return;
        inner = '<ul>' + hits.map((c) => nodeHtml({ c, kids: [] })).join('') + '</ul>';
      } else {
        inner = '<ul data-lazy="' + d.id + '"></ul>';
      }
      const open = f || (S.current && S.byId[S.current] && S.byId[S.current].docId === d.id);
      h += '<details class="docnode" data-doc="' + d.id + '"' + (open ? ' open' : '') + '><summary class="doc-head"><span class="caret">▸</span><span class="tag">' + esc(d.short) + '</span><span class="dname" title="' + esc(d.name) + '">' + esc(d.name) + '</span>' + (docText(d) < 40 * Math.max(1, d.pageCount || 1) ? '<span class="tag warn-tag" title="Almost no readable text — probably a scan. Delete and add again to read it with OCR.">no text</span>' : (d.ocrPages ? '<span class="tag" title="Text read by OCR">OCR</span>' : '')) + '<button class="more" data-docmenu="' + d.id + '" aria-label="Document options">⋯</button></summary>' + inner + '</details>';
    });
    el.innerHTML = h || '<div class="muted small" style="padding:8px">No clauses match “' + esc(f) + '”.</div>';
    $$('details.docnode[open] ul[data-lazy]', el).forEach(fillLazy);
  }
  function fillLazy(ul) {
    const d = S.docs.find((x) => x.id === ul.dataset.lazy); if (!d || ul.dataset.filled) return;
    const tree = buildTree(d.clauses || []);
    // open the branch containing the current clause
    if (S.current) {
      const mark = (nodes) => nodes.some((n) => { const hit = n.c.id === S.current || mark(n.kids); if (hit && n.kids.length) n.open = true; return hit; });
      mark(tree);
    }
    ul.innerHTML = tree.map(nodeHtml).join(''); ul.dataset.filled = '1';
  }

  function renderTerms() {
    const terms = {};
    S.docs.forEach((d) => Object.keys(d.terms || {}).forEach((t) => { if (!terms[t]) terms[t] = d.terms[t]; }));
    const keys = Object.keys(terms).sort();
    $('#terms').innerHTML = keys.length ? keys.slice(0, 60).map((t) => '<button class="term" data-clause="' + terms[t] + '" data-term="' + esc(t) + '">' + esc(t) + '</button>').join('') : '<span class="muted small">Found automatically in definitions clauses.</span>';
  }

  /* ---------------- clause viewer ---------------- */
  function openClause(id, opts) {
    const c = S.byId[id]; if (!c) return;
    S.current = id;
    renderClause(); renderRelated(c);
    $$('#tree .node.active').forEach((n) => n.classList.remove('active'));
    const n = $('#tree [data-clause="' + id + '"]');
    if (n) { n.classList.add('active'); let p = n.parentElement; while (p && p.id !== 'tree') { if (p.tagName === 'DETAILS') p.open = true; p = p.parentElement; } if (!(opts && opts.noScroll)) n.scrollIntoView({ block: 'nearest' }); } else { renderTree(); }
    if (!(opts && opts.stay)) showView('clause');
  }
  function renderClause() {
    const el = $('#viewClause');
    const c = S.byId[S.current];
    if (!c) { el.innerHTML = '<div class="card muted">Pick a clause from the contract structure, a search result, or a reference chip in an answer.</div>'; return; }
    const d = docOf(c); const list = d.clauses || []; const i = list.findIndex((x) => x.id === c.id);
    const prev = list[i - 1]; const next = list[i + 1];
    el.innerHTML = '<div class="card viewer">' +
      '<div class="card-head"><span class="label">' + esc(d.short) + ' · ' + esc(d.type) + ' · ' + esc(d.name) + '</span><span class="small muted">Page ' + esc(c.page) + (c.pageEnd && c.pageEnd !== c.page ? '–' + esc(c.pageEnd) : '') + '</span></div>' +
      '<h2>' + esc(refLabel(c)) + (c.title ? ' — ' + esc(c.title) : '') + '</h2>' +
      '<div class="vtext">' + (c.text ? Search.highlight(c.text, S.lastQuery) : '<span class="muted">This is a heading. Open a sub-clause below it in the contract structure.</span>') + '</div>' +
      '<div class="actions" style="margin-top:14px">' +
      '<button class="btn primary" data-act="askabout">Ask about this clause</button>' +
      '<button class="btn" data-act="copyclause">Copy with reference</button>' +
      '<button class="btn" data-act="saveclause">Save to clause library</button></div>' +
      '<div class="nav">' + (prev ? '<button class="btn ghost" data-clause="' + prev.id + '">← ' + esc(num(prev)) + '</button>' : '<span></span>') + (next ? '<button class="btn ghost" data-clause="' + next.id + '">' + esc(num(next)) + ' →</button>' : '<span></span>') + '</div></div>';
  }

  /* ---------------- related clauses ---------------- */
  function findByRef(ref) {
    if (/^Section /.test(ref)) {
      const sec = ref.replace('Section ', '');
      return S.clauses.filter((c) => c.ref === ref || (c.ref.startsWith(sec + ' §') && c.level === 0));
    }
    return S.clauses.filter((c) => num(c) === ref && !/§/.test(c.ref));
  }
  function relatedOf(c) {
    const out = []; const seen = new Set([c.id]);
    const add = (x, tag, cls) => { if (!x || seen.has(x.id)) return; seen.add(x.id); out.push({ c: x, tag, cls }); };
    const d = docOf(c);
    // same clause number in other condition documents → amendments
    if (!/§/.test(c.ref) && !/^p\./.test(c.ref)) {
      S.clauses.filter((x) => x.docId !== c.docId && num(x) === num(c) && !/§/.test(x.ref)).forEach((x) => {
        const xd = docOf(x);
        if (xd.type === 'Particular Conditions' && d.type !== 'Particular Conditions') add(x, 'AMENDED BY', 'amends');
        else if (d.type === 'Particular Conditions') add(x, 'AMENDS', 'amends');
        else add(x, 'SAME NO.', 'same');
      });
    }
    (c.xrefs || []).forEach((r) => findByRef(r).forEach((x) => add(x, 'CROSS-REF', 'xref')));
    const myRefs = [num(c)];
    const sec = c.ref.match(/^(?:Section )?(\d{2} \d{2} \d{2})/); if (sec) myRefs.push('Section ' + sec[1]);
    S.clauses.forEach((x) => { if ((x.xrefs || []).some((r) => myRefs.includes(r) && (!/§/.test(c.ref) || r.startsWith('Section')))) add(x, 'REFERENCED BY', 'by'); });
    return out.slice(0, 14);
  }
  function renderRelated(c, extraIds) {
    const el = $('#related');
    if (!c && !(extraIds && extraIds.length)) { el.innerHTML = '<div class="muted small">Open a clause or ask a question to see cross-references, amendments and related clauses.</div>'; return; }
    let items = [];
    if (c) items = relatedOf(c);
    else {
      const seen = new Set(extraIds);
      extraIds.forEach((id) => relatedOf(S.byId[id]).forEach((r) => { if (!seen.has(r.c.id)) { seen.add(r.c.id); items.push(r); } }));
      items = items.slice(0, 14);
    }
    const head = c ? '<div class="small muted">For ' + esc(fullRef(c)) + '</div>' : '<div class="small muted">For the clauses cited in this answer</div>';
    el.innerHTML = head + (items.length ? items.map((r) => '<button class="rel" data-clause="' + r.c.id + '"><span class="rh"><span>' + esc(fullRef(r.c)) + '</span><span class="rtag ' + r.cls + '">' + r.tag + '</span></span><span class="small muted">' + esc(r.c.title || '') + ' · p.' + esc(r.c.page) + '</span></button>').join('') : '<div class="muted small">No cross-references found.</div>');
  }

  /* ---------------- precedence ---------------- */
  function renderPrec() {
    const p = S.project.precedence || DEFAULT_PREC;
    $('#prec').innerHTML = p.map((t, i) => '<li><span>' + esc(t) + '</span><button data-up="' + i + '" aria-label="Move up">↑</button><button data-down="' + i + '" aria-label="Move down">↓</button></li>').join('');
  }
  async function movePrec(i, dir) {
    const p = (S.project.precedence || DEFAULT_PREC).slice(); const j = i + dir;
    if (j < 0 || j >= p.length) return;
    [p[i], p[j]] = [p[j], p[i]]; S.project.precedence = p; await DB.put('projects', S.project); renderPrec();
  }

  /* ---------------- views ---------------- */
  function showView(v) {
    ['answer', 'clause', 'library', 'history'].forEach((x) => {
      $('#view' + x[0].toUpperCase() + x.slice(1)).classList.toggle('hidden', x !== v);
    });
    $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === v)));
    const m = { answer: 'ask', history: 'ask', clause: 'clause', library: 'saved' }[v];
    if (isMobile()) setMTab(m, true);
  }
  function setMTab(m, fromView) {
    document.body.dataset.mtab = m;
    $$('.mtabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.m === m)));
    if (!fromView) {
      if (m === 'ask') showView(S.answer || !$('#viewHistory').classList.contains('hidden') ? (S.answer ? 'answer' : 'answer') : 'answer');
      if (m === 'clause') showView('clause');
      if (m === 'saved') showView('library');
    }
    window.scrollTo(0, 0);
  }

  function renderWelcome() {
    const el = $('#viewAnswer');
    const configured = AI.configured(S.settings);
    const qs = S.project.sample ? SampleProject.questions : ['What is the review period for submittals?', 'What must the O&M manuals contain?', 'Which document prevails in case of conflict?', 'What are the warranty requirements?'];
    el.innerHTML = '<div class="card welcome"><h2>Ask the contract</h2>' +
      '<div class="muted">' + (S.docs.length ? 'Search ' + S.docs.length + ' documents (' + S.clauses.length + ' clauses) in <b>' + esc(S.project.name) + '</b>. Type a question, a keyword, or a clause number.' : 'This project has no documents yet. Drag &amp; drop your contract documents (PDF, Word, Excel, PowerPoint) to get started.') + '</div>' +
      (configured.length ? '' : '<div class="note" style="margin-top:12px">No AI connected yet — answers will show the best-matching clauses (search mode, works offline). Connect Claude, ChatGPT, Gemini, DeepSeek or Perplexity in <button class="linkbtn" data-act="settings" style="color:var(--gold)">Settings</button>, or pick a <b>copy-paste</b> option in the model menu to use any AI website with your own account.</div>') +
      (S.docs.length ? '<div class="label" style="margin-top:16px">Try asking</div><div class="qlist">' + qs.map((q) => '<button class="qbtn" data-q="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>' : '<div style="margin-top:14px"><button class="btn primary" data-act="upload">Add documents</button></div>') +
      '</div>';
  }

  /* ---------------- model menu ---------------- */
  function renderModelSel() {
    const sel = $('#modelSel'); const conf = AI.configured(S.settings);
    let h = '<option value="search">Search only (no AI)</option>';
    if (conf.length) {
      h += '<optgroup label="Connected AI">' + conf.map((k) => '<option value="' + k + '">' + esc(AI.PROVIDERS[k].label) + ' · ' + esc(S.settings.providers[k].model) + '</option>').join('') + '</optgroup>';
      if (conf.length > 1) h += '<option value="compare">Compare ' + conf.length + ' AIs side by side</option>';
    }
    h += '<optgroup label="Copy-paste (your own account, no key)">' + Object.keys(AI.MANUAL).map((k) => '<option value="manual:' + k + '">' + esc(AI.MANUAL[k].label) + '</option>').join('') + '</optgroup>';
    sel.innerHTML = h;
    const want = S.settings.model;
    sel.value = [...sel.options].some((o) => o.value === want) ? want : 'search';
  }

  function renderOptions() {
    const fill = (id, list, val) => { $(id).innerHTML = list.map((x) => '<option' + (x === val ? ' selected' : '') + '>' + esc(x) + '</option>').join(''); };
    fill('#toneSel', TONES, S.settings.tone);
    fill('#outSel', OUTPUTS, S.settings.output);
    fill('#lenSel', LENGTHS, S.settings.length);
    $$('[data-inc]').forEach((b) => b.setAttribute('aria-pressed', String(!!S.settings.include[b.dataset.inc])));
  }

  /* ---------------- asking ---------------- */
  /* Which documents does the question name? e.g. "COR 1", "PC", or words from the file name. */
  function mentionedDocs(q) {
    const ql = ' ' + q.toLowerCase().replace(/[_\-–]+/g, ' ') + ' ';
    return S.docs.filter((d) => {
      if (!inScopeDoc(d)) return false;
      const sh = (d.short || '').toLowerCase().trim();
      if (sh) {
        const pat = sh.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s\\-_]*');
        if (new RegExp('(^|[^a-z0-9])' + pat + '(?![a-z0-9])', 'i').test(ql)) return true;
      }
      const base = d.name.replace(/\.[a-z0-9]+$/i, '').toLowerCase().replace(/[_\-–]+/g, ' ').trim();
      return base.length >= 6 && ql.includes(base);
    });
  }
  function inScopeDoc(d) { return !(S.project.scopeExcluded || []).includes(d.id); }
  function docText(d) { return (d.clauses || []).reduce((n, c) => n + (c.text || '').length, 0); }

  const FULL_LIMIT = 45000;   // small projects: send everything
  const BUDGET = 32000;       // larger projects: about this many characters of excerpts
  function retrieve(q) {
    const scoped = S.clauses.filter((c) => inScope(c) && ((c.text || '') + (c.title || '')).trim().length > 0);
    const total = scoped.reduce((n, c) => n + c.text.length, 0);
    if (total && total <= FULL_LIMIT) {
      // Few documents (e.g. two letters): give the AI all of them, in document order.
      const ranked = new Map(S.index.search(q, { limit: 400, filter: inScope }).map((r) => [r.clause.id, r.score]));
      return scoped.map((c) => ({ clause: c, score: ranked.get(c.id) || 0.01 }));
    }
    const out = []; const ids = new Set(); let used = 0;
    const add = (c, score) => { if (ids.has(c.id) || !((c.text || '') + (c.title || '')).trim()) return; ids.add(c.id); out.push({ clause: c, score }); used += c.text.length; };
    // 1. Documents named in the question are included in full (up to ~14,000 characters each).
    mentionedDocs(q).forEach((d) => {
      let n = 0;
      (d.clauses || []).forEach((c) => { if (n < 14000) { add(c, 50); n += (c.text || '').length; } });
    });
    // 2. Best-matching clauses from everything in scope.
    const lim = Math.max(S.settings.maxExcerpts || 12, 6);
    const res = S.index.search(q, { limit: lim * 3, filter: inScope });
    let k = 0;
    res.forEach((r) => { if (k < lim && used < BUDGET) { if (!ids.has(r.clause.id)) k++; add(r.clause, r.score); } });
    // 3. Amending / amended clauses with the same number, so precedence can be applied.
    res.slice(0, 6).forEach((r) => {
      const c = r.clause; if (/§|^p\./.test(c.ref)) return;
      S.clauses.forEach((x) => { if (used < BUDGET + 6000 && inScope(x) && num(x) === num(c) && !/§/.test(x.ref) && x.text.length > 20) add(x, r.score * 0.9); });
    });
    return out;
  }

  function optsNow() {
    return { tone: S.settings.tone, output: S.settings.output, length: S.settings.length, include: S.settings.include, precedence: S.project.precedence };
  }

  async function ask(qIn, overrides) {
    const q = (qIn != null ? qIn : $('#q').value).trim();
    if (!q) { $('#q').focus(); return; }
    $('#q').value = q; S.lastQuery = q;
    if (!S.docs.length) { toast('Add documents to this project first.', { error: true }); return; }
    const model = (overrides && overrides.model) || $('#modelSel').value;
    // A bare clause number opens the clause directly.
    if (/^\s*(clause|sub-clause|section)?\s*\d{1,3}(\.\d{1,3}){1,4}\s*$/i.test(q) && model === 'search') {
      const hit = S.index.search(q, { limit: 1, filter: inScope })[0];
      if (hit) { openClause(hit.clause.id); return; }
    }
    const results = retrieve(q);
    showView('answer');
    if (!results.length) {
      $('#viewAnswer').innerHTML = '<div class="card"><b>No matching clauses found</b><div class="muted">Try other words (e.g. "approval" instead of "consent"), a clause number, or widen the scope.</div></div>';
      return;
    }
    const excerpts = results.map((r) => { const d = docOf(r.clause); return { clause: r.clause, docShort: d.short, docType: d.type, docName: d.name, score: r.score }; });
    if (model === 'search') return showSearch(q, excerpts);
    const prompt = AI.buildPrompt(q, excerpts, optsNow());
    if (model.startsWith('manual:')) return openPaste(q, excerpts, prompt, model.slice(7));
    if (model === 'compare') return runCompare(q, excerpts, prompt);
    const label = AI.PROVIDERS[model].label + ' · ' + S.settings.providers[model].model;
    $('#viewAnswer').innerHTML = '<div class="card"><div style="display:flex;gap:10px;align-items:center"><span class="spinner"></span><span>Asking ' + esc(label) + ' using ' + excerpts.length + ' matching clauses…</span></div></div>';
    $('#askBtn').disabled = true;
    try {
      const text = await AI.call(model, S.settings, prompt);
      const item = makeItem(q, text, excerpts, label);
      await saveHistory(item); showAnswer(item);
    } catch (e) {
      $('#viewAnswer').innerHTML = '<div class="card"><b style="color:var(--bad)">' + esc(AI.PROVIDERS[model].label) + ' could not answer</b><div class="muted" style="margin:6px 0 10px">' + esc(e.message) + '</div><div class="actions"><button class="btn" data-act="settings">Check settings</button><button class="btn" data-act="retry-search">Show matching clauses instead</button><button class="btn" data-act="retry-manual">Use copy-paste mode</button></div></div>';
      S._failed = { q, excerpts, prompt };
    } finally { $('#askBtn').disabled = false; }
  }

  function makeItem(q, text, excerpts, label) {
    const v = AI.verify(text, excerpts);
    const citations = v.cites.sort((a, b) => a - b).map((n) => {
      const e = excerpts[n - 1]; const c = e.clause;
      return { n, clauseId: c.id, docShort: e.docShort, docType: e.docType, refLabel: refLabel(c), title: c.title, page: c.page, text: c.text };
    });
    return { id: DB.uid('ans'), projectId: S.project.id, project: S.project.name, question: q, answer: text, citations, verify: { bad: v.bad, quotes: v.quotes, okQuotes: v.okQuotes }, excerptCount: excerpts.length, excerptIds: excerpts.map((e) => e.clause.id), modelLabel: label, created: Date.now(), tone: S.settings.tone, output: S.settings.output };
  }

  async function saveHistory(item) {
    await DB.put('history', item); S.history.unshift(item);
    if (S.history.length > 200) { const old = S.history.pop(); DB.del('history', old.id); }
    renderHistory();
  }

  function verifyBadge(item) {
    const v = item.verify || {}; const n = item.citations.length;
    const parts = [];
    if (!n) parts.push('<span class="badge warn">No references cited</span>');
    else parts.push('<span class="badge ok">' + n + ' reference' + (n > 1 ? 's' : '') + ' checked</span>');
    if ((v.bad || []).length) parts.push('<span class="badge bad">' + v.bad.length + ' unknown reference' + (v.bad.length > 1 ? 's' : '') + '</span>');
    const qn = (v.quotes || []).length;
    if (qn) parts.push('<span class="badge ' + (v.okQuotes === qn ? 'ok' : 'warn') + '">' + v.okQuotes + '/' + qn + ' quotes found in documents</span>');
    return parts.join(' ');
  }

  function showAnswer(item) {
    S.answer = item;
    const quotes = (item.verify && item.verify.quotes) || [];
    const srcHtml = item.citations.map((c) => {
      let t = esc((c.text || '').slice(0, 1600));
      quotes.filter((q) => q.ok).forEach((q) => { const qq = esc(q.text); if (qq.length > 10 && t.includes(qq)) t = t.split(qq).join('<mark>' + qq + '</mark>'); });
      return '<div class="src"><div class="src-h"><span>C' + c.n + ' · ' + esc(c.docShort) + ' · ' + esc(c.refLabel) + '</span><span class="muted">p.' + esc(c.page) + '</span></div>' + (c.title ? '<div class="small" style="font-weight:600">' + esc(c.title) + '</div>' : '') + '<div class="src-t">' + t + '</div><button class="linkbtn" data-clause="' + c.clauseId + '">Open in document ›</button></div>';
    }).join('');
    $('#viewAnswer').innerHTML =
      '<div class="card"><div class="card-head"><span class="label">Answer · ' + esc(item.modelLabel) + '</span><span>' + verifyBadge(item) + '</span></div>' +
      '<div class="small muted" style="margin-bottom:8px">Q: ' + esc(item.question) + '</div>' +
      '<div class="answer-text" id="answerText">' + fmtAnswer(item.answer, item.excerptCount) + '</div>' +
      (item.citations.length ? '<div class="refchips">' + item.citations.map((c) => '<button class="refchip" data-clause="' + c.clauseId + '">' + esc(c.docShort + ' ' + c.refLabel) + '</button>').join('') + '</div>' : '') +
      '</div>' +
      (item.citations.length ? '<div class="label">Source text</div><div class="sources">' + srcHtml + '</div>' : '') +
      answerActions();
    renderRelated(null, item.citations.map((c) => c.clauseId));
    if (isMobile()) window.scrollTo(0, 0);
  }

  function answerActions() {
    return '<div class="actions">' +
      '<button class="btn primary" data-act="comment">Use in review comment</button>' +
      '<button class="btn" data-act="compare-again">Compare with other AIs</button>' +
      '<div class="menu-wrap"><button class="btn" data-act="exportmenu">Export ▾</button><div class="menu hidden" id="expMenu" style="left:0;bottom:44px">' +
      '<button data-exp="docx">Word (.docx)</button><button data-exp="xlsx">Excel (.xlsx)</button><button data-exp="pdf">PDF</button><button data-exp="pptx">PowerPoint (.pptx)</button><button data-exp="txt">Text (.txt)</button></div></div>' +
      '<button class="btn" data-act="copyans">Copy</button>' +
      '<button class="btn" data-act="saveans">Save to clause library</button></div>';
  }

  function showSearch(q, excerpts) {
    S.answer = null;
    const html = excerpts.slice(0, 15).map((e) => {
      const c = e.clause; const t = c.text.length > 700 ? c.text.slice(0, 700) + '…' : c.text;
      return '<div class="result"><div class="r-h"><button class="refchip" data-clause="' + c.id + '">' + esc(e.docShort + ' ' + refLabel(c)) + '</button><b>' + esc(c.title || '') + '</b><span class="small muted">p.' + esc(c.page) + ' · ' + esc(e.docType) + '</span></div><div class="r-t">' + Search.highlight(t, q) + '</div></div>';
    }).join('');
    $('#viewAnswer').innerHTML = '<div class="card"><div class="card-head"><span class="label">Best-matching clauses · search mode</span><span class="small muted">' + excerpts.length + ' found</span></div>' + html + '</div>' +
      '<div class="note">Want a written answer with references? Pick an AI in the menu next to <b>Ask</b> — a connected AI, or a copy-paste option that works with your own ChatGPT / Copilot / Claude / Gemini account.</div>';
    renderRelated(null, excerpts.slice(0, 3).map((e) => e.clause.id));
  }

  /* ---------------- compare ---------------- */
  async function runCompare(q, excerpts, prompt) {
    const conf = AI.configured(S.settings);
    let list = (S.settings.compareModels || []).filter((k) => conf.includes(k));
    if (list.length < 2) list = conf;
    if (list.length < 2) { toast('Connect at least two AIs in Settings to compare.', { error: true }); return; }
    const el = $('#viewAnswer');
    el.innerHTML = '<div class="card-head"><span class="label">Comparing ' + list.length + ' AIs · same question, same contract excerpts</span></div><div class="compare">' +
      list.map((k) => '<div class="cmp" id="cmp-' + k + '"><div style="display:flex;gap:8px;align-items:center"><span class="dot" style="background:' + AI.PROVIDERS[k].color + '"></span><b>' + esc(AI.PROVIDERS[k].label) + '</b><span class="small muted">' + esc(S.settings.providers[k].model) + '</span></div><div><span class="spinner"></span></div></div>').join('') +
      '</div><div class="card" id="consensus" style="margin-top:12px"><span class="muted small">Waiting for answers…</span></div>';
    const items = {};
    await Promise.all(list.map(async (k) => {
      const box = $('#cmp-' + k); const t0 = performance.now();
      try {
        const text = await AI.call(k, S.settings, prompt);
        const item = makeItem(q, text, excerpts, AI.PROVIDERS[k].label + ' · ' + S.settings.providers[k].model);
        items[k] = item;
        box.innerHTML = box.firstElementChild.outerHTML + '<div class="small muted">' + ((performance.now() - t0) / 1000).toFixed(1) + ' s</div><div>' + verifyBadge(item) + '</div><div class="answer-text">' + fmtAnswer(text, excerpts.length) + '</div><div class="actions" style="margin-top:auto"><button class="btn primary" data-use="' + k + '">Use this answer</button><button class="btn" data-copycmp="' + k + '">Copy</button></div>';
      } catch (e) {
        box.innerHTML = box.firstElementChild.outerHTML + '<div style="color:var(--bad)" class="small">' + esc(e.message) + '</div>';
      }
    }));
    S._compare = { items, excerpts };
    for (const k of Object.keys(items)) await saveHistory(items[k]);
    const ok = Object.keys(items);
    const counts = {};
    ok.forEach((k) => items[k].citations.forEach((c) => { counts[c.clauseId] = (counts[c.clauseId] || 0) + 1; }));
    const ids = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    $('#consensus').innerHTML = ok.length ? '<div class="label" style="margin-bottom:8px">Consensus view</div>' +
      (ids.length ? '<div class="small muted" style="margin-bottom:8px">Clauses cited, and by how many of the ' + ok.length + ' AIs:</div><div class="refchips">' + ids.map((id) => '<button class="refchip" data-clause="' + id + '">' + esc(fullRef(S.byId[id])) + ' · ' + counts[id] + '/' + ok.length + '</button>').join('') + '</div>' : '<div class="muted small">No clauses were cited.</div>') +
      (ok.some((k) => (items[k].verify.bad || []).length) ? '<div class="small" style="color:var(--bad);margin-top:8px">⚠ ' + ok.filter((k) => (items[k].verify.bad || []).length).map((k) => AI.PROVIDERS[k].label).join(', ') + ' cited a reference that is not in the documents — check before relying on it.</div>' : '')
      : '<span class="muted small">None of the AIs answered.</span>';
    renderRelated(null, ids.slice(0, 4));
  }

  /* ---------------- copy-paste mode ---------------- */
  function openPaste(q, excerpts, prompt, key) {
    const m = AI.MANUAL[key];
    S.pendingPaste = { q, excerpts, key };
    $('#pastePrompt').value = prompt.full;
    $('#pasteReply').value = '';
    $('#pasteSite').textContent = 'Opens ' + m.site;
    $('#pasteTitle').textContent = 'Copy-paste mode · ' + m.label;
    openDialog('#dlgPaste');
  }

  /* ---------------- library + history ---------------- */
  async function saveToLibrary(entry) {
    entry.id = DB.uid('lib'); entry.projectId = S.project.id; entry.created = Date.now();
    await DB.put('library', entry); S.library.unshift(entry); renderLibrary();
    toast('Saved to clause library.');
  }
  function renderLibrary() {
    $('#libCount').textContent = S.library.length;
    const el = $('#viewLibrary');
    if (!S.library.length) { el.innerHTML = '<div class="card muted">Saved clauses and answers appear here — handy for references you use again and again.</div>'; return; }
    el.innerHTML = '<div class="actions" style="margin-bottom:10px"><button class="btn" data-libexp="docx">Export all to Word</button><button class="btn" data-libexp="xlsx">Export all to Excel</button></div><div class="list">' +
      S.library.map((x) => '<div class="li"><div class="lmain"><div class="ltitle">' + esc(x.title) + '</div><div class="lsub">' + (x.kind === 'clause' ? 'Clause' : 'Answer · ' + esc(x.item.modelLabel)) + ' · ' + new Date(x.created).toLocaleDateString() + '</div><div class="lbody">' + esc(x.kind === 'clause' ? x.text : x.item.answer) + '</div></div>' +
      '<div class="actions"><button class="btn" data-libopen="' + x.id + '">Open</button><button class="btn" data-libcopy="' + x.id + '">Copy</button><button class="btn icon danger" data-libdel="' + x.id + '" aria-label="Delete">✕</button></div></div>').join('') + '</div>';
  }
  function libToItem(x) {
    if (x.kind !== 'clause') return x.item;
    return { question: x.title, answer: x.text, citations: [{ n: 1, docShort: x.docShort, docType: x.docType, refLabel: x.refLabel, title: x.ctitle, page: x.page, text: x.text }], modelLabel: 'Clause library', project: S.project.name, created: x.created };
  }
  function renderHistory() {
    const el = $('#viewHistory');
    if (!S.history.length) { el.innerHTML = '<div class="card muted">Your questions and AI answers are kept here on this device.</div>'; return; }
    el.innerHTML = '<div class="actions" style="margin-bottom:10px"><button class="btn danger" data-act="clearhist">Clear history</button></div><div class="list">' +
      S.history.slice(0, 100).map((h) => '<div class="li"><div class="lmain"><div class="ltitle">' + esc(h.question) + '</div><div class="lsub">' + esc(h.modelLabel) + ' · ' + new Date(h.created).toLocaleString() + ' · ' + h.citations.length + ' refs</div></div><button class="btn" data-hist="' + h.id + '">Open</button></div>').join('') + '</div>';
  }

  /* ---------------- importing documents ---------------- */
  async function processFiles(files, opts) {
    files = Array.from(files || []); if (!files.length) return;
    S.importOpts = opts || null;
    const t = toast('Reading ' + files.length + ' file' + (files.length > 1 ? 's' : '') + '…', { sticky: true });
    S.pendingImport = [];
    for (const f of files) {
      t.firstChild.textContent = 'Reading ' + f.name + '…';
      try {
        const res = await Parse.extract(f, (p) => { t.firstChild.textContent = 'Reading ' + f.name + ' — ' + Math.round(p * 100) + '%'; }, (msg) => { t.firstChild.textContent = f.name + ': ' + msg; });
        const type = (S.importOpts && S.importOpts.type) || Parse.guessType(f.name);
        const doc = { id: DB.uid('doc'), projectId: S.project.id, name: f.name, type, short: Parse.shortName(type, f.name), fileType: res.fileType, pageCount: res.pages.length, added: Date.now() };
        doc.clauses = Parse.segment(res.pages, doc);
        doc.terms = Parse.findTerms(doc.clauses);
        const chars = res.pages.reduce((n, p) => n + p.text.replace(/\s/g, '').length, 0);
        const ocrPages = res.pages.filter((p) => p.ocr).length;
        doc.ocrPages = ocrPages;
        doc._note = ocrPages ? 'Scanned: text read by OCR on ' + ocrPages + ' page' + (ocrPages > 1 ? 's' : '') + ' — spot-check names and numbers.' : '';
        doc._warn = chars < 40 * Math.max(1, res.pages.length) ? (Parse.ocrAvailable() ? 'Very little text could be read. The scan may be too faint or handwritten.' : 'No text found — this looks like a scanned document. Open SubmittalIQ from its web address (or installed app) to read scans automatically, or turn on text recognition in Settings.') : '';
        S.pendingImport.push(doc);
      } catch (e) {
        toast(f.name + ': ' + e.message, { error: true, ms: 7000 });
      }
    }
    t.remove();
    if (S.pendingImport.length) showImport();
  }
  function showImport(editDoc) {
    const list = editDoc ? [editDoc] : S.pendingImport;
    $('#impTitle').textContent = editDoc ? 'Edit document' : 'Check imported documents';
    $('#impSave').textContent = editDoc ? 'Save' : 'Add to project';
    $('#impSave').dataset.edit = editDoc ? editDoc.id : '';
    $('#impBody').innerHTML = list.map((d, i) => '<div class="imp-row" data-i="' + i + '"><div><div class="fname" title="' + esc(d.name) + '">' + esc(d.name) + '</div><div class="small muted">' + (d.pageCount || 0) + ' pages · ' + (d.clauses || []).length + ' clauses found</div>' + (d._note ? '<div class="small" style="color:var(--ok)">' + esc(d._note) + '</div>' : '') + (d._warn ? '<div class="small" style="color:var(--warn)">' + esc(d._warn) + '</div>' : '') + ((!d._warn && !d._note && editDoc && docText(d) < 40 * Math.max(1, d.pageCount || 1)) ? '<div class="small" style="color:var(--warn)">This document has almost no readable text (probably a scan added before v1.2). Delete it and add the file again to read it with OCR.</div>' : '') + '</div>' +
      '<label class="field"><span class="small muted">Type</span><select class="input" data-f="type">' + Parse.DOC_TYPES.map((t) => '<option' + (t === d.type ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select></label>' +
      '<label class="field"><span class="small muted">Short name</span><input class="input" data-f="short" value="' + esc(d.short) + '"></label>' +
      (editDoc ? '<button class="btn danger" data-deldoc="' + d.id + '">Delete</button>' : '<button class="btn icon" data-skip="' + i + '" aria-label="Skip this file">✕</button>') + '</div>').join('');
    openDialog('#dlgImport');
  }
  async function saveImport() {
    const editId = $('#impSave').dataset.edit;
    const rows = $$('#impBody .imp-row');
    if (editId) {
      const d = S.docs.find((x) => x.id === editId); const r = rows[0];
      d.type = $('[data-f="type"]', r).value; d.short = $('[data-f="short"]', r).value.trim() || d.short;
      const clean = Object.assign({}, d); clean.clauses = d.clauses.map(stripClause);
      await DB.put('docs', clean);
    } else {
      for (const r of rows) {
        const d = S.pendingImport[parseInt(r.dataset.i, 10)]; if (!d) continue;
        d.type = $('[data-f="type"]', r).value; d.short = $('[data-f="short"]', r).value.trim() || d.short; delete d._warn; delete d._note;
        await DB.put('docs', d);
      }
      toast(rows.length + ' document' + (rows.length > 1 ? 's' : '') + ' added to ' + S.project.name + '.');
    }
    const added = editId ? [] : rows.map((r) => S.pendingImport[parseInt(r.dataset.i, 10)]).filter(Boolean).map((d) => d.id);
    const after = S.importOpts && S.importOpts.after;
    S.pendingImport = []; S.importOpts = null;
    closeDialog($('#dlgImport'));
    await loadProject(S.project.id);
    if (after) after(added);
  }
  function stripClause(c) { const o = Object.assign({}, c); delete o.xrefs; return o; }

  /* ---------------- settings ---------------- */
  function renderSettings() {
    const s = S.settings; const conf = AI.configured(s);
    let h = '<div class="note"><b>Privacy:</b> your documents are read and indexed on this device. When you ask an AI, only the matching clause extracts and your question are sent to the provider you choose. API keys are stored only in this browser on this device.</div>';
    h += '<label class="field"><span class="small muted">Workspace name</span><input class="input" id="setWs" value="' + esc(s.workspaceName) + '"></label>';
    h += '<div class="label">Submittal review</div><label class="field"><span class="small muted">Reviewer name (shown on comment sheets)</span><input class="input" id="setReviewer" value="' + esc(s.reviewer || '') + '" placeholder="Your name"></label>';
    h += '<div class="prov">' + ['A', 'B', 'C', 'D'].map((k) => '<label>Code ' + k + '<input class="input" data-code="' + k + '" value="' + esc((s.codes || {})[k] || '') + '"></label>').join('') + '</div>';
    h += '<div class="label">AI connections (API keys)</div>';
    h += '<div class="note">A subscription such as ChatGPT Plus or Claude Pro does not include an API key — keys are created separately on each provider\'s developer site (pay-as-you-go; Gemini has a free tier). Without a key, use the <b>copy-paste</b> options in the model menu with your normal account.</div>';
    Object.keys(AI.PROVIDERS).forEach((k) => {
      const P = AI.PROVIDERS[k]; const p = s.providers[k];
      h += '<div class="prov" data-prov="' + k + '"><div class="ph"><span class="dot" style="background:' + P.color + '"></span><b>' + esc(P.label) + '</b><span class="status ' + (conf.includes(k) ? 'on' : 'off') + '">' + (conf.includes(k) ? 'connected' : 'not set') + '</span>' + (P.note ? '<span class="small muted">' + esc(P.note) + '</span>' : '') + (P.keyUrl ? '<a class="small" href="' + P.keyUrl + '" target="_blank" rel="noopener" style="margin-left:auto">Get an API key ↗</a>' : '') + '</div>';
      if (k === 'custom') h += '<label class="full">Server address (OpenAI-compatible)<input class="input" data-f="baseUrl" value="' + esc(p.baseUrl) + '"></label>';
      h += '<label>API key<input class="input" type="password" data-f="key" value="' + esc(p.key) + '" autocomplete="off" placeholder="' + (k === 'custom' ? 'optional for local servers' : 'paste key') + '"></label>';
      h += '<label>Model<input class="input" data-f="model" value="' + esc(p.model) + '" list="ml-' + k + '"><datalist id="ml-' + k + '"></datalist></label>';
      h += '<div class="full actions">' + (k === 'custom' ? '<label class="small" style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" data-f="enabled"' + (p.enabled ? ' checked' : '') + '> Use this server</label>' : '') + '<button class="btn" data-models="' + k + '">Load model list</button><button class="btn" data-test="' + k + '">Test</button><label class="small" style="flex-direction:row;align-items:center;gap:6px;margin-left:auto"><input type="checkbox" data-cmp="' + k + '"' + ((s.compareModels || []).includes(k) ? ' checked' : '') + '> Include in Compare</label></div><div class="full small muted" data-out="' + k + '"></div></div>';
    });
    h += '<label class="field"><span class="small muted">Scanned PDFs and photos — text recognition (OCR, runs on this device)</span><select class="input" id="setOcr">' + [['eng+ara', 'English + Arabic'], ['eng', 'English only'], ['off', 'Off']].map(([v, l]) => '<option value="' + v + '"' + ((s.ocr || 'eng+ara') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>';
    h += '<label class="field"><span class="small muted">Clause extracts sent to the AI per question (more = fuller answers, but larger requests)</span><select class="input" id="setMax">' + [6, 8, 12, 16, 20, 30].map((n) => '<option' + (n === s.maxExcerpts ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>';
    h += '<div class="label">Your data</div><div class="actions"><button class="btn" data-ws="export">Export backup</button><button class="btn" data-ws="import">Import backup</button><button class="btn danger" id="wipeAll">Delete all data on this device</button></div>';
    h += '<div class="small muted">SubmittalIQ v' + APP_VERSION + '</div>';
    $('#setBody').innerHTML = h;
  }
  function readSettingsForm() {
    const s = S.settings;
    s.workspaceName = $('#setWs').value.trim() || 'My Workspace';
    s.maxExcerpts = parseInt($('#setMax').value, 10);
    s.ocr = $('#setOcr').value;
    s.reviewer = $('#setReviewer').value.trim();
    $$('#setBody [data-code]').forEach((i) => { s.codes[i.dataset.code] = i.value.trim() || s.codes[i.dataset.code]; });
    $$('#setBody .prov').forEach((box) => {
      const k = box.dataset.prov; const p = s.providers[k];
      $$('[data-f]', box).forEach((inp) => { p[inp.dataset.f] = inp.type === 'checkbox' ? inp.checked : inp.value.trim(); });
    });
    s.compareModels = $$('#setBody [data-cmp]').filter((c) => c.checked).map((c) => c.dataset.cmp);
  }

  /* ---------------- help ---------------- */
  function renderHelp() {
    const url = location.protocol.startsWith('http') ? location.href.split('#')[0] : '(your GitHub Pages address)';
    $('#helpBody').innerHTML =
      '<p><b>SubmittalIQ</b> finds the exact clause, page and wording in your contract documents to support your submittal review responses.</p>' +
      '<div class="label">Quick start</div><ol><li>Use the <b>' + esc(S.settings.workspaceName) + '</b> menu (top left) to pick or create a project. <i>Sample Project – My Project</i> is preloaded to try things out.</li><li>Drag &amp; drop your contract documents (several at once): Conditions, Particular Conditions, Specifications, Employer\'s Requirements, Addenda, Submittals.</li><li>Type a question, keyword or clause number in <b>Ask the contract</b>. Choose tone, output type, length and what to include.</li><li>Click any reference chip to open the clause. Check <b>Related clauses</b> for amendments and cross-references.</li><li>Export the answer to Word, Excel, PDF or PowerPoint, copy it, or save it to the clause library.</li></ol>' +
      '<div class="label">AI options</div><ul><li><b>Search only</b> — no AI, works offline, shows best-matching clauses.</li><li><b>Connected AI</b> — add an API key in Settings (Claude, ChatGPT, Gemini, DeepSeek, Perplexity, or a local server).</li><li><b>Compare</b> — run the same question on several AIs and see where they agree.</li><li><b>Copy-paste</b> — use any AI website (incl. Copilot) with your normal account.</li></ul>' +
      '<div class="label">Install on your devices</div><ul><li><b>Web:</b> open ' + esc(url) + '</li><li><b>Windows PC:</b> open the address in Edge or Chrome → click the <b>Install</b> button (or the ⊕ icon in the address bar). It then opens like a normal desktop app and works offline. No admin rights needed.</li><li><b>Android:</b> open in Chrome → ⋮ menu → <b>Add to Home screen / Install app</b>.</li><li><b>iPhone:</b> open in Safari → Share → <b>Add to Home Screen</b>.</li></ul>' +
      '<div class="label">Moving data between devices</div><p>Each device keeps its own data. Use Workspace menu → <b>Export backup</b>, then <b>Import backup</b> on the other device.</p>';
  }

  /* ---------------- events ---------------- */
  function bind() {
    document.addEventListener('click', async (e) => {
      const t = e.target.closest('button, [data-clause], label, a'); if (!t) { closeMenus(); return; }
      if (!t.closest('.menu-wrap')) closeMenus();
      const d = t.dataset;

      if (d.close !== undefined) { closeDialog(t.closest('dialog')); return; }
      if (d.mode) { setMode(d.mode); return; }
      if (window.Review && (t.closest('#reviewApp') || t.closest('#dlgReviewClause'))) { if (await Review.click(e, t)) return; }
      if (t.id === 'wsBtn') { renderWsMenu(); const m = $('#wsMenu'); closeMenus(m); m.classList.toggle('hidden'); return; }
      if (d.proj) { closeMenus(); await loadProject(d.proj); return; }
      if (t.closest('#wsMenu') && d.act) { closeMenus(); await wsAction(d.act); return; }
      if (d.ws) { await wsAction(d.ws); return; }
      if (t.id === 'scopeBtn') { const m = $('#scopeMenu'); closeMenus(m); m.classList.toggle('hidden'); return; }
      if (d.scope === 'all') { S.project.scopeExcluded = []; await saveScope(); return; }
      if (d.scope === 'contract') { S.project.scopeExcluded = S.docs.filter((x) => x.type === 'Submittal' || x.type === 'Correspondence').map((x) => x.id); await saveScope(); return; }
      if (d.docmenu) { e.preventDefault(); e.stopPropagation(); showImport(S.docs.find((x) => x.id === d.docmenu)); return; }
      if (d.deldoc) {
        const doc = S.docs.find((x) => x.id === d.deldoc);
        if (confirm('Remove "' + doc.name + '" from this project?')) { await DB.del('docs', doc.id); closeDialog($('#dlgImport')); await loadProject(S.project.id); }
        return;
      }
      if (d.skip !== undefined) { S.pendingImport[parseInt(d.skip, 10)] = null; t.closest('.imp-row').remove(); return; }
      if (d.clause && !t.closest('summary.doc-head')) {
        if (t.closest('summary') && t.classList.contains('node')) {
          if (e.target.classList.contains('caret')) return; // caret only expands/collapses
          e.preventDefault(); t.closest('details').open = true;
        }
        if (d.term) S.lastQuery = d.term;
        openClause(d.clause, { stay: false }); return;
      }
      if (d.cite) {
        const item = S.answer || (S._compare && Object.values(S._compare.items)[0]);
        const ids = item ? item.excerptIds : null;
        if (ids && ids[parseInt(d.cite, 10) - 1]) openClause(ids[parseInt(d.cite, 10) - 1]);
        return;
      }
      if (d.q) { ask(d.q); return; }
      if (d.inc) { S.settings.include[d.inc] = !S.settings.include[d.inc]; t.setAttribute('aria-pressed', String(S.settings.include[d.inc])); saveSettings(); return; }
      if (t.classList.contains('tab')) { showView(d.view); return; }
      if (d.m) { setMTab(d.m); return; }
      if (d.up !== undefined) { movePrec(parseInt(d.up, 10), -1); return; }
      if (d.down !== undefined) { movePrec(parseInt(d.down, 10), 1); return; }
      if (t.id === 'precReset') { S.project.precedence = DEFAULT_PREC.slice(); await DB.put('projects', S.project); renderPrec(); return; }

      // answer actions
      if (d.act === 'settings' || t.id === 'settingsBtn') { renderSettings(); openDialog('#dlgSettings'); return; }
      if (d.act === 'upload' || t.id === 'uploadBtn' || t.id === 'dropzone') { $('#fileInput').click(); return; }
      if (t.id === 'helpBtn') { renderHelp(); openDialog('#dlgHelp'); return; }
      if (t.id === 'themeBtn') { S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark'; applyTheme(); saveSettings(); return; }
      if (t.id === 'installBtn') { if (S.installEvt) { S.installEvt.prompt(); S.installEvt = null; t.classList.add('hidden'); } return; }
      if (d.act === 'exportmenu') { const m = $('#expMenu'); closeMenus(m); m.classList.toggle('hidden'); return; }
      if (d.exp && S.answer) { closeMenus(); try { await Exporter.run(d.exp, [S.answer]); toast('Exported.'); } catch (err) { toast('Export failed: ' + err.message, { error: true }); } return; }
      if (d.act === 'copyans' && S.answer) { await Exporter.run('copy', [S.answer]); toast('Answer copied with references.'); return; }
      if (d.act === 'saveans' && S.answer) { await saveToLibrary({ kind: 'answer', title: S.answer.question, item: S.answer }); return; }
      if (d.act === 'comment' && S.answer) {
        S.settings.output = 'Review comment(s)'; renderOptions(); saveSettings();
        const m = $('#modelSel').value; if (m === 'search') { toast('Pick an AI first.', { error: true }); return; }
        ask(S.answer.question); return;
      }
      if (d.act === 'compare-again' && S.answer) {
        const conf = AI.configured(S.settings);
        if (conf.length < 2) { toast('Connect at least two AIs in Settings to compare. You can also re-ask using a copy-paste option.', { error: true, ms: 6000 }); return; }
        ask(S.answer.question, { model: 'compare' }); return;
      }
      if (d.use && S._compare) { const it = S._compare.items[d.use]; showAnswer(it); return; }
      if (d.copycmp && S._compare) { await Exporter.run('copy', [S._compare.items[d.copycmp]]); toast('Copied.'); return; }
      if (d.act === 'retry-search' && S._failed) { showSearch(S._failed.q, S._failed.excerpts); return; }
      if (d.act === 'retry-manual' && S._failed) { openPaste(S._failed.q, S._failed.excerpts, S._failed.prompt, 'chatgpt_web'); return; }

      // clause viewer actions
      const c = S.byId[S.current];
      if (d.act === 'askabout' && c) { $('#q').value = 'Explain ' + fullRef(c) + (c.title ? ' (' + c.title + ')' : '') + ' and what it requires from the Contractor.'; setMTab('ask'); showView('answer'); $('#q').focus(); return; }
      if (d.act === 'copyclause' && c) { await Exporter.copy(fullRef(c) + (c.title ? ' — ' + c.title : '') + ' (p.' + c.page + ')\n' + c.text); toast('Clause copied with reference.'); return; }
      if (d.act === 'saveclause' && c) { const dd = docOf(c); await saveToLibrary({ kind: 'clause', title: fullRef(c) + (c.title ? ' — ' + c.title : ''), text: c.text, docShort: dd.short, docType: dd.type, refLabel: refLabel(c), ctitle: c.title, page: c.page, clauseId: c.id }); return; }

      // library / history
      if (d.libdel) { await DB.del('library', d.libdel); S.library = S.library.filter((x) => x.id !== d.libdel); renderLibrary(); return; }
      if (d.libcopy) { const x = S.library.find((y) => y.id === d.libcopy); await Exporter.run('copy', [libToItem(x)]); toast('Copied.'); return; }
      if (d.libopen) { const x = S.library.find((y) => y.id === d.libopen); if (x.kind === 'clause' && S.byId[x.clauseId]) openClause(x.clauseId); else if (x.kind !== 'clause') showAnswer(x.item); else toast('That clause\'s document is no longer in this project.'); if (x.kind !== 'clause') showView('answer'); return; }
      if (d.libexp) { try { await Exporter.run(d.libexp, S.library.map(libToItem), 'SubmittalIQ — Clause library'); } catch (err) { toast(err.message, { error: true }); } return; }
      if (d.hist) { const h = S.history.find((x) => x.id === d.hist); showAnswer(h); showView('answer'); return; }
      if (d.act === 'clearhist') { if (!confirm('Clear all history for this project?')) return; for (const h of S.history) await DB.del('history', h.id); S.history = []; renderHistory(); return; }

      // settings dialog
      if (d.models) {
        readSettingsForm(); const out = $('[data-out="' + d.models + '"]'); out.textContent = 'Loading…';
        try { const list = await AI.listModels(d.models, S.settings); $('#ml-' + d.models).innerHTML = list.map((m) => '<option value="' + esc(m) + '">').join(''); out.textContent = list.length + ' models found — click the Model box to pick one.'; } catch (err) { out.textContent = 'Could not load models: ' + err.message; }
        return;
      }
      if (d.test) {
        readSettingsForm(); const out = $('[data-out="' + d.test + '"]'); out.textContent = 'Testing…';
        try { const r = await AI.call(d.test, S.settings, { system: 'Reply with the single word OK.', user: 'Test' }); out.innerHTML = '<span style="color:var(--ok)">✓ Connected.</span> Reply: ' + esc((r || '').slice(0, 60)); } catch (err) { out.innerHTML = '<span style="color:var(--bad)">✕ ' + esc(err.message) + '</span>'; }
        return;
      }
      if (t.id === 'setSave') { readSettingsForm(); saveSettings(); renderHeader(); renderModelSel(); closeDialog($('#dlgSettings')); renderWelcomeIfIdle(); toast('Settings saved.'); return; }
      if (t.id === 'wipeAll') {
        if (!confirm('Delete ALL projects, documents, history and settings (including API keys) from this device? This cannot be undone.')) return;
        const data = await DB.exportAll(); for (const s of ['projects', 'docs', 'library', 'history']) for (const it of data[s]) await DB.del(s, it.id);
        localStorage.removeItem('siq.settings.v1'); location.reload(); return;
      }
      if (t.id === 'impSave') { await saveImport(); return; }
      if (t.id === 'pasteCopy') { await Exporter.copy($('#pastePrompt').value); window.open(AI.MANUAL[S.pendingPaste.key].site, '_blank', 'noopener'); toast('Prompt copied — paste it into the AI website.'); return; }
      if (t.id === 'pasteDone') {
        const txt = $('#pasteReply').value.trim(); if (!txt) { toast('Paste the AI reply first.', { error: true }); return; }
        const p = S.pendingPaste; const item = makeItem(p.q, txt, p.excerpts, AI.MANUAL[p.key].label + ' (copy-paste)');
        closeDialog($('#dlgPaste')); await saveHistory(item); showAnswer(item); showView('answer'); return;
      }
    });

    document.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.dataset.doc && t.closest('#scopeMenu')) {
        const ex = new Set(S.project.scopeExcluded || []);
        if (t.checked) ex.delete(t.dataset.doc); else ex.add(t.dataset.doc);
        S.project.scopeExcluded = Array.from(ex); await saveScope();
        $('#scopeMenu').classList.remove('hidden');
      }
      if (t.id === 'modelSel') { S.settings.model = t.value; saveSettings(); }
      if (t.id === 'toneSel') { S.settings.tone = t.value; saveSettings(); }
      if (t.id === 'outSel') { S.settings.output = t.value; saveSettings(); }
      if (t.id === 'lenSel') { S.settings.length = t.value; saveSettings(); }
      if (t.id === 'fileInput') { await processFiles(t.files); t.value = ''; }
      if (window.Review && t.closest('#reviewApp')) Review.change(e, t);
    });

    document.addEventListener('toggle', (e) => {
      const det = e.target;
      if (det.classList && det.classList.contains('docnode') && det.open) { const ul = $('ul[data-lazy]', det); if (ul) fillLazy(ul); }
    }, true);

    $('#askForm').addEventListener('submit', (e) => { e.preventDefault(); ask(); });
    let ft; $('#treeFilter').addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(renderTree, 200); });

    // drag & drop anywhere
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { dragDepth++; $('#dropOverlay').classList.remove('hidden'); } });
    window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#dropOverlay').classList.add('hidden'); });
    window.addEventListener('dragover', (e) => { e.preventDefault(); });
    window.addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; $('#dropOverlay').classList.add('hidden'); if (e.dataTransfer && e.dataTransfer.files.length) processFiles(e.dataTransfer.files); });

    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; $('#installBtn').classList.remove('hidden'); });
    window.matchMedia('(max-width: 900px)').addEventListener('change', () => { if (!isMobile()) document.body.dataset.mtab = 'ask'; });
  }

  function setMode(mode) {
    document.body.dataset.mode = mode;
    $$('[data-mode]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
    S.settings.mode = mode; saveSettings();
    if (mode === 'review' && window.Review) Review.show();
    window.scrollTo(0, 0);
  }
  function askInContract(q) { setMode('ask'); setMTab('ask'); ask(q); }

  function renderWelcomeIfIdle() { if (!S.answer && !$('#viewAnswer .result')) renderWelcome(); }
  function applyTheme() {
    document.documentElement.dataset.theme = S.settings.theme;
    $('meta[name="theme-color"]').setAttribute('content', S.settings.theme === 'dark' ? '#121212' : '#F6F5F1');
  }

  /* ---------------- offline + updates ---------------- */
  function registerSW() {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const notify = (w) => toast('A new version of SubmittalIQ is ready.', { sticky: true, action: 'Update now', onAction: () => w.postMessage('skipWaiting') });
      if (reg.waiting && navigator.serviceWorker.controller) notify(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) notify(w); });
      });
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    }).catch(() => {});
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  }

  async function init() {
    S.settings = Settings.load();
    applyTheme(); renderOptions(); renderModelSel(); bind();
    try { await loadProjects(); } catch (e) {
      $('#viewAnswer').innerHTML = '<div class="card"><b>Could not open local storage.</b><div class="muted">' + esc(e.message) + ' — if you opened the file directly, try Edge/Chrome, or use the web address.</div></div>';
    }
    if (S.settings.mode === 'review') setMode('review');
    registerSW();
  }
  window.SIQApp = { S, esc, toast, docOf, num, refLabel, fullRef, openDialog, closeDialog, isMobile, processFiles, saveSettings, askInContract, setMode, renderModelOptions: () => $('#modelSel').innerHTML, version: APP_VERSION };
  init();
  window.SIQ = S;
})();
