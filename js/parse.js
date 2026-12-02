/* SubmittalIQ — read documents (PDF, Word, Excel, PowerPoint, text) and split them into clauses. */
(function () {
  const isFile = location.protocol === 'file:';
  const loaded = {};

  function loadScript(src) {
    if (loaded[src]) return loaded[src];
    loaded[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
    return loaded[src];
  }

  async function ensurePdf() {
    await loadScript('lib/pdf.min.js');
    if (isFile) {
      // Opened by double-click: browsers block workers on file://, so run pdf.js on the main thread.
      await loadScript('lib/pdf.worker.min.js');
    } else {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
    }
    return window.pdfjsLib;
  }

  const DOC_TYPES = [
    'Contract Agreement', 'Particular Conditions', 'General Conditions', "Employer's Requirements",
    'Specification', 'Drawings', 'Addenda & Tender Queries', 'Submittal', 'Correspondence', 'Other'
  ];
  const TYPE_SHORT = {
    'Contract Agreement': 'AGR', 'Particular Conditions': 'PC', 'General Conditions': 'GC',
    "Employer's Requirements": 'ER', 'Specification': 'Spec', 'Drawings': 'DWG',
    'Addenda & Tender Queries': 'ADD', 'Submittal': 'SUB', 'Correspondence': 'COR', 'Other': 'DOC'
  };

  function guessType(name) {
    const n = name.toLowerCase();
    if (/particular|special cond|pcc|\bpc\b/.test(n)) return 'Particular Conditions';
    if (/general cond|gcc|fidic|conditions of contract|\bgc\b/.test(n)) return 'General Conditions';
    if (/agreement|contract form|form of contract/.test(n)) return 'Contract Agreement';
    if (/employer|requirement|\ber\b/.test(n)) return "Employer's Requirements";
    if (/addend|tender quer|clarif|\btq\b/.test(n)) return 'Addenda & Tender Queries';
    if (/spec|section|\d{2}[ _-]?\d{2}[ _-]?\d{2}/.test(n)) return 'Specification';
    if (/drawing|dwg|layout|plan\b/.test(n)) return 'Drawings';
    if (/submittal|\bsub[-_ ]|o&m|shop dr|method statement|material/.test(n)) return 'Submittal';
    if (/letter|rfi|email|memo/.test(n)) return 'Correspondence';
    return 'Other';
  }

  function shortName(type, name) {
    const sec = name.match(/(\d{2})[ _-]?(\d{2})[ _-]?(\d{2})/);
    if (type === 'Specification' && sec) return 'Spec ' + sec[1] + ' ' + sec[2] + ' ' + sec[3];
    return TYPE_SHORT[type] || 'DOC';
  }

  /* ---------- text extraction: returns [{page, text}] ---------- */
  async function extractPdf(buf, onProgress) {
    const pdfjs = await ensurePdf();
    const pdf = await pdfjs.getDocument({ data: buf }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      let lastY = null; let line = ''; const lines = [];
      tc.items.forEach((it) => {
        const y = it.transform ? Math.round(it.transform[5]) : 0;
        if (lastY !== null && Math.abs(y - lastY) > 3) { lines.push(line); line = ''; }
        line += (line && !line.endsWith(' ') && it.str && !it.str.startsWith(' ') ? ' ' : '') + it.str;
        lastY = y;
        if (it.hasEOL) { lines.push(line); line = ''; lastY = null; }
      });
      if (line) lines.push(line);
      pages.push({ page: i, text: lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n') });
      if (onProgress) onProgress(i / pdf.numPages);
    }
    return pages;
  }

  async function extractDocx(buf) {
    await loadScript('lib/mammoth.browser.min.js');
    const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
    return splitPseudoPages(res.value);
  }

  async function extractXlsx(buf) {
    await loadScript('lib/xlsx.full.min.js');
    const wb = window.XLSX.read(buf, { type: 'array' });
    return wb.SheetNames.map((sn, i) => {
      const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, blankrows: false });
      const text = rows.map((r) => r.filter((c) => c !== null && c !== undefined && c !== '').join(' | ')).filter(Boolean).join('\n');
      return { page: i + 1, label: 'Sheet: ' + sn, text: 'SHEET ' + sn + '\n' + text };
    });
  }

  async function extractPptx(buf) {
    await loadScript('lib/jszip.min.js');
    const zip = await window.JSZip.loadAsync(buf);
    const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
    const pages = [];
    for (let i = 0; i < names.length; i++) {
      const xml = await zip.file(names[i]).async('string');
      const paras = xml.split(/<\/a:p>/).map((p) => (p.match(/<a:t>([^<]*)<\/a:t>/g) || []).map((t) => t.replace(/<\/?a:t>/g, '')).join('')).filter(Boolean);
      pages.push({ page: i + 1, label: 'Slide ' + (i + 1), text: decodeXml(paras.join('\n')) });
    }
    return pages;
  }

  function decodeXml(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }

  function splitPseudoPages(text) {
    // Word files have no fixed pages: group ~3,000 characters as a "page" for reference.
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const pages = []; let buf = []; let len = 0;
    lines.forEach((l) => {
      buf.push(l); len += l.length;
      if (len > 3000) { pages.push({ page: pages.length + 1, text: buf.join('\n') }); buf = []; len = 0; }
    });
    if (buf.length) pages.push({ page: pages.length + 1, text: buf.join('\n') });
    return pages;
  }

  async function extract(file, onProgress) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (ext === 'txt' || ext === 'md') return { fileType: ext, pages: splitPseudoPages(await file.text()) };
    if (ext === 'csv') return { fileType: 'csv', pages: [{ page: 1, text: await file.text() }] };
    const buf = await file.arrayBuffer();
    if (ext === 'pdf') return { fileType: 'pdf', pages: await extractPdf(buf, onProgress) };
    if (ext === 'docx') return { fileType: 'docx', pages: await extractDocx(buf) };
    if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm') return { fileType: ext, pages: await extractXlsx(buf) };
    if (ext === 'pptx') return { fileType: 'pptx', pages: await extractPptx(buf) };
    if (ext === 'doc' || ext === 'ppt') throw new Error('Old .' + ext + ' format: please save it as .' + ext + 'x (or PDF) and upload again.');
    throw new Error('File type .' + ext + ' is not supported yet.');
  }

  /* ---------- clause segmentation ---------- */
  const RE_CLAUSE_WORD = /^(?:sub-?clause|clause|article)\s+(\d{1,3}(?:\.\d{1,3}){0,4})\s*[:.\-–—]?\s*(.{0,160})$/i;
  const RE_NUMBERED = /^(\d{1,3}(?:\.\d{1,3}){0,4})\.?\s+([A-Z][^]{0,150})$/;
  const RE_SECTION = /^SECTION\s+(\d{2}\s?\d{2}\s?\d{2}(?:\.\d+)?)\s*[-–—:]?\s*(.*)$/i;
  const RE_PART = /^PART\s+(\d)\s*[-–—:]?\s*(.*)$/i;

  function isHeadingTitle(t) {
    if (!t) return true;
    if (t.length > 150) return false;
    if (/^\d/.test(t)) return false;
    const words = t.split(/\s+/).length;
    // A heading is short, or ends without a full stop in the middle of a long sentence.
    return words <= 14 || /^[A-Z0-9 ,&'’()\/-]+$/.test(t);
  }

  function segment(pages, doc) {
    const clauses = [];
    let section = null; // spec section number e.g. "23 64 26"
    let cur = null;
    const prefix = () => (section ? section + ' §' : '');

    function start(ref, title, page, level) {
      if (cur) clauses.push(cur);
      cur = { ref, title: (title || '').replace(/\s+/g, ' ').trim(), page, pageEnd: page, level, lines: [] };
    }

    pages.forEach((p) => {
      p.text.split('\n').forEach((raw) => {
        const line = raw.trim();
        if (!line) return;
        let m;
        if ((m = line.match(RE_SECTION))) {
          section = m[1].replace(/\s+/g, ' ').replace(/^(\d{2})(\d{2})(\d{2})/, '$1 $2 $3');
          start('Section ' + section, m[2] || 'Section ' + section, p.page, 0);
          return;
        }
        if ((m = line.match(RE_PART)) && line.length < 60) {
          start(prefix() + 'Part ' + m[1], m[2] || 'Part ' + m[1], p.page, 1);
          return;
        }
        if ((m = line.match(RE_CLAUSE_WORD)) && isHeadingTitle(m[2])) {
          start(prefix() + m[1], m[2], p.page, m[1].split('.').length);
          return;
        }
        if ((m = line.match(RE_NUMBERED)) && isHeadingTitle(m[2]) && parseInt(m[1], 10) < 200) {
          const ref = m[1].replace(/\.$/, '');
          start(prefix() + ref, m[2], p.page, ref.split('.').length);
          return;
        }
        if (!cur) start('p.' + p.page, p.label || line.slice(0, 80), p.page, 1);
        cur.lines.push(line);
        cur.pageEnd = p.page;
      });
    });
    if (cur) clauses.push(cur);

    // No numbered clauses found: fall back to one entry per page so search still works.
    const numbered = clauses.filter((c) => !/^p\.\d+$/.test(c.ref)).length;
    let list = clauses;
    if (numbered < 2) {
      list = pages.map((p) => ({ ref: p.label ? p.label : 'p.' + p.page, title: p.label || 'Page ' + p.page, page: p.page, pageEnd: p.page, level: 1, lines: p.text.split('\n') }));
    }

    // Merge duplicate refs (e.g. heading repeated in page headers) and build final objects.
    const out = []; const seen = {};
    list.forEach((c) => {
      const text = c.lines.join('\n').trim();
      const key = c.ref;
      if (seen[key] !== undefined && text.length < 40) return; // repeated header line
      const id = doc.id + ':' + out.length;
      const parts = key.split(' §');
      const num = parts[parts.length - 1];
      const parent = num.includes('.') ? (parts.length > 1 ? parts[0] + ' §' : '') + num.split('.').slice(0, -1).join('.') : (section && !/^Section/.test(key) ? null : null);
      seen[key] = out.length;
      out.push({ id, docId: doc.id, ref: key, title: c.title, page: c.page, pageEnd: c.pageEnd, level: c.level, parent, text });
    });
    return out;
  }

  /* ---------- cross references, defined terms ---------- */
  function findCrossRefs(text) {
    const refs = new Set();
    let m;
    const r1 = /(?:sub-?clauses?|clauses?|articles?)\s+(\d{1,3}(?:\.\d{1,3}){1,4})/gi;
    while ((m = r1.exec(text))) refs.add(m[1]);
    const r2 = /section\s+(\d{2})\s?(\d{2})\s?(\d{2})/gi;
    while ((m = r2.exec(text))) refs.add('Section ' + m[1] + ' ' + m[2] + ' ' + m[3]);
    return Array.from(refs);
  }

  function findTerms(clauses) {
    const terms = {};
    const re = /[“"]([A-Z][A-Za-z0-9\-'’ ]{1,48})[”"]\s+(?:means|shall mean|refers to|is defined as|has the meaning)/g;
    clauses.forEach((c) => {
      let m;
      while ((m = re.exec(c.text))) {
        const t = m[1].trim();
        if (!terms[t]) terms[t] = c.id;
      }
    });
    return terms;
  }

  window.Parse = { extract, segment, findCrossRefs, findTerms, guessType, shortName, DOC_TYPES, TYPE_SHORT, loadScript };
})();
