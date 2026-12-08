-- Per-user dashboard section visibility overrides. Empty object keeps the role defaults.
ALTER TABLE users ADD COLUMN view_permissions TEXT NOT NULL DEFAULT '{}';
