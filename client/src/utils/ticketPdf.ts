import { jsPDF } from 'jspdf';
import type { TripSnapshot } from '../types/api';
import { stationName } from './history';

export interface TicketPdfLeg {
  serviceId: string;
  from: string;
  to: string;
  dep: string;
  arr: string;
  seats: string[];
  classId: string;
  fare: number;
}

export interface TicketPdfOptions {
  trip: TripSnapshot;
  qrDataUrl?: string | null;
  legs: TicketPdfLeg[];
  totalFare: number;
}

type RGB = [number, number, number];

const NAVY: RGB = [19, 39, 68];
const BLUE: RGB = [25, 85, 187];
const TEAL: RGB = [13, 128, 122];
const MUTED: RGB = [91, 107, 130];
const BORDER: RGB = [211, 221, 235];
const SOFT: RGB = [244, 247, 251];
const WHITE: RGB = [255, 255, 255];
const PALE_BLUE: RGB = [176, 197, 228];
const AMBER_DARK: RGB = [143, 98, 12];
const AMBER_SOFT: RGB = [255, 246, 222];

function money(value: number): string {
  const amount = Math.round(Number.isFinite(value) ? value : 0);
  return 'Rs. ' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount);
}

function text(value?: string | null): string {
  return value ? String(value) : '';
}

/**
 * Builds a printable A4 rail-pass PDF entirely in the browser.
 * The QR image is the same data URL already rendered on the ticket screen.
 */
