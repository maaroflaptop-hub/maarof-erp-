"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, ClipboardCheck, PackageOpen, Send, ShieldAlert, Snowflake, Truck, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { allocateFefo, daysToExpiry, effectiveExpiry, expiryStatus, locationLabel } from "@/lib/warehouse/logic";
import type { WarehouseState } from "@/lib/warehouse/types";
import { useWarehouse } from "./warehouse-provider";
import { EmptyState, ExpiryBadge, QaBadge, control, label } from "./warehouse-shared";

export function ReceivingTab({ onComplete }: { onComplete: () => void }) {
  const { state, update } = useWarehouse();
  const [itemId, setItemId] = useState(state.items[0].id);
  const item = state.items.find((entry) => entry.id === itemId)!;
  const today = new Date().toISOString().slice(0, 10);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const quantity = Number(form.get("quantity"));
    const requestedLocationId = String(form.get("location_id"));
    const lotNumber = String(form.get("lot_number")).trim().toUpperCase();
    const expiryDate = String(form.get("expiry_date"));
    const manufactureDate = String(form.get("manufacture_date"));
    if (!Number.isInteger(quantity) || quantity <= 0) return toast.error("Received quantity must be a positive whole number");
    if (!lotNumber || manufactureDate > expiryDate) return toast.error("Check the lot and date information");
    const id = crypto.randomUUID();
    const qaStatus = String(form.get("qa_status")) as "pending" | "approved";
    const location = state.locations.find((entry) => entry.id === (qaStatus === "pending" ? "loc-qa-q1" : requestedLocationId))!;
    const locationId = location.id;
    const remaining = item.testsPerKit ? Number(form.get("remaining_tests") || quantity * item.testsPerKit) : undefined;
    update((current) => ({ ...current, batches: [{ id, itemId, lotNumber, internalBatch: `KFY-${lotNumber}`, manufactureDate, expiryDate, receivedQty: quantity, availableQty: quantity, reservedQty: 0, damagedQty: 0, warehouseId: location.warehouseId, locationId, qaStatus, storageTemperature: String(form.get("temperature")), documents: ["Document upload placeholder"], openedDate: String(form.get("opened_date") || "") || undefined, postOpeningExpiryDate: String(form.get("post_opening_expiry") || "") || undefined, remainingTests: remaining }, ...current.batches], movements: [{ id: crypto.randomUUID(), type: "received", at: new Date().toISOString(), itemId, batchId: id, quantity, toLocationId: locationId, reference: `GRN-${Date.now().toString().slice(-6)}`, actor: "Warehouse Receiver", note: `Received lot ${lotNumber}${qaStatus === "pending" ? " into QA quarantine" : " as approved stock"}` }, ...current.movements] }));
    toast.success(`Batch ${lotNumber} received`); onComplete();
  }

  return <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
    <Card className="p-5"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"><PackageOpen /></span><div><h2 className="font-display font-semibold">Receive a batch</h2><p className="mt-1 text-xs text-muted-foreground">Create a traceable batch record and place stock in an approved or quarantine location.</p></div></div><form onSubmit={submit} className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Field label="Item"><select name="item_id" className={control} value={itemId} onChange={(event) => setItemId(event.target.value)}>{state.items.map((entry) => <option key={entry.id} value={entry.id}>{entry.sku} · {entry.name}</option>)}</select></Field>
      <Input name="lot_number" title="Supplier lot number" required placeholder="e.g. LDL25091" />
      <Input name="quantity" title={`Received quantity (${item.unit})`} type="number" min="1" step="1" required />
      <Input name="manufacture_date" title="Manufacture date" type="date" max={today} required />
      <Input name="expiry_date" title="Expiry date" type="date" min={today} required />
      <Field label="Location"><select name="location_id" className={control} required>{state.locations.map((entry) => <option key={entry.id} value={entry.id}>{locationLabel(state, entry.id)}</option>)}</select></Field>
      <Field label="QA status"><select name="qa_status" className={control} defaultValue="pending"><option value="pending">Pending / quarantine</option><option value="approved">Approved</option></select></Field>
      <Input name="temperature" title="Storage temperature" defaultValue={item.storageCondition} required />
      <Field label="Documents"><div className="flex h-10 items-center rounded-lg border border-dashed px-3 text-xs text-muted-foreground">Certificate / delivery note placeholder</div></Field>
      {item.testsPerKit && <><Input name="remaining_tests" title="Remaining usable tests" type="number" min="0" placeholder={`Auto: quantity × ${item.testsPerKit}`} /><Input name="opened_date" title="Opened date" type="date" /><Input name="post_opening_expiry" title="Post-opening expiry" type="date" /></>}
      <div className="md:col-span-2 xl:col-span-3"><Button><PackageOpen />Receive stock</Button></div>
    </form></Card>
    <Card className="h-fit overflow-hidden"><div className="border-b bg-secondary/40 p-5"><h3 className="font-display font-semibold">Item master preview</h3></div><dl className="divide-y text-xs"><Info term="SKU" value={item.sku} /><Info term="Category" value={item.category} /><Info term="Supplier" value={item.supplier} /><Info term="Storage" value={item.storageCondition} /><Info term="Reorder level" value={`${item.reorderLevel} ${item.unit}`} />{item.testsPerKit && <Info term="Tests per kit" value={String(item.testsPerKit)} />}{item.compatibleAnalyzer && <Info term="Analyzer" value={item.compatibleAnalyzer} />}</dl></Card>
  </div>;
}

