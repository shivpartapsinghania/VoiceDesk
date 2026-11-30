export const BACKUP_TABLES=['businesses','business_memberships','customers','products','sales','sale_items','payments','ledger_entries','expenses','stock_movements','transaction_audit_records','vd_branches','vd_branch_inventory','vd_stock_transfers','vd_audit_events','vd_notifications','vd_sync_operations','vd_suppliers','vd_supplier_ledger','vd_purchase_orders','vd_purchase_order_items','vd_credit_reminders','vd_offline_ops'];
export const REQUIRED_BACKUP_TABLES=['businesses','customers','products','sales','expenses','vd_branches','vd_branch_inventory','vd_suppliers','vd_supplier_ledger','vd_purchase_orders','vd_purchase_order_items'];
const record=(v)=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function validateBackupStructure(payload,businessId,calculatedChecksum){
 const errors=[]; if(!record(payload))return {valid:false,errors:['Backup payload must be an object.'],checks:{}};
 const tables=payload.tables; if(!record(tables))return {valid:false,errors:['Tables object is missing.'],checks:{}};
 const unsupported=Object.keys(tables).filter(t=>!BACKUP_TABLES.includes(t));if(unsupported.length)errors.push(`Unsupported tables: ${unsupported.join(', ')}`);
 const missing=REQUIRED_BACKUP_TABLES.filter(t=>!Array.isArray(tables[t]));if(missing.length)errors.push(`Required tables missing: ${missing.join(', ')}`);
 const invalid=Object.keys(tables).filter(t=>!Array.isArray(tables[t]));if(invalid.length)errors.push(`Non-array table values: ${invalid.join(', ')}`);
 const mismatch=payload.businessId!==businessId;if(mismatch)errors.push('Business scope does not match active business.');
 const version=Number(payload.schemaVersion);const versionOk=Number.isInteger(version)&&version>=2&&version<=3;if(!versionOk)errors.push('Unsupported schema version.');
 let duplicates=[];let crossScope=[];let rowsTooLarge=[];
 for(const [table,rows] of Object.entries(tables))if(Array.isArray(rows)){
  if(rows.length>100000)errors.push(`${table} exceeds 100,000 row limit.`);
  const seen=new Set();for(let i=0;i<rows.length;i++){const row=rows[i];if(!record(row)){errors.push(`${table}[${i}] must be an object.`);continue;}if(JSON.stringify(row).length>50000)rowsTooLarge.push(`${table}[${i}]`);
   if(['businesses'].includes(table)){if(row.id!==businessId)crossScope.push(`${table}[${i}]`)}
   else if(table==='vd_purchase_order_items'){} // Scope is verified through purchase_id below.
   else if(row.business_id!==undefined&&row.business_id!==businessId)crossScope.push(`${table}[${i}]`);
   const id=row.id;if(typeof id==='string'&&id){if(seen.has(id))duplicates.push(`${table}:${id}`);seen.add(id)}
  }
 }
 if(duplicates.length)errors.push(`Duplicate row IDs: ${duplicates.slice(0,20).join(', ')}`);
 if(crossScope.length)errors.push(`Cross-business rows: ${crossScope.slice(0,20).join(', ')}`);
 if(rowsTooLarge.length)errors.push(`Oversized records: ${rowsTooLarge.slice(0,20).join(', ')}`);
 const purchases=new Set((Array.isArray(tables.vd_purchase_orders)?tables.vd_purchase_orders:[]).map(r=>r?.id));
 const orphanItems=(Array.isArray(tables.vd_purchase_order_items)?tables.vd_purchase_order_items:[]).filter(r=>!purchases.has(r?.purchase_id));if(orphanItems.length)errors.push('Purchase-order items reference missing or out-of-scope orders.');
 const checksumOk=payload.manifest?.sha256===calculatedChecksum;if(!checksumOk)errors.push('Checksum does not match manifest.');
 const manifestNames=payload.manifest?.tableNames;if(Array.isArray(manifestNames)){const namesOk=BACKUP_TABLES.every(t=>manifestNames.includes(t))&&manifestNames.length===BACKUP_TABLES.length;if(!namesOk)errors.push('Manifest table list does not match supported table set.');}
 const rowCounts=payload.manifest?.rowCounts;if(record(rowCounts)){for(const [t,rows] of Object.entries(tables))if(Array.isArray(rows)&&rowCounts[t]!==rows.length)errors.push(`Manifest row count mismatch for ${t}.`)}
 return {valid:errors.length===0,errors,checks:{schemaVersionSupported:versionOk,businessScopeMatches:!mismatch,requiredTablesPresent:missing.length===0,allTableValuesAreArrays:invalid.length===0,checksumMatches:checksumOk,duplicateIdsAbsent:duplicates.length===0,rowsBusinessScoped:crossScope.length===0,purchaseItemsScoped:orphanItems.length===0,manifestCountsMatch:record(rowCounts)}};
}
