export type PaymentMode = 'cash' | 'upi' | 'bank' | 'credit';

export type TransactionType = 'sale' | 'settlement' | 'reversal';

export type TransactionStatus = 'paid' | 'partial' | 'udhaar' | 'settled' | 'reversed';

export type VoiceLocale = 'en-IN' | 'hi-IN';

export interface ShopProfile {
  name: string;
  ownerName: string;
  city: string;
  phone: string;
  gstin: string;
  receiptNote: string;
  voiceLang: VoiceLocale;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  totalPurchased: number;
  totalPaid: number;
  outstandingUdhaar: number;
  transactionCount: number;
  lastTransactionAt: string;
  createdAt: string;
}

export interface Transaction {
  id: string;
  receiptNumber: string;
  type: TransactionType;
  customerId: string;
  customerName: string;
  description: string;
  totalAmount: number;
  paidAmount: number;
  udhaarAmount: number;
  paymentMode: PaymentMode;
  status: TransactionStatus;
  rawCommand: string;
  idempotencyKey?: string;
  reversedAt?: string;
  reversalTransactionId?: string;
  reversesTransactionId?: string;
  reversalReason?: string;
  createdAt: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  unitPrice: number;
  stockQty: number;
  lowStockThreshold: number;
  updatedAt: string;
}

export type StockMovementType = 'opening' | 'restock' | 'adjustment' | 'damage' | 'edit';

export interface StockMovement {
  id: string;
  itemId: string;
  itemName: string;
  sku: string;
  type: StockMovementType;
  quantityDelta: number;
  previousQty: number;
  newQty: number;
  unit: string;
  reason: string;
  unitPriceAtTime: number;
  createdAt: string;
}

export type ActivityCategory =
  | 'sale'
  | 'settlement'
  | 'inventory'
  | 'expense'
  | 'settings'
  | 'ai';

export interface ActivityEvent {
  id: string;
  category: ActivityCategory;
  title: string;
  detail: string;
  amount: number | null;
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  category: string;
  description: string;
  amount: number;
  paymentMode: PaymentMode;
  incurredAt: string;
  createdAt: string;
}

export type RetailIntent =
  | 'SALE'
  | 'CREDIT_PAYMENT'
  | 'STOCK_IN'
  | 'STOCK_ADJUSTMENT'
  | 'EXPENSE'
  | 'BUSINESS_QUERY'
  | 'UNSUPPORTED';

export type CommandIntentType =
  | 'sale'
  | 'settlement'
  | 'stock_in'
  | 'stock_adjustment'
  | 'expense'
  | 'query'
  | 'unsupported';

export type SpecificIntent =
  | 'record_sale'
  | 'receive_payment'
  | 'stock_in'
  | 'stock_adjustment'
  | 'record_expense'
  | 'check_customer_balance'
  | 'daily_sales_summary'
  | 'inventory_query'
  | 'cash_flow_query'
  | 'unsupported';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type EntityMatchStatus =
  | 'matched'
  | 'ambiguous'
  | 'new_entity'
  | 'not_found'
  | 'not_required';

export interface AmbiguousCustomerCandidate {
  id: string;
  name: string;
  outstandingUdhaar: number;
  phone: string;
}

export interface ProductMatchCandidate {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  unitPrice: number;
  stockQty: number;
  lowStockThreshold: number;
}

export interface StructuredCustomerEntity {
  name: string | null;
  matchedCustomerId: string | null;
  matchStatus: EntityMatchStatus;
  existingUdhaar: number;
  phone: string;
  candidates?: AmbiguousCustomerCandidate[];
}

export interface StructuredProductEntity {
  name: string;
  matchedProductId: string | null;
  matchStatus: EntityMatchStatus;
  quantity: number | null;
  unit: string | null;
  catalogUnit: string | null;
  unitPrice: number | null;
  currentStock: number | null;
  candidates?: ProductMatchCandidate[];
}

export interface StructuredFinancials {
  saleAmount: number | null;
  amountReceived: number | null;
  outstandingCredit: number | null;
  statedUdhaar: number | null;
  currency: 'INR';
}

export interface StructuredInventoryAction {
  adjustmentType: 'addition' | 'reduction';
  productName: string | null;
  matchedProductId: string | null;
  quantity: number | null;
  unit: string | null;
  currentStock: number | null;
  resultingStock: number | null;
  movementType: StockMovementType;
  reason: string;
}

export interface StructuredExpenseData {
  amount: number | null;
  category: string | null;
  date: string | null;
  description: string;
  paymentMode: PaymentMode;
}

