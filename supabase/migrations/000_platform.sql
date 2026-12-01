-- Applied automatically by the platform's backend provisioning (see marketplace-backend's
-- 002-roles-and-schemas / 003-install-state migrations). This file documents the schema already
-- present in this project's database — safe to re-run (CREATE SCHEMA/TABLE IF NOT EXISTS only).

CREATE SCHEMA IF NOT EXISTS ghl_private;

CREATE TABLE IF NOT EXISTS ghl_private.install_state (
  resource_id text PRIMARY KEY,
  session_version int NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ghl_private.webhook_events (
  webhook_id text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);
