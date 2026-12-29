-- The 500 free monthly credits go to each device once. One row per device: who has them.
-- "userId" is not a foreign key on purpose: deleting an account does not hand them out again.
CREATE TABLE IF NOT EXISTS "free_credit_device" (
    "visitorId" TEXT PRIMARY KEY NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TEXT NOT NULL DEFAULT (datetime('now'))
);

-- An account gets its credit row on first use. Those that signed up before this
-- check and have none yet keep the 500 they would have had.
INSERT OR IGNORE INTO credit ("userId", balance, plan, "monthlyAllowance", "resetAt")
SELECT id, 500, 'free', 500, datetime('now', '+1 month') FROM "user";
