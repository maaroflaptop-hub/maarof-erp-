# Kaashify Supabase schema

Migrations run in timestamp order:

1. `202606200001_core_erp.sql` creates the Phase 1 authentication, tenant, RBAC, storage, and audit foundation.
2. `202606210001_phase2_erp_schema.sql` promotes tenants to companies, adds branches and the complete Phase 2 ERP schema, and hardens RLS and auditing.
3. `202606210002_phase3_hr.sql` normalizes HR, adds sensitive employee data, documents, leave, attendance, import logs, hierarchy-aware RLS, and guarded approval functions.
4. `202606210003_phase4_sales.sql` evolves commercial master data and adds leads, protected estimation data, atomic quotation conversion, order confirmation, and shared Finance/Shipping queues.
5. `202606270001_sales_performance_rbac.sql` adds the Sales performance pilot: hierarchy-scoped targets, reporting RPCs, and performance RBAC.
6. `202606270002_sales_calendar_leave_reminders.sql` adds Sales calendar events, leave balance reporting, reminder settings, and reminder outbox.

## Security invariants

- Every application table has Row Level Security enabled.
- Company context is derived from `auth.uid()` through `current_company_id()`; client input never selects its own company.
- Cross-table company consistency is enforced by composite foreign keys, not only application code.
- Business writes require module permissions. A module-level `*.manage` permission satisfies its narrower actions.
- Audit events are written by database triggers and cannot be updated or deleted, including through service-role requests.
- Storage objects use `{company_id}/{uploader_id}/...` paths and require matching `uploaded_files` metadata for reads.
- Employee documents use a separate private bucket and `{company_id}/{employee_id}/...` paths. Signed URLs expire after 60 seconds.
- The service-role key is server-only. Browser code uses only `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## Apply

Use the Supabase CLI in linked environments:

```bash
supabase db push
```

For a hosted project without CLI access, run unapplied migrations in timestamp order from the Supabase SQL Editor. Apply migrations once; do not rerun an already-recorded migration.

After applying, regenerate TypeScript types from the live schema and replace `lib/database.types.ts`.
