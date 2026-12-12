/**
 * Process chain predecessors (demo / regal nightly chain).
 * Keys and values are normalized uppercase job names.
 */
const PROCESS_CHAIN_PREDECESSORS = {
  Z_SD_REBATE_ACCRUAL: 'Z_PP_MRP_NIGHTLY',
  Z_FI_EC_CLEARING: 'Z_SD_REBATE_ACCRUAL',
  Z_EWM_REPLENISH: 'Z_PP_MRP_NIGHTLY',
  Z_SD_DUNNING_RUN: 'Z_FI_EC_CLEARING',
};

/** Schedule frequency for every background job (demo template). */
const JOB_FREQUENCY = {
  Z_PP_MRP_NIGHTLY: 'Daily',
  Z_SD_REBATE_ACCRUAL: 'Monthly',
  Z_FI_EC_CLEARING: 'Every 30 min',
  Z_EWM_REPLENISH: 'Every 2 hours',
  Z_SD_DUNNING_RUN: 'Weekly',
  Z_SD_BILLING_DAILY: 'Daily',
  Z_MM_GR_POSTING: 'Daily',
  Z_FI_AUTO_CLEARING: 'Daily',
  Z_EWM_WAVE_RELEASE: 'Daily',
  Z_IDOC_OUTBOUND_DISPATCH: 'Every 30 min',
  Z_WMS_INV_SNAPSHOT: 'Daily',
  Z_CO_PA_TRANSFER: 'Monthly',
  Z_MM_VENDOR_EVAL: 'Monthly',
  SAP_REORG_JOB: 'Weekly',
  RSNAST00: 'Daily',
  RDDIMPDP: 'Daily',
  Z_POS_SALES_EXTRACT: 'Daily',
  Z_MM_RESERVATION_CLOSE: 'Daily',
  Z_SD_AVAIL_CHECK: 'Every 30 min',
  Z_FI_BANK_STATEMENT: 'Daily',
  Z_PP_ORDER_CONFIRM: 'Daily',
  Z_EWM_PICK_CONFIRM: 'Every 2 hours',
  Z_SD_CREDIT_LIMIT: 'Daily',
  Z_MM_STO_RECEIPT: 'Daily',
  Z_FI_ASSET_DEPR: 'Monthly',
  Z_HR_TIME_TRANSFER: 'Daily',
  Z_CO_COST_ALLOC: 'Monthly',
  Z_SD_PRICE_UPDATE: 'Weekly',
  Z_MM_BATCH_REVAL: 'Monthly',
  Z_EWM_SLOT_ASSIGN: 'Daily',
  Z_FI_TAX_REPORT: 'Monthly',
  Z_PP_CAPACITY_LEVEL: 'Weekly',
  Z_IDOC_STATUS_REFRESH: 'Every 30 min',
  Z_MM_SLOW_MOVER: 'Weekly',
  Z_WM_TRANSFER_ORDER: 'Daily',
};

const CHAIN_JOB_NAMES = new Set([
  'Z_PP_MRP_NIGHTLY',
  'Z_SD_REBATE_ACCRUAL',
  'Z_FI_EC_CLEARING',
  'Z_EWM_REPLENISH',
  'Z_SD_DUNNING_RUN',
]);

const FREQUENCY_FALLBACKS = ['Daily', 'Monthly', 'Weekly', 'Every 30 min', 'Every 2 hours'];

export function isProcessChainJob(jobName) {
  return CHAIN_JOB_NAMES.has(normalizeJobName(jobName));
}

export function getJobFrequency(jobName) {
  const key = normalizeJobName(jobName);
  if (JOB_FREQUENCY[key]) return JOB_FREQUENCY[key];
  // Stable fallback so every row still shows Daily / Monthly / etc.
  if (!key) return 'Daily';
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash + key.charCodeAt(i) * (i + 1)) % 997;
  return FREQUENCY_FALLBACKS[hash % FREQUENCY_FALLBACKS.length];
}

/** Canonical job name for UI (config table casing). */
export function displayProcessChainJobName(jobName) {
  const key = normalizeJobName(jobName);
  if (JOB_FREQUENCY[key] || CHAIN_JOB_NAMES.has(key)) return key;
  return String(jobName ?? '').trim() || '—';
}

export function normalizeJobName(jobName) {
  return String(jobName ?? '').trim().toUpperCase();
}

export function getProcessChainPredecessor(jobName) {
  const key = normalizeJobName(jobName);
  return PROCESS_CHAIN_PREDECESSORS[key] ?? null;
}

