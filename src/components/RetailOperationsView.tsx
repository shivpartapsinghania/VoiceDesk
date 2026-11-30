import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Bot, Check, ClipboardCheck, Package, Plus,
  ReceiptText, Search, ShoppingCart, Store, Truck, Wallet, X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatINR, formatDateTime } from '../lib/format.ts';
import type { Customer, ExpenseRecord, InventoryItem, Transaction, VoiceDeskStateResponse } from '../types/voicedesk.ts';

type OpsTab = 'purchases' | 'returns' | 'closing' | 'copilot' | 'forecast';
type Supplier = { id: string; name: string; phone: string; note: string; createdAt: string };
type Purchase = { id: string; supplierId: string; supplierName: string; productId: string; productName: string; quantity: number; unitCost: number; status: 'draft' | 'received'; createdAt: string; receivedAt?: string; paidAmount?: number; paymentEntries?: { id: string; amount: number; mode: 'cash' | 'upi' | 'bank'; note: string; createdAt: string }[] };
type ReturnReview = { id: string; transactionId: string; item: string; quantity: number; reason: string; amount: number; createdAt: string; status: 'review' | 'approved-for-manual-processing' | 'rejected' | 'processed'; resolutionNote?: string; resolvedAt?: string; inventoryItemId?: string; disposition?: 'restock' | 'damaged' | 'no-stock-change'; refundMode?: 'cash' | 'upi' | 'manual'; refundReference?: string; processedAt?: string };
type DayClose = { id: string; date: string; expectedCash: number; countedCash: number; difference: number; notes: string; createdAt: string };

