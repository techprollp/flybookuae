import { jsPDF } from 'jspdf';
import {
  type Abou10kRecord,
  type DailyDenominationRecord,
  type DailyNoteRecord,
  type DailyRemainderRecord,
  type DayCourierRecord,
  type FlyncndRecord,
  type MemberCoinRecord,
  type TransactionRecord,
} from '../types/flybook';

export interface ReportRangeOptions {
  from: string;
  to: string;
  branch?: string;
  generatedBy?: string;
}

function safeAscii(input: string): string {
  return (input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2713/g, '[OK]')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function fmtNum(n: number): string {
  return (Number.isFinite(n) ? n : 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtSigned(n: number): string {
  const val = Number.isFinite(n) ? n : 0;
  const prefix = val > 0 ? '+' : val < 0 ? '-' : '';
  return `${prefix}${fmtNum(Math.abs(val))}`;
}

function pdfWrapLines(doc: jsPDF, text: string, maxWidth: number): string[] {
  const cleaned = safeAscii(text);
  if (!cleaned.trim()) return ['-'];
  const rawParagraphs = cleaned.split(/\r?\n/);
  const out: string[] = [];
  for (const para of rawParagraphs) {
    if (para === '') {
      out.push('');
      continue;
    }
    const wrapped = doc.splitTextToSize(para, maxWidth) as string[];
    out.push(...wrapped);
  }
  return out.length > 0 ? out : ['-'];
}

function drawGreenCheckmark(doc: jsPDF, x: number, y: number) {
  doc.saveGraphicsState();
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(0.55);
  doc.line(x, y - 0.8, x + 1.1, y + 0.5);
  doc.line(x + 1.1, y + 0.5, x + 3.2, y - 2.1);
  doc.restoreGraphicsState();
}

function addPdfHeader(doc: jsPDF, title: string, opts: ReportRangeOptions): number {
  doc.setFillColor(29, 78, 216);
  doc.rect(12, 10, 186, 16, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(safeAscii(`FlyBook - ${title}`), 16, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const branchText = opts.branch && opts.branch !== 'ALL' ? `Branch: ${opts.branch}` : 'Branch: All';
  doc.text(safeAscii(`Period: ${opts.from} to ${opts.to}  |  ${branchText}`), 16, 24);

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(8);
  const stamp = `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
  doc.text(safeAscii(stamp), 196, 31, { align: 'right' });
  return 35;
}

function ensurePageSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > 282) {
    doc.addPage();
    return 18;
  }
  return y;
}

// 1. DAILY BILLS PDF (/pdf)
export function generateBillsPDF(
  transactions: TransactionRecord[],
  couriersByDate: Record<string, DayCourierRecord>,
  opts: ReportRangeOptions,
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addPdfHeader(doc, 'Daily Bills Report', opts);

  const active = transactions.filter((t) => !t.isDeleted);
  const byBranch = new Map<string, TransactionRecord[]>();
  for (const t of active) {
    const br = t.branch || 'Unassigned';
    const arr = byBranch.get(br) || [];
    arr.push(t);
    byBranch.set(br, arr);
  }

  let grandDebit = 0;
  let grandCredit = 0;

  if (byBranch.size === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text('No daily bill entries found for the selected filter.', 14, y + 8);
  }

  for (const [branch, rows] of byBranch.entries()) {
    y = ensurePageSpace(doc, y, 18);
    doc.setFillColor(241, 245, 249);
    doc.rect(12, y, 186, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(safeAscii(`Branch: ${branch} (${rows.length} entries)`), 14, y + 4.8);
    y += 9;

    // Table headers
    doc.setFillColor(30, 41, 59);
    doc.rect(12, y, 186, 6.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.text('Date/Time', 14, y + 4.4);
    doc.text('Bill / Member', 40, y + 4.4);
    doc.text('Type', 94, y + 4.4);
    doc.text('Amount', 124, y + 4.4, { align: 'right' });
    doc.text('Notes (Tick inside)', 129, y + 4.4);
    y += 6.5;

    let brDebit = 0;
    let brCredit = 0;

    rows.forEach((row, idx) => {
      if (row.transactionType === 'debit') brDebit += row.amount;
      else brCredit += row.amount;

      const noteX = row.isTicked ? 134 : 129;
      const noteMaxW = row.isTicked ? 61 : 66;
      const noteLines = pdfWrapLines(doc, row.notes || '-', noteMaxW);
      const rowH = Math.max(7, noteLines.length * 4 + 3);
      y = ensurePageSpace(doc, y, rowH + 2);

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(12, y, 186, rowH, 'F');
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(safeAscii(`${row.transactionDate} ${row.transactionTime}`), 14, y + 4.4);

      const titleLine = safeAscii(`${row.billName} (${row.memberName})`).slice(0, 32);
      doc.text(titleLine, 40, y + 4.4);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(row.transactionType === 'debit' ? 185 : 22, row.transactionType === 'debit' ? 28 : 163, row.transactionType === 'debit' ? 28 : 74);
      doc.text(row.transactionType.toUpperCase(), 94, y + 4.4);

      doc.setTextColor(15, 23, 42);
      doc.text(fmtNum(row.amount), 124, y + 4.4, { align: 'right' });

      if (row.isTicked) {
        drawGreenCheckmark(doc, 129.5, y + 4.1);
      }
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      noteLines.forEach((line, lIdx) => {
        doc.text(line, noteX, y + 4.4 + lIdx * 3.9);
      });

      y += rowH;
    });

    grandDebit += brDebit;
    grandCredit += brCredit;

    y = ensurePageSpace(doc, y, 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(
      safeAscii(`Branch Subtotal - Debit: ${fmtNum(brDebit)}  |  Credit: ${fmtNum(brCredit)}  |  Net: ${fmtSigned(brCredit - brDebit)}`),
      196,
      y + 4.5,
      { align: 'right' },
    );
    y += 8;
  }

  // Grand Totals + Amount Calculations Block
  y = ensurePageSpace(doc, y, 42);
  doc.setDrawColor(203, 213, 225);
  doc.line(12, y, 198, y);
  y += 5;

  const courierRows = Object.values(couriersByDate);
  const sumInv = courierRows.reduce((s, c) => s + (c.invoiceAmount || 0), 0);
  const sumNcnd = courierRows.reduce((s, c) => s + (c.ncndCourierCharge || 0), 0);
  const sumCourier = courierRows.reduce((s, c) => s + (c.courierCharge || 0), 0);
  const sumShort = courierRows.reduce((s, c) => s + (c.shortExcess || 0), 0);
  const sumInvCash = courierRows.reduce((s, c) => s + (c.invCashRcvd || 0), 0);
  const netFormulaTotal = sumInv + sumNcnd - sumCourier + sumShort - sumInvCash;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Amount Calculations Summary', 14, y);
  y += 5;

  const calcLines: [string, string, boolean?][] = [
    ['Total Bills Debit', fmtNum(grandDebit)],
    ['Total Bills Credit', fmtNum(grandCredit)],
    ['Invoice Amount', fmtNum(sumInv)],
    ['NCND Courier Charge', fmtNum(sumNcnd)],
    ['Courier Charge', fmtNum(sumCourier)],
    ['Short / Excess', fmtSigned(sumShort)],
    ['Inv Cash Received', fmtNum(sumInvCash)],
    ['Derived Net Amount Total', fmtNum(netFormulaTotal), true],
  ];

  calcLines.forEach(([label, val, bold]) => {
    y = ensurePageSpace(doc, y, 6);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.5 : 8.5);
    doc.text(label, 120, y);
    doc.text(val, 196, y, { align: 'right' });
    y += 5;
  });

  doc.save(`flybook-bills-${opts.from}-to-${opts.to}.pdf`);
}

// 2. COINS PDF (/pdf-coins)
export function generateCoinsPDF(coins: MemberCoinRecord[], opts: ReportRangeOptions) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addPdfHeader(doc, 'Daily Coins Report', opts);
  const active = coins.filter((c) => !c.isDeleted);

  doc.setFillColor(30, 41, 59);
  doc.rect(12, y, 186, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('Date', 14, y + 4.4);
  doc.text('Member', 36, y + 4.4);
  doc.text('Branch', 72, y + 4.4);
  doc.text('Today', 112, y + 4.4, { align: 'right' });
  doc.text('Old', 129, y + 4.4, { align: 'right' });
  doc.text('Total', 148, y + 4.4, { align: 'right' });
  doc.text('Coin Bal', 167, y + 4.4, { align: 'right' });
  doc.text('Notes', 171, y + 4.4);
  y += 6.5;

  let totalPaySum = 0;
  let coinBalSum = 0;
  active.forEach((row, idx) => {
    const todayPay = row.todayPayment ?? row.coins;
    const oldPay = row.oldPayment ?? 0;
    const totalPay = row.totalPayment ?? row.coins;
    const coinBal = row.coinBalance ?? 0;
    totalPaySum += totalPay;
    coinBalSum += coinBal;

    const lines = pdfWrapLines(doc, row.notes || '-', 25);
    const h = Math.max(6.5, lines.length * 4 + 2.5);
    y = ensurePageSpace(doc, y, h);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(12, y, 186, h, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(15, 23, 42);
    doc.text(row.coinDate, 14, y + 4.3);
    doc.text(safeAscii(row.memberName).slice(0, 19), 36, y + 4.3);
    doc.text(safeAscii(row.branch || '-').slice(0, 13), 72, y + 4.3);
    doc.text(fmtNum(todayPay), 112, y + 4.3, { align: 'right' });
    doc.text(fmtNum(oldPay), 129, y + 4.3, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(fmtNum(totalPay), 148, y + 4.3, { align: 'right' });
    doc.text(fmtNum(coinBal), 167, y + 4.3, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    lines.forEach((ln, li) => doc.text(ln, 171, y + 4.3 + li * 3.8));
    y += h;
  });

  y = ensurePageSpace(doc, y, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    `Total Payments: ${fmtNum(totalPaySum)}  |  Coin Balance: ${fmtNum(coinBalSum)}`,
    196,
    y + 6,
    { align: 'right' },
  );
  doc.save(`flybook-coins-${opts.from}-to-${opts.to}.pdf`);
}

// 3. NOTES PDF (/pdf-notes)
export function generateNotesPDF(notes: DailyNoteRecord[], opts: ReportRangeOptions) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addPdfHeader(doc, 'Daily Notes Report', opts);

  if (notes.length === 0) {
    doc.setFontSize(10);
    doc.text('No notes recorded for this period.', 14, y + 6);
  }

  notes.forEach((note) => {
    const contentLines = pdfWrapLines(doc, note.content || '', 178);
    const boxH = 10 + contentLines.length * 4.3;
    y = ensurePageSpace(doc, y, boxH + 4);

    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 255, 255);
    doc.rect(12, y, 186, boxH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(safeAscii(`${note.noteDate} - ${note.title}`), 15, y + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    contentLines.forEach((ln, idx) => {
      doc.text(ln, 15, y + 10.5 + idx * 4.2);
    });
    y += boxH + 3;
  });

  doc.save(`flybook-notes-${opts.from}-to-${opts.to}.pdf`);
}

// 4. REMAINDER PDF (/pdf-remainder)
export function generateRemainderPDF(
  remaindersWithBalance: DailyRemainderRecord[],
  opts: ReportRangeOptions,
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addPdfHeader(doc, 'Remainder & Running Balance Report', opts);

  doc.setFillColor(30, 41, 59);
  doc.rect(12, y, 186, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Date', 14, y + 4.4);
  doc.text('Member', 38, y + 4.4);
  doc.text('Coins (+/-)', 104, y + 4.4, { align: 'right' });
  doc.text('Running Bal', 132, y + 4.4, { align: 'right' });
  doc.text('Notes', 138, y + 4.4);
  y += 6.5;

  remaindersWithBalance.forEach((row, idx) => {
    const lines = pdfWrapLines(doc, row.notes || '-', 58);
    const h = Math.max(6.5, lines.length * 4 + 2.5);
    y = ensurePageSpace(doc, y, h);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(12, y, 186, h, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(row.remainderDate, 14, y + 4.3);
    doc.text(safeAscii(row.memberName).slice(0, 26), 38, y + 4.3);
    doc.text(fmtSigned(row.coins), 104, y + 4.3, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(fmtSigned(row.runningBalance ?? row.coins), 132, y + 4.3, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    lines.forEach((ln, li) => doc.text(ln, 138, y + 4.3 + li * 3.8));
    y += h;
  });

  doc.save(`flybook-remainder-${opts.from}-to-${opts.to}.pdf`);
}

// 5. DENOMINATION PDF (/pdf-denom)
export function generateDenomPDF(denoms: DailyDenominationRecord[], opts: ReportRangeOptions) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addPdfHeader(doc, 'Cash Denomination Report', opts);

  denoms.forEach((d) => {
    y = ensurePageSpace(doc, y, 52);
    doc.setFillColor(241, 245, 249);
    doc.rect(12, y - 4, 186, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    const titleLabel = d.title ? ` (${d.title})` : '';
    doc.text(
      safeAscii(`Date: ${d.denomDate}${titleLabel}  |  Total AED: ${fmtNum(d.totalAmount)}`),
      14,
      y + 0.5,
    );
    y += 6.5;

    const notePairs: [string, number, number][] = [
      ['1000', d.n1000 ?? 0, (d.n1000 ?? 0) * 1000],
      ['500', d.n500 ?? 0, (d.n500 ?? 0) * 500],
      ['200', d.n200 ?? 0, (d.n200 ?? 0) * 200],
      ['100', d.n100 ?? 0, (d.n100 ?? 0) * 100],
      ['50', d.n50 ?? 0, (d.n50 ?? 0) * 50],
      ['20', d.n20 ?? 0, (d.n20 ?? 0) * 20],
      ['10', d.n10 ?? 0, (d.n10 ?? 0) * 10],
      ['5', d.n5 ?? 0, (d.n5 ?? 0) * 5],
    ];
    const coinPairs: [string, number, number][] = [
      ['AED 1.00', d.c1 ?? 0, (d.c1 ?? 0) * 1],
      ['AED 0.50', d.c050 ?? 0, (d.c050 ?? 0) * 0.5],
      ['AED 0.25', d.c025 ?? 0, (d.c025 ?? 0) * 0.25],
      ['AED 0.10', d.c010 ?? 0, (d.c010 ?? 0) * 0.1],
      ['AED 0.05', d.c005 ?? 0, (d.c005 ?? 0) * 0.05],
      ['Extra Loose', 1, d.coinsLoose ?? 0],
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const maxRows = Math.max(notePairs.length, coinPairs.length);
    for (let i = 0; i < maxRows; i += 1) {
      const n = notePairs[i];
      const c = coinPairs[i];
      if (n) {
        doc.text(`Note ${n[0]}`, 16, y);
        doc.text(`x ${n[1]}`, 52, y, { align: 'right' });
        doc.text(fmtNum(n[2]), 88, y, { align: 'right' });
      }
      if (c) {
        doc.text(c[0], 112, y);
        doc.text(c[0] === 'Extra Loose' ? '-' : `x ${c[1]}`, 150, y, { align: 'right' });
        doc.text(fmtNum(c[2]), 192, y, { align: 'right' });
      }
      y += 4.3;
    }

    if (d.notes) {
      doc.setTextColor(71, 85, 105);
      doc.text(safeAscii(`Notes: ${d.notes}`), 16, y + 1);
      y += 5;
    }
    y += 4;
  });

  doc.save(`flybook-denomination-${opts.from}-to-${opts.to}.pdf`);
}

// 6. FLYNCND PDF (/pdf-flyncnd)
export function generateFlyncndPDF(entries: FlyncndRecord[], opts: ReportRangeOptions) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addPdfHeader(doc, 'FLYNCND Operations Report', opts);

  doc.setFillColor(30, 41, 59);
  doc.rect(12, y, 186, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Date', 14, y + 4.4);
  doc.text('AWB / Ref', 36, y + 4.4);
  doc.text('Member / Party', 68, y + 4.4);
  doc.text('Branch', 112, y + 4.4);
  doc.text('Amount', 154, y + 4.4, { align: 'right' });
  doc.text('Courier', 176, y + 4.4, { align: 'right' });
  doc.text('Status', 196, y + 4.4, { align: 'right' });
  y += 6.5;

  let totalAmt = 0;
  let totalCourier = 0;
  entries.forEach((e, idx) => {
    totalAmt += e.amount;
    totalCourier += e.courierCharge || 0;
    y = ensurePageSpace(doc, y, 7);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(12, y, 186, 6.5, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(e.entryDate, 14, y + 4.3);
    doc.text(safeAscii(e.awbRef).slice(0, 16), 36, y + 4.3);
    doc.text(safeAscii(e.partyName).slice(0, 22), 68, y + 4.3);
    doc.text(safeAscii(e.branch || '-').slice(0, 14), 112, y + 4.3);
    doc.text(fmtNum(e.amount), 154, y + 4.3, { align: 'right' });
    doc.text(fmtNum(e.courierCharge || 0), 176, y + 4.3, { align: 'right' });
    doc.text(e.status.toUpperCase(), 196, y + 4.3, { align: 'right' });
    y += 6.5;
  });

  y = ensurePageSpace(doc, y, 10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Amount: ${fmtNum(totalAmt)}  |  Courier: ${fmtNum(totalCourier)}`, 196, y + 6, { align: 'right' });
  doc.save(`flybook-flyncnd-${opts.from}-to-${opts.to}.pdf`);
}

// 7. ABOVE 10K PDF (/pdf-abou10k)
export function generateAbou10kPDF(entries: Abou10kRecord[], opts: ReportRangeOptions) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addPdfHeader(doc, 'ABOVE 10K High-Value Report', opts);

  doc.setFillColor(30, 41, 59);
  doc.rect(12, y, 186, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Date', 14, y + 4.4);
  doc.text('Member', 36, y + 4.4);
  doc.text('PV No', 74, y + 4.4);
  doc.text('Customer', 98, y + 4.4);
  doc.text('Amount', 162, y + 4.4, { align: 'right' });
  doc.text('Notes', 166, y + 4.4);
  y += 6.5;

  let total = 0;
  entries.forEach((e, idx) => {
    total += e.amount;
    const notesLines = pdfWrapLines(doc, e.notes || '-', 30);
    const h = Math.max(6.5, notesLines.length * 4 + 2.5);
    y = ensurePageSpace(doc, y, h);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(12, y, 186, h, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(e.entryDate, 14, y + 4.3);
    doc.text(safeAscii(e.memberName || '-').slice(0, 19), 36, y + 4.3);
    doc.text(safeAscii(e.pvNo || '-').slice(0, 12), 74, y + 4.3);
    doc.text(safeAscii(e.customerName || e.partyName).slice(0, 20), 98, y + 4.3);
    doc.setFont('helvetica', 'bold');
    doc.text(fmtNum(e.amount), 162, y + 4.3, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    notesLines.forEach((ln, li) => doc.text(ln, 166, y + 4.3 + li * 3.8));
    y += h;
  });

  y = ensurePageSpace(doc, y, 10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Grand Total ABOVE 10K: ${fmtNum(total)}`, 196, y + 6, { align: 'right' });
  doc.save(`flybook-above10k-${opts.from}-to-${opts.to}.pdf`);
}

// 8. COMBINED FULL PDF (/pdf-full)
export function generateFullPDF(
  bundle: {
    bills: TransactionRecord[];
    couriersByDate: Record<string, DayCourierRecord>;
    coins: MemberCoinRecord[];
    notes: DailyNoteRecord[];
    remainders: DailyRemainderRecord[];
    denoms: DailyDenominationRecord[];
    flyncnd: FlyncndRecord[];
    abou10k: Abou10kRecord[];
  },
  opts: ReportRangeOptions,
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addPdfHeader(doc, 'Combined Full Day-Book Report', opts);

  const activeBills = bundle.bills.filter((b) => !b.isDeleted);
  const billDebit = activeBills.filter((b) => b.transactionType === 'debit').reduce((s, b) => s + b.amount, 0);
  const billCredit = activeBills.filter((b) => b.transactionType === 'credit').reduce((s, b) => s + b.amount, 0);
  const coinsSum = bundle.coins.filter((c) => !c.isDeleted).reduce((s, c) => s + c.coins, 0);
  const flySum = bundle.flyncnd.reduce((s, f) => s + f.amount, 0);
  const abouSum = bundle.abou10k.reduce((s, a) => s + a.amount, 0);
  const denomSum = bundle.denoms.reduce((s, d) => s + d.totalAmount, 0);

  const sections: [string, string][] = [
    [`Daily Bills (${activeBills.length} entries)`, `Debit ${fmtNum(billDebit)}  |  Credit ${fmtNum(billCredit)}`],
    [`Daily Coins (${bundle.coins.filter((c) => !c.isDeleted).length} entries)`, `Net Coins ${fmtSigned(coinsSum)}`],
    [`Daily Notes (${bundle.notes.length} notes)`, `${bundle.remainders.length} remainder movements`],
    [`Cash Denomination (${bundle.denoms.length} days)`, `Total Cash ${fmtNum(denomSum)}`],
    [`FLYNCND (${bundle.flyncnd.length} entries)`, `Total ${fmtNum(flySum)}`],
    [`ABOVE 10K (${bundle.abou10k.length} entries)`, `Total ${fmtNum(abouSum)}`],
  ];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Executive Summary', 14, y);
  y += 5;

  sections.forEach(([k, v]) => {
    doc.setFillColor(248, 250, 252);
    doc.rect(12, y, 186, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(k, 15, y + 4.8);
    doc.setFont('helvetica', 'normal');
    doc.text(v, 195, y + 4.8, { align: 'right' });
    y += 8.5;
  });

  if (activeBills.length > 0) {
    doc.addPage();
    let by = addPdfHeader(doc, 'Full Report - Bills Detail', opts);
    activeBills.forEach((row, idx) => {
      by = ensurePageSpace(doc, by, 8);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(12, by, 186, 6.5, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(safeAscii(`${row.transactionDate} ${row.transactionTime}`), 14, by + 4.3);
      doc.text(safeAscii(`${row.billName} (${row.branch})`).slice(0, 34), 44, by + 4.3);
      doc.text(row.transactionType.toUpperCase(), 106, by + 4.3);
      doc.text(fmtNum(row.amount), 134, by + 4.3, { align: 'right' });
      if (row.isTicked) {
        drawGreenCheckmark(doc, 138, by + 4);
      }
      doc.text(safeAscii(row.notes || '-').slice(0, 32), row.isTicked ? 143 : 138, by + 4.3);
      by += 6.5;
    });
  }

  doc.save(`flybook-full-report-${opts.from}-to-${opts.to}.pdf`);
}

// =========================================================================
// EXCEL SPREADSHEETML (.xls) EXPORT HELPERS (/excel-*)
// =========================================================================

function xmlEsc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface ExcelSheet {
  name: string;
  headers: string[];
  rows: (string | number)[][];
}

function downloadExcelWorkbook(filename: string, sheets: ExcelSheet[]) {
  const sheetXml = sheets
    .map((s) => {
      const headCells = s.headers
        .map(
          (h) =>
            `<Cell ss:StyleID="hdr"><Data ss:Type="String">${xmlEsc(h)}</Data></Cell>`,
        )
        .join('');
      const bodyRows = s.rows
        .map((r) => {
          const cells = r
            .map((cell) => {
              const isNum = typeof cell === 'number' && Number.isFinite(cell);
              return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${xmlEsc(cell)}</Data></Cell>`;
            })
            .join('');
          return `<Row>${cells}</Row>`;
        })
        .join('');
      return `<Worksheet ss:Name="${xmlEsc(s.name.slice(0, 31))}"><Table><Row>${headCells}</Row>${bodyRows}</Table></Worksheet>`;
    })
    .join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="hdr">
   <Font ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E293B" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 ${sheetXml}
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportBillsExcel(bills: TransactionRecord[], opts: ReportRangeOptions) {
  const active = bills.filter((b) => !b.isDeleted);
  downloadExcelWorkbook(`flybook-bills-${opts.from}-to-${opts.to}.xls`, [
    {
      name: 'Daily Bills',
      headers: ['Date', 'Time', 'Branch', 'Bill Name', 'Member', 'Type', 'Amount', 'Notes'],
      rows: active.map((b) => [
        b.transactionDate,
        b.transactionTime,
        b.branch,
        b.billName,
        b.memberName,
        b.transactionType.toUpperCase(),
        b.amount,
        b.isTicked ? `✓ ${b.notes || ''}`.trim() : b.notes || '',
      ]),
    },
  ]);
}

export function exportCoinsExcel(coins: MemberCoinRecord[], opts: ReportRangeOptions) {
  const active = coins.filter((c) => !c.isDeleted);
  downloadExcelWorkbook(`flybook-coins-${opts.from}-to-${opts.to}.xls`, [
    {
      name: 'Daily Coins',
      headers: ['Date', 'Member', 'Branch', 'Today Pay', 'Old Pay', 'Total Pay', 'Coin Balance', 'Notes'],
      rows: active.map((c) => [
        c.coinDate,
        c.memberName,
        c.branch || '',
        c.todayPayment ?? c.coins,
        c.oldPayment ?? 0,
        c.totalPayment ?? c.coins,
        c.coinBalance ?? 0,
        c.notes || '',
      ]),
    },
  ]);
}

export function exportNotesExcel(
  notes: DailyNoteRecord[],
  remainders: DailyRemainderRecord[],
  opts: ReportRangeOptions,
) {
  downloadExcelWorkbook(`flybook-notes-${opts.from}-to-${opts.to}.xls`, [
    {
      name: 'Daily Notes',
      headers: ['Date', 'Title', 'Content'],
      rows: notes.map((n) => [n.noteDate, n.title, n.content]),
    },
    {
      name: 'Remainder',
      headers: ['Date', 'Member', 'Coins', 'Running Balance', 'Notes'],
      rows: remainders.map((r) => [
        r.remainderDate,
        r.memberName,
        r.coins,
        r.runningBalance ?? r.coins,
        r.notes || '',
      ]),
    },
  ]);
}

export function exportDenomExcel(denoms: DailyDenominationRecord[], opts: ReportRangeOptions) {
  downloadExcelWorkbook(`flybook-denom-${opts.from}-to-${opts.to}.xls`, [
    {
      name: 'Denomination',
      headers: [
        'Date',
        'Title',
        '1000',
        '500',
        '200',
        '100',
        '50',
        '20',
        '10',
        '5',
        'AED 1',
        'AED 0.50',
        'AED 0.25',
        'AED 0.10',
        'AED 0.05',
        'Extra Loose',
        'Total',
        'Notes',
      ],
      rows: denoms.map((d) => [
        d.denomDate,
        d.title || '',
        d.n1000 ?? 0,
        d.n500 ?? 0,
        d.n200 ?? 0,
        d.n100 ?? 0,
        d.n50 ?? 0,
        d.n20 ?? 0,
        d.n10 ?? 0,
        d.n5 ?? 0,
        d.c1 ?? 0,
        d.c050 ?? 0,
        d.c025 ?? 0,
        d.c010 ?? 0,
        d.c005 ?? 0,
        d.coinsLoose ?? 0,
        d.totalAmount,
        d.notes || '',
      ]),
    },
  ]);
}

export function exportFlyncndExcel(entries: FlyncndRecord[], opts: ReportRangeOptions) {
  downloadExcelWorkbook(`flybook-flyncnd-${opts.from}-to-${opts.to}.xls`, [
    {
      name: 'FLYNCND',
      headers: ['Date', 'AWB/Ref', 'Party', 'Branch', 'Amount', 'Courier Charge', 'Status', 'Notes'],
      rows: entries.map((e) => [
        e.entryDate,
        e.awbRef,
        e.partyName,
        e.branch || '',
        e.amount,
        e.courierCharge || 0,
        e.status,
        e.notes || '',
      ]),
    },
  ]);
}

export function exportFullExcel(
  bundle: {
    bills: TransactionRecord[];
    coins: MemberCoinRecord[];
    notes: DailyNoteRecord[];
    remainders: DailyRemainderRecord[];
    denoms: DailyDenominationRecord[];
    flyncnd: FlyncndRecord[];
    abou10k: Abou10kRecord[];
  },
  opts: ReportRangeOptions,
) {
  downloadExcelWorkbook(`flybook-full-${opts.from}-to-${opts.to}.xls`, [
    {
      name: 'Bills',
      headers: ['Date', 'Time', 'Branch', 'Bill Name', 'Member', 'Type', 'Amount', 'Notes'],
      rows: bundle.bills
        .filter((b) => !b.isDeleted)
        .map((b) => [
          b.transactionDate,
          b.transactionTime,
          b.branch,
          b.billName,
          b.memberName,
          b.transactionType.toUpperCase(),
          b.amount,
          b.isTicked ? `✓ ${b.notes || ''}`.trim() : b.notes || '',
        ]),
    },
    {
      name: 'Coins',
      headers: ['Date', 'Member', 'Branch', 'Today Pay', 'Old Pay', 'Total Pay', 'Coin Balance', 'Notes'],
      rows: bundle.coins
        .filter((c) => !c.isDeleted)
        .map((c) => [
          c.coinDate,
          c.memberName,
          c.branch || '',
          c.todayPayment ?? c.coins,
          c.oldPayment ?? 0,
          c.totalPayment ?? c.coins,
          c.coinBalance ?? 0,
          c.notes || '',
        ]),
    },
    {
      name: 'Notes',
      headers: ['Date', 'Title', 'Content'],
      rows: bundle.notes.map((n) => [n.noteDate, n.title, n.content]),
    },
    {
      name: 'Remainder',
      headers: ['Date', 'Member', 'Coins', 'Running Balance', 'Notes'],
      rows: bundle.remainders.map((r) => [
        r.remainderDate,
        r.memberName,
        r.coins,
        r.runningBalance ?? r.coins,
        r.notes || '',
      ]),
    },
    {
      name: 'Denomination',
      headers: ['Date', 'Title', '1000', '500', '200', '100', '50', '20', '10', '5', 'AED 1', 'AED 0.50', 'AED 0.25', 'Total', 'Notes'],
      rows: bundle.denoms.map((d) => [
        d.denomDate,
        d.title || '',
        d.n1000 ?? 0,
        d.n500 ?? 0,
        d.n200 ?? 0,
        d.n100 ?? 0,
        d.n50 ?? 0,
        d.n20 ?? 0,
        d.n10 ?? 0,
        d.n5 ?? 0,
        d.c1 ?? 0,
        d.c050 ?? 0,
        d.c025 ?? 0,
        d.totalAmount,
        d.notes || '',
      ]),
    },
    {
      name: 'FLYNCND',
      headers: ['Date', 'AWB/Ref', 'Party', 'Branch', 'Amount', 'Courier', 'Status', 'Notes'],
      rows: bundle.flyncnd.map((e) => [
        e.entryDate,
        e.awbRef,
        e.partyName,
        e.branch || '',
        e.amount,
        e.courierCharge || 0,
        e.status,
        e.notes || '',
      ]),
    },
    {
      name: 'ABOVE 10K',
      headers: ['Date', 'Member', 'PV No', 'Customer', 'Branch', 'Mode', 'Amount', 'Notes'],
      rows: bundle.abou10k.map((a) => [
        a.entryDate,
        a.memberName || '',
        a.pvNo || '',
        a.customerName || a.partyName,
        a.branch || '',
        a.paymentMode,
        a.amount,
        a.notes || '',
      ]),
    },
  ]);
}

// =========================================================================
// ABOVE 10K JPEG IMAGE RENDERER (/jpeg-abou10k)
// =========================================================================

export async function renderAbou10kJPEG(
  entries: Abou10kRecord[],
  opts: ReportRangeOptions,
): Promise<{ dataUrl: string; blob: Blob; filename: string }> {
  const width = 1200;
  const rowH = 52;
  const headerH = 175;
  const footerH = 110;
  const bodyH = Math.max(1, entries.length) * rowH;
  const height = headerH + bodyH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  // Crisp white sheet background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Header band
  const grad = ctx.createLinearGradient(0, 0, width, 110);
  grad.addColorStop(0, '#1d4ed8');
  grad.addColorStop(0.55, '#6d28d9');
  grad.addColorStop(1, '#db2777');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 112);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('FlyBook - ABOVE 10K Report', 44, 56);

  ctx.font = '18px "DM Sans", sans-serif';
  const branchText = opts.branch && opts.branch !== 'ALL' ? opts.branch : 'All Branches';
  ctx.fillText(safeAscii(`Period: ${opts.from} to ${opts.to}  |  Branch: ${branchText}`), 44, 90);

  // Table header
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(36, 130, width - 72, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px "DM Sans", sans-serif';
  ctx.fillText('Date', 52, 156);
  ctx.fillText('Member', 185, 156);
  ctx.fillText('PV No', 430, 156);
  ctx.fillText('Customer', 585, 156);
  ctx.textAlign = 'right';
  ctx.fillText('Amount', 950, 156);
  ctx.textAlign = 'left';
  ctx.fillText('Notes', 976, 156);

  let total = 0;
  if (entries.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '18px "DM Sans", sans-serif';
    ctx.fillText('No ABOVE 10K entries in this date range.', 52, headerH + 34);
  } else {
    entries.forEach((e, idx) => {
      total += e.amount;
      const y = headerH + idx * rowH;
      if (idx % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(36, y, width - 72, rowH);
      }
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(36, y + rowH);
      ctx.lineTo(width - 36, y + rowH);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = '15px "JetBrains Mono", monospace';
      ctx.fillText(e.entryDate, 52, y + 32);

      ctx.font = '600 16px "DM Sans", sans-serif';
      ctx.fillText(safeAscii(e.memberName || '-').slice(0, 20), 185, y + 32);

      ctx.font = '15px "JetBrains Mono", monospace';
      ctx.fillStyle = '#334155';
      ctx.fillText(safeAscii(e.pvNo || '-').slice(0, 13), 430, y + 32);

      ctx.font = '600 16px "DM Sans", sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(safeAscii(e.customerName || e.partyName).slice(0, 20), 585, y + 32);

      ctx.font = 'bold 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(fmtNum(e.amount), 950, y + 32);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#475569';
      ctx.font = '15px "DM Sans", sans-serif';
      ctx.fillText(safeAscii(e.notes || '-').slice(0, 20), 976, y + 32);
    });
  }

  // Total & ASCII-safe footer
  const fy = headerH + bodyH + 22;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(36, fy, width - 72, 48);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Entries: ${entries.length}`, 52, fy + 31);
  ctx.textAlign = 'right';
  ctx.fillText(`Total: ${fmtNum(total)}`, width - 52, fy + 31);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#64748b';
  ctx.font = '14px "DM Sans", sans-serif';
  ctx.fillText(
    safeAscii(`FlyBook Operations Ledger - Exported ${new Date().toISOString().slice(0, 10)}`),
    40,
    height - 16,
  );

  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('JPEG encoding failed'))),
      'image/jpeg',
      0.94,
    );
  });
  return {
    dataUrl,
    blob,
    filename: `flybook-above10k-${opts.from}-to-${opts.to}.jpg`,
  };
}
