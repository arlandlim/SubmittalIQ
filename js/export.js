/* SubmittalIQ — export answers to Word, Excel, PDF, PowerPoint, text, or clipboard. */
(function () {
  const L = (src) => window.Parse.loadScript(src);

  function cleanText(t) {
    return (t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/\r/g, '');
  }
  function withRefs(item) {
    // Replace [C3] with readable references for documents leaving the app.
    let t = cleanText(item.answer || '');
    (item.citations || []).forEach((c) => {
      t = t.split('[C' + c.n + ']').join('[' + c.docShort + ' ' + c.refLabel + ', p.' + c.page + ']');
    });
    return t;
  }
  function stamp() { const d = new Date(); return d.toISOString().slice(0, 10); }
  function fileBase(item) { return 'SubmittalIQ_' + (item.question || 'answer').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40) + '_' + stamp(); }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  function plain(item) {
    const lines = [];
    lines.push('Question: ' + item.question);
    lines.push('Project: ' + (item.project || '') + '   Source: ' + (item.modelLabel || '') + '   Date: ' + new Date(item.created || Date.now()).toLocaleString());
    lines.push('');
    lines.push(withRefs(item));
    if ((item.citations || []).length) {
      lines.push(''); lines.push('References:');
      item.citations.forEach((c) => lines.push('- ' + c.docShort + ' (' + c.docType + ') ' + c.refLabel + (c.title ? ' "' + c.title + '"' : '') + ', p.' + c.page));
    }
    return lines.join('\n');
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove(); return ok;
    }
  }

  /* ---- Word (.docx) built directly, no Word needed ---- */
  function x(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function para(text, o) {
    o = o || {};
    const rpr = '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/>' + (o.bold ? '<w:b/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') + '<w:sz w:val="' + (o.size || 22) + '"/></w:rPr>';
    const ppr = '<w:pPr><w:spacing w:after="' + (o.after == null ? 120 : o.after) + '"/></w:pPr>';
    return '<w:p>' + ppr + String(text).split('\n').map((ln, i) => (i ? '<w:r><w:br/></w:r>' : '') + '<w:r>' + rpr + '<w:t xml:space="preserve">' + x(ln) + '</w:t></w:r>').join('') + '</w:p>';
  }
  function cell(text, bold, w, fill) {
    return '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + fill + '"/>' : '') + '</w:tcPr>' + para(text, { bold, size: 20, after: 40 }) + '</w:tc>';
  }
  function table(rowsXml, width) {
    return '<w:tbl><w:tblPr><w:tblW w:w="' + (width || 9000) + '" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="4" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:color="BFBFBF"/></w:tblBorders></w:tblPr>' + rowsXml + '</w:tbl>';
  }
  async function docx(items, title) {
    await L('lib/jszip.min.js');
    let body = para(title || 'SubmittalIQ — Contract answers', { bold: true, size: 32, color: '1F2937' });
    items.forEach((item, idx) => {
      if (idx) body += para('', {});
      body += para('Question: ' + item.question, { bold: true, size: 24 });
      body += para((item.project || '') + ' · ' + (item.modelLabel || '') + ' · ' + new Date(item.created || Date.now()).toLocaleDateString(), { size: 18, color: '6B7280' });
      withRefs(item).split(/\n{2,}/).forEach((p) => { body += para(p, {}); });
      if ((item.citations || []).length) {
        body += para('References', { bold: true, size: 22 });
        const W = [1700, 1900, 900, 4500];
        let rows = '<w:tr>' + cell('Document', true, W[0]) + cell('Clause', true, W[1]) + cell('Page', true, W[2]) + cell('Text (extract)', true, W[3]) + '</w:tr>';
        item.citations.forEach((c) => {
          rows += '<w:tr>' + cell(c.docShort, false, W[0]) + cell(c.refLabel + (c.title ? ' — ' + c.title : ''), false, W[1]) + cell(String(c.page), false, W[2]) + cell((c.text || '').slice(0, 600), false, W[3]) + '</w:tr>';
        });
        body += '<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="4" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:color="BFBFBF"/></w:tblBorders></w:tblPr>' + rows + '</w:tbl>';
      }
    });
    return buildDocx(body);
  }
  async function buildDocx(body, landscape) {
    await L('lib/jszip.min.js');
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '<w:sectPr>' + (landscape ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>') + '<w:pgMar w:top="1200" w:right="1200" w:bottom="1200" w:left="1200" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>';
    const zip = new window.JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml', doc);
    return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  async function xlsx(items) {
    await L('lib/xlsx.full.min.js');
    const X = window.XLSX; const wb = X.utils.book_new();
    const a = [['Date', 'Project', 'Source', 'Question', 'Answer']];
    items.forEach((it) => a.push([new Date(it.created || Date.now()).toLocaleString(), it.project || '', it.modelLabel || '', it.question, withRefs(it)]));
    const ws1 = X.utils.aoa_to_sheet(a); ws1['!cols'] = [{ wch: 18 }, { wch: 24 }, { wch: 16 }, { wch: 40 }, { wch: 90 }];
    X.utils.book_append_sheet(wb, ws1, 'Answers');
    const r = [['Question', 'Ref no.', 'Document', 'Document type', 'Clause', 'Title', 'Page', 'Text']];
    items.forEach((it) => (it.citations || []).forEach((c) => r.push([it.question, 'C' + c.n, c.docShort, c.docType, c.refLabel, c.title || '', c.page, (c.text || '').slice(0, 32000)])));
    const ws2 = X.utils.aoa_to_sheet(r); ws2['!cols'] = [{ wch: 30 }, { wch: 7 }, { wch: 16 }, { wch: 20 }, { wch: 18 }, { wch: 28 }, { wch: 6 }, { wch: 90 }];
    X.utils.book_append_sheet(wb, ws2, 'References');
    const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
    return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  async function pdf(items) {
    await L('lib/jspdf.umd.min.js');
    const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight(); const M = 48; let y = M;
    const write = (txt, size, bold, color) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color || '#111111');
      doc.splitTextToSize(String(txt), W - 2 * M).forEach((ln) => { if (y > H - M) { doc.addPage(); y = M; } doc.text(ln, M, y); y += size * 1.35; });
    };
    write('SubmittalIQ — Contract answers', 16, true);
    y += 6;
    items.forEach((it, i) => {
      if (i) { y += 14; }
      write('Question: ' + it.question, 12, true);
      write((it.project || '') + ' · ' + (it.modelLabel || '') + ' · ' + new Date(it.created || Date.now()).toLocaleString(), 9, false, '#555555');
      y += 4; write(withRefs(it), 10.5);
      if ((it.citations || []).length) {
        y += 6; write('References', 11, true);
        it.citations.forEach((c) => write('• ' + c.docShort + ' ' + c.refLabel + (c.title ? ' "' + c.title + '"' : '') + ', p.' + c.page, 9.5, false, '#333333'));
      }
    });
    return doc.output('blob');
  }

  async function pptx(items) {
    await L('lib/pptxgen.bundle.js');
    const p = new window.PptxGenJS(); p.layout = 'LAYOUT_WIDE';
    const t = p.addSlide(); t.background = { color: '121212' };
    t.addText('Contract answers', { x: 0.7, y: 2.4, w: 12, h: 1, fontSize: 40, bold: true, color: 'FFFFFF', fontFace: 'Calibri' });
    t.addText((items[0] && items[0].project) || 'SubmittalIQ', { x: 0.7, y: 3.4, w: 12, h: 0.6, fontSize: 18, color: 'FACC15', fontFace: 'Calibri' });
    items.forEach((it) => {
      const s = p.addSlide();
      s.addText(it.question, { x: 0.6, y: 0.35, w: 12.1, h: 0.9, fontSize: 22, bold: true, color: '111111', fontFace: 'Calibri', valign: 'top' });
      const ans = withRefs(it);
      s.addText(ans.length > 1400 ? ans.slice(0, 1400) + '…' : ans, { x: 0.6, y: 1.35, w: 12.1, h: 4.9, fontSize: 14, color: '333333', fontFace: 'Calibri', valign: 'top', fit: 'shrink' });
      s.addText((it.modelLabel || '') + ' · ' + new Date(it.created || Date.now()).toLocaleDateString(), { x: 0.6, y: 6.85, w: 12, h: 0.4, fontSize: 10, color: '777777' });
      if ((it.citations || []).length) {
        const r = p.addSlide();
        r.addText('References — ' + it.question.slice(0, 80), { x: 0.6, y: 0.35, w: 12.1, h: 0.7, fontSize: 18, bold: true, color: '111111' });
        const rows = [[{ text: 'Document', options: { bold: true, fill: { color: 'FACC15' } } }, { text: 'Clause', options: { bold: true, fill: { color: 'FACC15' } } }, { text: 'Page', options: { bold: true, fill: { color: 'FACC15' } } }, { text: 'Title', options: { bold: true, fill: { color: 'FACC15' } } }]];
        it.citations.slice(0, 12).forEach((c) => rows.push([c.docShort, c.refLabel, String(c.page), c.title || '']));
        r.addTable(rows, { x: 0.6, y: 1.2, w: 12.1, fontSize: 12, border: { type: 'solid', color: 'CCCCCC', pt: 0.5 }, colW: [2.4, 2.8, 1, 5.9] });
      }
    });
    return p.write({ outputType: 'blob' });
  }

  async function run(fmt, items, title) {
    const base = items.length === 1 ? fileBase(items[0]) : 'SubmittalIQ_export_' + stamp();
    if (fmt === 'copy') return copy(items.map(plain).join('\n\n———\n\n'));
    if (fmt === 'txt') return download(new Blob([items.map(plain).join('\n\n———\n\n')], { type: 'text/plain;charset=utf-8' }), base + '.txt');
    if (fmt === 'docx') return download(await docx(items, title), base + '.docx');
    if (fmt === 'xlsx') return download(await xlsx(items), base + '.xlsx');
    if (fmt === 'pdf') return download(await pdf(items), base + '.pdf');
    if (fmt === 'pptx') return download(await pptx(items), base + '.pptx');
  }

  window.Exporter = { run, plain, copy, download, withRefs, W: { para, cell, table, x, buildDocx } };
})();
