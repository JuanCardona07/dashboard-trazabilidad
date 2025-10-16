-- CreateEnum
CREATE TYPE "TokenType" AS ENUM ('EMAIL_VERIFY', 'PASSWORD_RESET');

-- DropIndex
DROP INDEX "projects_createdById_idx";

-- DropIndex
DROP INDEX "projects_status_idx";

-- DropIndex
DROP INDEX "reports_generatedById_idx";

-- DropIndex
DROP INDEX "reports_projectId_idx";

-- DropIndex
DROP INDEX "reports_reportType_idx";

-- DropIndex
DROP INDEX "requirements_priority_idx";

-- DropIndex
DROP INDEX "requirements_projectId_idx";

-- DropIndex
DROP INDEX "requirements_status_idx";

-- DropIndex
DROP INDEX "tests_projectId_idx";

-- DropIndex
DROP INDEX "tests_status_idx";

-- DropIndex
DROP INDEX "tests_testType_idx";

-- DropIndex
DROP INDEX "traceability_projectId_idx";

-- DropIndex
DROP INDEX "traceability_requirementId_idx";

-- DropIndex
DROP INDEX "traceability_testId_idx";

-- DropIndex
DROP INDEX "users_isActive_idx";

-- DropIndex
DROP INDEX "users_role_idx";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "TokenType" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tokens_userId_type_idx" ON "tokens"("userId", "type");

-- AddForeignKey
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
