/* SubmittalIQ — AI connectors, prompt building and citation checking.
   Calls go straight from this device to each AI provider. Keys never leave the device except to that provider. */
(function () {
  const PROVIDERS = {
    anthropic: { label: 'Claude', site: 'https://claude.ai/new', keyUrl: 'https://console.anthropic.com/settings/keys', color: '#F2A33A' },
    openai: { label: 'ChatGPT', site: 'https://chatgpt.com/', keyUrl: 'https://platform.openai.com/api-keys', color: '#4ADE80' },
    gemini: { label: 'Gemini', site: 'https://gemini.google.com/app', keyUrl: 'https://aistudio.google.com/app/apikey', color: '#60A5FA', note: 'Free tier available' },
    deepseek: { label: 'DeepSeek', site: 'https://chat.deepseek.com/', keyUrl: 'https://platform.deepseek.com/api_keys', color: '#A78BFA' },
    perplexity: { label: 'Perplexity', site: 'https://www.perplexity.ai/', keyUrl: 'https://www.perplexity.ai/settings/api', color: '#22D3EE' },
    custom: { label: 'Local / custom', site: '', keyUrl: '', color: '#F472B6', note: 'Any OpenAI-compatible server, e.g. Ollama or LM Studio on this PC' }
  };
  // Copy-paste only (no public API for personal accounts)
  const MANUAL = {
    copilot: { label: 'Copilot', site: 'https://copilot.microsoft.com/' },
    chatgpt_web: { label: 'ChatGPT (website)', site: 'https://chatgpt.com/' },
    claude_web: { label: 'Claude (website)', site: 'https://claude.ai/new' },
    gemini_web: { label: 'Gemini (website)', site: 'https://gemini.google.com/app' },
    deepseek_web: { label: 'DeepSeek (website)', site: 'https://chat.deepseek.com/' },
    perplexity_web: { label: 'Perplexity (website)', site: 'https://www.perplexity.ai/' }
  };

  function configured(settings) {
    return Object.keys(PROVIDERS).filter((k) => {
      const p = settings.providers[k];
      return k === 'custom' ? !!(p.baseUrl && p.model && (p.key || /localhost|127\.0\.0\.1/.test(p.baseUrl))) && !!p.enabled : !!p.key;
    });
  }

  function lengthHint(len) {
    return { Brief: 'Keep the answer to 3-5 sentences.', Standard: 'Keep the answer focused, around 120-250 words.', Detailed: 'Give a thorough answer, up to about 500 words, organised with short headings or bullets.' }[len] || '';
  }

  function outputHint(out) {
    return {
      'Direct answer': 'Answer the question directly.',
      'Review comment(s)': 'Write the answer as numbered consultant review comments addressed to the Contractor, each ending with its contract reference, ready to paste into a comment sheet.',
      'Summary': 'Summarise what the contract says on this topic.',
      'Checklist': 'Answer as a checklist of requirements, one requirement per line, each with its reference.',
      'Response letter': 'Write the answer as a short formal letter paragraph that a consultant could send, citing the clauses.'
    }[out] || 'Answer the question directly.';
  }

  /* Build the prompt from the question + retrieved clause excerpts. */
  function buildPrompt(q, excerpts, opts) {
    const inc = opts.include || {};
    const rules = [
      'You are an assistant to a construction consultant who reviews contractor submittals and correspondence against the project documents (contract, specifications, letters, submittals).',
      'Answer ONLY from the numbered document excerpts provided. If the excerpts do not contain the answer, say clearly that the uploaded documents do not cover it — do not guess or use outside knowledge.',
      'The user may refer to documents by their short name (e.g. "COR 1", "PC", "SUB-MEP-001"). Each excerpt is labelled with its document short name and file name — use those labels to tell the documents apart.',
      'When asked to compare documents (e.g. whether a reply answers a letter), go through each point raised in one document and state whether and how the other document addresses it.',
      'Cite every statement with the excerpt number in square brackets, e.g. [C2] or [C1][C4]. Never invent excerpt numbers.',
      'Where documents conflict, apply the order of precedence given below and say which document prevails.',
      'Tone: ' + (opts.tone || 'Professional / Formal') + '.',
      outputHint(opts.output), lengthHint(opts.length)
    ];
    if (inc.clauses) rules.push('Mention the clause or section number in the text (e.g. "Sub-Clause 4.4.3").');
    if (inc.pages) rules.push('Mention page numbers where helpful (e.g. "p.14").');
    if (inc.quotes) rules.push('Include short direct quotes of the key wording, copied exactly, in double quotation marks.');
    if (inc.references) rules.push('End with a line "References:" listing each cited document and clause.');
    if (inc.risks) rules.push('Add a short "Risk flags:" section noting ambiguities, conflicts or time-bars the consultant should watch.');
    if (inc.related) rules.push('If other clauses in the excerpts are closely related, add a final line "Related: [Cx], [Cy]".');
    const prec = (opts.precedence || []).length ? 'Order of precedence for this project: ' + opts.precedence.map((p, i) => (i + 1) + '. ' + p).join('; ') + '.' : '';
    const docsSeen = []; excerpts.forEach((e) => { const k = e.docShort + '|' + (e.docName || ''); if (!docsSeen.includes(k)) docsSeen.push(k); });
    const docList = 'Documents included below: ' + docsSeen.map((k) => { const [sh, nm] = k.split('|'); const ex = excerpts.find((e) => e.docShort === sh && (e.docName || '') === nm); return sh + ' = "' + nm + '" (' + ex.docType + ')'; }).join('; ') + '.';
    const ctx = excerpts.map((e, i) => '[C' + (i + 1) + '] ' + e.docShort + (e.docName ? ' ("' + e.docName + '")' : '') + ' — ' + e.docType + ' — ' + refLabel(e.clause, e.docShort) + (e.clause.title ? ' "' + e.clause.title + '"' : '') + ' — p.' + e.clause.page + '\n' + e.clause.text).join('\n\n');
    const system = rules.join('\n') + (prec ? '\n' + prec : '');
    const user = docList + '\n\nDOCUMENT EXCERPTS:\n\n' + ctx + '\n\nQUESTION:\n' + q;
    return { system, user, full: system + '\n\n' + user };
  }

  function refLabel(c, short) {
    const r = c.ref;
    if (short && / §/.test(r)) {
      const sec = r.split(' §')[0].replace(/\s/g, '');
      if (short.replace(/\s/g, '').includes(sec)) return '§' + r.split(' §').pop();
    }
    if (short && /^Section /.test(r) && short.replace(/\s/g, '').includes(r.slice(8).replace(/\s/g, ''))) return 'Section (general)';
    if (/^Section|§|^p\.|^Sheet|^Slide/.test(r)) return r.replace('§', '§ ');
    return 'Clause ' + r;
  }

  async function postJSON(url, headers, body) {
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body) });
    } catch (e) {
      throw new Error('Could not reach the provider (network blocked or no internet). If this keeps happening, use copy-paste mode.');
    }
    const txt = await res.text();
    let data; try { data = JSON.parse(txt); } catch (e) { data = null; }
    if (!res.ok) {
      const msg = (data && (data.error && (data.error.message || data.error) || data.message)) || txt.slice(0, 200);
      throw new Error('HTTP ' + res.status + ': ' + (typeof msg === 'string' ? msg : JSON.stringify(msg)));
    }
    return data;
  }

  async function getJSON(url, headers) {
    const res = await fetch(url, { headers: headers || {} });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + ((data.error && data.error.message) || 'request failed'));
    return data;
  }

  async function call(providerKey, settings, prompt) {
    const p = settings.providers[providerKey];
    if (providerKey === 'anthropic') {
      const d = await postJSON('https://api.anthropic.com/v1/messages', {
        'x-api-key': p.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true'
      }, { model: p.model, max_tokens: 2000, system: prompt.system, messages: [{ role: 'user', content: prompt.user }] });
      return (d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    }
    if (providerKey === 'gemini') {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(p.model) + ':generateContent?key=' + encodeURIComponent(p.key);
      const d = await postJSON(url, {}, { systemInstruction: { parts: [{ text: prompt.system }] }, contents: [{ role: 'user', parts: [{ text: prompt.user }] }] });
      const parts = (((d.candidates || [])[0] || {}).content || {}).parts || [];
      const out = parts.map((x) => x.text || '').join('');
      if (!out && d.promptFeedback) throw new Error('Gemini blocked the request: ' + JSON.stringify(d.promptFeedback));
      return out;
    }
    // OpenAI-compatible: OpenAI, DeepSeek, Perplexity, custom
    const base = { openai: 'https://api.openai.com/v1', deepseek: 'https://api.deepseek.com', perplexity: 'https://api.perplexity.ai', custom: (p.baseUrl || '').replace(/\/$/, '') }[providerKey];
    const headers = p.key ? { Authorization: 'Bearer ' + p.key } : {};
    const d = await postJSON(base + '/chat/completions', headers, {
      model: p.model, messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }]
    });
    return ((((d.choices || [])[0] || {}).message || {}).content) || '';
  }

  async function listModels(providerKey, settings) {
    const p = settings.providers[providerKey];
    if (providerKey === 'anthropic') {
      const d = await getJSON('https://api.anthropic.com/v1/models?limit=100', { 'x-api-key': p.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });
      return (d.data || []).map((m) => m.id);
    }
    if (providerKey === 'gemini') {
      const d = await getJSON('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(p.key));
      return (d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
    }
    if (providerKey === 'perplexity') return ['sonar', 'sonar-pro', 'sonar-reasoning'];
    const base = { openai: 'https://api.openai.com/v1', deepseek: 'https://api.deepseek.com', custom: (p.baseUrl || '').replace(/\/$/, '') }[providerKey];
    const d = await getJSON(base + '/models', p.key ? { Authorization: 'Bearer ' + p.key } : {});
    return (d.data || []).map((m) => m.id).sort();
  }

  /* Check that citations point at real excerpts and that quoted text really appears in the documents. */
  function verify(text, excerpts) {
    const norm = (s) => (s || '').toLowerCase().replace(/[“”"’']/g, '').replace(/\s+/g, ' ').trim();
    const cites = []; const bad = [];
    (text.match(/\[C(\d+)\]/g) || []).forEach((m) => {
      const n = parseInt(m.slice(2), 10);
      if (n >= 1 && n <= excerpts.length) { if (!cites.includes(n)) cites.push(n); } else if (!bad.includes(n)) bad.push(n);
    });
    const quotes = [];
    const re = /[“"]([^”"]{12,400})[”"]/g; let m;
    const all = norm(excerpts.map((e) => e.clause.text + ' ' + e.clause.title).join(' '));
    while ((m = re.exec(text))) {
      const q = norm(m[1].replace(/\.\.\.|…/g, ' '));
      const pieces = q.split(/\s{2,}/).filter(Boolean);
      const ok = pieces.every((pc) => all.includes(pc));
      quotes.push({ text: m[1], ok });
    }
    return { cites, bad, quotes, okQuotes: quotes.filter((q) => q.ok).length };
  }

  window.AI = { PROVIDERS, MANUAL, configured, buildPrompt, call, listModels, verify, refLabel };
})();