export function DispatchTab({ initialItemId }: { initialItemId?: string }) {
  const { state, update } = useWarehouse();
  const initialOrder = state.salesOrders.find((order) => initialItemId && order.itemIds.includes(initialItemId)) ?? state.salesOrders[0];
  const [orderId, setOrderId] = useState(initialOrder.id);
  const [itemId, setItemId] = useState(initialItemId ?? initialOrder.itemIds[0]);
  const [quantity, setQuantity] = useState(1);
  const [approval, setApproval] = useState<Array<{ batchId: string; quantity: number; requiresApproval: boolean }> | null>(null);
  const order = state.salesOrders.find((entry) => entry.id === orderId)!;
  useEffect(() => { if (initialItemId) { const linked = state.salesOrders.find((entry) => entry.itemIds.includes(initialItemId)); if (linked) setOrderId(linked.id); setItemId(initialItemId); } }, [initialItemId, state.salesOrders]);
  useEffect(() => { if (!order.itemIds.includes(itemId)) setItemId(order.itemIds[0]); }, [order, itemId]);
  const suggestion = useMemo(() => { try { return allocateFefo(state, itemId, quantity); } catch { return []; } }, [state, itemId, quantity]);
  const error = useMemo(() => { try { allocateFefo(state, itemId, quantity); return ""; } catch (reason) { return reason instanceof Error ? reason.message : "Unable to allocate"; } }, [state, itemId, quantity]);

  function requestDispatch() {
    if (error) return toast.error(error);
    if (suggestion.some((entry) => entry.requiresApproval)) setApproval(suggestion);
    else dispatch(suggestion, false);
  }
  function dispatch(allocations: typeof suggestion, managerApproved: boolean) {
    const now = new Date().toISOString();
    const item = state.items.find((entry) => entry.id === itemId)!;
    update((current) => ({ ...current,
      batches: current.batches.map((batch) => { const allocated = allocations.find((entry) => entry.batchId === batch.id)?.quantity ?? 0; return allocated ? { ...batch, availableQty: batch.availableQty - allocated, remainingTests: batch.remainingTests == null || !item.testsPerKit ? batch.remainingTests : Math.max(0, batch.remainingTests - allocated * item.testsPerKit) } : batch; }),
      movements: [...allocations.flatMap((entry) => { const batch = current.batches.find((candidate) => candidate.id === entry.batchId)!; const base = { at: now, itemId, batchId: entry.batchId, quantity: entry.quantity, fromLocationId: batch.locationId, reference: order.number, actor: managerApproved ? "Warehouse Manager" : "Warehouse Dispatcher" }; return [{ ...base, id: crypto.randomUUID(), type: "reserved" as const, note: `FEFO reservation for ${order.customer}` }, { ...base, id: crypto.randomUUID(), type: "dispatch" as const, note: `Dispatched lot ${batch.lotNumber} to ${order.customer}${managerApproved ? " with manager approval" : ""}` }]; }), ...current.movements],
    }));
    setApproval(null); toast.success(`${quantity} ${item.unit}${quantity === 1 ? "" : "s"} dispatched using FEFO`);
  }

  return <div className="grid gap-5 xl:grid-cols-[420px_1fr]">
    <Card className="h-fit p-5"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"><Send /></span><div><h2 className="font-display font-semibold">Dispatch request</h2><p className="mt-1 text-xs text-muted-foreground">FEFO selection is automatic.</p></div></div><div className="mt-5 space-y-4"><Field label="Sales order / customer"><select className={control} value={orderId} onChange={(event) => setOrderId(event.target.value)}>{state.salesOrders.map((entry) => <option key={entry.id} value={entry.id}>{entry.number} · {entry.customer}</option>)}</select></Field><Field label="Order item"><select className={control} value={itemId} onChange={(event) => setItemId(event.target.value)}>{order.itemIds.map((id) => { const item = state.items.find((entry) => entry.id === id)!; return <option key={id} value={id}>{item.sku} · {item.name}</option>; })}</select></Field><Input name="quantity" title="Dispatch quantity" type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(Math.max(1, Number(event.target.value)))} /><Button className="w-full" onClick={requestDispatch} disabled={Boolean(error)}><Send />Reserve & dispatch</Button>{error && <p className="rounded-lg bg-red-50 p-3 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}</div></Card>
    <Card className="overflow-hidden"><div className="border-b px-5 py-4"><h2 className="font-display font-semibold">FEFO pick suggestion</h2><p className="mt-1 text-xs text-muted-foreground">Expired, rejected, blocked, and quarantine batches are excluded automatically.</p></div>{suggestion.length ? <div className="divide-y">{suggestion.map((entry, index) => { const batch = state.batches.find((candidate) => candidate.id === entry.batchId)!; return <div key={batch.id} className="flex items-center gap-4 p-5"><span className="grid size-8 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{index + 1}</span><div className="min-w-0 flex-1"><p className="font-semibold">Lot {batch.lotNumber} · Pick {entry.quantity}</p><p className="mt-1 text-xs text-muted-foreground">{locationLabel(state, batch.locationId)} · expires {effectiveExpiry(batch)} ({daysToExpiry(effectiveExpiry(batch))} days)</p></div><ExpiryBadge batch={batch} />{entry.requiresApproval && <Badge variant="danger">manager approval</Badge>}</div>; })}</div> : <EmptyState title="No FEFO allocation" description={error || "Choose an item and quantity."} />}</Card>
    {approval && <div className="fixed inset-0 z-[70] grid place-items-center bg-black/55 p-4 backdrop-blur-sm"><Card className="w-full max-w-md p-6"><span className="grid size-11 place-items-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50"><ShieldAlert /></span><h3 className="mt-4 font-display text-lg font-bold">Manager approval required</h3><p className="mt-2 text-sm text-muted-foreground">This FEFO allocation contains stock expiring within 30 days. Confirm that the customer accepts the remaining shelf life.</p><div className="mt-4 rounded-xl bg-muted/60 p-4 text-xs">{approval.filter((entry) => entry.requiresApproval).map((entry) => { const batch = state.batches.find((candidate) => candidate.id === entry.batchId)!; return <p key={entry.batchId} className="font-semibold">Lot {batch.lotNumber} · {entry.quantity} units · {daysToExpiry(effectiveExpiry(batch))} days left</p>; })}</div><div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setApproval(null)}><X />Cancel</Button><Button onClick={() => dispatch(approval, true)}><Check />Approve dispatch</Button></div></Card></div>}
  </div>;
}

export function TransfersTab() {
  const { state, update } = useWarehouse();
  const candidates = state.batches.filter((batch) => batch.availableQty > 0);
  const [batchId, setBatchId] = useState(candidates[0]?.id ?? "");
  const batch = state.batches.find((entry) => entry.id === batchId);
  const destinations = state.locations.filter((location) => location.id !== batch?.locationId);
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!batch) return;
    const form = new FormData(event.currentTarget); const quantity = Number(form.get("quantity")); const destinationId = String(form.get("destination"));
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > batch.availableQty) return toast.error("Transfer quantity exceeds available stock");
    const destination = state.locations.find((entry) => entry.id === destinationId)!;
    update((current) => {
      const source = current.batches.find((entry) => entry.id === batch.id)!;
      let batches = current.batches;
      if (quantity === source.availableQty) batches = batches.map((entry) => entry.id === source.id ? { ...entry, locationId: destinationId, warehouseId: destination.warehouseId } : entry);
      else {
        const target = batches.find((entry) => entry.itemId === source.itemId && entry.lotNumber === source.lotNumber && entry.locationId === destinationId && entry.qaStatus === source.qaStatus);
        batches = target ? batches.map((entry) => entry.id === source.id ? { ...entry, availableQty: entry.availableQty - quantity } : entry.id === target.id ? { ...entry, availableQty: entry.availableQty + quantity, receivedQty: entry.receivedQty + quantity } : entry) : [{ ...source, id: crypto.randomUUID(), availableQty: quantity, receivedQty: quantity, reservedQty: 0, damagedQty: 0, locationId: destinationId, warehouseId: destination.warehouseId }, ...batches.map((entry) => entry.id === source.id ? { ...entry, availableQty: entry.availableQty - quantity } : entry)];
      }
      return { ...current, batches, movements: [{ id: crypto.randomUUID(), type: "transfer", at: new Date().toISOString(), itemId: source.itemId, batchId: source.id, quantity, fromLocationId: source.locationId, toLocationId: destinationId, actor: "Warehouse Operator", note: `Batch ${source.lotNumber} transferred with traceability preserved` }, ...current.movements] };
    });
    toast.success("Stock transfer completed");
  }
  return <div className="grid gap-5 xl:grid-cols-[480px_1fr]"><Card className="h-fit p-5"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"><Truck /></span><div><h2 className="font-display font-semibold">Location transfer</h2><p className="mt-1 text-xs text-muted-foreground">Move all or part of a batch without losing lot traceability.</p></div></div><form onSubmit={submit} className="mt-5 space-y-4"><Field label="Source batch"><select className={control} value={batchId} onChange={(event) => setBatchId(event.target.value)}>{candidates.map((entry) => { const item = state.items.find((candidate) => candidate.id === entry.itemId)!; return <option key={entry.id} value={entry.id}>{item.sku} · {entry.lotNumber} · {entry.availableQty} available</option>; })}</select></Field><Field label="Current location"><div className="flex h-10 items-center rounded-lg bg-muted px-3 text-xs">{batch ? locationLabel(state, batch.locationId) : "No batch"}</div></Field><Field label="Destination"><select name="destination" className={control}>{destinations.map((entry) => <option key={entry.id} value={entry.id}>{locationLabel(state, entry.id)}</option>)}</select></Field><Input name="quantity" title="Transfer quantity" type="number" min="1" max={batch?.availableQty} step="1" required /><Button><Truck />Complete transfer</Button></form></Card><MovementLedger state={state} type="transfer" /></div>;
}

