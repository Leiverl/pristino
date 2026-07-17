-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'SUPERVISOR', 'IMPORTER');

-- CreateEnum
CREATE TYPE "ShrimpSpecies" AS ENUM ('VANNAMEI', 'MONODON', 'OTHER');

-- CreateEnum
CREATE TYPE "LotStatus" AS ENUM ('PENDING', 'INSPECTED', 'REPORTED', 'EXPORTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "InspectionStatus" AS ENUM ('COMPLETED', 'FAILED', 'PENDING_LAB_CONFIRMATION');

-- CreateEnum
CREATE TYPE "Market" AS ENUM ('CHINA', 'EU', 'USA', 'JAPAN');

-- CreateEnum
CREATE TYPE "TrafficLight" AS ENUM ('RED', 'YELLOW', 'GREEN');

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "taxId" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'EC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'SUPERVISOR',
    "companyId" TEXT,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lot" (
    "id" TEXT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "species" "ShrimpSpecies" NOT NULL DEFAULT 'VANNAMEI',
    "weightKg" DOUBLE PRECISION NOT NULL,
    "originFarm" TEXT,
    "harvestDate" TIMESTAMP(3),
    "containerId" TEXT,
    "destinationPort" TEXT,
    "status" "LotStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Photo" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "thumbnailPath" TEXT,
    "metadata" JSONB,
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inspection" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "photoId" TEXT NOT NULL,
    "conductedById" TEXT NOT NULL,
    "status" "InspectionStatus" NOT NULL DEFAULT 'COMPLETED',
    "wssvDetected" BOOLEAN,
    "wssvConfidence" DOUBLE PRECISION,
    "wssvLesionCount" INTEGER,
    "wssvModelVersion" TEXT,
    "metabisulfiteEstimated" DOUBLE PRECISION,
    "metabisulfiteMin" DOUBLE PRECISION,
    "metabisulfiteMax" DOUBLE PRECISION,
    "metabisulfiteModelVersion" TEXT,
    "labConfirmed" BOOLEAN DEFAULT false,
    "labMetabisulfite" DOUBLE PRECISION,
    "labWssvResult" BOOLEAN,
    "labReportRef" TEXT,
    "labConfirmedAt" TIMESTAMP(3),
    "conductedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketRule" (
    "id" TEXT NOT NULL,
    "market" "Market" NOT NULL,
    "name" TEXT NOT NULL,
    "maxMetabisulfitePpm" DOUBLE PRECISION,
    "wssvRequired" BOOLEAN NOT NULL DEFAULT true,
    "wssvTolerance" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LotMarketStatus" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "market" "Market" NOT NULL,
    "trafficLight" "TrafficLight" NOT NULL,
    "reason" TEXT,
    "inspectionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LotMarketStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "reportUrl" TEXT,
    "qrData" TEXT NOT NULL,
    "qrImageUrl" TEXT,
    "hash" TEXT NOT NULL,
    "blockchainAnchorId" TEXT,
    "generatedById" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerHealthRecord" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "temperature" DOUBLE PRECISION,
    "hasSymptoms" BOOLEAN NOT NULL,
    "symptoms" TEXT,
    "hasHandWounds" BOOLEAN NOT NULL,
    "handWoundsDesc" TEXT,
    "isFitForWork" BOOLEAN NOT NULL,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerHealthRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BlockchainAnchor" (
    "id" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "txHash" TEXT,
    "txUrl" TEXT,
    "signature" TEXT,
    "signedData" TEXT,
    "anchoredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlockchainAnchor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Company_taxId_key" ON "Company"("taxId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_refreshTokenHash_key" ON "AuthSession"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "AuthSession_userId_idx" ON "AuthSession"("userId");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Lot_batchCode_key" ON "Lot"("batchCode");

-- CreateIndex
CREATE INDEX "Inspection_lotId_idx" ON "Inspection"("lotId");

-- CreateIndex
CREATE INDEX "Inspection_photoId_idx" ON "Inspection"("photoId");

-- CreateIndex
CREATE INDEX "Inspection_conductedById_idx" ON "Inspection"("conductedById");

-- CreateIndex
CREATE UNIQUE INDEX "MarketRule_market_key" ON "MarketRule"("market");

-- CreateIndex
CREATE UNIQUE INDEX "LotMarketStatus_lotId_market_key" ON "LotMarketStatus"("lotId", "market");

-- CreateIndex
CREATE INDEX "Report_lotId_idx" ON "Report"("lotId");

-- CreateIndex
CREATE INDEX "Report_generatedById_idx" ON "Report"("generatedById");

-- CreateIndex
CREATE INDEX "WorkerHealthRecord_lotId_idx" ON "WorkerHealthRecord"("lotId");

-- CreateIndex
CREATE INDEX "WorkerHealthRecord_workerId_idx" ON "WorkerHealthRecord"("workerId");

-- CreateIndex
CREATE INDEX "WorkerHealthRecord_recordedById_idx" ON "WorkerHealthRecord"("recordedById");

-- CreateIndex
CREATE UNIQUE INDEX "BlockchainAnchor_contentHash_key" ON "BlockchainAnchor"("contentHash");

-- CreateIndex
CREATE INDEX "BlockchainAnchor_method_idx" ON "BlockchainAnchor"("method");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lot" ADD CONSTRAINT "Lot_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_conductedById_fkey" FOREIGN KEY ("conductedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LotMarketStatus" ADD CONSTRAINT "LotMarketStatus_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LotMarketStatus" ADD CONSTRAINT "LotMarketStatus_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_blockchainAnchorId_fkey" FOREIGN KEY ("blockchainAnchorId") REFERENCES "BlockchainAnchor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_generatedById_fkey" FOREIGN KEY ("generatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerHealthRecord" ADD CONSTRAINT "WorkerHealthRecord_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerHealthRecord" ADD CONSTRAINT "WorkerHealthRecord_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerHealthRecord" ADD CONSTRAINT "WorkerHealthRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
