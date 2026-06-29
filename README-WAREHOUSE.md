# Kaashify Warehouse Module Demo

The Warehouse demo is a self-contained client presentation at `/warehouse`. It reuses the ERP shell, theme, cards, buttons, badges, icons, authentication layout, and responsive conventions. It does not change the production Supabase schema or data used by other ERP modules.

## Setup

```bash
pnpm install
pnpm dev
```

Sign in and open `http://localhost:3000/warehouse`. The demo stores its typed state in browser localStorage under `kaashify-warehouse-demo-v2`, so no additional environment variables or Supabase migration are required. Use **Reset Demo Data** in the page header to restore the original dataset.

## Suggested client demo flow

1. Review dashboard alerts, category stock, expiry timeline and movements.
2. Click a low-stock or expiry alert to open a filtered Inventory view.
3. Receive a new batch into quarantine.
4. Approve or reject it in Quarantine / QA.
5. Pick an LDL order and show automatic FEFO allocation. Critical batches require the in-app manager confirmation; expired and blocked stock cannot be dispatched.
6. Transfer part of a lot to another bin and verify that the original lot and expiry remain traceable.
7. Export the six CSV reports locally.
8. Reset the dataset.

## Demo data model

- `Warehouse` and `Location`: warehouse, temperature zone, zone, rack, shelf and bin hierarchy.
- `WarehouseItem`: SKU, supplier, category, unit, storage requirement, reorder level, unit cost and optional tests-per-kit/analyzer metadata.
- `WarehouseBatch`: lot, manufacture/expiry dates, quantities, location, QA state, storage temperature, document labels and optional LDL opened/post-opening expiry/remaining-test fields.
- `StockMovement`: append-first audit activity for receiving, transfers, QA decisions, reservations, dispatches, adjustments and resets.
- `DemoSalesOrder`: small local customer/order dataset used only by the dispatch demonstration.

## Expiry and FEFO rules

- Normal: more than 180 days.
- Watch: 91–180 days.
- Near expiry: 31–90 days.
- Critical: 1–30 days and requires manager confirmation.
- Expired: zero days or fewer and is excluded from picking.

For opened LDL/reagent stock, the earlier of the manufacturer expiry and post-opening expiry is the effective date. FEFO considers only approved batches with positive available quantity, sorts by that effective expiry, and can allocate one request across multiple lots. Quarantine, rejected, blocked and expired lots are excluded.

Low stock is calculated from dispatchable availability by item and compared with the item reorder level. Partial transfers split the location balance while preserving the supplier lot, internal batch, expiry and QA metadata.

## Limitations

This is a browser-local demonstration, not the production warehouse ledger. Data is isolated per browser profile and is not shared between users or devices. Supabase persistence, role-specific warehouse permissions, barcode scanners, purchase orders, live Sales reservations, delivery-note PDFs, temperature sensors, recalls and accounting postings remain production integrations.
