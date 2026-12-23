CREATE TABLE `shopping_items` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`product_id` text,
	`name` text NOT NULL,
	`quantity_milli` integer NOT NULL,
	`unit` text NOT NULL,
	`source` text NOT NULL,
	`status` text NOT NULL,
	`added_by` text,
	`bought_by` text,
	`bought_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL,
	`local_revision` integer DEFAULT 0 NOT NULL,
	`rejected_reason` text,
	`ever_synced` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_shopping_items_unit" CHECK(unit IN ('UNIT', 'G', 'KG', 'ML', 'L')),
	CONSTRAINT "ck_shopping_items_source" CHECK(source IN ('AUTO_PRIORITY', 'MANUAL', 'RECIPE', 'DIET_SUGGESTION')),
	CONSTRAINT "ck_shopping_items_status" CHECK(status IN ('PENDING', 'BOUGHT')),
	CONSTRAINT "ck_shopping_items_quantity" CHECK(quantity_milli > 0),
	CONSTRAINT "ck_shopping_items_bought_at" CHECK((status = 'BOUGHT' AND bought_at IS NOT NULL) OR (status = 'PENDING' AND bought_at IS NULL)),
	CONSTRAINT "ck_shopping_items_auto_product" CHECK(source <> 'AUTO_PRIORITY' OR product_id IS NOT NULL),
	CONSTRAINT "ck_shopping_items_sync_status" CHECK(sync_status IN ('SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED'))
);
--> statement-breakpoint
CREATE INDEX `idx_shopping_items_household_updated` ON `shopping_items` (`household_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_shopping_items_household_status` ON `shopping_items` (`household_id`,`status`);