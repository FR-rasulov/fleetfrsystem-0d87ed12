import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { buildSettlementCsv, roundMoney, type SettlementStatement } from "@/lib/settlementStatement";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFileName(s: string): string {
  return s.replace(/[^a-z0-9._-]+/gi, "_").replace(/^_+|_+$/g, "") || "case";
}

export function downloadSettlementCsv(statement: SettlementStatement, brandingName: string) {
  const csv = buildSettlementCsv(statement, brandingName);
  downloadBlob(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
    `settlement-${safeFileName(statement.caseNumber)}-${statement.eligibility}.csv`,
  );
}

async function loadLogoDataUrl(url?: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    // Remote logo may not allow CORS; fall back to the confirmed brand name.
    return null;
  }
}

function money(n: number): string {
  return `$${roundMoney(n).toFixed(2)}`;
}

export async function exportSettlementPdf(
  statement: SettlementStatement,
  brandingName: string,
  logoUrl?: string | null,
) {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const margin = 40;
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = margin;

  const logo = await loadLogoDataUrl(logoUrl);
  if (logo) {
    try {
      doc.addImage(logo, margin, y, 42, 42, undefined, "FAST");
    } catch {
      /* keep text branding */
    }
  }
  const textX = logo ? margin + 52 : margin;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(brandingName || "Fleet Operations", textX, y + 14);
  doc.setFontSize(11);
  doc.text("Case Settlement Statement", textX, y + 30);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(90);
  doc.text("Internal statement — not a vendor invoice or proof of payment.", textX, y + 43);
  doc.setTextColor(20);
  y += 62;

  const statusLabel = statement.eligibility === "final" ? "FINAL" : "DRAFT";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`${statusLabel} · Case ${statement.caseNumber}`, margin, y);
  y += 14;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const meta = [
    `Company: ${statement.companyName}`,
    `Unit: ${statement.unitLabel}${statement.vin ? ` · VIN ${statement.vin}` : ""}`,
    `Opened: ${statement.openDate}${statement.doneDate ? ` · Closed: ${statement.doneDate}` : ""}`,
    `Status: ${statement.statusLabel}`,
    `Generated: ${statement.generatedAt}`,
  ];
  for (const line of meta) {
    const wrapped = doc.splitTextToSize(line, pageWidth - margin * 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 11;
  }
  y += 6;

  const lineRows = (lines: SettlementStatement["charges"]) =>
    lines.length
      ? lines.map((l) => [l.label, l.detail, money(l.amount)])
      : [["None recorded", "", money(0)]];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["Recorded charges", "Source", "Amount"]],
    body: lineRows(statement.charges),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [45, 45, 45], textColor: 255 },
    theme: "grid",
  });
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 10,
    margin: { left: margin, right: margin },
    head: [["Recorded payments", "Source", "Amount"]],
    body: lineRows(statement.payments),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [45, 45, 45], textColor: 255 },
    theme: "grid",
  });
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 10,
    margin: { left: margin, right: margin },
    head: [["Reimbursements", "Detail", "Amount"]],
    body: statement.reimbursements.length
      ? statement.reimbursements.map((r) => [r.label, r.detail, money(r.amount)])
      : [["None recorded", "No reimbursement records in the financial model", money(0)]],
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [45, 45, 45], textColor: 255 },
    theme: "grid",
  });
  if (statement.costSplit.length) {
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 10,
      margin: { left: margin, right: margin },
      head: [["Cost split (informational, not added to totals)", "Amount"]],
      body: statement.costSplit.map((s) => [s.label, money(s.amount)]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [90, 90, 90], textColor: 255 },
      theme: "grid",
    });
  }
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 10,
    margin: { left: margin, right: margin },
    head: [["Totals", "Amount"]],
    body: [
      ["Recorded charges", money(statement.totals.charges)],
      ["Recorded payments", money(statement.totals.payments)],
      ["Recorded reimbursements", money(statement.totals.reimbursements)],
      ["Remaining balance", money(statement.totals.remaining)],
      ["Recorded savings", money(statement.totals.savings)],
    ],
    styles: { fontSize: 8.5, cellPadding: 4 },
    headStyles: { fillColor: [45, 45, 45], textColor: 255 },
    theme: "grid",
  });

  y = (doc as any).lastAutoTable.finalY + 16;
  doc.setFontSize(8.5);
  const resp = [
    `Responsible party: ${statement.responsibility.party || "Unallocated (not recorded)"}`,
    `Resolution method: ${statement.responsibility.resolution || "Not recorded"}`,
    `Operational outcome: ${statement.responsibility.outcome || "Not recorded"}`,
  ];
  for (const line of resp) {
    doc.text(doc.splitTextToSize(line, pageWidth - margin * 2), margin, y);
    y += 11;
  }
  if (statement.draftReasons.length) {
    y += 6;
    doc.setFont("helvetica", "bold");
    doc.text("Draft reasons", margin, y);
    y += 11;
    doc.setFont("helvetica", "normal");
    for (const r of statement.draftReasons) {
      const wrapped = doc.splitTextToSize(`• ${r}`, pageWidth - margin * 2);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 10;
    }
  }
  y += 8;
  doc.setTextColor(90);
  doc.setFontSize(7.5);
  for (const n of statement.notes) {
    const wrapped = doc.splitTextToSize(`• ${n}`, pageWidth - margin * 2);
    if (y > doc.internal.pageSize.getHeight() - margin - 20) {
      doc.addPage();
      y = margin;
    }
    doc.text(wrapped, margin, y);
    y += wrapped.length * 9;
  }
  doc.save(`settlement-${safeFileName(statement.caseNumber)}-${statement.eligibility}.pdf`);
}

