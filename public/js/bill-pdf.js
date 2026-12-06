// Builds the official bill PDF - same layout as the original Streamlit/ReportLab bill:
// logos + title, statement block, navy outstanding-balance banner, ledger table, stamp & signature,
// faint centred watermark and navy footer bar on every page. Horizon logo added next to the Mustafa logo.
(function (root) {
  const NAVY = [31, 59, 87], LIGHT = [234, 241, 251], SOFT = [243, 248, 253], PREV = [17, 85, 204], BORDER = [203, 213, 225],
    DARK = [30, 41, 59], MUTED = [71, 85, 105], ZEBRA = [248, 250, 252];
  const W = 210, H = 297;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const fmt = (v) => {
    v = Number(v) || 0;
    if (v === 0) return '0';
    if (Math.abs(v - Math.round(v)) < 0.01) return Math.round(v).toLocaleString('en-US');
    return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const dLong = (d) => `${d.slice(8, 10)}-${MON[+d.slice(5, 7) - 1]}-${d.slice(0, 4)}`;       // 20-Nov-2026
  const dBill = (d) => `${d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;        // 03 Dec 2026
  const dShort = (d) => `${d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}`;                        // 20 Nov
  const fmtOf = (u) => (/^data:image\/jpe?g/i.test(u) ? 'JPEG' : 'PNG');

  function decorate(doc, imgs) {
    if (imgs.watermark) {
      const s = 115;
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.08 }));
      doc.addImage(imgs.watermark, fmtOf(imgs.watermark), (W - s) / 2, (H - s) / 2, s, s);
      doc.restoreGraphicsState();
    }
    doc.setFillColor(...NAVY);
    doc.rect(12, H - 26, W - 24, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
    doc.text('Near Hassan Sawali Chowk, Multan Road, Punjab, Pakistan', W / 2, H - 20.5, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    doc.text('Phone / WhatsApp: +92 301-7666576   |   Email: bismillahmustafaps@gmail.com', W / 2, H - 15.5, { align: 'center' });
    doc.setFont('helvetica', 'bolditalic'); doc.setFontSize(7.8);
    doc.text('\u2022  Committed to Quality, Accurate Measurement & Customer Satisfaction  \u2022', W / 2, H - 10.5, { align: 'center' });
  }

  function runAuto(doc, opts) {
    if (typeof doc.autoTable === 'function') return doc.autoTable(opts);
    const g = root.jspdfAutoTable || (root.jspdf && root.jspdf.autoTable);
    const f = typeof g === 'function' ? g : g && (g.default || g.autoTable);
    return f(doc, opts);
  }

  function build(jsPDF, snap, imgs, subtitle) {
    subtitle = subtitle || 'Petrol Pump Fuel Account (Petrol & Diesel)';
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    doc.setProperties({ title: `Bill - ${snap.client_name}`, author: 'Bismillah Mustafa Petroleum Service' });
    const periodStr = `${dShort(snap.period_start)} \u2013 ${dShort(snap.period_end)} ${snap.period_end.slice(0, 4)}`;

    decorate(doc, imgs);   // page 1: watermark + footer first, so they sit behind everything

    // ----- header: Mustafa logo + Horizon logo + title + date -----
    if (imgs.logo) doc.addImage(imgs.logo, fmtOf(imgs.logo), 12, 12, 22, 20);
    if (imgs.horizon) doc.addImage(imgs.horizon, fmtOf(imgs.horizon), 37, 12, 20, 20);
    doc.setTextColor(...NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
    doc.text(['BISMILLAH MUSTAFA PETROLEUM', 'SERVICE'], 62, 20.5, { lineHeightFactor: 1.2 });
    doc.setFontSize(9); doc.setTextColor(...MUTED); doc.text('Date:', 198, 19.5, { align: 'right' });
    doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(dBill(snap.bill_date), 198, 24.5, { align: 'right' });
    doc.setDrawColor(...NAVY); doc.setLineWidth(0.5); doc.line(12, 34, 198, 34);

    // ----- statement block -----
    doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text('CLIENT STATEMENT OF ACCOUNT', 12, 43);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold'); doc.text('Client Name:', 12, 50); doc.text('Billing Period:', 12, 61.5);
    doc.setTextColor(...DARK); doc.text(snap.client_name, 47, 50); doc.text(periodStr, 47, 61.5);
    doc.setFont('helvetica', 'normal'); doc.text(subtitle, 47, 54.8);

    // ----- net outstanding banner -----
    doc.setFillColor(...LIGHT); doc.setDrawColor(...NAVY); doc.setLineWidth(0.35); doc.rect(12, 68, 186, 15, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...NAVY); doc.text('NET OUTSTANDING BALANCE', 22, 74.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text('Amount Due for Settlement', 22, 79);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...NAVY); doc.text(`Rs. ${fmt(snap.closing_balance)}`, 188, 78.5, { align: 'right' });

    // ----- ledger table -----
    const cell = (content, styles, extra) => Object.assign({ content, styles: styles || {} }, extra || {});
    const body = [[
      cell('\u2014', { textColor: PREV, halign: 'center' }),
      cell('Previous Balance', { textColor: PREV, fontStyle: 'bold' }),
      cell(''), cell(''),
      cell(fmt(snap.previous_balance), { textColor: PREV, fontStyle: 'bold', halign: 'right' }),
    ]];
    snap.rows.forEach((r, i) => {
      const z = i % 2 === 1 ? { fillColor: ZEBRA } : {};
      body.push([
        cell(dLong(r.d), { ...z, halign: 'center' }), cell(r.t, z),
        cell(r.f > 0 ? fmt(r.f) : '0', { ...z, halign: 'right' }), cell(r.p > 0 ? fmt(r.p) : '0', { ...z, halign: 'right' }),
        cell(fmt(r.bal), { ...z, halign: 'right' }),
      ]);
    });
    const tot = { fontStyle: 'bold', textColor: NAVY, fillColor: SOFT, halign: 'right' };
    body.push([cell(`Total (${periodStr})`, { ...tot, halign: 'left' }, { colSpan: 2 }), cell(fmt(snap.total_fuel), tot), cell(fmt(snap.total_payments), tot), cell('', tot)]);
    const due = { fontStyle: 'bold', fontSize: 9.5, textColor: NAVY, fillColor: LIGHT };
    body.push([cell('TOTAL UNPAID AMOUNT DUE', { ...due, halign: 'left' }, { colSpan: 4 }), cell(`Rs. ${fmt(snap.closing_balance)}`, { ...due, halign: 'right' })]);

    let endY = 88;
    runAuto(doc, {
      startY: 88, margin: { left: 12, right: 12, top: 12, bottom: 30 }, tableWidth: 186, theme: 'grid',
      head: [['Date', 'Description / Fuel Type', 'Fuel Amount (Rs)', 'Payment Received (Rs)', 'Cumulative Balance (Rs)']],
      body,
      styles: { font: 'helvetica', fontSize: 8.5, textColor: DARK, lineColor: BORDER, lineWidth: 0.1, valign: 'middle', cellPadding: { top: 1.6, bottom: 1.6, left: 1.8, right: 1.8 }, fillColor: false },
      headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.2, cellPadding: { top: 2.2, bottom: 2.2, left: 1.8, right: 1.8 } },
      columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 66 }, 2: { cellWidth: 30 }, 3: { cellWidth: 33 }, 4: { cellWidth: 33 } },
      didParseCell: (d) => { if (d.section === 'head') d.cell.styles.halign = d.column.index < 2 ? 'left' : 'right'; },
      willDrawPage: (d) => { if (d.pageNumber > 1) decorate(doc, imgs); },
      didDrawPage: (d) => { endY = d.cursor.y; },
    });
    if (doc.lastAutoTable && doc.lastAutoTable.finalY) endY = doc.lastAutoTable.finalY;

    // ----- stamp & signature -----
    let y = endY + 10;
    if (y + 38 > H - 30) { doc.addPage(); decorate(doc, imgs); y = 14; }
    if (imgs.stamp) doc.addImage(imgs.stamp, 'PNG', 23.5, y, 32, 26);
    if (imgs.signature) doc.addImage(imgs.signature, 'PNG', 148.5, y, 34, 26);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
    doc.text('[ Official Stamp / Seal ]', 39.5, y + 30, { align: 'center' });
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY);
    doc.text('Authorized Signatory / Proprietor', 165.5, y + 30, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.text('Bismillah Mustafa Petroleum Service', 165.5, y + 33.8, { align: 'center' });
    return doc;
  }

  const api = { build, fmt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MPBill = api;
})(typeof window !== 'undefined' ? window : globalThis);
