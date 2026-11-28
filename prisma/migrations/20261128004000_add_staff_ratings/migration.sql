CREATE TABLE "StaffRating" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "bookingId" TEXT,
    "orderId" TEXT,
    "stars" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffRating_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StaffRating_source_check" CHECK (("bookingId" IS NOT NULL) <> ("orderId" IS NOT NULL)),
    CONSTRAINT "StaffRating_stars_check" CHECK ("stars" BETWEEN 1 AND 5),
    CONSTRAINT "StaffRating_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StaffRating_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StaffRating_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "StaffRating_bookingId_staffId_key" ON "StaffRating"("bookingId", "staffId");
CREATE UNIQUE INDEX "StaffRating_orderId_staffId_key" ON "StaffRating"("orderId", "staffId");
CREATE INDEX "StaffRating_staffId_updatedAt_idx" ON "StaffRating"("staffId", "updatedAt");
