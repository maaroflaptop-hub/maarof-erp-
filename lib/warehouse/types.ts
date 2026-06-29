export type WarehouseTab = "dashboard" | "inventory" | "receiving" | "dispatch" | "transfers" | "qa" | "reports";
export type QAStatus = "pending" | "approved" | "rejected" | "blocked";
export type ExpiryStatus = "normal" | "watch" | "near_expiry" | "critical" | "expired";
export type MovementType = "received" | "transfer" | "qa_approved" | "qa_rejected" | "reserved" | "dispatch" | "adjusted" | "reset";

export type Warehouse = { id: string; code: string; name: string; temperatureZone: string };
export type Location = { id: string; warehouseId: string; zone: string; rack: string; shelf: string; bin: string };

export type WarehouseItem = {
  id: string;
  sku: string;
  name: string;
  category: string;
  supplier: string;
  unit: string;
  storageCondition: string;
  reorderLevel: number;
  unitCost: number;
  testsPerKit?: number;
  compatibleAnalyzer?: string;
};

export type WarehouseBatch = {
  id: string;
  itemId: string;
  lotNumber: string;
  internalBatch: string;
  manufactureDate: string;
  expiryDate: string;
  receivedQty: number;
  availableQty: number;
  reservedQty: number;
  damagedQty: number;
  warehouseId: string;
  locationId: string;
  qaStatus: QAStatus;
  storageTemperature: string;
  documents: string[];
  openedDate?: string;
  postOpeningExpiryDate?: string;
  remainingTests?: number;
};

export type StockMovement = {
  id: string;
  type: MovementType;
  at: string;
  itemId?: string;
  batchId?: string;
  quantity?: number;
  fromLocationId?: string;
  toLocationId?: string;
  reference?: string;
  actor: string;
  note: string;
};

export type DemoSalesOrder = { id: string; number: string; customer: string; itemIds: string[] };

export type WarehouseState = {
  version: 1;
  warehouses: Warehouse[];
  locations: Location[];
  items: WarehouseItem[];
  batches: WarehouseBatch[];
  movements: StockMovement[];
  salesOrders: DemoSalesOrder[];
};

