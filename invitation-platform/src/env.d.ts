/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    user: {
      id: string;
      email: string;
      name: string;
      role: "client" | "admin";
      authProvider: "email_password" | "google";
    } | null;
  }
}
