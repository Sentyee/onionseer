PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_products` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`catalog_food_id` text,
	`name` text NOT NULL,
	`barcode` text,
	`food_group` text,
	`default_unit` text NOT NULL,
	`is_priority` integer DEFAULT false NOT NULL,
	`min_quantity_milli` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL,
	`local_revision` integer DEFAULT 0 NOT NULL,
	`rejected_reason` text,
	`ever_synced` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_products_unit" CHECK(default_unit IN ('UNIT', 'G', 'KG', 'ML', 'L')),
	CONSTRAINT "ck_products_food_group" CHECK(food_group IS NULL OR food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE', 'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')),
	CONSTRAINT "ck_products_sync_status" CHECK(sync_status IN ('SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED')),
	CONSTRAINT "ck_products_priority_min" CHECK(NOT is_priority OR min_quantity_milli IS NOT NULL),
	CONSTRAINT "ck_products_min_quantity" CHECK(min_quantity_milli IS NULL OR min_quantity_milli > 0)
);
--> statement-breakpoint
INSERT INTO `__new_products`("id", "household_id", "catalog_food_id", "name", "barcode", "food_group", "default_unit", "is_priority", "min_quantity_milli", "created_at", "updated_at", "deleted_at", "sync_status", "local_revision", "rejected_reason", "ever_synced") SELECT "id", "household_id", "catalog_food_id", "name", "barcode", NULL, "default_unit", "is_priority", "min_quantity_milli", "created_at", "updated_at", "deleted_at", "sync_status", "local_revision", "rejected_reason", "ever_synced" FROM `products`;--> statement-breakpoint
DROP TABLE `products`;--> statement-breakpoint
ALTER TABLE `__new_products` RENAME TO `products`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_products_household_updated` ON `products` (`household_id`,`updated_at`);