export interface StructuredValidationError {
  code: string;
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface NormalizedExpressionMatch {
  source: string;
  canonical: string;
}

export interface StructuredCommandResult {
  intent: RetailIntent;
  language: string;
  originalTranscript: string;
  normalizedTranscript: string;
  normalizedExpressions: NormalizedExpressionMatch[];
  customer: StructuredCustomerEntity;
  products: StructuredProductEntity[];
  financials: StructuredFinancials;
  paymentMethod: PaymentMode | null;
  paymentMethodExplicit: boolean;
  inventoryAction?: StructuredInventoryAction;
  expense?: StructuredExpenseData;
  clarificationRequired: boolean;
  clarificationQuestion: string | null;
  validationErrors: StructuredValidationError[];
  confidence: number | null;
  requiresConfirmation: boolean;
}

export type ProcessingStageId =
  | 'reading'
  | 'intent'
  | 'matching'
  | 'validating'
  | 'preview';

export interface ProcessingStageState {
  id: ProcessingStageId;
  label: string;
  status: 'pending' | 'active' | 'done' | 'error';
  detail?: string;
}

export interface ConversationTurn {
  id: string;
  role: 'user' | 'voicedesk';
  text: string;
  timestamp: string;
}

export interface QueryAnswer {
  title: string;
  summary: string;
  dataSource?: string;
  highlights: Array<{ label: string; value: string }>;
  suggestedActionTab?: 'overview' | 'khata' | 'inventory' | 'transactions' | 'insights';
}

export interface ParsedCommandPreview {
  intentType: CommandIntentType;
  specificIntent?: SpecificIntent;
  customerName: string;
  matchedCustomerId: string | null;
  existingUdhaar: number;
  customerPhone: string;
  description: string;
  totalAmount: number;
  paidAmount: number;
  udhaarAmount: number;
  paymentMode: PaymentMode;
  languageDetected: string;
  confidenceLevel?: ConfidenceLevel;
  confidenceNote: string;
  assistantReply?: string;
  uncertaintyFlags: string[];
  missingFields: string[];
  clarificationPrompt: string;
  needsClarification: boolean;
  contradictionDetected?: boolean;
  ambiguousCustomers?: AmbiguousCustomerCandidate[];
  unsupportedReason?: string;
  isFollowUpUpdate?: boolean;
  queryAnswer?: QueryAnswer;
  rawCommand: string;
  structured?: StructuredCommandResult;
}

export interface DashboardMetrics {
  todaySales: number;
  todayCollected: number;
  todayUdhaar: number;
  todaySettlements: number;
  totalOutstandingUdhaar: number;
  todayTransactionCount: number;
  customersWithUdhaarCount: number;
  lowStockCount: number;
  inventoryValue: number;
}

export interface BusinessInsightsBrief {
  generatedAt: string;
  periodLabel?: string;
  headline: string;
  observations: string[];
  actionItems: string[];
  estimatesAndLimitations?: string[];
}

export type BusinessRole = 'owner' | 'manager' | 'staff';

export interface BusinessSummary {
  id: string;
  name: string;
  city: string;
  role: BusinessRole;
  isDemoDataset: boolean;
}

export interface VoiceDeskStateResponse {
  businessId?: string;
  userRole?: BusinessRole;
  businesses?: BusinessSummary[];
  shop: ShopProfile;
  metrics: DashboardMetrics;
  customers: Customer[];
  transactions: Transaction[];
  inventory: InventoryItem[];
  stockMovements?: StockMovement[];
  expenses?: ExpenseRecord[];
  activities: ActivityEvent[];
  isDemoDataset: boolean;
  liveTransactionCount: number;
}

export interface CreateTransactionInput {
  type?: 'sale' | 'settlement';
  customerId?: string | null;
  customerName: string;
  customerPhone?: string;
  description: string;
  totalAmount: number;
  paidAmount: number;
  paymentMode: PaymentMode;
  rawCommand?: string;
  idempotencyKey?: string;
}

export interface CreateTransactionResult {
  transaction: Transaction;
  customer: Customer;
  previousUdhaar: number;
  metrics: DashboardMetrics;
  customers: Customer[];
  transactions: Transaction[];
  activities: ActivityEvent[];
  isDemoDataset: boolean;
  liveTransactionCount: number;
  duplicatePrevented?: boolean;
}

export interface AdjustInventoryInput {
  productId: string;
  quantityDelta: number;
  movementType: StockMovementType;
  reason?: string;
  rawCommand?: string;
  idempotencyKey?: string;
}

export interface AdjustInventoryResult {
  item: InventoryItem;
  movement: StockMovement;
  state: VoiceDeskStateResponse;
  duplicatePrevented?: boolean;
}

export interface CreateExpenseInput {
  amount: number;
  category: string;
  description: string;
  paymentMode: PaymentMode;
  incurredAt?: string;
  rawCommand?: string;
  idempotencyKey?: string;
}

export interface CreateExpenseResult {
  expense: ExpenseRecord;
  state: VoiceDeskStateResponse;
  duplicatePrevented?: boolean;
}

export interface ReverseTransactionResult {
  originalTransaction: Transaction;
  reversalTransaction: Transaction;
  customer: Customer;
  metrics: DashboardMetrics;
  customers: Customer[];
  transactions: Transaction[];
  activities: ActivityEvent[];
  isDemoDataset: boolean;
  liveTransactionCount: number;
}
