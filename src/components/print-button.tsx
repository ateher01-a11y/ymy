"use client";

/** Opens the browser's print dialog: "Save as PDF" there gives the PDF file. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="bg-brand px-5 py-2 text-white print:hidden" data-testid="print-doc">
      🖨 {label}
    </button>
  );
}
