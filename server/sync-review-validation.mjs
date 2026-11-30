const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export function validateBulkReview(body) {
  const errors=[];
  if(!object(body)) return {valid:false,errors:['Request body must be an object.']};
  const keys=Object.keys(body); const extra=keys.filter(k=>!['decision','ids'].includes(k));
  if(extra.length) errors.push(`Unknown fields: ${extra.join(', ')}`);
  if(!['approve','reject'].includes(body.decision)) errors.push('decision must be approve or reject.');
  if(!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>50) errors.push('ids must contain 1 to 50 queue IDs.');
  if(Array.isArray(body.ids)) {
    if(body.ids.some(id=>typeof id!=='string'||id.trim().length<8||id.length>80)) errors.push('Every ID must be a valid string between 8 and 80 characters.');
    if(new Set(body.ids).size!==body.ids.length) errors.push('Duplicate queue IDs are not allowed.');
  }
  return {valid:errors.length===0,errors};
}
