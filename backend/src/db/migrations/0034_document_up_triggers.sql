-- What a school's server issues goes up to the cloud (ADR-011, family 1;
-- ADR-012 point 1): the documents with their number, the numbering itself, the
-- bulletin signatures and what is shared with parents. Recorded in the outbox by
-- the same trigger as every campus table, in the transaction of the change.
-- Files (the frozen PDF) are sent before the row that names them, by the sender.

CREATE TRIGGER issued_documents_sync AFTER INSERT OR UPDATE OR DELETE ON issued_documents
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER document_number_sequences_sync
  AFTER INSERT OR UPDATE OR DELETE ON document_number_sequences
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER document_signatures_sync AFTER INSERT OR UPDATE OR DELETE ON document_signatures
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER document_parent_shares_sync
  AFTER INSERT OR UPDATE OR DELETE ON document_parent_shares
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
