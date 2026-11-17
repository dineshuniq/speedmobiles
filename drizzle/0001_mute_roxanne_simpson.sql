DROP INDEX "tickets_branch_seq_uq";--> statement-breakpoint
CREATE INDEX "tickets_branch_seq_idx" ON "tickets" USING btree ("branch_id","job_sheet_seq");