export function createTicketPdf({
  trip,
  qrDataUrl,
  legs,
  totalFare,
}: TicketPdfOptions): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;

  const first = legs[0];
  const last = legs[legs.length - 1];
  const bookingRef = text(trip.bookingId || trip.tripId);
  const passengerNames =
    (trip.passengers || [])
      .map((p) => text(p.name))
      .filter(Boolean)
      .join(', ') || 'Passenger';
  const classNames = Array.from(new Set(legs.map((l) => l.classId).filter(Boolean))).join(' / ');
  const generatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const drawPageHeader = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 34, 'F');
    doc.setTextColor(...WHITE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.text('MAHSR CONNECT', margin, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...PALE_BLUE);
    doc.text('ONE JOURNEY. ONE PLATFORM.', margin, 21);
    doc.setTextColor(...WHITE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('E-TICKET', pageW - margin, 15, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PALE_BLUE);
    doc.text('SIMULATED RAIL PASS', pageW - margin, 21, { align: 'right' });
  };

  const drawContinuationHeader = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 14, 'F');
    doc.setTextColor(...WHITE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('MAHSR CONNECT  -  E-TICKET', margin, 9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PALE_BLUE);
    doc.text(`Booking ${bookingRef}`, pageW - margin, 9, { align: 'right' });
  };

  const drawField = (
    label: string,
    value: string,
    x: number,
    y: number,
    maxWidth: number,
    align: 'left' | 'right' = 'left'
  ): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text(label.toUpperCase(), x, y, { align });
    doc.setFontSize(10.5);
    doc.setTextColor(...NAVY);
    const lines = doc.splitTextToSize(value || '-', maxWidth);
    doc.text(lines, x, y + 5, { align });
    return Math.max(1, lines.length) * 5;
  };

  drawPageHeader();

  // Status pill + travel date.
  let y = 43;
  doc.setFillColor(...TEAL);
  doc.roundedRect(margin, y - 6, 36, 6, 3, 3, 'F');
  doc.setTextColor(...WHITE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text(text(trip.status).toUpperCase() || 'CONFIRMED', margin + 18, y - 1.8, { align: 'center' });
  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Travel date: ${text(trip.date) || '-'}`, pageW - margin, y - 1.6, { align: 'right' });

  // Route panel.
  y = 46;
  const routeH = 30;
  doc.setFillColor(...SOFT);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, routeH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...MUTED);
  doc.text('FROM', margin + 7, y + 6);
  doc.text('TO', pageW - margin - 7, y + 6, { align: 'right' });

  doc.setFontSize(14);
  doc.setTextColor(...NAVY);
  const fromName = doc.splitTextToSize(stationName(first?.from) || '-', contentW / 2 - 16)[0];
  const toName = doc.splitTextToSize(stationName(last?.to) || '-', contentW / 2 - 16)[0];
  doc.text(fromName, margin + 7, y + 14);
  doc.text(toName, pageW - margin - 7, y + 14, { align: 'right' });

  doc.setDrawColor(...BLUE);
  doc.setLineWidth(0.7);
  const lineStart = margin + contentW * 0.34;
  const lineEnd = pageW - margin - contentW * 0.34;
  doc.line(lineStart, y + 18, lineEnd, y + 18);
  doc.setFillColor(...BLUE);
  doc.circle(lineStart, y + 18, 0.9, 'F');
  doc.circle(lineEnd, y + 18, 0.9, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...BLUE);
  doc.text(text(first?.dep) || '--:--', margin + 7, y + 25);
  doc.text(text(last?.arr) || '--:--', pageW - margin - 7, y + 25, { align: 'right' });

  // Passenger / reference / date / class card.
  y = 82;
  const colLeft = margin + 5;
  const colRight = margin + contentW / 2 + 5;
  const halfWidth = contentW / 2 - 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  const passengerLines = doc.splitTextToSize(passengerNames, halfWidth);
  const bookingLines = doc.splitTextToSize(bookingRef || '-', halfWidth);
  const row1Lines = Math.max(passengerLines.length, bookingLines.length, 1);
  const row1H = 10 + row1Lines * 5;
  const infoH = row1H + 15;

  doc.setFillColor(...WHITE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, infoH, 3, 3, 'FD');
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.line(margin + contentW / 2, y + 4, margin + contentW / 2, y + infoH - 4);
  doc.line(margin + 4, y + row1H, pageW - margin - 4, y + row1H);

  drawField('Passenger', passengerNames, colLeft, y + 6, halfWidth);
  drawField('Booking reference', bookingRef || '-', colRight, y + 6, halfWidth);
  drawField('Travel date', text(trip.date) || '-', colLeft, y + row1H + 6, halfWidth);
  drawField('Class / coach', classNames || 'CC', colRight, y + row1H + 6, halfWidth);

  // Journey details table.
  y += infoH + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  doc.text('JOURNEY DETAILS', margin, y);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.line(margin, y + 2.5, pageW - margin, y + 2.5);

  const cols = {
    service: margin,
    route: margin + 16,
    time: margin + 78,
    klass: margin + 105,
    seats: margin + 118,
    fare: pageW - margin,
  };
  const routeWidth = 60;
  const seatWidth = 38;

  const drawTableHeader = (atY: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(...MUTED);
    doc.text('SERVICE', cols.service, atY);
    doc.text('ROUTE', cols.route, atY);
    doc.text('DEP - ARR', cols.time, atY);
    doc.text('CLASS', cols.klass, atY);
    doc.text('SEATS', cols.seats, atY);
    doc.text('FARE', cols.fare, atY, { align: 'right' });
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.line(margin, atY + 2, pageW - margin, atY + 2);
  };

  drawTableHeader(y + 9);
  y += 15;

  const rowBottomLimit = pageH - 78;

  for (const leg of legs) {
    const routeText = `${stationName(leg.from) || '-'} -> ${stationName(leg.to) || '-'}`;
    const routeLines = doc.splitTextToSize(routeText, routeWidth);
    const seatLines = doc.splitTextToSize(leg.seats.join(', ') || '-', seatWidth);
    const rowLines = Math.max(routeLines.length, seatLines.length, 1);
    const rowH = Math.max(11, rowLines * 4.6 + 5);

    if (y + rowH > rowBottomLimit) {
      doc.addPage();
      drawContinuationHeader();
      y = 22;
      drawTableHeader(y);
      y += 6;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...BLUE);
    doc.text(leg.serviceId, cols.service, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(...NAVY);
    doc.text(routeLines, cols.route, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...NAVY);
    doc.text(`${text(leg.dep) || '--:--'} - ${text(leg.arr) || '--:--'}`, cols.time, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...MUTED);
    doc.text(leg.classId || 'CC', cols.klass, y);

    doc.setFontSize(8.4);
    doc.setTextColor(...NAVY);
    doc.text(seatLines, cols.seats, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(...NAVY);
    doc.text(money(leg.fare || 0), cols.fare, y, { align: 'right' });

    y += rowH;
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.2);
    doc.line(margin, y - 3.5, pageW - margin, y - 3.5);
  }

  // Total.
  y += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text('TOTAL PAID', margin, y + 2);
  doc.setFontSize(15);
  doc.setTextColor(...NAVY);
  doc.text(money(totalFare), pageW - margin, y + 3, { align: 'right' });

  // QR / gate panel.
  y += 14;
  const qrPanelH = 46;
  if (y + qrPanelH > pageH - 12) {
    doc.addPage();
    drawContinuationHeader();
    y = 24;
  }

  doc.setFillColor(...SOFT);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, qrPanelH, 3, 3, 'FD');

  const qrSize = 36;
  const qrX = pageW - margin - 7 - qrSize;
  const qrY = y + 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text('SCAN AT THE GATE', margin + 7, y + 10);
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  doc.text('Present this QR code with a valid photo ID.', margin + 7, y + 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text('Booking reference', margin + 7, y + 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  doc.text(bookingRef || '-', margin + 7, y + 31.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(`Generated ${generatedAt}`, margin + 7, y + 40);

  if (qrDataUrl) {
    doc.setFillColor(...WHITE);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(qrX - 2, qrY - 2, qrSize + 4, qrSize + 4, 2, 2, 'FD');
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
  } else {
    doc.setDrawColor(...MUTED);
    doc.setLineWidth(0.4);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.rect(qrX, qrY, qrSize, qrSize);
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text('QR unavailable', qrX + qrSize / 2, qrY + qrSize / 2, { align: 'center' });
  }

  // Demo disclaimer + footer.
  y += qrPanelH + 6;
  doc.setFillColor(...AMBER_SOFT);
  doc.setDrawColor(235, 209, 145);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, 11, 2.5, 2.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...AMBER_DARK);
  doc.text(
    'Demo mode: simulated rail pass for demonstration only. No real payment or reservation has been made.',
    margin + 4,
    y + 6.8
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...MUTED);
  doc.text(
    'MAHSR Connect  -  One Journey. One Platform.  |  Sample timetable and inventory data.',
    pageW / 2,
    pageH - 8,
    { align: 'center' }
  );

  const safeRef = (bookingRef || 'ticket').replace(/[^a-zA-Z0-9_-]+/g, '-');
  const filename = `MAHSR-Connect-Ticket-${safeRef}.pdf`;
  return { doc, filename };
}

export function downloadTicketPdf(options: TicketPdfOptions): string {
  const { doc, filename } = createTicketPdf(options);
  doc.save(filename);
  return filename;
}
