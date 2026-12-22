CREATE TYPE "ProjectPaymentType" AS ENUM ('PARTIAL', 'FULL');
CREATE TYPE "ProjectPaymentStatus" AS ENUM ('PENDING', 'RECEIVED');

CREATE TABLE "ProjectPayment" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "technicianId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "type" "ProjectPaymentType" NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "reference" TEXT,
    "note" TEXT,
    "status" "ProjectPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "receivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProjectPayment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProjectPayment_amount_check" CHECK ("amount" > 0),
    CONSTRAINT "ProjectPayment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProjectPayment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectPayment_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ProjectPayment_projectId_createdAt_idx" ON "ProjectPayment"("projectId", "createdAt");
CREATE INDEX "ProjectPayment_technicianId_status_idx" ON "ProjectPayment"("technicianId", "status");
CREATE INDEX "ProjectPayment_clientId_createdAt_idx" ON "ProjectPayment"("clientId", "createdAt");
