CREATE TABLE "SiteVisit" (
  "bookingId" TEXT PRIMARY KEY,
  "requestedAt" TIMESTAMP(3) NOT NULL,
  "scheduledAt" TIMESTAMP(3),
  "technicianId" TEXT,
  "findings" TEXT,
  "materials" TEXT,
  "tasks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "submittedAt" TIMESTAMP(3),
  CONSTRAINT "SiteVisit_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SiteVisit_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "SiteVisit_technicianId_scheduledAt_idx" ON "SiteVisit"("technicianId", "scheduledAt");
