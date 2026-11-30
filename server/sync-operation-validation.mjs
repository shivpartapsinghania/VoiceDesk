const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cleanText = (v, max=160) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max;
const positive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const money = (v) => positive(v) && v <= 1_000_000_000 && Number.isInteger(Math.round(v*100));
const iso = (v) => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));
const allowedKeys = {
 note: ['title','note','createdAt'],
 stock_adjustment: ['productId','sku','productName','quantity','direction','reason','createdAt'],
 sale_draft: ['customerId','customerName','items','total','paidAmount','paymentMode','createdAt'],
 payment_draft: ['customerId','customerName','amount','paymentMode','reference','createdAt'],
 expense_draft: ['category','description','amount','paymentMode','createdAt'],
};
export const SYNC_OPERATION_TYPES = Object.keys(allowedKeys);
export function validateSyncOperation(type, payload) {
 const errors=[];
 if(!SYNC_OPERATION_TYPES.includes(type)) return {valid:false,errors:['Unsupported operation type.']};
 if(!object(payload)) return {valid:false,errors:['Payload must be a plain object.']};
 if(JSON.stringify(payload).length>16000) errors.push('Payload exceeds 16 KB limit.');
 const unknown=Object.keys(payload).filter(k=>!allowedKeys[type].includes(k));
 if(unknown.length) errors.push(`Unknown payload fields: ${unknown.slice(0,10).join(', ')}`);
 const required=(field,fn,msg)=>{if(!fn(payload[field]))errors.push(`${field}: ${msg}`)};
 if(type==='note'){
  required('title',v=>cleanText(v,120),'must be a non-empty string up to 120 characters');
  required('note',v=>cleanText(v,4000),'must be a non-empty string up to 4,000 characters');
  if(payload.createdAt!==undefined)required('createdAt',iso,'must be a valid date string');
 }
 if(type==='stock_adjustment'){
  required('productId',v=>cleanText(v,120),'must be a valid ID');
  required('quantity',v=>positive(v)&&v<=1000000,'must be positive and at most 1,000,000');
  required('direction',v=>['increase','decrease'].includes(v),'must be increase or decrease');
  required('reason',v=>cleanText(v,300),'must include a reason');
  for(const f of ['sku','productName'])if(payload[f]!==undefined)required(f,v=>cleanText(v,160),'must be a non-empty string');
  if(payload.createdAt!==undefined)required('createdAt',iso,'must be a valid date string');
 }
 if(type==='sale_draft'){
  required('items',v=>Array.isArray(v)&&v.length>=1&&v.length<=100,'must contain 1 to 100 items');
  if(Array.isArray(payload.items))payload.items.forEach((item,i)=>{
   if(!object(item)){errors.push(`items[${i}] must be an object`);return}
   const permitted=['productId','productName','quantity','unitPrice','lineTotal'];
   const extra=Object.keys(item).filter(k=>!permitted.includes(k));if(extra.length)errors.push(`items[${i}] has unsupported fields`);
   if(!cleanText(item.productId,120))errors.push(`items[${i}].productId is required`);
   if(!positive(item.quantity)||item.quantity>100000)errors.push(`items[${i}].quantity must be positive`);
   if(!money(item.unitPrice))errors.push(`items[${i}].unitPrice must be valid`);
   if(item.lineTotal!==undefined&&!money(item.lineTotal))errors.push(`items[${i}].lineTotal must be valid`);
  });
  required('total',money,'must be a valid positive monetary value');
  required('paidAmount',v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=payload.total,'must be between zero and total');
  required('paymentMode',v=>['cash','upi','bank','card','credit','mixed','other'].includes(v),'must be a supported payment mode');
  for(const f of ['customerId','customerName'])if(payload[f]!==undefined)required(f,v=>cleanText(v,160),'must be a non-empty string');
  if(payload.createdAt!==undefined)required('createdAt',iso,'must be a valid date string');
 }
 if(type==='payment_draft'){
  required('amount',money,'must be a valid positive monetary value');
  required('paymentMode',v=>['cash','upi','bank','card','other'].includes(v),'must be a supported payment mode');
  for(const f of ['customerId','customerName','reference'])if(payload[f]!==undefined)required(f,v=>cleanText(v,160),'must be a non-empty string');
  if(payload.createdAt!==undefined)required('createdAt',iso,'must be a valid date string');
 }
 if(type==='expense_draft'){
  required('category',v=>cleanText(v,100),'must be a category');
  required('description',v=>cleanText(v,300),'must be a description');
  required('amount',money,'must be a valid positive monetary value');
  required('paymentMode',v=>['cash','upi','bank','card','other'].includes(v),'must be a supported payment mode');
  if(payload.createdAt!==undefined)required('createdAt',iso,'must be a valid date string');
 }
 return {valid:errors.length===0,errors};
}
