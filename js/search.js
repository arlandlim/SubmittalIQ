/* SubmittalIQ — local clause search (works offline, no AI needed). */
(function () {
  const STOP = new Set(('a an and are as at be by for from has have if in into is it its of on or that the their then there these this to was were will with shall be any all such may can must not no other which who what when where how does do did under within without per than been being also each both upon our your we you they he she them his her about after before during over more less same').split(' '));

  function norm(s) { return (s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9.؀-ۿ' ]+/g, ' '); }
  function stem(w) {
    if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
    if (w.length > 6 && w.endsWith('ing')) return w.slice(0, -3);
    if (w.length > 5 && w.endsWith('ed')) return w.slice(0, -2);
    return w;
  }
  const SYN = { prevail: 'priority', precedence: 'priority', conflict: 'discrepancy', approve: 'review', approval: 'review', manual: 'manual', warranty: 'warranty', guarantee: 'warranty', late: 'time', deadline: 'time', handover: 'taking', takeover: 'taking' };
  function expand(s) { return (s || '').replace(/o\s*&\s*m\b/gi, 'operation maintenance').replace(/\bas-?built/gi, 'as-built'); }
  function tokens(s, withSyn) {
    const base = norm(expand(s)).split(/\s+/).map((w) => w.replace(/^\.+|\.+$/g, '')).filter((w) => w && !STOP.has(w) && w.length > 1).map(stem);
    if (!withSyn) return base;
    const extra = []; base.forEach((w) => { if (SYN[w] && SYN[w] !== w) extra.push(stem(SYN[w])); });
    return base.concat(extra);
  }

  class Index {
    constructor(clauses) {
      this.clauses = clauses;
      this.df = {}; this.docs = []; let total = 0;
      clauses.forEach((c) => {
        const tf = {};
        const title = tokens(c.title); const body = tokens(c.text);
        title.forEach((t) => { tf[t] = (tf[t] || 0) + 3; });
        body.forEach((t) => { tf[t] = (tf[t] || 0) + 1; });
        const len = title.length * 3 + body.length;
        total += len;
        Object.keys(tf).forEach((t) => { this.df[t] = (this.df[t] || 0) + 1; });
        this.docs.push({ tf, len });
      });
      this.avg = clauses.length ? total / clauses.length : 1;
    }
    search(query, opts) {
      opts = opts || {};
      const limit = opts.limit || 20;
      const q = tokens(query, true);
      const N = this.clauses.length || 1;
      const refQ = (query.match(/\b\d{1,3}(?:\.\d{1,3}){1,4}\b/g) || []);
      const secQ = (query.match(/\b\d{2}\s?\d{2}\s?\d{2}\b/g) || []).map((s) => s.replace(/\s/g, ''));
      const phrase = norm(query).trim();
      const res = [];
      this.clauses.forEach((c, i) => {
        if (opts.filter && !opts.filter(c)) return;
        const d = this.docs[i]; let s = 0;
        q.forEach((t) => {
          const f = d.tf[t]; if (!f) return;
          const idf = Math.log(1 + (N - (this.df[t] || 0) + 0.5) / ((this.df[t] || 0) + 0.5));
          s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / this.avg));
        });
        const num = c.ref.split(' §').pop();
        const exact = refQ.includes(num);
        if (!exact && (c.text || '').length < 20) return; // heading-only entries
        if (exact) s += 8;
        if (secQ.length && secQ.some((x) => c.ref.replace(/\s/g, '').includes(x))) s += 3;
        if (phrase.length > 8 && norm(c.text).includes(phrase)) s += 4;
        if (s > 0) res.push({ clause: c, score: s });
      });
      res.sort((a, b) => b.score - a.score);
      return res.slice(0, limit);
    }
  }

  function highlight(text, query) {
    const esc = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const words = tokens(query).filter((w) => w.length > 2);
    let html = esc(text);
    if (!words.length) return html;
    const re = new RegExp('\\b(' + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')[a-z]*', 'gi');
    return html.replace(re, '<mark>$&</mark>');
  }

  window.Search = { Index, tokens, highlight, norm };
})();
