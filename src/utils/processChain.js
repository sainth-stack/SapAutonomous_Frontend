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

/**
 * Table rows for Process Chain modal: predecessor first (if any), then clicked job.
 */
export function buildProcessChainRows(clickedRow, allRows) {
  const backgroundJobName = rowJobName(clickedRow);
  const predecessorName = getProcessChainPredecessor(backgroundJobName);
  const rows = [];

  if (predecessorName) {
    rows.push({
      jobName: predecessorName,
      status: statusForJobName(allRows, predecessorName),
    });
  }

  rows.push({
    jobName: backgroundJobName,
    status: toProcessChainStatusLabel(rowStatusRaw(clickedRow)),
  });

  return {
    backgroundJobName,
    predecessorName: predecessorName || 'None',
    predecessorStatus: predecessorName ? statusForJobName(allRows, predecessorName) : '—',
    tableRows: rows,
  };
}