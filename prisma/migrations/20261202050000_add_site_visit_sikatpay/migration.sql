ALTER TABLE "SiteVisit"
  ADD COLUMN "feeSikatPayRequired" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "feeSikatPayPaymentId" TEXT,
  ADD COLUMN "feeCheckoutAttempt" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "SiteVisit_feeSikatPayPaymentId_key" ON "SiteVisit"("feeSikatPayPaymentId");
