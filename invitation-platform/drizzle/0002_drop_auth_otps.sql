DROP TABLE `auth_otps`;
--> statement-breakpoint
UPDATE `users` SET `auth_provider` = 'email_password' WHERE `auth_provider` = 'email_otp';