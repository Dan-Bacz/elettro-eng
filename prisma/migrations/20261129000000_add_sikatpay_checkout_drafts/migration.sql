CREATE TABLE "SikatPayCheckout" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "amount" INTEGER NOT NULL,
    "paymentId" TEXT,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "SikatPayCheckout_state_expiresAt_idx" ON "SikatPayCheckout"("state", "expiresAt");
