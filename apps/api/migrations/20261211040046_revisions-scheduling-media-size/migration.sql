CREATE TABLE `revision` (
	`id` text PRIMARY KEY,
	`record_type` text NOT NULL,
	`record_group` text NOT NULL,
	`record_id` text NOT NULL,
	`action` text NOT NULL,
	`source` text NOT NULL,
	`title` text NOT NULL,
	`data` text NOT NULL,
	`saved_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `media` ADD `width` integer;--> statement-breakpoint
ALTER TABLE `media` ADD `height` integer;--> statement-breakpoint
ALTER TABLE `post` ADD `publish_at` integer;--> statement-breakpoint
CREATE INDEX `post_status_publish_at_idx` ON `post` (`status`,`publish_at`);--> statement-breakpoint
CREATE INDEX `revision_record_idx` ON `revision` (`record_type`,`record_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `revision_action_created_at_idx` ON `revision` (`action`,`created_at`);