CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `households` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`currency` text NOT NULL,
	`timezone` text NOT NULL,
	`role` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "ck_households_role" CHECK(role IN ('ADMIN', 'MEMBER'))
);
--> statement-breakpoint
CREATE TABLE `inventory_items` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`product_id` text,
	`kind` text NOT NULL,
	`quantity_milli` integer NOT NULL,
	`unit` text NOT NULL,
	`location` text NOT NULL,
	`state` text NOT NULL,
	`purchased_on` text,
	`printed_expiry` text,
	`location_since` text NOT NULL,
	`expires_on` text,
	`expiry_source` text,
	`recipe_ref` text,
	`portions` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL,
	`local_revision` integer DEFAULT 0 NOT NULL,
	`rejected_reason` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_items_kind" CHECK(kind IN ('INGREDIENT', 'PREPARED_DISH')),
	CONSTRAINT "ck_items_product_kind" CHECK((kind = 'INGREDIENT' AND product_id IS NOT NULL) OR (kind = 'PREPARED_DISH' AND product_id IS NULL)),
	CONSTRAINT "ck_items_unit" CHECK(unit IN ('UNIT', 'G', 'KG', 'ML', 'L')),
	CONSTRAINT "ck_items_location" CHECK(location IN ('PANTRY', 'FRIDGE', 'FREEZER')),
	CONSTRAINT "ck_items_state" CHECK(state IN ('SEALED', 'OPENED', 'THAWED')),
	CONSTRAINT "ck_items_quantity" CHECK(quantity_milli >= 0),
	CONSTRAINT "ck_items_expiry_source" CHECK(expiry_source IS NULL OR expiry_source IN ('PRINTED', 'RULE', 'USER')),
	CONSTRAINT "ck_items_expiry_pair" CHECK((expires_on IS NULL) = (expiry_source IS NULL)),
	CONSTRAINT "ck_items_sync_status" CHECK(sync_status IN ('SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED'))
);
--> statement-breakpoint
CREATE INDEX `idx_items_household_updated` ON `inventory_items` (`household_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_items_household_location` ON `inventory_items` (`household_id`,`location`);--> statement-breakpoint
CREATE TABLE `inventory_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`item_id` text NOT NULL,
	`user_id` text,
	`type` text NOT NULL,
	`quantity_delta_milli` integer,
	`from_location` text,
	`to_location` text,
	`reason` text,
	`created_at` text NOT NULL,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL,
	`rejected_reason` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `inventory_items`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_movements_type" CHECK(type IN ('ADD', 'CONSUME', 'DISCARD', 'MOVE', 'OPEN', 'THAW', 'ADJUST')),
	CONSTRAINT "ck_movements_from_location" CHECK(from_location IS NULL OR from_location IN ('PANTRY', 'FRIDGE', 'FREEZER')),
	CONSTRAINT "ck_movements_to_location" CHECK(to_location IS NULL OR to_location IN ('PANTRY', 'FRIDGE', 'FREEZER')),
	CONSTRAINT "ck_movements_sync_status" CHECK(sync_status IN ('SYNCED', 'PENDING_UPSERT', 'REJECTED'))
);
--> statement-breakpoint
CREATE INDEX `idx_movements_item_created` ON `inventory_movements` (`item_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_movements_household_created` ON `inventory_movements` (`household_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`catalog_food_id` text,
	`name` text NOT NULL,
	`barcode` text,
	`default_unit` text NOT NULL,
	`is_priority` integer DEFAULT false NOT NULL,
	`min_quantity_milli` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL,
	`local_revision` integer DEFAULT 0 NOT NULL,
	`rejected_reason` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_products_unit" CHECK(default_unit IN ('UNIT', 'G', 'KG', 'ML', 'L')),
	CONSTRAINT "ck_products_sync_status" CHECK(sync_status IN ('SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED')),
	CONSTRAINT "ck_products_priority_min" CHECK(NOT is_priority OR min_quantity_milli IS NOT NULL),
	CONSTRAINT "ck_products_min_quantity" CHECK(min_quantity_milli IS NULL OR min_quantity_milli > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_products_household_updated` ON `products` (`household_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`household_id` text PRIMARY KEY NOT NULL,
	`cursor` text,
	`last_synced_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade
);
