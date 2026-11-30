import { useState } from 'react';
import { Bot, Send, Sparkles, User, AlertCircle, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import type { Customer, ExpenseRecord, InventoryItem, Transaction } from '../types/voicedesk.ts';

type ChatMessage = { role: 'user' | 'assistant'; text: string; suggestions?: string[] };
interface Props { customers: Customer[]; inventory: InventoryItem[]; transactions: Transaction[]; expenses: ExpenseRecord[]; shopName: string }
const starters = ['Aaj ki sales aur collection batao', 'Kaunse products low stock mein hain?', 'Customer udhaar ka summary do', 'Mere business ke liye 3 practical suggestions do'];
export function BusinessCopilotView({ customers, inventory, transactions, expenses, shopName }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(text = input) {
    const q = text.trim(); if (!q || busy) return;
    setInput(''); setError(''); setMessages((m) => [...m, { role: 'user', text: q }]); setBusy(true);
    try {
      const r = await apiFetch('/api/copilot/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q }) });
      const data = await r.json(); if (!r.ok) throw new Error(data.error || 'Copilot request failed');
      setMessages((m) => [...m, { role: 'assistant', text: data.answer, suggestions: data.suggestions }]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(false); }
  }
  const low = inventory.filter(i => i.stockQty <= i.lowStockThreshold);
  const due = customers.reduce((sum, c) => sum + c.outstandingUdhaar, 0);
  const recordedSales = transactions.filter(t => t.type !== 'settlement' && t.type !== 'reversal' && t.status !== 'reversed').reduce((sum,t)=>sum+t.totalAmount,0);
  return <div className="space-y-5">
    <div className="rounded-3xl bg-gradient-to-br from-[#102d2b] via-[#16423d] to-[#0e766e] p-6 md:p-8 text-white shadow-xl">
      <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-teal-200 text-xs uppercase tracking-[.18em] font-bold"><Sparkles size={15}/> VoiceDesk Intelligence</div><h1 className="text-2xl md:text-3xl font-semibold mt-3">Business Copilot</h1><p className="text-teal-50/80 mt-2 max-w-xl">Ask questions about {shopName}'s loaded business data. Get grounded summaries and practical next steps.</p></div><div className="rounded-2xl bg-white/10 p-3"><Bot size={28}/></div></div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">{[{l:'Recorded sales*',v:formatINR(recordedSales)},{l:'Customer dues',v:formatINR(due)},{l:'Low-stock items',v:String(low.length)},{l:'Products loaded',v:String(inventory.length)}].map(x=><div key={x.l} className="rounded-2xl bg-white/10 border border-white/10 p-3"><div className="text-xs text-teal-100/70">{x.l}</div><div className="text-lg font-semibold mt-1">{x.v}</div></div>)}</div><p className="text-[11px] text-teal-100/60 mt-3">*Loaded workspace data; not a profit calculation. AI answers may be incomplete—verify figures in source modules.</p>
    </div>
    <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-5">
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col min-h-[500px]"><div className="border-b border-slate-100 p-4 flex items-center gap-3"><div className="bg-teal-50 text-teal-700 rounded-xl p-2"><Bot size={20}/></div><div><h2 className="font-semibold text-slate-900">Ask your shop assistant</h2><p className="text-xs text-slate-500">AI insights · read-only mode</p></div></div>
      <div className="p-4 flex-1 space-y-4 overflow-y-auto max-h-[520px]">{messages.length===0?<div className="text-center py-12"><Bot className="mx-auto text-teal-600" size={40}/><h3 className="font-semibold text-slate-800 mt-3">What would you like to know?</h3><p className="text-sm text-slate-500 mt-1">Ask in Hindi, Hinglish or English.</p><div className="flex flex-wrap justify-center gap-2 mt-5">{starters.map(s=><button key={s} onClick={()=>send(s)} className="text-left text-sm rounded-xl border border-slate-200 px-3 py-2 hover:border-teal-400 hover:bg-teal-50 text-slate-700">{s}</button>)}</div></div>:messages.map((m,i)=><div key={i} className={`flex gap-2 ${m.role==='user'?'justify-end':''}`}><div className={`rounded-2xl px-4 py-3 max-w-[88%] text-sm whitespace-pre-wrap ${m.role==='user'?'bg-teal-700 text-white':'bg-slate-50 border border-slate-100 text-slate-800'}`}>{m.role==='assistant'&&<Bot size={15} className="inline mr-1 text-teal-600"/>}{m.text}{m.suggestions?.length? <div className="mt-3 flex flex-wrap gap-1.5">{m.suggestions.map((s,j)=><button key={j} onClick={()=>send(s)} className="text-xs rounded-lg border border-teal-200 bg-white px-2 py-1 text-teal-800 hover:bg-teal-50">{s}</button>)}</div>:null}</div><div className={`rounded-full w-7 h-7 flex items-center justify-center shrink-0 ${m.role==='user'?'bg-teal-100 text-teal-700':'bg-slate-100 text-slate-600'}`}>{m.role==='user'?<User size={14}/>:<Bot size={14}/>}</div></div>)}{busy&&<div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin"/> Checking business data and preparing response…</div>}</div>
      {error&&<div className="mx-4 mb-3 rounded-xl bg-rose-50 text-rose-700 p-3 text-sm flex gap-2"><AlertCircle size={16}/>{error}</div>}
      <form onSubmit={e=>{e.preventDefault();void send();}} className="p-3 border-t border-slate-100 flex gap-2"><input value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask about sales, stock, dues, expenses…" className="flex-1 min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-teal-200"/><button disabled={busy||!input.trim()} className="rounded-xl bg-teal-700 text-white px-4 disabled:opacity-50"><Send size={17}/></button></form></section>
      <aside className="space-y-4"><div className="rounded-2xl bg-white border border-slate-200 p-4"><h3 className="font-semibold text-slate-800">Data available to Copilot</h3><div className="mt-3 space-y-2 text-sm text-slate-600">{[['Transactions',transactions.length],['Customers',customers.length],['Inventory items',inventory.length],['Expense records',expenses.length],['Low stock alerts',low.length]].map(([l,v])=><div key={String(l)} className="flex justify-between"><span>{l}</span><strong className="text-slate-800">{v}</strong></div>)}</div></div><div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><h3 className="font-semibold text-amber-900 text-sm">Safety & accuracy</h3><ul className="text-xs text-amber-900/80 mt-2 space-y-1.5 list-disc pl-4"><li>Read-only assistant—does not execute purchases, refunds, payments or inventory changes.</li><li>AI suggestions are not financial, tax or legal advice.</li><li>Check the source screens before acting on recommendations.</li></ul></div></aside>
    </div>
  </div>;
}