export function QaTab() {
  const { state, update } = useWarehouse();
  const pending = state.batches.filter((batch) => batch.qaStatus === "pending");
  function review(batchId: string, decision: "approved" | "rejected") {
    const batch = state.batches.find((entry) => entry.id === batchId)!;
    const item = state.items.find((entry) => entry.id === batch.itemId)!;
    const destination = decision === "rejected" ? state.locations.find((entry) => entry.id === "loc-block-b1")! : state.locations.find((entry) => entry.id === (item.storageCondition.includes("2–8") ? "loc-cold-c1" : "loc-ambient-a1"))!;
    update((current) => ({ ...current, batches: current.batches.map((entry) => entry.id === batchId ? { ...entry, qaStatus: decision, locationId: destination.id, warehouseId: destination.warehouseId } : entry), movements: [{ id: crypto.randomUUID(), type: decision === "approved" ? "qa_approved" : "qa_rejected", at: new Date().toISOString(), itemId: batch.itemId, batchId, quantity: batch.availableQty, fromLocationId: batch.locationId, toLocationId: destination.id, actor: "QA Manager", note: decision === "approved" ? `Lot ${batch.lotNumber} approved after document and temperature review` : `Lot ${batch.lotNumber} rejected and blocked from dispatch` }, ...current.movements] }));
    toast.success(`Batch ${decision}`);
  }
  return <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-3"><Summary icon={ClipboardCheck} label="Pending review" value={pending.length} /><Summary icon={Check} label="Approved batches" value={state.batches.filter((batch) => batch.qaStatus === "approved").length} /><Summary icon={ShieldAlert} label="Rejected / blocked" value={state.batches.filter((batch) => ["rejected", "blocked"].includes(batch.qaStatus)).length} /></div><Card className="overflow-hidden"><div className="border-b px-5 py-4"><h2 className="font-display font-semibold">Quarantine review queue</h2><p className="mt-1 text-xs text-muted-foreground">Pending stock cannot be suggested or dispatched by FEFO.</p></div>{pending.length ? <div className="divide-y">{pending.map((batch) => { const item = state.items.find((entry) => entry.id === batch.itemId)!; return <div key={batch.id} className="grid gap-4 p-5 lg:grid-cols-[1.2fr_.8fr_auto] lg:items-center"><div><p className="font-semibold">{item.sku} · {item.name}</p><p className="mt-1 text-xs text-muted-foreground">Lot {batch.lotNumber} · {batch.availableQty} {item.unit} · {locationLabel(state, batch.locationId)}</p></div><div className="flex items-center gap-2"><QaBadge status={batch.qaStatus} /><ExpiryBadge batch={batch} /><Badge variant="neutral"><Snowflake className="mr-1 size-3" />{batch.storageTemperature}</Badge></div><div className="flex gap-2"><Button size="sm" onClick={() => review(batch.id, "approved")}><Check />Approve</Button><Button size="sm" variant="destructive" onClick={() => review(batch.id, "rejected")}><X />Reject & block</Button></div></div>; })}</div> : <EmptyState title="QA queue clear" description="All quarantined batches have been reviewed." />}</Card><MovementLedger state={state} type="qa" /></div>;
}