/** Display label for process-chain popup (Success / Failure / Running). */
export function toProcessChainStatusLabel(statusRaw) {
  const raw = String(statusRaw ?? '').trim().toUpperCase();
  if (raw === 'S' || raw === 'SUCCESS') return 'Success';
  if (raw === 'F' || raw === 'A' || raw === 'FAILED' || raw === 'FAILURE') return 'Failure';
  if (raw === 'P' || raw === 'R' || raw === 'RUNNING') return 'Running';
  return raw || '—';
}

const rowJobName = (row) => String(row?.JobName ?? row?.jobName ?? '').trim();

const rowStatusRaw = (row) => row?.JobStatus ?? row?.jobStatus;

const parseDateValueToMs = (val) => {
  if (val == null || val === '') return null;
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  const s = String(val);
  const m = s.match(/\/Date\((\d+)(?:[+-]\d+)?\)\//);
  if (m) return parseInt(m[1], 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
};

const applySapTimeToMs = (dateMs, timeStr) => {
  if (dateMs == null) return null;
  if (timeStr == null || String(timeStr).trim() === '') return dateMs;
  const t = String(timeStr).replace(/\D/g, '');
  if (t.length < 4) return dateMs;
  const h = parseInt(t.slice(0, 2), 10) || 0;
  const min = parseInt(t.slice(2, 4), 10) || 0;
  const sec = t.length >= 6 ? parseInt(t.slice(4, 6), 10) || 0 : 0;
  const d = new Date(dateMs);
  d.setHours(h, min, sec, 0);
  return d.getTime();
};

const rowExecutionMs = (row) => {
  const base =
    parseDateValueToMs(row?.ExecutionStartDate) ??
    parseDateValueToMs(row?.ScheduledStartDate) ??
    parseDateValueToMs(row?.ActualEndDate);
  if (base == null) return 0;
  const withTime =
    applySapTimeToMs(base, row?.ExecutionStartTime) ??
    applySapTimeToMs(base, row?.ScheduledStartTime) ??
    applySapTimeToMs(base, row?.ActualEndTime);
  return withTime ?? base;
};

/** Latest monitoring row for a job name (by execution timestamp). */
export function findLatestRowByJobName(allRows, jobName) {
  const target = normalizeJobName(jobName);
  if (!target || !Array.isArray(allRows)) return null;
  let best = null;
  let bestMs = -1;
  for (const row of allRows) {
    if (normalizeJobName(rowJobName(row)) !== target) continue;
    const ms = rowExecutionMs(row);
    if (ms >= bestMs) {
      bestMs = ms;
      best = row;
    }
  }
  return best;
}

export function statusForJobName(allRows, jobName) {
  const latest = findLatestRowByJobName(allRows, jobName);
  if (latest) return toProcessChainStatusLabel(rowStatusRaw(latest));
  return '—';
}

/** Root → … → clicked job (canonical names). */
export function buildOrderedChainJobNames(jobName) {
  const ordered = [];
  let cur = normalizeJobName(jobName);
  if (!cur) return ordered;
  while (cur) {
    ordered.unshift(displayProcessChainJobName(cur));
    const pred = getProcessChainPredecessor(cur);
    cur = pred ? normalizeJobName(pred) : null;
  }
  return ordered;
}

/** Status text in Process chain popup (Success / Failed). */
export function toChainModalStatusForRow(clickedRow, isClicked) {
  if (!isClicked) return 'Success';
  const label = toProcessChainStatusLabel(rowStatusRaw(clickedRow));
  if (label === 'Failure') return 'Failed';
  return label;
}

/**
 * Process-chain steps shown when a background job row is expanded.
 * Program names are the ABAP programs that run for that job.
 */
/** Neighbor programs above/below the expanded job (middle row uses the job name itself). */
const JOB_CHILD_NEIGHBORS = {
  Z_PP_MRP_NIGHTLY: {
    above: { programName: 'RMMRP000', frequency: 'Daily' },
    below: { programName: 'ZSD_REBATE_ACCRUAL', frequency: 'Monthly' },
  },
  Z_SD_REBATE_ACCRUAL: {
    above: { programName: 'RMMRP000', frequency: 'Daily' },
    below: { programName: 'ZFI_EC_CLEARING', frequency: 'Every 30 min' },
  },
  Z_FI_EC_CLEARING: {
    above: { programName: 'ZSD_REBATE_ACCRUAL', frequency: 'Monthly' },
    below: { programName: 'SAPF150D', frequency: 'Weekly' },
  },
  Z_EWM_REPLENISH: {
    above: { programName: 'RMMRP000', frequency: 'Daily' },
    below: { programName: 'ZEWM_WAVE_RELEASE', frequency: 'Daily' },
  },
  Z_SD_DUNNING_RUN: {
    above: { programName: 'ZFI_EC_CLEARING', frequency: 'Every 30 min' },
    below: { programName: 'SAPF150S', frequency: 'Weekly' },
  },
  Z_SD_BILLING_DAILY: {
    above: { programName: 'RV60SBAT', frequency: 'Daily' },
    below: { programName: 'RSNAST00', frequency: 'Daily' },
  },
  Z_MM_GR_POSTING: {
    above: { programName: 'RM07MLBD', frequency: 'Daily' },
    below: { programName: 'MB5B', frequency: 'Daily' },
  },
  Z_FI_AUTO_CLEARING: {
    above: { programName: 'SAPF124', frequency: 'Daily' },
    below: { programName: 'SAPF124E', frequency: 'Daily' },
  },
  Z_EWM_WAVE_RELEASE: {
    above: { programName: 'ZEWM_WAVE_PLAN', frequency: 'Daily' },
    below: { programName: 'ZEWM_PICK_CONFIRM', frequency: 'Every 2 hours' },
  },
  Z_IDOC_OUTBOUND_DISPATCH: {
    above: { programName: 'RSEOUT00', frequency: 'Every 30 min' },
    below: { programName: 'RBDAGAIN', frequency: 'Every 30 min' },
  },
  Z_WMS_INV_SNAPSHOT: {
    above: { programName: 'RM07MLBD', frequency: 'Daily' },
    below: { programName: 'RMCBINIT', frequency: 'Daily' },
  },
  Z_CO_PA_TRANSFER: {
    above: { programName: 'RKECADL1', frequency: 'Monthly' },
    below: { programName: 'RKEBATCH', frequency: 'Monthly' },
  },
  Z_MM_VENDOR_EVAL: {
    above: { programName: 'RM06LBAT', frequency: 'Monthly' },
    below: { programName: 'RM06ELLB', frequency: 'Monthly' },
  },
  SAP_REORG_JOB: {
    above: { programName: 'RSBTCDEL2', frequency: 'Weekly' },
    below: { programName: 'RSARCH01', frequency: 'Weekly' },
  },
  RSNAST00: {
    above: { programName: 'RSNAST0F', frequency: 'Daily' },
    below: { programName: 'RSNASTED', frequency: 'Daily' },
  },
  RDDIMPDP: {
    above: { programName: 'RDDNEWPP', frequency: 'Daily' },
    below: { programName: 'RDDIMPDL', frequency: 'Daily' },
  },
  Z_POS_SALES_EXTRACT: {
    above: { programName: 'ZPOS_SALES_READ', frequency: 'Daily' },
    below: { programName: 'ZSD_BILLING_DAILY', frequency: 'Daily' },
  },
  Z_MM_RESERVATION_CLOSE: {
    above: { programName: 'RM07RESL', frequency: 'Daily' },
    below: { programName: 'RM07KOMP', frequency: 'Daily' },
  },
  Z_SD_AVAIL_CHECK: {
    above: { programName: 'ZSD_AVAIL_READ', frequency: 'Every 30 min' },
    below: { programName: 'SDRQCR21', frequency: 'Every 30 min' },
  },
  Z_FI_BANK_STATEMENT: {
    above: { programName: 'RFEBKA00', frequency: 'Daily' },
    below: { programName: 'RFEBBU00', frequency: 'Daily' },
  },
  Z_PP_ORDER_CONFIRM: {
    above: { programName: 'CORUPROC', frequency: 'Daily' },
    below: { programName: 'CORUAFFW', frequency: 'Daily' },
  },
  Z_EWM_PICK_CONFIRM: {
    above: { programName: 'ZEWM_PICK_SELECT', frequency: 'Every 2 hours' },
    below: { programName: 'ZEWM_GI_POST', frequency: 'Every 2 hours' },
  },
  Z_SD_CREDIT_LIMIT: {
    above: { programName: 'UKM_RVKRED77', frequency: 'Daily' },
    below: { programName: 'RFDKLI20', frequency: 'Daily' },
  },
  Z_MM_STO_RECEIPT: {
    above: { programName: 'ZMM_STO_SELECT', frequency: 'Daily' },
    below: { programName: 'MB01', frequency: 'Daily' },
  },
  Z_FI_ASSET_DEPR: {
    above: { programName: 'RAPOST2000', frequency: 'Monthly' },
    below: { programName: 'RAPOST2010', frequency: 'Monthly' },
  },
  Z_HR_TIME_TRANSFER: {
    above: { programName: 'RPTIME00', frequency: 'Daily' },
    below: { programName: 'RPCIPE00', frequency: 'Daily' },
  },
  Z_CO_COST_ALLOC: {
    above: { programName: 'RKALLOC', frequency: 'Monthly' },
    below: { programName: 'RKAZCON2', frequency: 'Monthly' },
  },
  Z_SD_PRICE_UPDATE: {
    above: { programName: 'RV15C001', frequency: 'Weekly' },
    below: { programName: 'ZSD_PRICE_RELEASE', frequency: 'Weekly' },
  },
  Z_MM_BATCH_REVAL: {
    above: { programName: 'RMMR1MDC', frequency: 'Monthly' },
    below: { programName: 'RMMR1MRS', frequency: 'Monthly' },
  },
  Z_EWM_SLOT_ASSIGN: {
    above: { programName: 'ZEWM_SLOT_READ', frequency: 'Daily' },
    below: { programName: 'ZEWM_BIN_UPDATE', frequency: 'Daily' },
  },
  Z_FI_TAX_REPORT: {
    above: { programName: 'RFUMSV00', frequency: 'Monthly' },
    below: { programName: 'RFASLM00', frequency: 'Monthly' },
  },
  Z_PP_CAPACITY_LEVEL: {
    above: { programName: 'RCCLTRAN', frequency: 'Weekly' },
    below: { programName: 'RCCLCAPA', frequency: 'Weekly' },
  },
  Z_IDOC_STATUS_REFRESH: {
    above: { programName: 'RBDAPP01', frequency: 'Every 30 min' },
    below: { programName: 'RBDMANI2', frequency: 'Every 30 min' },
  },
  Z_MM_SLOW_MOVER: {
    above: { programName: 'RMMMBEST', frequency: 'Weekly' },
    below: { programName: 'RM07KOMP', frequency: 'Weekly' },
  },
  Z_WM_TRANSFER_ORDER: {
    above: { programName: 'RLVSDR40', frequency: 'Daily' },
    below: { programName: 'RLAUTA20', frequency: 'Daily' },
  },
};

function defaultChildNeighbors(jobName) {
  const key = normalizeJobName(jobName) || 'SAP_PROGRAM';
  const frequency = getJobFrequency(key);
  const stem = key.replace(/^Z_/, 'Z');
  return {
    above: { programName: `${stem}_PREP`.slice(0, 40), frequency },
    below: { programName: `${stem}_POST`.slice(0, 40), frequency },
  };
}

function childStatusesForRow(row) {
  const label = toProcessChainStatusLabel(rowStatusRaw(row));
  if (label === 'Failure') return ['Success', 'Failed', 'Start'];
  if (label === 'Running') return ['Success', 'Start', 'Start'];
  return ['Success', 'Success', 'Start'];
}

/**
 * Child-table rows for an expanded background job.
 * Middle row is always the selected job name; above/below are different neighbors.
 */
export function buildProcessChainChildRows(row) {
  const backgroundJobName = rowJobName(row);
  const key = normalizeJobName(backgroundJobName);
  const jobName = displayProcessChainJobName(backgroundJobName);
  const frequency = getJobFrequency(key);
  const neighbors = JOB_CHILD_NEIGHBORS[key] || defaultChildNeighbors(backgroundJobName);
  const statuses = childStatusesForRow(row);

  const steps = [
    neighbors.above,
    { programName: jobName, frequency },
    neighbors.below,
  ];

  return steps.map((step, index) => ({
    programName: step.programName,
    frequency: step.frequency,
    status: statuses[index] || 'Success',
  }));
}

/**
 * Process chain popup template: direct predecessor (if any) + clicked background job.
 */
export function buildProcessChainRows(clickedRow) {
  const backgroundJobName = rowJobName(clickedRow);
  const directPredecessor = getProcessChainPredecessor(backgroundJobName);
  const tableRows = [];

  if (directPredecessor) {
    tableRows.push({
      jobName: displayProcessChainJobName(directPredecessor),
      frequency: getJobFrequency(directPredecessor),
      status: toChainModalStatusForRow(clickedRow, false),
      isClicked: false,
    });
  }

  tableRows.push({
    jobName: displayProcessChainJobName(backgroundJobName),
    frequency: getJobFrequency(backgroundJobName),
    status: toChainModalStatusForRow(clickedRow, true),
    isClicked: true,
  });

  return {
    backgroundJobName,
    predecessorName: directPredecessor || 'None',
    tableRows,
  };
}