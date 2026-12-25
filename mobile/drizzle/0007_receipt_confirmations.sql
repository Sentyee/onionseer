PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_receipt_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`receipt_id` text NOT NULL,
	`line_no` integer NOT NULL,
	`raw_text` text,
	`parsed_name` text NOT NULL,
	`quantity_milli` integer NOT NULL,
	`unit` text NOT NULL,
	`unit_price_cents` integer,
	`total_price_cents` integer NOT NULL,
	`matched_product_id` text,
	`new_product_id` text,
	`new_product_catalog_food_id` text,
	`new_product_food_group` text,
	`location` text NOT NULL,
	`printed_expiry` text,
	`expires_on` text,
	`expiry_source` text,
	`lot_id` text,
	`movement_id` text,
	`lot_quantity_milli` integer,
	`lot_unit` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`receipt_id`) REFERENCES `receipts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_receipt_lines_unit" CHECK(unit IN ('UNIT', 'G', 'KG', 'ML', 'L')),
	CONSTRAINT "ck_receipt_lines_quantity" CHECK(quantity_milli > 0),
	CONSTRAINT "ck_receipt_lines_unit_price" CHECK(unit_price_cents IS NULL OR unit_price_cents >= 0),
	CONSTRAINT "ck_receipt_lines_total_price" CHECK(total_price_cents >= 0),
	CONSTRAINT "ck_receipt_lines_product" CHECK(matched_product_id IS NULL OR new_product_id IS NULL),
	CONSTRAINT "ck_receipt_lines_new_product_group" CHECK(new_product_food_group IS NULL OR new_product_food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE', 'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')),
	CONSTRAINT "ck_receipt_lines_location" CHECK(location IN ('PANTRY', 'FRIDGE', 'FREEZER')),
	CONSTRAINT "ck_receipt_lines_expiry_source" CHECK(expiry_source IS NULL OR expiry_source IN ('PRINTED', 'RULE', 'USER')),
	CONSTRAINT "ck_receipt_lines_lot_unit" CHECK(lot_unit IS NULL OR lot_unit IN ('UNIT', 'G', 'KG', 'ML', 'L')),
	CONSTRAINT "ck_receipt_lines_lot_quantity" CHECK(lot_quantity_milli IS NULL OR lot_quantity_milli > 0),
	CONSTRAINT "ck_receipt_lines_lot_complete" CHECK((lot_id IS NULL AND movement_id IS NULL AND lot_quantity_milli IS NULL AND lot_unit IS NULL) OR (lot_id IS NOT NULL AND movement_id IS NOT NULL AND lot_quantity_milli IS NOT NULL AND lot_unit IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__new_receipt_lines`("id", "receipt_id", "line_no", "raw_text", "parsed_name", "quantity_milli", "unit", "unit_price_cents", "total_price_cents", "matched_product_id", "new_product_id", "new_product_catalog_food_id", "new_product_food_group", "location", "printed_expiry", "expires_on", "expiry_source", "created_at", "updated_at") SELECT "id", "receipt_id", "line_no", "raw_text", "parsed_name", "quantity_milli", "unit", "unit_price_cents", "total_price_cents", "matched_product_id", "new_product_id", "new_product_catalog_food_id", "new_product_food_group", "location", "printed_expiry", "expires_on", "expiry_source", "created_at", "updated_at" FROM `receipt_lines`;--> statement-breakpoint
DROP TABLE `receipt_lines`;--> statement-breakpoint
ALTER TABLE `__new_receipt_lines` RENAME TO `receipt_lines`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_receipt_lines_receipt_line` ON `receipt_lines` (`receipt_id`,`line_no`);