function MovementLedger({ state, type }: { state: WarehouseState; type: "transfer" | "qa" }) { const rows = state.movements.filter((movement) => type === "transfer" ? movement.type === "transfer" : movement.type.startsWith("qa_")); return <Card className="overflow-hidden"><div className="border-b px-5 py-4"><h2 className="font-display font-semibold">{type === "transfer" ? "Recent transfers" : "QA activity"}</h2></div><div className="divide-y">{rows.slice(0, 8).map((movement) => <div key={movement.id} className="flex items-center gap-3 px-5 py-3"><ArrowRight className="size-4 text-primary" /><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{movement.note}</p><p className="mt-1 text-[11px] text-muted-foreground">{new Date(movement.at).toLocaleString()} · {movement.actor}</p></div>{movement.quantity != null && <Badge variant="neutral">{movement.quantity}</Badge>}</div>)}</div></Card>; }
function Summary({ icon: Icon, label: text, value }: { icon: typeof Check; label: string; value: number }) { return <Card className="flex items-center gap-4 p-5"><span className="grid size-10 place-items-center rounded-xl bg-secondary text-primary"><Icon /></span><div><p className="text-xs font-semibold text-muted-foreground">{text}</p><p className="mt-1 font-display text-2xl font-bold">{value}</p></div></Card>; }
function Field({ label: title, children }: { label: string; children: React.ReactNode }) { return <label><span className={label}>{title}</span>{children}</label>; }
function Input({ title, ...props }: { title: string } & React.InputHTMLAttributes<HTMLInputElement>) { return <label><span className={label}>{title}</span><input className={control} {...props} /></label>; }
function Info({ term, value }: { term: string; value: string }) { return <div className="flex justify-between gap-4 px-5 py-3"><dt className="text-muted-foreground">{term}</dt><dd className="text-right font-semibold">{value}</dd></div>; }
