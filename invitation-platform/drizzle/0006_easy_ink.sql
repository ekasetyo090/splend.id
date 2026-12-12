CREATE TABLE `credit_bundles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`credits` integer NOT NULL,
	`price_idr` integer NOT NULL,
	`original_price_idr` integer,
	`promo_label` text,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `credit_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`order_code` text NOT NULL,
	`user_id` text NOT NULL,
	`bundle_id` text NOT NULL,
	`credits_amount` integer NOT NULL,
	`amount_idr` integer NOT NULL,
	`payment_gateway` text NOT NULL,
	`payment_method` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`gateway_ref` text,
	`checkout_url` text,
	`paid_at` text,
	`raw_webhook_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`bundle_id`) REFERENCES `credit_bundles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `credit_orders_order_code_unique` ON `credit_orders` (`order_code`);--> statement-breakpoint
CREATE INDEX `idx_credit_orders_user_id` ON `credit_orders` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_credit_orders_bundle_id` ON `credit_orders` (`bundle_id`);--> statement-breakpoint
CREATE TABLE `credit_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`delta` integer NOT NULL,
	`balance_after` integer NOT NULL,
	`reference_id` text,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_credit_transactions_user_created` ON `credit_transactions` (`user_id`,"created_at" desc);--> statement-breakpoint
ALTER TABLE `orders` ADD `credits_used` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `plans` ADD `credit_cost` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `credit_balance` integer DEFAULT 0 NOT NULL;