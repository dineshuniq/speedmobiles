-- One-time link for the client to create their own admin account (/welcome/<token>).
-- Only the token's SHA-256 is here, so the link can't be worked out from the code. Works for 7 days, once.
INSERT INTO "verifications" ("id", "identifier", "value", "expires_at")
VALUES ('0a4b0f8e-ecdb-4268-b458-ad0ffdd35601', 'admin-invite:cdc6b630f4804aa93a9b4f1465d8e0f2b37ccaa9e70f8b43fd95072b04ab21ff', 'admin', now() + interval '7 days');
