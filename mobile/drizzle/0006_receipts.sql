CREATE TABLE `receipt_lines` (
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
	CONSTRAINT "ck_receipt_lines_expiry_source" CHECK(expiry_source IS NULL OR expiry_source IN ('PRINTED', 'RULE', 'USER'))
);
--> statement-breakpoint
CREATE INDEX `idx_receipt_lines_receipt_line` ON `receipt_lines` (`receipt_id`,`line_no`);--> statement-breakpoint
CREATE TABLE `stores` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_stores_household_normalized` ON `stores` (`household_id`,`normalized_name`);--> statement-breakpoint
CREATE INDEX `idx_stores_household_name` ON `stores` (`household_id`,`name`);--> statement-breakpoint
CREATE TABLE `receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`store_id` text,
	`store_name` text,
	`purchased_at` text,
	`total_cents` integer,
	`raw_ocr_text` text NOT NULL,
	`local_status` text NOT NULL,
	`server_status` text,
	`parser_key` text,
	`error_reason` text,
	`local_dirty` integer DEFAULT false NOT NULL,
	`pending_confirmation` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`confirmed_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_receipts_local_status" CHECK(local_status IN ('PENDING_PARSE', 'PENDING_REVIEW', 'CONFIRM_PENDING', 'CONFIRMED', 'ERROR')),
	CONSTRAINT "ck_receipts_server_status" CHECK(server_status IS NULL OR server_status IN ('PENDING_REVIEW', 'CONFIRMED')),
	CONSTRAINT "ck_receipts_total" CHECK(total_cents IS NULL OR total_cents > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_receipts_household_created` ON `receipts` (`household_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_receipts_household_status` ON `receipts` (`household_id`,`local_status`);