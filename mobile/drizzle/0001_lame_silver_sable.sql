ALTER TABLE `inventory_items` ADD `ever_synced` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `ever_synced` integer DEFAULT false NOT NULL;