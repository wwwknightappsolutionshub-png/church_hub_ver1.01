import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CellReportPackageDto } from '@church-hub/shared-types';

export function downloadReportPackagePdf(pkg: CellReportPackageDto, churchName: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.text(`${churchName} — Report package`, 40, 40);
  doc.setFontSize(10);
  doc.text(
    `${pkg.orgUnitName} (${pkg.levelKey}, ${pkg.periodKind}) · ${pkg.periodStart.slice(0, 10)} → ${pkg.periodEnd.slice(0, 10)}`,
    40,
    58,
  );
  doc.text(`Status: ${pkg.status}${pkg.returnReason ? ` — returned: ${pkg.returnReason}` : ''}`, 40, 72);

  autoTable(doc, {
    startY: 88,
    head: [['Item', 'Cell / package', 'Submitted']],
    body: pkg.items.map((item) => [
      item.label,
      item.branchName ?? item.childPackageId ?? '—',
      item.submittedAt?.slice(0, 10) ?? '—',
    ]),
  });

  doc.save(
    `report-package-${pkg.orgUnitName.replace(/\s+/g, '-')}-${pkg.periodStart.slice(0, 10)}.pdf`,
  );
}