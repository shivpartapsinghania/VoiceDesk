import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, ArrowLeftRight, Users, CloudOff, Plus, CheckCircle2, Package, Download, Trash2, ShieldCheck, Clock3 } from 'lucide-react';
import type { InventoryItem, Transaction } from '../types/voicedesk.ts';
import { formatINR } from '../lib/format.ts';
import { apiFetch } from '../lib/api.ts';
import { validateNetworkWorkspaceBackup } from '../lib/network-backup.ts';
import { NetworkOperationsAdvanced } from './NetworkOperationsAdvanced.tsx';

type Branch = { id: string; name: string; city: string; createdAt: string; isMain: boolean };
type TransferStatus = 'requested' | 'approved' | 'dispatched' | 'received' | 'cancelled';
type Transfer = { id: string; fromId: string; toId: string; productId: string; productName: string; qty: number; status: TransferStatus; createdAt: string; updatedAt: string; note: string };
type JournalItem = { id: string; title: string; note: string; createdAt: string; status: 'queued' | 'reviewed'; syncStatus?: 'local' | 'sent' | 'failed'; syncError?: string };
type StaffEntry = { id: string; name: string; role: 'Owner' | 'Manager' | 'Staff' | 'Accountant'; branchId: string; contact: string };
const roleMatrix = [
  { role: 'Owner', access: 'All modules, business settings, exports, branch oversight', note: 'Suggested highest-trust role' },
  { role: 'Manager', access: 'Daily sales, inventory, operations, branch reports', note: 'Review payments and sensitive changes' },
  { role: 'Staff', access: 'Sales entry, product lookup, assigned daily tasks', note: 'Restrict exports and settings' },
  { role: 'Accountant', access: 'Financial reports, expenses, ledger review', note: 'Avoid inventory administration unless needed' },
];
const safeId = () => `vd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const keyFor = (businessId?: string | null) => `vd-network-continuity-${businessId || 'workspace'}`;
const statusLabels: Record<TransferStatus, string> = { requested: 'Requested', approved: 'Approved', dispatched: 'Dispatched', received: 'Received', cancelled: 'Cancelled' };

interface Props { businessId?: string | null; shopName: string; inventory: InventoryItem[]; transactions: Transaction[] }
export function NetworkContinuityView({ businessId, shopName, inventory, transactions }: Props) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [journal, setJournal] = useState<JournalItem[]>([]);
  const [staff, setStaff] = useState<StaffEntry[]>([]);
  const [tab, setTab] = useState<'branches' | 'transfers' | 'roles' | 'offline' | 'sync' | 'advanced'>('branches');
  const [branchName, setBranchName] = useState('');
  const [branchCity, setBranchCity] = useState('');
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [productId, setProductId] = useState(inventory[0]?.id ?? '');
  const [qty, setQty] = useState('1');
  const [transferNote, setTransferNote] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffEntry['role']>('Staff');
  const [staffBranch, setStaffBranch] = useState('');
  const [staffContact, setStaffContact] = useState('');
  const [journalTitle, setJournalTitle] = useState('');
  const [journalNote, setJournalNote] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const [storageLoaded, setStorageLoaded] = useState(false);
  const [serverConnected, setServerConnected] = useState(false);
  const [serverMessage, setServerMessage] = useState('');
  const [syncItems, setSyncItems] = useState<any[]>([]);
  const [syncConflicts, setSyncConflicts] = useState<{total:number;byOperation:any[]}>({total:0,byOperation:[]});
  const [selectedSyncIds, setSelectedSyncIds] = useState<string[]>([]);
  const [bulkReviewBusy, setBulkReviewBusy] = useState(false);
  const [syncRevision, setSyncRevision] = useState(0);
  const [syncTitle, setSyncTitle] = useState('');
  const [syncNote, setSyncNote] = useState('');
  const [syncMessage, setSyncMessage] = useState('');
  const sendingJournalIds = useRef(new Set<string>());
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [backupMessage, setBackupMessage] = useState('');

  useEffect(() => {
    setStorageLoaded(false);
    try {
      const raw = localStorage.getItem(keyFor(businessId));
      const data = raw ? JSON.parse(raw) : {};
      const loadedBranches = Array.isArray(data.branches) && data.branches.length ? data.branches as Branch[] : [{ id: 'main', name: shopName || 'Main Store', city: '', createdAt: new Date().toISOString(), isMain: true }];
      setBranches(loadedBranches);
      setTransfers(Array.isArray(data.transfers) ? data.transfers : []);
      setJournal(Array.isArray(data.journal) ? data.journal : []);
      setStaff(Array.isArray(data.staff) ? data.staff : []);
      setFromId(loadedBranches[0]?.id ?? '');
      setToId(loadedBranches[1]?.id ?? '');
      setStaffBranch(loadedBranches[0]?.id ?? '');
      setStorageWarning('');
    } catch {
      setStorageWarning('Browser storage is unavailable or the saved workspace could not be read. Current edits may not persist.');
    } finally {
      setStorageLoaded(true);
    }
  }, [businessId, shopName]);

  useEffect(() => {
    if (!storageLoaded) return;
    try { localStorage.setItem(keyFor(businessId), JSON.stringify({ branches, transfers, journal, staff })); setStorageWarning(''); }
    catch { setStorageWarning('Browser storage is unavailable or full. Changes may not persist. Export your data before leaving.'); }
  }, [storageLoaded, serverConnected, businessId, branches, transfers, journal, staff]);

  useEffect(() => {
    if (!storageLoaded) return;
    let cancelled = false;
    const mapTransfer = (row: any): Transfer => ({ id: row.id, fromId: row.from_branch_id, toId: row.to_branch_id, productId: row.product_id, productName: row.product_name || inventory.find(p=>p.id===row.product_id)?.name || 'Product', qty: Number(row.quantity), status: row.status, createdAt: row.created_at || row.createdAt, updatedAt: row.updated_at || row.updatedAt, note: row.note || '' });
    (async () => { try {
      const bRes = await apiFetch('/api/network/branches'); if (!bRes.ok) throw new Error((await bRes.json().catch(()=>({}))).error || 'Server branches unavailable');
      const bData = await bRes.json(); if (cancelled) return; const serverBranches = (bData.branches || []).map((b:any)=>({id:b.id,name:b.name,city:b.city||'',createdAt:b.createdAt,isMain:b.isMain})); setBranches(serverBranches); setFromId(serverBranches[0]?.id||''); setToId(serverBranches[1]?.id||''); setStaffBranch(serverBranches[0]?.id||'');
      const tRes = await apiFetch('/api/network/transfers'); if (tRes.ok) { const tData=await tRes.json(); if(!cancelled) setTransfers((tData||[]).map(mapTransfer)); }
      if(!cancelled){setServerConnected(true);setServerMessage('Branch directory and transfer workflow are connected to server storage.');}
    } catch(err:any){if(!cancelled){setServerConnected(false);setServerMessage('Server branch APIs unavailable; using this browser’s local workspace. Apply migration 0003 and sign in to enable server mode.');}}})();
    return ()=>{cancelled=true};
  }, [storageLoaded, businessId, inventory]);

  const recordedSales = useMemo(() => transactions.filter(t => t.type !== 'settlement' && t.type !== 'reversal' && t.status !== 'reversed').reduce((s, t) => s + t.totalAmount, 0), [transactions]);
  const lowStockCount = inventory.filter(i => i.stockQty <= i.lowStockThreshold).length;
  const mainBranch = branches.find(b => b.isMain) ?? branches[0];
  const addBranch = async () => {
    if (!branchName.trim()) return;
    let b: Branch = { id: safeId(), name: branchName.trim(), city: branchCity.trim(), createdAt: new Date().toISOString(), isMain: false };
    if(serverConnected){ try{const r=await apiFetch('/api/network/branches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:branchName.trim(),city:branchCity.trim()})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not save branch');b={id:d.id,name:d.name,city:d.city||'',createdAt:d.createdAt,isMain:d.isMain};}catch(e:any){setServerMessage(e.message||'Server branch creation failed.');return;} }
    setBranches(prev => [...prev, b]); setBranchName(''); setBranchCity(''); if (!toId) setToId(b.id); if (!staffBranch) setStaffBranch(b.id);
  };
  const createTransfer = async () => {
    const item = inventory.find(p => p.id === productId); const n = Number(qty);
    if (!item || !fromId || !toId || fromId === toId || !Number.isInteger(n) || n <= 0) return;
    let t: Transfer = { id: safeId(), fromId, toId, productId, productName: item.name, qty: n, status: 'requested', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), note: transferNote.trim() };
    if(serverConnected){try{const r=await apiFetch('/api/network/transfers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fromBranchId:fromId,toBranchId:toId,productId,quantity:n,note:transferNote.trim(),idempotencyKey:t.id})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Transfer request failed');t={...t,id:d.id,status:d.status,createdAt:d.created_at,updatedAt:d.updated_at};}catch(e:any){setServerMessage(e.message||'Transfer request could not be saved.');return;}}
    setTransfers(prev => [t, ...prev]); setTransferNote(''); setTab('transfers');
  };
  const transitionTransfer = async (id: string, status: TransferStatus) => {
    if(serverConnected){const t=transfers.find(x=>x.id===id);if(!t)return;const act= status==='approved'?'approve':status==='dispatched'?'dispatch':status==='received'?'receive':'cancel';try{const r=await apiFetch(`/api/network/transfers/${encodeURIComponent(id)}/${act}`,{method:'POST'});const d=await r.json();if(!r.ok)throw new Error(d.error||'Transfer update failed');setTransfers(prev=>prev.map(x=>x.id===id?{...x,status:d.status,updatedAt:d.updated_at}:x));return;}catch(e:any){setServerMessage(e.message||'Transfer status update failed.');return;}}
    setTransfers(prev => prev.map(t => t.id === id ? { ...t, status, updatedAt: new Date().toISOString() } : t));
  };
  const addStaff = () => { if (!staffName.trim()) return; setStaff(prev => [{ id: safeId(), name: staffName.trim(), role: staffRole, branchId: staffBranch || branches[0]?.id || '', contact: staffContact.trim() }, ...prev]); setStaffName(''); setStaffContact(''); };
  const addJournal = () => { if (!journalTitle.trim()) return; setJournal(prev => [{ id: safeId(), title: journalTitle.trim(), note: journalNote.trim(), createdAt: new Date().toISOString(), status: 'queued', syncStatus: 'local' }, ...prev]); setJournalTitle(''); setJournalNote(''); };
  const refreshSyncQueue = async () => {
    if (!serverConnected) { setSyncMessage('Sign in and connect the server to use the durable sync review queue.'); return; }
    try {
      const [statusRes, listRes, conflictRes] = await Promise.all([apiFetch('/api/sync-queue/status'), apiFetch('/api/sync-queue'), apiFetch('/api/sync-queue/conflicts/summary')]);
      if (!statusRes.ok || !listRes.ok) throw new Error('Sync queue endpoints unavailable. Apply migration 0008.');
      const status = await statusRes.json(); const items = await listRes.json();
      const conflictData = conflictRes.ok ? await conflictRes.json() : { total: 0, byOperation: [] };
      const normalizedItems = Array.isArray(items) ? items : [];
      setSyncRevision(Number(status.revision || 0)); setSyncItems(normalizedItems);
      setSyncConflicts({ total: Number(conflictData.total || 0), byOperation: Array.isArray(conflictData.byOperation) ? conflictData.byOperation : [] });
      setSelectedSyncIds(prev => prev.filter(id => normalizedItems.some((item:any) => item.id === id && ['queued','conflict'].includes(item.status))));
      setSyncMessage(`Server queue revision ${status.revision}. Entries are review-only; automatic execution is disabled.`);
    } catch (e:any) { setSyncMessage(e?.message || 'Could not refresh sync queue.'); }
  };
  const sendJournalNote = async (item: JournalItem) => {
    if (!serverConnected || item.syncStatus === 'sent' || sendingJournalIds.current.has(item.id)) return;
    sendingJournalIds.current.add(item.id);
    try {
      const statusRes = await apiFetch('/api/sync-queue/status');
      if (!statusRes.ok) throw new Error('Could not read server queue revision.');
      const status = await statusRes.json();
      const r = await apiFetch('/api/sync-queue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operationType: 'note', clientOperationId: item.id, payload: { title: item.title, note: item.note, createdAt: item.createdAt }, baseRevision: Number(status.revision || 0) }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Queue request failed');
      setJournal(prev => prev.map(x => x.id === item.id ? { ...x, syncStatus: 'sent', syncError: undefined } : x));
      setSyncMessage(d.operation?.status === 'conflict' ? 'Local note sent with a conflict marker; review required.' : 'Local note sent to the server review queue. No business transaction was executed.');
    } catch (e: any) {
      setJournal(prev => prev.map(x => x.id === item.id ? { ...x, syncStatus: 'failed', syncError: e?.message || 'Send failed' } : x));
      setSyncMessage(e?.message || 'Local note remains queued; retry later.');
    } finally {
      sendingJournalIds.current.delete(item.id);
    }
  };
  const retryLocalJournal = async () => {
    if (!serverConnected) { setSyncMessage('Connect to the server to retry local notes.'); return; }
    const pending = journal.filter(j => j.syncStatus !== 'sent' && j.status !== 'reviewed');
    for (const item of pending) await sendJournalNote(item);
    await refreshSyncQueue();
  };
  const queueSyncNote = async () => {
    if (!syncTitle.trim()) return;
    const item: JournalItem = { id: safeId(), title: syncTitle.trim(), note: syncNote.trim(), createdAt: new Date().toISOString(), status: 'queued', syncStatus: 'local' };
    setJournal(prev => [item, ...prev]); setSyncTitle(''); setSyncNote('');
    if (serverConnected) await sendJournalNote(item);
    else setSyncMessage('Saved locally. It will be retried when server mode is available.');
  };
  const reviewSyncItem = async (id:string,decision:'approve'|'reject') => { try{const r=await apiFetch(`/api/sync-queue/${encodeURIComponent(id)}/review`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Review failed');setSyncMessage(`Review recorded (${d.status}). No operation was executed.`);await refreshSyncQueue();}catch(e:any){setSyncMessage(e.message||'Review failed.');}};
  const bulkReviewSync = async (decision:'approve'|'reject') => { if(!selectedSyncIds.length||bulkReviewBusy)return; if(!window.confirm(`${decision==='approve'?'Approve':'Reject'} review for ${selectedSyncIds.length} selected queue item(s)? This records review only; it will not execute transactions.`))return; setBulkReviewBusy(true); try{const r=await apiFetch('/api/sync-queue/bulk-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision,ids:selectedSyncIds})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Bulk review failed');setSyncMessage(`Bulk review recorded for ${d.reviewed} items. No transactions were executed.`);setSelectedSyncIds([]);await refreshSyncQueue();}catch(e:any){setSyncMessage(e.message||'Bulk review failed.');}finally{setBulkReviewBusy(false);}};
  const toggleSyncSelection=(id:string,checked:boolean)=>setSelectedSyncIds(prev=>checked?[...prev,id]:prev.filter(x=>x!==id));
  const selectAllReviewable=()=>setSelectedSyncIds(syncItems.filter(item=>['queued','conflict'].includes(item.status)).map(item=>item.id));
  useEffect(()=>{if(tab==='sync'&&serverConnected){void refreshSyncQueue();}},[tab,serverConnected,businessId]);
  useEffect(() => {
    if (!serverConnected || !storageLoaded) return;
    const pending = journal.filter(j => j.syncStatus !== 'sent' && j.status !== 'reviewed');
    if (pending.length) void retryLocalJournal();
  // Retry when connectivity/server mode becomes available or a local note is added.
  }, [serverConnected, storageLoaded, journal.length]);
  useEffect(() => {
    const retry = () => { if (navigator.onLine) void retryLocalJournal(); };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [serverConnected, journal]);
  const exportData = () => {
    const blob = new Blob([JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), businessId: businessId ?? null, businessName: shopName, branches, transfers, staff, offlineJournal: journal, caveat: 'Local workspace data only. This export is not a server backup or an operational inventory ledger.' }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'voicedesk-network-workspace.json'; a.click(); URL.revokeObjectURL(url);
  };
  const importWorkspaceBackup = async (file?: File) => {
    if (!file) return;
    setBackupMessage('');
    if (file.size > 2 * 1024 * 1024) { setBackupMessage('Import rejected: file exceeds the 2 MB limit.'); return; }
    try {
      const parsed = JSON.parse(await file.text());
      const checked = validateNetworkWorkspaceBackup(parsed, businessId ?? null);
      if (!checked.valid || !checked.payload) { setBackupMessage(`Import rejected: ${checked.errors.join(' ')}`); return; }
      const payload = checked.payload;
      const preview = `Restore local workspace?\n\nBranches: ${payload.branches.length}\nTransfers: ${payload.transfers.length}\nTeam profiles: ${payload.staff.length}\nOffline notes: ${payload.offlineJournal.length}\n\nThis only replaces this browser's local workspace. Server records are not changed.`;
      if (!window.confirm(preview)) { setBackupMessage('Import cancelled; current workspace unchanged.'); return; }
      setBranches(payload.branches as Branch[]);
      setTransfers(payload.transfers as Transfer[]);
      setStaff(payload.staff as StaffEntry[]);
      setJournal(payload.offlineJournal as JournalItem[]);
      setFromId((payload.branches[0] as Branch)?.id ?? '');
      setToId((payload.branches[1] as Branch)?.id ?? '');
      setStaffBranch((payload.branches[0] as Branch)?.id ?? '');
      setBackupMessage('Local workspace restored from validated file. Server records were not changed.');
    } catch { setBackupMessage('Import rejected: file is not valid JSON or could not be read.'); }
  };
  const tabs = [{ id: 'branches' as const, label: 'Branch Network', icon: Building2 }, { id: 'transfers' as const, label: 'Stock Transfers', icon: ArrowLeftRight }, { id: 'roles' as const, label: 'Team & Roles', icon: Users }, { id: 'offline' as const, label: 'Offline Journal', icon: CloudOff }, { id: 'sync' as const, label: 'Sync Review Queue', icon: Clock3 }, { id: 'advanced' as const, label: 'Stock, Analytics & Audit', icon: Package }];
  const branchNameOf = (id: string) => branches.find(b => b.id === id)?.name ?? 'Unknown branch';
  return <div className="space-y-5">
    <div className={`rounded-xl border p-3 text-xs ${serverConnected?'border-emerald-200 bg-emerald-50 text-emerald-800':'border-amber-200 bg-amber-50 text-amber-800'}`}><strong>{serverConnected?'Server-connected mode':'Local fallback mode'}</strong> · {serverMessage}{storageWarning&&` · ${storageWarning}`}</div>
    <div className="rounded-3xl bg-gradient-to-br from-slate-950 via-[#123d3a] to-teal-700 p-6 md:p-8 text-white shadow-xl"><div className="flex items-start justify-between gap-3"><div><div className="text-xs uppercase tracking-[.2em] font-bold text-teal-200">Network Operations · Phase 7–9</div><h1 className="text-2xl md:text-3xl font-semibold mt-3">Network & Continuity Studio</h1><p className="mt-2 max-w-2xl text-sm text-teal-50/80">Organize branches, plan transfers, maintain team rosters and keep a local action journal.</p></div><div className="rounded-2xl bg-white/10 p-3"><Building2 size={28}/></div></div><div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">{[{label:'Branches',value:branches.length},{label:'Transfer requests',value:transfers.filter(t=>!['received','cancelled'].includes(t.status)).length},{label:'Team profiles',value:staff.length},{label:'Queued notes',value:journal.filter(j=>j.status==='queued').length}].map(k=><div key={k.label} className="rounded-2xl border border-white/10 bg-white/10 p-3"><div className="text-xs text-teal-100/70">{k.label}</div><div className="mt-1 text-xl font-semibold">{k.value}</div></div>)}</div></div>
    {storageWarning && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{storageWarning}</div>}
    <div className="flex flex-wrap gap-2">{tabs.map(t=>{const Icon=t.icon; return <button key={t.id} onClick={()=>setTab(t.id)} className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium border ${tab===t.id?'bg-teal-700 text-white border-teal-700':'bg-white text-slate-600 border-slate-200 hover:border-teal-300'}`}><Icon size={16}/>{t.label}</button>})}<button onClick={exportData} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"><Download size={16}/> Export workspace</button><button onClick={()=>backupInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">Import workspace</button><input ref={backupInputRef} type="file" accept="application/json,.json" className="hidden" onChange={e=>{const f=e.target.files?.[0];void importWorkspaceBackup(f);e.currentTarget.value='';}} /></div>{backupMessage&&<div role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">{backupMessage}</div>}
    {tab==='advanced' && <NetworkOperationsAdvanced />}
    {tab==='branches' && <div className="grid xl:grid-cols-[1.15fr_.85fr] gap-4"><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold text-slate-900">Branch directory</h2><p className="text-xs text-slate-500 mt-1">{serverConnected?'Branch directory is loaded from the authenticated server API.':'Branch records are stored locally in this browser and scoped by selected business.'}</p><div className="mt-4 space-y-2">{branches.map(b=><div key={b.id} className="flex justify-between gap-3 rounded-xl border border-slate-100 p-3"><div><div className="font-medium text-slate-800">{b.name} {b.isMain&&<span className="text-xs text-teal-700">· Main</span>}</div><div className="text-xs text-slate-500">{b.city||'City not set'} · Added {new Date(b.createdAt).toLocaleDateString()}</div></div>{!b.isMain&&!serverConnected&&<button title="Remove local branch" onClick={()=>{setBranches(p=>p.filter(x=>x.id!==b.id));setTransfers(p=>p.filter(t=>t.fromId!==b.id&&t.toId!==b.id));setStaff(p=>p.filter(s=>s.branchId!==b.id));}} className="text-slate-400 hover:text-rose-600"><Trash2 size={16}/></button>}</div>)}</div></section><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold">Add branch</h2><div className="mt-3 space-y-2"><input value={branchName} onChange={e=>setBranchName(e.target.value)} placeholder="Branch name" className="w-full rounded-xl border p-3 text-sm"/><input value={branchCity} onChange={e=>setBranchCity(e.target.value)} placeholder="City / area" className="w-full rounded-xl border p-3 text-sm"/><button onClick={addBranch} disabled={!branchName.trim()} className="rounded-xl bg-teal-700 text-white px-4 py-2.5 text-sm disabled:opacity-40"><Plus size={16} className="inline mr-1"/> Add branch</button></div><div className="mt-5 rounded-xl bg-slate-50 p-3 text-sm"><div className="flex items-center gap-2 font-medium text-slate-700"><Package size={16}/> Current workspace snapshot</div><div className="grid grid-cols-2 gap-2 mt-3"><div><span className="text-xs text-slate-500">Loaded sales</span><div className="font-semibold">{formatINR(recordedSales)}</div></div><div><span className="text-xs text-slate-500">Loaded low stock</span><div className="font-semibold">{lowStockCount} items</div></div></div><p className="text-xs text-amber-700 mt-3">Figures are workspace-level totals—not separated by branch. Branch-level analytics are not available.</p></div></section></div>}
    {tab==='transfers' && <div className="grid xl:grid-cols-[.8fr_1.2fr] gap-4"><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold">Create transfer request</h2><p className="text-xs text-slate-500 mt-1">Local planning workflow. No inventory is changed or reserved.</p><div className="mt-4 space-y-2"><label className="block text-xs text-slate-500">From branch<select value={fromId} onChange={e=>setFromId(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 text-sm">{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label className="block text-xs text-slate-500">To branch<select value={toId} onChange={e=>setToId(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 text-sm">{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label className="block text-xs text-slate-500">Product<select value={productId} onChange={e=>setProductId(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 text-sm">{inventory.map(p=><option key={p.id} value={p.id}>{p.name} · loaded qty {p.stockQty}</option>)}</select></label><label className="block text-xs text-slate-500">Quantity<input type="number" min="1" step="1" value={qty} onChange={e=>setQty(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 text-sm"/></label><textarea value={transferNote} onChange={e=>setTransferNote(e.target.value)} placeholder="Optional note" rows={2} className="w-full rounded-xl border p-2.5 text-sm"/><button onClick={createTransfer} disabled={!productId||!fromId||!toId||fromId===toId||!Number.isInteger(Number(qty))||Number(qty)<=0} className="w-full rounded-xl bg-teal-700 text-white py-2.5 text-sm disabled:opacity-40">Create request</button></div></section><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold">Transfer workflow</h2><div className="mt-3 space-y-3">{transfers.length===0?<div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">No transfer requests yet.</div>:transfers.map(t=><div key={t.id} className="rounded-xl border border-slate-200 p-3"><div className="flex flex-wrap justify-between gap-2"><div><div className="font-medium text-slate-800">{t.productName} · {t.qty} units</div><div className="text-xs text-slate-500 mt-1">{branchNameOf(t.fromId)} → {branchNameOf(t.toId)}</div>{t.note&&<p className="text-xs text-slate-500 mt-1">{t.note}</p>}</div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{statusLabels[t.status]}</span></div><div className="text-[11px] text-slate-400 mt-2">Updated {new Date(t.updatedAt).toLocaleString()}</div><div className="flex flex-wrap gap-2 mt-3">{t.status==='requested'&&<button onClick={()=>transitionTransfer(t.id,'approved')} className="rounded-lg bg-teal-50 text-teal-800 px-3 py-1.5 text-xs">Approve</button>}{t.status==='approved'&&<button onClick={()=>transitionTransfer(t.id,'dispatched')} className="rounded-lg bg-blue-50 text-blue-800 px-3 py-1.5 text-xs">Mark dispatched</button>}{t.status==='dispatched'&&<button onClick={()=>transitionTransfer(t.id,'received')} className="rounded-lg bg-emerald-50 text-emerald-800 px-3 py-1.5 text-xs">Confirm received</button>}{['requested','approved'].includes(t.status)&&<button onClick={()=>transitionTransfer(t.id,'cancelled')} className="rounded-lg bg-rose-50 text-rose-700 px-3 py-1.5 text-xs">Cancel</button>}</div></div>)}</div></section></div>}
    {tab==='roles' && <div className="grid xl:grid-cols-2 gap-4"><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold">Local team directory</h2><p className="text-xs text-slate-500 mt-1">Roster labels only; no app permissions are enforced by these records.</p><div className="mt-4 grid sm:grid-cols-2 gap-2"><input value={staffName} onChange={e=>setStaffName(e.target.value)} placeholder="Staff name" className="rounded-xl border p-2.5 text-sm"/><select value={staffRole} onChange={e=>setStaffRole(e.target.value as StaffEntry['role'])} className="rounded-xl border p-2.5 text-sm">{['Owner','Manager','Staff','Accountant'].map(r=><option key={r}>{r}</option>)}</select><select value={staffBranch} onChange={e=>setStaffBranch(e.target.value)} className="rounded-xl border p-2.5 text-sm">{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><input value={staffContact} onChange={e=>setStaffContact(e.target.value)} placeholder="Optional contact / note" className="rounded-xl border p-2.5 text-sm"/></div><button onClick={addStaff} disabled={!staffName.trim()} className="mt-3 rounded-xl bg-teal-700 text-white px-4 py-2 text-sm disabled:opacity-40">Add profile</button><div className="mt-4 space-y-2">{staff.map(s=><div key={s.id} className="flex items-center justify-between gap-3 rounded-xl border p-3"><div><div className="font-medium text-sm">{s.name}</div><div className="text-xs text-slate-500">{s.role} · {branchNameOf(s.branchId)}{s.contact?` · ${s.contact}`:''}</div></div><button onClick={()=>setStaff(p=>p.filter(x=>x.id!==s.id))} className="text-slate-400 hover:text-rose-600"><Trash2 size={16}/></button></div>)}</div></section><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold flex items-center gap-2"><ShieldCheck size={18}/> Suggested role matrix</h2><p className="text-xs text-amber-700 mt-1">Guidance only—must be implemented and enforced server-side before production use.</p><div className="mt-4 space-y-3">{roleMatrix.map(r=><div key={r.role} className="rounded-xl border p-3"><div className="font-medium text-slate-800">{r.role}</div><p className="text-sm text-slate-600 mt-1">{r.access}</p><p className="text-xs text-slate-400 mt-1">{r.note}</p></div>)}</div></section></div>}
    {tab==='offline' && <div className="grid xl:grid-cols-[.8fr_1.2fr] gap-4"><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold flex items-center gap-2"><CloudOff size={18}/> Offline journal</h2><p className="text-xs text-slate-500 mt-1">Queue notes and reminders locally for later review. This is not a transaction sync engine.</p><div className="mt-3 space-y-2"><input value={journalTitle} onChange={e=>setJournalTitle(e.target.value)} placeholder="Action / reminder title" className="w-full rounded-xl border p-2.5 text-sm"/><textarea value={journalNote} onChange={e=>setJournalNote(e.target.value)} placeholder="Context, checklist or next steps" rows={3} className="w-full rounded-xl border p-2.5 text-sm"/><button onClick={addJournal} disabled={!journalTitle.trim()} className="rounded-xl bg-teal-700 text-white px-4 py-2 text-sm disabled:opacity-40">Queue note</button></div><div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600"><div className="flex gap-2 items-center font-medium"><Clock3 size={15}/> Local persistence status</div><p className="mt-1">Notes and branch workspace are saved to browser storage when available. Local notes can retry sending to the server review queue when connectivity returns; this is not automatic financial or stock transaction replay.</p></div></section><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold">Queued notes</h2><div className="mt-3 space-y-2">{journal.length===0?<div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">No queued notes.</div>:journal.map(j=><div key={j.id} className="rounded-xl border p-3"><div className="flex justify-between gap-2"><div className="font-medium text-sm">{j.title}</div><span className="text-xs text-amber-700">{j.status==='reviewed'?'Reviewed':j.syncStatus==='sent'?'Sent to server queue':j.syncStatus==='failed'?'Retry needed':'Queued locally'}</span></div>{j.note&&<p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{j.note}</p>}<div className="text-xs text-slate-400 mt-2">{new Date(j.createdAt).toLocaleString()}</div><div className="flex gap-2 mt-2">{j.syncStatus==='failed'&&<button onClick={()=>void sendJournalNote(j)} className="rounded-lg bg-amber-50 text-amber-800 px-3 py-1.5 text-xs">Retry send</button>}<button onClick={()=>setJournal(p=>p.map(x=>x.id===j.id?{...x,status:'reviewed'}:x))} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs">Mark reviewed</button><button onClick={()=>setJournal(p=>p.filter(x=>x.id!==j.id))} className="rounded-lg bg-rose-50 text-rose-700 px-3 py-1.5 text-xs">Delete</button></div></div>)}</div></section></div>}
    {tab==='sync' && <div className="grid xl:grid-cols-[.75fr_1.25fr] gap-4"><section className="rounded-2xl border bg-white p-4"><h2 className="font-semibold flex items-center gap-2"><Clock3 size={18}/> Server sync review queue</h2><p className="text-xs text-slate-500 mt-1">Durable, authenticated queue metadata with idempotent operation IDs and stale-revision conflict marking. This does not replay sales, stock or payment transactions.</p><div className="mt-3 space-y-2"><input value={syncTitle} onChange={e=>setSyncTitle(e.target.value)} placeholder="Queue note title" className="w-full rounded-xl border p-2.5 text-sm"/><textarea value={syncNote} onChange={e=>setSyncNote(e.target.value)} placeholder="Offline context / details" rows={3} className="w-full rounded-xl border p-2.5 text-sm"/><button onClick={queueSyncNote} disabled={!serverConnected||!syncTitle.trim()} className="rounded-xl bg-teal-700 text-white px-4 py-2 text-sm disabled:opacity-40">Send note to server queue</button><button onClick={refreshSyncQueue} className="ml-2 rounded-xl border px-4 py-2 text-sm">Refresh queue</button><button onClick={()=>void retryLocalJournal()} className="ml-2 rounded-xl border px-4 py-2 text-sm">Retry local notes</button></div><div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Revision: {syncRevision} · {syncMessage||'Queue status will appear after refresh.'}</div></section><section className="rounded-2xl border bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Server queue entries</h2><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-800">Conflicts: {syncConflicts.total}</span></div>{syncConflicts.total>0&&<p className="mt-1 text-xs text-amber-700">{syncConflicts.byOperation.map((x:any)=>`${x.operationType}: ${x.count}`).join(' · ')} — manual review required.</p>}<div className="mt-3 flex flex-wrap items-center gap-2"><button onClick={selectAllReviewable} className="rounded-lg border px-3 py-1.5 text-xs">Select all pending</button><button onClick={()=>setSelectedSyncIds([])} className="rounded-lg border px-3 py-1.5 text-xs">Clear selection</button><span className="text-xs text-slate-500">{selectedSyncIds.length} selected</span><button disabled={!selectedSyncIds.length||bulkReviewBusy} onClick={()=>void bulkReviewSync('approve')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs text-white disabled:opacity-40">Bulk approve review</button><button disabled={!selectedSyncIds.length||bulkReviewBusy} onClick={()=>void bulkReviewSync('reject')} className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs text-white disabled:opacity-40">Bulk reject</button></div><div className="mt-3 space-y-2">{syncItems.length===0?<div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">No server queue items loaded. Refresh when server mode is connected.</div>:syncItems.map(item=><div key={item.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2">{['queued','conflict'].includes(item.status)&&<label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={selectedSyncIds.includes(item.id)} onChange={e=>toggleSyncSelection(item.id,e.target.checked)}/>Select</label>}<strong className="text-sm">{item.operationType} · {item.status}</strong></div><span className="text-xs text-slate-500">Base {item.baseRevision} / server {item.serverRevision}</span></div>{item.conflictReason&&<p className="mt-1 text-xs text-amber-700">{item.conflictReason}</p>}<pre className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 text-xs">{JSON.stringify(item.payload,null,2)}</pre>{['queued','conflict'].includes(item.status)&&<div className="mt-2 flex gap-2"><button onClick={()=>reviewSyncItem(item.id,'approve')} className="rounded-lg bg-emerald-50 text-emerald-700 px-3 py-1.5 text-xs">Mark reviewed / approve</button><button onClick={()=>reviewSyncItem(item.id,'reject')} className="rounded-lg bg-rose-50 text-rose-700 px-3 py-1.5 text-xs">Reject</button></div>}<div className="mt-2 text-[11px] text-slate-400">{item.createdAt?new Date(item.createdAt).toLocaleString():''}</div></div>)}</div></section></div>}
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600"><strong className="text-slate-800">Scope / integration disclosure:</strong> {serverConnected?'Branch directory and transfer workflow are server-backed. Dispatch deducts source branch stock and receiving adds destination branch stock in branch inventory; this does not mutate the legacy global stock counter. Team roster and local note copies remain browser-local; notes can be retried to the server review queue when connected; branch analytics are not implemented.':'Branch records are stored locally in this browser. Transfer workflow is planning only: no inventory is changed or reserved, does not deduct source stock, and does not sync across devices. There is no automatic server sync in local fallback. Server mode is available after migration 0003 and authenticated database setup. Team roster and offline journal are local; analytics are not branch-separated.'}</div>
  </div>;
}
