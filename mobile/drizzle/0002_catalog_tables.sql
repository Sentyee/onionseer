CREATE TABLE `catalog_sync_state` (
	`id` text PRIMARY KEY NOT NULL,
	`last_synced_at` text
);
--> statement-breakpoint
CREATE TABLE `food_catalog` (
	`id` text PRIMARY KEY NOT NULL,
	`name_es` text NOT NULL,
	`name_en` text NOT NULL,
	`food_group` text NOT NULL,
	`default_unit` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "ck_food_catalog_group" CHECK(food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE', 'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')),
	CONSTRAINT "ck_food_catalog_unit" CHECK(default_unit IN ('UNIT', 'G', 'KG', 'ML', 'L'))
);
--> statement-breakpoint
CREATE TABLE `shelf_life_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`food_id` text,
	`food_group` text,
	`location` text,
	`state` text NOT NULL,
	`days` integer NOT NULL,
	`notes_es` text,
	`notes_en` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`food_id`) REFERENCES `food_catalog`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_shelf_life_rules_scope" CHECK((food_id IS NOT NULL) <> (food_group IS NOT NULL)),
	CONSTRAINT "ck_shelf_life_rules_group" CHECK(food_group IS NULL OR food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE', 'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')),
	CONSTRAINT "ck_shelf_life_rules_location" CHECK(location IS NULL OR location IN ('PANTRY', 'FRIDGE', 'FREEZER')),
	CONSTRAINT "ck_shelf_life_rules_state" CHECK(state IN ('SEALED', 'OPENED', 'THAWED')),
	CONSTRAINT "ck_shelf_life_rules_location_state" CHECK((state = 'THAWED' AND location IS NULL) OR (state IN ('SEALED', 'OPENED') AND location IS NOT NULL)),
	CONSTRAINT "ck_shelf_life_rules_days" CHECK(days > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_shelf_life_rules_updated` ON `shelf_life_rules` (`updated_at`);