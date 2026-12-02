ALTER TABLE "SiteVisit"
  ADD COLUMN "feePaymentReference" TEXT,
  ADD COLUMN "feeVerifiedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "SiteVisit_feePaymentReference_key" ON "SiteVisit"("feePaymentReference");
