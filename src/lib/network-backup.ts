export type NetworkWorkspaceBackup = {
  schemaVersion: 1;
  businessId: string | null;
  exportedAt?: string;
  branches: unknown[];
  transfers: unknown[];
  staff: unknown[];
  offlineJournal: unknown[];
};

export type NetworkBackupValidation = {
  valid: boolean;
  errors: string[];
  payload?: NetworkWorkspaceBackup;
};

const MAX_RECORDS = 5000;
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));

const hasUniqueIds = (rows: unknown[], label: string, errors: string[]) => {
  const ids = rows.filter(isRecord).map((row) => row.id).filter((id): id is string => typeof id === 'string');
  if (new Set(ids).size !== ids.length) errors.push(`${label} contains duplicate IDs.`);
};
const boundedString = (value: unknown, max = 500): value is string => typeof value === 'string' && value.length <= max;

export function validateNetworkWorkspaceBackup(value: unknown, currentBusinessId: string | null): NetworkBackupValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return { valid: false, errors: ['Backup must be a JSON object.'] };
  if (value.schemaVersion !== undefined && value.schemaVersion !== 1) errors.push('Unsupported workspace backup version.');
  if (value.businessId !== (currentBusinessId ?? null)) errors.push('Backup belongs to a different business workspace.');
  for (const key of ['branches', 'transfers', 'staff', 'offlineJournal'] as const) {
    if (!Array.isArray(value[key])) errors.push(`${key} must be an array.`);
    else if (value[key].length > MAX_RECORDS) errors.push(`${key} exceeds the ${MAX_RECORDS} record safety limit.`);
    else if (value[key].some((row) => !isRecord(row))) errors.push(`${key} contains an invalid record.`);
  }
  if (!Array.isArray(value.branches) || value.branches.length === 0) errors.push('Backup must include at least one branch.');
  else {
    if (value.branches.some((row) => !isRecord(row) || !boundedString(row.id, 200) || !boundedString(row.name, 200) || !boundedString(row.city ?? '', 200))) errors.push('Branch records must include valid string IDs and names.');
    hasUniqueIds(value.branches, 'Branches', errors);
  }
  if (Array.isArray(value.transfers)) {
    if (value.transfers.some((row) => !isRecord(row) || !boundedString(row.id, 200) || !boundedString(row.fromId, 200) || !boundedString(row.toId, 200) || !boundedString(row.productId, 200) || !boundedString(row.productName, 300) || !Number.isFinite(row.qty) || Number(row.qty) <= 0 || !['requested', 'approved', 'dispatched', 'received', 'cancelled'].includes(String(row.status)))) errors.push('Transfer records are malformed.');
    hasUniqueIds(value.transfers, 'Transfers', errors);
    if (Array.isArray(value.branches)) {
      const branchIds = new Set(value.branches.filter(isRecord).map((row) => row.id).filter((id): id is string => typeof id === 'string'));
      if (value.transfers.some((row) => isRecord(row) && (!branchIds.has(String(row.fromId)) || !branchIds.has(String(row.toId))))) errors.push('Transfers must reference branches included in this backup.');
    }
  }
  if (Array.isArray(value.staff)) {
    if (value.staff.some((row) => !isRecord(row) || !boundedString(row.id, 200) || !boundedString(row.name, 200) || !['Owner', 'Manager', 'Staff', 'Accountant'].includes(String(row.role)) || !boundedString(row.branchId, 200) || !boundedString(row.contact ?? '', 500))) errors.push('Team records are malformed.');
    hasUniqueIds(value.staff, 'Team', errors);
    if (Array.isArray(value.branches)) {
      const branchIds = new Set(value.branches.filter(isRecord).map((row) => row.id).filter((id): id is string => typeof id === 'string'));
      if (value.staff.some((row) => isRecord(row) && !branchIds.has(String(row.branchId)))) errors.push('Team records must reference a branch included in this backup.');
    }
  }
  if (Array.isArray(value.offlineJournal)) {
    if (value.offlineJournal.some((row) => !isRecord(row) || !boundedString(row.id, 200) || !boundedString(row.title, 300) || !boundedString(row.note ?? '', 5000) || !['queued', 'reviewed'].includes(String(row.status)) || (row.syncStatus !== undefined && !['local', 'sent', 'failed'].includes(String(row.syncStatus))))) errors.push('Offline journal records are malformed.');
    hasUniqueIds(value.offlineJournal, 'Offline journal', errors);
  }
  if (errors.length) return { valid: false, errors };
  return {
    valid: true,
    errors: [],
    payload: {
      schemaVersion: 1,
      businessId: currentBusinessId ?? null,
      exportedAt: typeof value.exportedAt === 'string' ? value.exportedAt : undefined,
      branches: value.branches as unknown[],
      transfers: value.transfers as unknown[],
      staff: value.staff as unknown[],
      offlineJournal: value.offlineJournal as unknown[],
    },
  };
}