export function openPrintWindow(html: string) {
  const w = window.open("", "_blank", "noopener,noreferrer,width=900,height=1000");
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => {
    try {
      w.print();
    } catch {
      /* user can print from the opened window */
    }
  }, 250);
  return true;
}

export function buildSettlementPrintHtml(statement: SettlementStatement, brandingName: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const section = (title: string, rows: SettlementStatement["charges"]) =>
    `<section><h2>${esc(title)}</h2><table><thead><tr><th>Label</th><th>Detail</th><th class="num">Amount</th></tr></thead><tbody>${
      rows.length
        ? rows
            .map(
              (r) =>
                `<tr><td>${esc(r.label)}</td><td>${esc(r.detail)}</td><td class="num">${esc(money(r.amount))}</td></tr>`,
            )
            .join("")
        : `<tr><td>None recorded</td><td></td><td class="num">${esc(money(0))}</td></tr>`
    }</tbody></table></section>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Settlement ${esc(statement.caseNumber)}</title>
<style>body{font-family:Georgia,serif;color:#1c1c1c;margin:32px;line-height:1.45}h1{font-size:20px;margin:0}h2{font-size:13px;margin:18px 0 6px;border-bottom:1px solid #ccc;padding-bottom:3px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #ccc;padding:5px 7px;text-align:left;vertical-align:top}.num{text-align:right;white-space:nowrap}.meta{font-size:12px;color:#555;margin:4px 0}section{break-inside:avoid}</style>
</head><body>
<h1>${esc(brandingName || "Fleet Operations")} — Case Settlement Statement</h1>
<p class="meta">${statement.eligibility === "final" ? "FINAL" : "DRAFT"} · Internal statement — not a vendor invoice or proof of payment.</p>
<p class="meta">Case ${esc(statement.caseNumber)} · ${esc(statement.companyName)} · ${esc(statement.unitLabel)}${statement.vin ? ` · VIN ${esc(statement.vin)}` : ""}</p>
<p class="meta">Opened: ${esc(statement.openDate)}${statement.doneDate ? ` · Closed: ${esc(statement.doneDate)}` : ""} · Status: ${esc(statement.statusLabel)} · Generated: ${esc(statement.generatedAt)}</p>
${section("Recorded charges", statement.charges)}
${section("Recorded payments", statement.payments)}
${section("Reimbursements", statement.reimbursements)}
${statement.costSplit.length ? `<section><h2>Cost split (informational, not added to totals)</h2><table><tbody>${statement.costSplit.map((s) => `<tr><td>${esc(s.label)}</td><td class="num">${esc(money(s.amount))}</td></tr>`).join("")}</tbody></table></section>` : ""}
<section><h2>Totals</h2><table><tbody>
<tr><td>Recorded charges</td><td class="num">${esc(money(statement.totals.charges))}</td></tr>
<tr><td>Recorded payments</td><td class="num">${esc(money(statement.totals.payments))}</td></tr>
<tr><td>Recorded reimbursements</td><td class="num">${esc(money(statement.totals.reimbursements))}</td></tr>
<tr><td><strong>Remaining balance</strong></td><td class="num"><strong>${esc(money(statement.totals.remaining))}</strong></td></tr>
<tr><td>Recorded savings</td><td class="num">${esc(money(statement.totals.savings))}</td></tr>
</tbody></table></section>
<section><h2>Responsibility</h2><p class="meta">Responsible party: ${esc(statement.responsibility.party || "Unallocated (not recorded)")}<br/>Resolution method: ${esc(statement.responsibility.resolution || "Not recorded")}<br/>Operational outcome: ${esc(statement.responsibility.outcome || "Not recorded")}</p></section>
${statement.draftReasons.length ? `<section><h2>Draft reasons</h2><ul>${statement.draftReasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></section>` : ""}
<section><h2>Notes</h2><ul>${statement.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></section>
</body></html>`;
}
