/*
  Warnings:

  - A unique constraint covering the columns `[sku]` on the table `products` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'PAYMENT_FAILED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ProductCategory" ADD VALUE 'stationery_letterheads';
ALTER TYPE "ProductCategory" ADD VALUE 'stationery';
ALTER TYPE "ProductCategory" ADD VALUE 'marketing_flyers';
ALTER TYPE "ProductCategory" ADD VALUE 'marketing';
ALTER TYPE "ProductCategory" ADD VALUE 'envelopes';
ALTER TYPE "ProductCategory" ADD VALUE 'packaging_labels';

-- AlterEnum
ALTER TYPE "VariantAxis" ADD VALUE 'gsm';

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "print_pdf_file_id" TEXT,
ADD COLUMN     "sku" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "carrier" TEXT,
ADD COLUMN     "gateway_order_id" TEXT,
ADD COLUMN     "payment_signature" TEXT,
ADD COLUMN     "shipped_at" TIMESTAMP(3),
ADD COLUMN     "tracking_number" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "bleed_mm" DOUBLE PRECISION DEFAULT 3,
ADD COLUMN     "default_dpi" INTEGER DEFAULT 300,
ADD COLUMN     "pricing_matrix" JSONB,
ADD COLUMN     "sku" TEXT,
ADD COLUMN     "trim_height_mm" DOUBLE PRECISION,
ADD COLUMN     "trim_width_mm" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "order_status_history" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "from_status" TEXT NOT NULL,
    "to_status" TEXT NOT NULL,
    "operator_email" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_status_history_order_id_idx" ON "order_status_history"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
