-- Every message sent through the contact form. `visitor` is a scrambled network address, used
-- only to count messages, and is wiped after a day. `emailed` is null until the email has gone.
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  visitor TEXT,
  emailed INTEGER
);
CREATE INDEX messages_at ON messages (at);
CREATE INDEX messages_visitor ON messages (visitor, at) WHERE visitor IS NOT NULL;
CREATE INDEX messages_waiting ON messages (at) WHERE emailed IS NULL;