interface Props {
  businessId: string | null;
  inventory: InventoryItem[];
  transactions: Transaction[];
  customers: Customer[];
  expenses: ExpenseRecord[];
  loading: boolean;
  onStateUpdated: (state: VoiceDeskStateResponse, title?: string) => void;
}
const tabs: { id: OpsTab; label: string; icon: typeof Package }[] = [
  { id: 'purchases', label: 'Purchases & Suppliers', icon: Truck },
  { id: 'returns', label: 'Returns Review', icon: ReceiptText },
  { id: 'closing', label: 'Cash Closing', icon: Wallet },
  { id: 'copilot', label: 'Business Copilot', icon: Bot },
  { id: 'forecast', label: 'Stock Radar', icon: AlertTriangle },
];
function safeRead<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
function moneyInput(value: string): number { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : 0; }
function todayLocal(): string { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function dateIsToday(value: string): boolean { return new Date(value).toDateString() === new Date().toDateString(); }

export function RetailOperationsView({ businessId, inventory, transactions, customers, expenses, loading, onStateUpdated }: Props) {
  const keyBase = `voicedesk_ops_${businessId ?? 'workspace'}`;
  const [tab, setTab] = useState<OpsTab>('purchases');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [returns, setReturns] = useState<ReturnReview[]>([]);
  const [closings, setClosings] = useState<DayClose[]>([]);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierNote, setSupplierNote] = useState('');
  const [purchaseSupplier, setPurchaseSupplier] = useState('');
  const [purchaseProduct, setPurchaseProduct] = useState(inventory[0]?.id ?? '');
  const [purchaseQty, setPurchaseQty] = useState('1');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [paymentInputs, setPaymentInputs] = useState<Record<string, string>>({});
  const [paymentModes, setPaymentModes] = useState<Record<string, 'cash' | 'upi' | 'bank'>>({});
  const [paymentNotes, setPaymentNotes] = useState<Record<string, string>>({});
  const [returnTx, setReturnTx] = useState('');
  const [returnItem, setReturnItem] = useState('');
  const [returnInventoryId, setReturnInventoryId] = useState('');
  const [returnDisposition, setReturnDisposition] = useState<'restock'|'damaged'|'no-stock-change'>('restock');
  const [returnRefundMode, setReturnRefundMode] = useState<'cash'|'upi'|'manual'>('manual');
  const [returnReference, setReturnReference] = useState('');
  const [processingReturnId, setProcessingReturnId] = useState<string|null>(null);
  const [returnQty, setReturnQty] = useState('1');
  const [returnReason, setReturnReason] = useState('');
  const [returnAmount, setReturnAmount] = useState('');
  const [cashCount, setCashCount] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [question, setQuestion] = useState('');
  const [copilotAnswer, setCopilotAnswer] = useState('');
  const [formMessage, setFormMessage] = useState('');

  useEffect(() => {
    setSuppliers(safeRead(`${keyBase}_suppliers`, []));
    setPurchases(safeRead(`${keyBase}_purchases`, []));
    setReturns(safeRead(`${keyBase}_returns`, []));
    setClosings(safeRead(`${keyBase}_closings`, []));
  }, [keyBase]);
  useEffect(() => { localStorage.setItem(`${keyBase}_suppliers`, JSON.stringify(suppliers)); }, [keyBase, suppliers]);
  useEffect(() => { localStorage.setItem(`${keyBase}_purchases`, JSON.stringify(purchases)); }, [keyBase, purchases]);
  useEffect(() => { localStorage.setItem(`${keyBase}_returns`, JSON.stringify(returns)); }, [keyBase, returns]);
  useEffect(() => { localStorage.setItem(`${keyBase}_closings`, JSON.stringify(closings)); }, [keyBase, closings]);

  const purchaseTotal = moneyInput(purchaseQty) * moneyInput(purchaseCost);
  const todaySales = transactions.filter((t) => t.type === 'sale' && dateIsToday(t.createdAt));
  const todaySettlements = transactions.filter((t) => t.type === 'settlement' && dateIsToday(t.createdAt));
  const todayExpenses = expenses.filter((e) => dateIsToday(e.incurredAt || e.createdAt));
  const expectedCash = todaySales.filter((t) => t.paymentMode === 'cash').reduce((s,t)=>s+t.paidAmount,0)
    + todaySettlements.filter((t) => t.paymentMode === 'cash').reduce((s,t)=>s+t.paidAmount,0)
    - todayExpenses.filter((e) => e.paymentMode === 'cash').reduce((s,e)=>s+e.amount,0);
  const stockRisks = useMemo(() => inventory.filter((p) => p.stockQty <= p.lowStockThreshold)
    .sort((a,b) => (a.stockQty-a.lowStockThreshold)-(b.stockQty-b.lowStockThreshold)), [inventory]);
  const stockValue = inventory.reduce((sum,p)=>sum+p.stockQty*p.unitPrice,0);
  const recentOrders = [...purchases].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,12);
  const purchasePayable = purchases.filter(p=>p.status==='received').reduce((sum,p)=>sum+Math.max(0,p.quantity*p.unitCost-(p.paidAmount||0)),0);
  const recordSupplierPayment = (order: Purchase) => {
    const total = order.quantity * order.unitCost; const alreadyPaid = order.paidAmount || 0;
    const amount = Number(paymentInputs[order.id] || 0);
    if (!Number.isFinite(amount) || amount <= 0 || amount > total-alreadyPaid+0.001) { setFormMessage('Payment must be greater than ₹0 and cannot exceed the outstanding purchase balance.'); return; }
    const mode = paymentModes[order.id] || 'cash';
    const entry = { id: crypto.randomUUID(), amount, mode, note: (paymentNotes[order.id]||'').trim(), createdAt: new Date().toISOString() };
    setPurchases(prev=>prev.map(p=>p.id===order.id?{...p,paidAmount:alreadyPaid+amount,paymentEntries:[...(p.paymentEntries||[]),entry]}:p));
    setPaymentInputs(prev=>({...prev,[order.id]:''})); setPaymentNotes(prev=>({...prev,[order.id]:''})); setFormMessage('Supplier payment entry saved locally. It is not linked to bank, UPI or cash records.');
  };
  const resolveReturn = (entry: ReturnReview, status: 'approved-for-manual-processing' | 'rejected') => {
    setReturns(prev=>prev.map(r=>r.id===entry.id?{...r,status,resolutionNote:status==='approved-for-manual-processing'?'Approved for staff to process outside VoiceDesk. No automated refund/restock performed.':'Rejected during review.',resolvedAt:new Date().toISOString()}:r));
    setFormMessage(status==='approved-for-manual-processing'?'Review approved for manual handling only; no refund, stock or ledger change was made.':'Return review rejected. No financial or inventory changes made.');
  };

  const addSupplier = () => {
    if (!supplierName.trim()) { setFormMessage('Supplier name is required.'); return; }
    const item: Supplier = { id: crypto.randomUUID(), name: supplierName.trim(), phone: supplierPhone.trim(), note: supplierNote.trim(), createdAt: new Date().toISOString() };
    setSuppliers((s)=>[item,...s]); setSupplierName(''); setSupplierPhone(''); setSupplierNote(''); setFormMessage('Supplier saved in this browser workspace.');
  };
  const createPurchase = () => {
    const supplier = suppliers.find((s)=>s.id===purchaseSupplier);
    const product = inventory.find((p)=>p.id===purchaseProduct);
    const qty = Number(purchaseQty); const cost = Number(purchaseCost);
    if (!supplier || !product || !Number.isInteger(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) { setFormMessage('Select supplier/product and enter a valid quantity and cost.'); return; }
    const order: Purchase = { id: crypto.randomUUID(), supplierId:supplier.id, supplierName:supplier.name, productId:product.id, productName:product.name, quantity:qty, unitCost:cost, status:'draft', createdAt:new Date().toISOString(), paidAmount:0, paymentEntries:[] };
    setPurchases((p)=>[order,...p]); setFormMessage('Purchase order saved as draft. Receive it to update live stock.');
  };
  const receivePurchase = async (order: Purchase) => {
    setReceivingId(order.id); setFormMessage('');
    try {
      const response = await apiFetch(`/api/inventory/${encodeURIComponent(order.productId)}/adjust`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({quantityDelta:order.quantity,movementType:'restock',reason:`Purchase received from ${order.supplierName}: PO ${order.id.slice(0,8)}`,idempotencyKey:`purchase-receive-${order.id}`}) });
      if (!response.ok) { const body = await response.json().catch(()=>({})); throw new Error(body.error || 'Stock receipt failed.'); }
      const result = await response.json();
      setPurchases((list)=>list.map((p)=>p.id===order.id?{...p,status:'received',receivedAt:new Date().toISOString()}:p));
      onStateUpdated(result.state, `Received ${order.quantity} ${order.productName} and updated stock`);
      setFormMessage('Stock receipt recorded successfully.');
    } catch (e) { setFormMessage(e instanceof Error ? e.message : 'Unable to receive purchase.'); }
    finally { setReceivingId(null); }
  };
  const submitReturnReview = () => {
    if (!returnTx || !returnItem.trim() || !returnReason.trim() || !Number.isInteger(Number(returnQty)) || Number(returnQty)<=0 || moneyInput(returnAmount)<=0) { setFormMessage('Complete transaction, item, quantity, reason and amount first.'); return; }
    const entry: ReturnReview = { id:crypto.randomUUID(), transactionId:returnTx, item:returnItem.trim(), quantity:Number(returnQty), reason:returnReason.trim(), amount:moneyInput(returnAmount), createdAt:new Date().toISOString(), status:'review', inventoryItemId:returnInventoryId || undefined, disposition:returnDisposition, refundMode:returnRefundMode, refundReference:returnReference.trim() };
    setReturns((r)=>[entry,...r]); setReturnItem(''); setReturnReason(''); setReturnAmount(''); setReturnReference(''); setFormMessage('Return request saved. Review it before processing.');
  };
  const processReturn = async (entry: ReturnReview) => {
    if (entry.status !== 'review' || processingReturnId) return;
    const original = transactions.find(t => t.id === entry.transactionId);
    if (!original || original.type !== 'sale') { setFormMessage('Linked sale not found. Return processing blocked.'); return; }
    const priorRefunds = returns.filter(r => r.transactionId === entry.transactionId && r.status === 'processed').reduce((sum,r)=>sum+r.amount,0);
    const refundCeiling = Math.max(0, original.paidAmount - priorRefunds);
    if (entry.amount > refundCeiling + 0.001) { setFormMessage(`Refund tracking exceeds available recorded payment. Available: ${formatINR(refundCeiling)}. Review the amount first.`); return; }
    const product = entry.inventoryItemId ? inventory.find(p=>p.id===entry.inventoryItemId) : undefined;
    if (entry.disposition === 'restock' && (!product || product.id !== entry.inventoryItemId)) { setFormMessage('A valid inventory product must be linked before restocking.'); return; }
    setProcessingReturnId(entry.id); setFormMessage('Processing return…');
    try {
      if (entry.disposition === 'restock' && product) {
        const response = await apiFetch(`/api/inventory/${encodeURIComponent(product.id)}/adjust`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({quantityDelta:entry.quantity,movementType:'restock',reason:`Return restock ${entry.id.slice(0,8)} linked to ${original.receiptNumber}`,idempotencyKey:`return-restock-${entry.id}`}) });
        if (!response.ok) { const body = await response.json().catch(()=>({})); throw new Error(body.error || 'Inventory restock failed. Return remains unprocessed.'); }
        const result = await response.json(); onStateUpdated(result.state, `Restocked ${entry.quantity} ${product.name} from return`);
      }
      setReturns(prev=>prev.map(r=>r.id===entry.id?{...r,status:'processed',processedAt:new Date().toISOString(),resolvedAt:new Date().toISOString(),resolutionNote:`Processed return. Disposition: ${entry.disposition||'no-stock-change'}. Refund ${formatINR(entry.amount)} tracked via ${entry.refundMode||'manual'}. External payment/refund and sale-ledger reversal are NOT performed by VoiceDesk.`}:r));
      setFormMessage(entry.disposition==='restock'?'Return processed and stock restock API succeeded. Refund is tracked locally only; no external refund or sale-ledger reversal was made.':'Return processed. Refund is tracked locally only; no external refund or sale-ledger reversal was made.');
    } catch (error) { setFormMessage(error instanceof Error ? error.message : 'Return processing failed.'); }
    finally { setProcessingReturnId(null); }
  };

  const saveClosing = () => {
    if (cashCount.trim()==='' || !Number.isFinite(Number(cashCount)) || Number(cashCount)<0) { setFormMessage('Enter the counted cash amount.'); return; }
    const counted = Number(cashCount); const close: DayClose = { id:crypto.randomUUID(), date:todayLocal(), expectedCash, countedCash:counted, difference:counted-expectedCash, notes:closeNotes.trim(), createdAt:new Date().toISOString() };
    setClosings((c)=>[close,...c]); setCashCount(''); setCloseNotes(''); setFormMessage('Closing report saved locally for this business workspace.');
  };
  const answerCopilot = () => {
    const q = question.toLowerCase();
    const outstanding = customers.reduce((sum,c)=>sum+c.outstandingUdhaar,0);
    const salesToday = todaySales.reduce((sum,t)=>sum+t.totalAmount,0);
    const receivedToday = todaySales.reduce((sum,t)=>sum+t.paidAmount,0)+todaySettlements.reduce((sum,t)=>sum+t.paidAmount,0);
    const riskNames = stockRisks.slice(0,5).map(p=>`${p.name} (${p.stockQty} ${p.unit} left)`).join(', ');
    let answer = `Today (${todayLocal()}): ${formatINR(salesToday)} recorded sales, ${formatINR(receivedToday)} recorded collections. Outstanding credit across loaded transaction records: ${formatINR(outstanding)}. `;
    if (q.includes('stock') || q.includes('inventory') || q.includes('low')) answer += stockRisks.length ? `Stock at/below threshold: ${riskNames}.` : 'No products are currently at or below their low-stock thresholds.';
    else if (q.includes('cash') || q.includes('closing')) answer += `Cash estimate from cash-mode sales/collections minus cash expenses: ${formatINR(expectedCash)}. This is a calculated estimate, not a reconciled cash balance.`;
    else if (q.includes('profit') || q.includes('margin')) answer += 'Profit/margin is not reliably calculable from the currently loaded data unless product cost and expense attribution are complete. Check Insights and product cost records before using profit figures.';
    else if (q.includes('purchase') || q.includes('supplier')) answer += `${suppliers.length} suppliers saved in this browser workspace; ${purchases.filter(p=>p.status==='draft').length} purchase orders await receiving.`;
    else answer += `Inventory value at listed retail prices: ${formatINR(stockValue)}. Low-stock products: ${stockRisks.length}. Open purchase drafts: ${purchases.filter(p=>p.status==='draft').length}.`;
    setCopilotAnswer(answer);
  };

  return <div className="space-y-5">
    <header className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-teal-700">Retail Operations Suite</p><h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">Operations & Intelligence</h1><p className="mt-2 text-sm text-slate-500 max-w-2xl">Purchasing, returns review, day closing, data assistant and inventory risk—all connected to your loaded workspace records.</p></div>
        <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1.5">Local operational drafts</span><span className="rounded-full bg-slate-50 border border-slate-200 text-slate-600 px-3 py-1.5">Live stock receipts use inventory API</span></div>
      </div>
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[{label:'Stock at risk',value:String(stockRisks.length),detail:'At/below reorder threshold',icon:AlertTriangle},{label:'Supplier records',value:String(suppliers.length),detail:'Saved to this browser',icon:Truck},{label:'Open purchase drafts',value:String(purchases.filter(p=>p.status==='draft').length),detail:'Awaiting stock receipt',icon:ShoppingCart},{label:'Supplier payable estimate',value:formatINR(purchasePayable),detail:'Received orders · local records',icon:Wallet}].map((m)=>{const Icon=m.icon;return <div key={m.label} className="rounded-xl bg-slate-50 border border-slate-100 p-3.5"><div className="flex items-center justify-between text-slate-500"><span className="text-xs">{m.label}</span><Icon className="h-4 w-4"/></div><div className="mt-1 text-xl font-semibold text-slate-900">{m.value}</div><div className="mt-1 text-[11px] text-slate-500">{m.detail}</div></div>})}
      </div>
    </header>
    <div className="flex gap-2 overflow-x-auto pb-1">{tabs.map(({id,label,icon:Icon})=><button key={id} onClick={()=>{setTab(id);setFormMessage('');}} className={`whitespace-nowrap inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-sm font-medium transition ${tab===id?'bg-slate-900 border-slate-900 text-white':'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}><Icon className="h-4 w-4"/>{label}</button>)}</div>
    {formMessage && <div className="rounded-xl border border-teal-200 bg-teal-50 text-teal-800 text-sm px-4 py-3 flex items-start gap-2"><Check className="h-4 w-4 mt-0.5 shrink-0"/>{formMessage}</div>}
    {tab==='purchases' && <section className="grid xl:grid-cols-[.9fr_1.1fr] gap-4">
      <div className="space-y-4">
        <div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold text-slate-900 flex gap-2 items-center"><Store className="h-4 w-4 text-teal-700"/>Supplier directory</h2><div className="mt-3 grid gap-2"><input className="vd-input" placeholder="Supplier / distributor name" value={supplierName} onChange={e=>setSupplierName(e.target.value)}/><input className="vd-input" placeholder="Phone (optional)" value={supplierPhone} onChange={e=>setSupplierPhone(e.target.value)}/><input className="vd-input" placeholder="Notes (optional)" value={supplierNote} onChange={e=>setSupplierNote(e.target.value)}/><button onClick={addSupplier} className="vd-button-primary inline-flex justify-center items-center gap-2"><Plus className="h-4 w-4"/>Add supplier</button></div><div className="mt-4 space-y-2 max-h-56 overflow-auto">{suppliers.length===0?<p className="text-xs text-slate-500">No suppliers saved yet.</p>:suppliers.map(s=><div key={s.id} className="border rounded-lg px-3 py-2 flex items-center justify-between gap-2"><div><p className="text-sm font-medium">{s.name}</p><p className="text-xs text-slate-500">{s.phone||'No phone'} · {s.note||'No notes'}</p></div><button title="Remove supplier" onClick={()=>setSuppliers(prev=>prev.filter(x=>x.id!==s.id))} className="p-1.5 rounded hover:bg-slate-100 text-slate-400"><X className="h-4 w-4"/></button></div>)}</div></div>
        <div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold flex gap-2 items-center"><ShoppingCart className="h-4 w-4 text-teal-700"/>Create purchase order</h2><div className="mt-3 grid gap-2"><select className="vd-input" value={purchaseSupplier} onChange={e=>setPurchaseSupplier(e.target.value)}><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><select className="vd-input" value={purchaseProduct} onChange={e=>setPurchaseProduct(e.target.value)}><option value="">Select product</option>{inventory.map(p=><option key={p.id} value={p.id}>{p.name} · Stock {p.stockQty}</option>)}</select><div className="grid grid-cols-2 gap-2"><input className="vd-input" type="number" min="1" step="1" value={purchaseQty} onChange={e=>setPurchaseQty(e.target.value)} placeholder="Quantity"/><input className="vd-input" type="number" min="0" step=".01" value={purchaseCost} onChange={e=>setPurchaseCost(e.target.value)} placeholder="Unit cost ₹"/></div><div className="rounded-lg bg-slate-50 p-3 flex justify-between text-sm"><span>Purchase estimate</span><strong>{formatINR(purchaseTotal)}</strong></div><button onClick={createPurchase} className="vd-button-primary" disabled={!suppliers.length||!inventory.length}>Save purchase draft</button></div></div>
      </div>
      <div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold text-slate-900">Purchase orders & supplier dues</h2><p className="text-xs text-slate-500 mt-1">Receiving a draft updates live stock. Payment entries are local tracking only—not connected to payment rails or server accounting.</p><div className="mt-3 rounded-xl bg-amber-50 border border-amber-100 p-3"><span className="text-xs text-amber-800">Tracked supplier payable (received orders)</span><p className="text-lg font-semibold text-amber-900">{formatINR(purchasePayable)}</p></div><div className="mt-4 space-y-2">{recentOrders.length===0?<div className="text-sm text-slate-500 py-8 text-center">No purchase drafts yet. Create one on the left.</div>:recentOrders.map(order=><div key={order.id} className="border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"><div><p className="font-medium text-sm">{order.productName} · {order.quantity} units</p><p className="text-xs text-slate-500">{order.supplierName} · {formatINR(order.quantity*order.unitCost)} · {formatDateTime(order.createdAt)}</p><span className={`mt-1 inline-flex text-[10px] rounded-full px-2 py-1 ${order.status==='received'?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}`}>{order.status==='received'?'Received':'Draft · not received'}</span>{order.status==='received'&&<p className="mt-1 text-xs text-slate-600">Paid {formatINR(order.paidAmount||0)} · Due {formatINR(Math.max(0,order.quantity*order.unitCost-(order.paidAmount||0)))}</p>}{order.paymentEntries?.length? <p className="mt-1 text-[11px] text-slate-400">{order.paymentEntries.length} local payment record(s)</p>:null}</div>{order.status==='draft'&&<button disabled={receivingId===order.id} onClick={()=>void receivePurchase(order)} className="vd-button-primary text-xs disabled:opacity-50">{receivingId===order.id?'Receiving…':'Receive & update stock'}</button>}{order.status==='received'&&Math.max(0,order.quantity*order.unitCost-(order.paidAmount||0))>0.009&&<div className="w-full sm:max-w-xs grid grid-cols-2 gap-1.5"><input className="vd-input text-xs" type="number" min=".01" step=".01" placeholder="Payment ₹" value={paymentInputs[order.id]||''} onChange={e=>setPaymentInputs(prev=>({...prev,[order.id]:e.target.value}))}/><select className="vd-input text-xs" value={paymentModes[order.id]||'cash'} onChange={e=>setPaymentModes(prev=>({...prev,[order.id]:e.target.value as 'cash'|'upi'|'bank'}))}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank</option></select><input className="vd-input text-xs col-span-2" placeholder="Reference / note optional" value={paymentNotes[order.id]||''} onChange={e=>setPaymentNotes(prev=>({...prev,[order.id]:e.target.value}))}/><button onClick={()=>recordSupplierPayment(order)} className="vd-button-secondary text-xs col-span-2">Record supplier payment</button></div>}</div>)}</div></div>
    </section>}
    {tab==='returns' && <section className="grid xl:grid-cols-[.8fr_1.2fr] gap-4"><div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold">Return intake & processing</h2><p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-2 mt-2">Stock restock is API-backed and idempotent. Refunds are local tracking only—no payment provider, customer ledger credit, or sale reversal is executed.</p><div className="mt-3 grid gap-2"><select className="vd-input" value={returnTx} onChange={e=>setReturnTx(e.target.value)}><option value="">Link original transaction</option>{transactions.filter(t=>t.type==='sale').map(t=><option key={t.id} value={t.id}>{t.receiptNumber} · {t.customerName} · Paid {formatINR(t.paidAmount)} · Sale {formatINR(t.totalAmount)}</option>)}</select><select className="vd-input" value={returnInventoryId} onChange={e=>{setReturnInventoryId(e.target.value);const item=inventory.find(p=>p.id===e.target.value);if(item)setReturnItem(item.name);}}><option value="">Link inventory product (required for restock)</option>{inventory.map(p=><option key={p.id} value={p.id}>{p.name} · SKU {p.sku} · Stock {p.stockQty}</option>)}</select><input className="vd-input" value={returnItem} onChange={e=>setReturnItem(e.target.value)} placeholder="Returned item / description"/><div className="grid grid-cols-2 gap-2"><input className="vd-input" type="number" min="1" value={returnQty} onChange={e=>setReturnQty(e.target.value)} placeholder="Quantity"/><input className="vd-input" type="number" min="0" step=".01" value={returnAmount} onChange={e=>setReturnAmount(e.target.value)} placeholder="Refund amount ₹"/></div><select className="vd-input" value={returnDisposition} onChange={e=>setReturnDisposition(e.target.value as typeof returnDisposition)}><option value="restock">Restock returned item</option><option value="damaged">Mark damaged (no stock increase)</option><option value="no-stock-change">No inventory change</option></select><select className="vd-input" value={returnRefundMode} onChange={e=>setReturnRefundMode(e.target.value as typeof returnRefundMode)}><option value="manual">Manual / pending refund</option><option value="cash">Cash refund (tracking)</option><option value="upi">UPI refund (tracking)</option></select><input className="vd-input" value={returnReference} onChange={e=>setReturnReference(e.target.value)} placeholder="Refund reference / note (optional)"/><select className="vd-input" value={returnReason} onChange={e=>setReturnReason(e.target.value)}><option value="">Return reason</option>{['Defective / damaged','Wrong product','Customer changed mind','Expiry / quality concern','Other'].map(r=><option key={r}>{r}</option>)}</select><button onClick={submitReturnReview} className="vd-button-primary">Add to review queue</button></div></div><div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold">Return queue & audit</h2><div className="mt-3 space-y-2">{returns.length===0?<p className="text-sm text-slate-500 py-8 text-center">No returns in queue.</p>:returns.map(r=><div key={r.id} className="border rounded-xl p-3"><div className="flex justify-between gap-2"><div><p className="font-medium text-sm">{r.item} · {r.quantity} qty</p><p className="text-xs text-slate-500">Reason: {r.reason} · Tx {r.transactionId.slice(0,8)}</p><p className="text-xs text-slate-400 mt-1">Created {formatDateTime(r.createdAt)}{r.processedAt?` · Processed ${formatDateTime(r.processedAt)}`:''}</p><p className="text-xs text-slate-500 mt-1">Disposition: {r.disposition||'Review-only'} · Refund mode: {r.refundMode||'manual'} · Ref: {r.refundReference||'—'}</p>{r.resolutionNote&&<p className="text-xs text-slate-500 mt-1">{r.resolutionNote}</p>}</div><strong className="text-sm shrink-0">{formatINR(r.amount)}</strong></div><div className="flex justify-between items-center mt-2"><span className={`text-[10px] rounded-full px-2 py-1 ${r.status==='review'?'bg-amber-50 text-amber-800':r.status==='rejected'?'bg-slate-100 text-slate-600':r.status==='processed'?'bg-emerald-50 text-emerald-700':'bg-blue-50 text-blue-700'}`}>{r.status==='review'?'Awaiting review':r.status==='rejected'?'Rejected':r.status==='processed'?'Processed':'Approved · manual only'}</span>{r.status==='review'&&<div className="flex gap-2"><button disabled={processingReturnId===r.id} className="text-xs text-emerald-800 border border-emerald-200 rounded-lg px-2 py-1 disabled:opacity-50" onClick={()=>void processReturn(r)}>{processingReturnId===r.id?'Processing…':'Process return'}</button><button className="text-xs text-slate-600 border rounded-lg px-2 py-1" onClick={()=>resolveReturn(r,'rejected')}>Reject</button></div>}<button className="text-xs text-slate-500 hover:text-red-600" onClick={()=>setReturns(prev=>prev.filter(x=>x.id!==r.id))}>Remove</button></div></div>)}</div></div></section>}
    {tab==='closing' && <section className="grid lg:grid-cols-[1fr_1fr] gap-4"><div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold flex gap-2 items-center"><ClipboardCheck className="h-4 w-4 text-teal-700"/>End-of-day cash reconciliation</h2><p className="text-xs text-slate-500 mt-1">Computed from today’s loaded cash-mode sales/collections less cash expenses. Verify opening cash, cash movements and mixed payments before finalizing.</p><div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Calculated expected cash</p><p className="text-lg font-semibold">{formatINR(expectedCash)}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Today · records counted</p><p className="text-lg font-semibold">{todaySales.length+todaySettlements.length}</p></div></div><div className="mt-3 grid gap-2"><input className="vd-input" type="number" min="0" step=".01" value={cashCount} onChange={e=>setCashCount(e.target.value)} placeholder="Actual cash counted ₹"/><textarea className="vd-input min-h-20" value={closeNotes} onChange={e=>setCloseNotes(e.target.value)} placeholder="Closing notes (optional)"/><button onClick={saveClosing} className="vd-button-primary">Save closing report</button></div></div><div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold">Previous closing reports</h2><div className="mt-3 space-y-2">{closings.length===0?<p className="text-sm text-slate-500 py-8 text-center">No closing reports yet.</p>:closings.map(c=><div key={c.id} className="border rounded-xl p-3"><div className="flex justify-between"><p className="font-medium text-sm">{c.date}</p><strong className={`text-sm ${c.difference===0?'text-emerald-700':c.difference>0?'text-blue-700':'text-red-700'}`}>{c.difference>0?'+':''}{formatINR(c.difference)} variance</strong></div><p className="text-xs text-slate-500 mt-1">Expected {formatINR(c.expectedCash)} · Counted {formatINR(c.countedCash)}</p>{c.notes&&<p className="text-xs mt-2 text-slate-600">{c.notes}</p>}</div>)}</div></div></section>}
    {tab==='copilot' && <section className="rounded-2xl border bg-white p-4 sm:p-6 max-w-4xl"><div className="flex items-center gap-3"><div className="h-10 w-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center"><Bot className="h-5 w-5"/></div><div><h2 className="font-semibold">Business Data Assistant</h2><p className="text-xs text-slate-500">Rule-based answers from currently loaded workspace data. This view does not call an LLM.</p></div></div><div className="mt-4 flex flex-wrap gap-2">{['What are today’s sales?','Which stock is low?','Cash closing estimate?','What purchase drafts are pending?','Can I calculate profit?'].map(q=><button key={q} onClick={()=>{setQuestion(q);setCopilotAnswer('');}} className="rounded-full border px-3 py-2 text-xs hover:bg-slate-50">{q}</button>)}</div><div className="mt-4 flex gap-2"><input className="vd-input flex-1" value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask about sales, cash, stock or purchases…" onKeyDown={e=>{if(e.key==='Enter')answerCopilot();}}/><button onClick={answerCopilot} className="vd-button-primary inline-flex items-center gap-2"><Search className="h-4 w-4"/>Ask</button></div>{copilotAnswer&&<div className="mt-4 rounded-xl bg-slate-50 border p-4 text-sm text-slate-700 leading-relaxed">{copilotAnswer}</div>}</section>}
    {tab==='forecast' && <section className="grid lg:grid-cols-[1.1fr_.9fr] gap-4"><div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold flex gap-2 items-center"><AlertTriangle className="h-4 w-4 text-amber-600"/>Reorder & stock risk radar</h2><p className="text-xs text-slate-500 mt-1">Threshold-based alerts using current stock values. Not demand forecasting; no sales-velocity data model is claimed here.</p><div className="mt-4 space-y-2">{stockRisks.length===0?<p className="text-sm text-emerald-700 bg-emerald-50 p-3 rounded-lg">No items at or below their configured low-stock threshold.</p>:stockRisks.map(p=><div key={p.id} className="border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"><div><p className="font-medium text-sm">{p.name}</p><p className="text-xs text-slate-500">SKU {p.sku} · threshold {p.lowStockThreshold} {p.unit}</p></div><div className="text-right"><p className="font-semibold text-amber-700">{p.stockQty} {p.unit} remaining</p><p className="text-xs text-slate-500">Gap {Math.max(0,p.lowStockThreshold-p.stockQty)} to threshold</p></div></div>)}</div></div><div className="rounded-2xl border bg-white p-4 sm:p-5"><h2 className="font-semibold">Inventory snapshot</h2><div className="mt-3 space-y-3"><div><p className="text-xs text-slate-500">Products loaded</p><p className="text-2xl font-semibold">{inventory.length}</p></div><div><p className="text-xs text-slate-500">Total units in stock (mixed units)</p><p className="text-2xl font-semibold">{inventory.reduce((s,p)=>s+p.stockQty,0)}</p></div><div><p className="text-xs text-slate-500">Retail value estimate</p><p className="text-2xl font-semibold">{formatINR(stockValue)}</p></div><div className="text-xs text-slate-500 border-t pt-3">Retail value uses listed selling prices, not purchase-cost valuation. Forecasting requires reliable product cost and dated sales line-items, which are not currently modeled in this screen.</div></div></div></section>}
    <p className="text-xs text-slate-400">{loading?'Loading connected records…':''} Supplier details, purchase drafts, payment tracking, return-review decisions and cash-close notes are stored locally in this browser under the selected business. Live stock receipt is persisted through the existing API. Use backup/export and server-side persistence before production rollout.</p>
  </div>;
}
