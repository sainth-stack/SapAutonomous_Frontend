/**
 * Background Job Monitoring (/process-monitor/thanksgiving)
 * API: backgroundJobMonitorFeedURL → JSON array or OData { d: { results } } (same row shape: JobName, RunTimeSeconds, …)
 * - Table columns: Jobname, Runtime, Avg run time, Scheduled start date, Execution time (ExecutionStartDate), Actual end date, Status, Scheduled by
 * - Row highlight when runtime exceeds 15-day avg + tolerance (stats computed in background)
 */
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  backgroundJobMonitorFeedURL,
  configurationJobsURL,
  configurationGlobalIntervalsURL,
} from '../../const';
import { parseIntervalToMs } from '../../utils/parseIntervalTime';
import SearchModal from '../../components/SearchModal';
import AiSearchLink from '../../components/AiSearchLink';
import RegenerateBackgroundJobModal from '../../components/RegenerateBackgroundJobModal';
import { buildBackgroundJobAiQuery } from '../../utils/aiSearchQueries';
import {
  buildProcessChainChildRows,
  getJobFrequency,
  toProcessChainStatusLabel,
} from '../../utils/processChain';
import './index.css';
import '../failed-idoc-monitoring/index.css';
import '../../components/ProcessChainModal/index.css';

/** Parse OData /Date(ms)/, ISO date string, or epoch number → ms since epoch, or null */
const parseDateValueToMs = (val) => {
  if (val == null || val === '') return null;
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  const s = String(val);
  const m = s.match(/\/Date\((\d+)(?:[+-]\d+)?\)\//);
  if (m) return parseInt(m[1], 10);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.getTime();
};

/** SAP-style HHMMSS (e.g. "093020") combined with date-only ms → local timestamp ms */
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

const getRowTimestampMs = (row, dateKey, timeKey) => {
  const base = parseDateValueToMs(row[dateKey]);
  if (base == null) return null;
  if (timeKey != null && row[timeKey] != null && row[timeKey] !== '') {
    return applySapTimeToMs(base, row[timeKey]);
  }
  return base;
};

const getRowExecutionOrScheduleMs = (row) =>
  getRowTimestampMs(row, 'ExecutionStartDate', 'ExecutionStartTime') ??
  getRowTimestampMs(row, 'ScheduledStartDate', 'ScheduledStartTime') ??
  getRowTimestampMs(row, 'ActualEndDate', 'ActualEndTime');

/** Compute mean of numbers */
const mean = (arr) => {
  if (!arr?.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
};

/** Compute standard deviation */
const stdDev = (arr) => {
  if (!arr?.length) return 0;
  const m = mean(arr);
  const sqDiffs = arr.map((x) => (x - m) ** 2);
  return Math.sqrt(sqDiffs.reduce((a, b) => a + b, 0) / arr.length);
};

/** Get run duration in seconds from a row (API uses RunTimeSeconds) */
const getRuntimeSeconds = (row) => {
  const v =
    row.RunTimeSeconds ??
    row.durationInSeconds ??
    row.runtimeSeconds ??
    row.runtime ??
    row.duration;
  if (typeof v === 'number' && !Number.isNaN(v)) return v;
  if (typeof v === 'string') return parseFloat(v) || 0;
  return 0;
};

/** Visible columns for /process-monitor/thanksgiving (requested headers only) */
const DISPLAY_COLUMNS = [
  { key: 'JobName', label: 'Background name' },
  { key: '_frequency', label: 'Frequency' },
  { key: 'JobCount', label: 'Job count' },
  { key: 'RunTimeSeconds', label: 'Runtime' },
  { key: '_avgRunTime', label: 'Avg run time' },
  { key: '_scheduledStart', label: 'Scheduled start date' },
  { key: '_executionTime', label: 'Execution time' },
  { key: '_actualEnd', label: 'Actual end date' },
  { key: 'JobStatus', label: 'Status' },
  { key: 'ScheduledBy', label: 'Scheduled by' },
];

const formatScheduledStart = (row) => {
  const ms = getRowTimestampMs(row, 'ScheduledStartDate', 'ScheduledStartTime');
  if (ms == null) return '—';
  return new Date(ms).toLocaleString();
};

const formatActualEnd = (row) => {
  const ms = getRowTimestampMs(row, 'ActualEndDate', 'ActualEndTime');
  if (ms == null) return '—';
  return new Date(ms).toLocaleString();
};

/** Execution start: OData /Date()/ or ISO date + optional ExecutionStartTime */
const formatExecutionStart = (row) => {
  const ms = getRowTimestampMs(row, 'ExecutionStartDate', 'ExecutionStartTime');
  if (ms == null) return '—';
  return new Date(ms).toLocaleString();
};

const formatJobStatus = (row) => {
  const raw = row.JobStatus ?? row.jobStatus;
  if (raw == null || raw === '') return '—';
  const label = toProcessChainStatusLabel(raw);
  if (label === 'Failure') return 'Failed';
  return label;
};

const isJobFailed = (row) => {
  const raw = String(row.JobStatus ?? row.jobStatus ?? '').trim().toUpperCase();
  return raw === 'F' || raw === 'A' || raw === 'FAILED';
};

const getJobName = (row) => String(row.JobName ?? row.jobName ?? '').trim();

const getJobCount = (row) => String(row.JobCount ?? row.jobCount ?? '').trim();

const getJobRowKey = (row) => {
  const name = getJobName(row);
  if (!name) return '';
  const count = getJobCount(row);
  const exec = String(row.ExecutionStartDate ?? '');
  return `${name}|${count}|${exec}`;
};

const formatDisplayCell = (row, col) => {
  if (col.key === 'JobName') {
    const n = row.JobName ?? row.jobName;
    return n != null && String(n).trim() !== '' ? String(n) : '—';
  }
  if (col.key === '_frequency') return getJobFrequency(getJobName(row)) || 'Daily';
  if (col.key === '_avgRunTime') {
    return typeof row._avgRunTime === 'number' ? `${row._avgRunTime.toFixed(2)}s` : '—';
  }
  if (col.key === '_scheduledStart') return formatScheduledStart(row);
  if (col.key === '_actualEnd') return formatActualEnd(row);
  if (col.key === '_executionTime') return formatExecutionStart(row);
  if (col.key === 'JobStatus') return formatJobStatus(row);
  if (col.key === 'RunTimeSeconds') {
    const s = getRuntimeSeconds(row);
    return s > 0 ? `${s}` : String(row.RunTimeSeconds ?? '—');
  }
  const val = row[col.key];
  if (val == null || val === '') return '—';
  return String(val);
};

const DEFAULT_POLL_MS = 5 * 60 * 1000;

const BackgroundJobMonitoring = () => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [jobNameFilter, setJobNameFilter] = useState('');
  const [configuredJobNames, setConfiguredJobNames] = useState([]);
  const [jobIntervalText, setJobIntervalText] = useState('');
  const [lastRefreshed, setLastRefreshed] = useState(null);
  const [nextRefresh, setNextRefresh] = useState(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [selectedJobKeys, setSelectedJobKeys] = useState([]);
  const [isRegenerateModalOpen, setIsRegenerateModalOpen] = useState(false);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [searchRow, setSearchRow] = useState(null);
  const [expandedJobKeys, setExpandedJobKeys] = useState([]);

  const pollIntervalMs = useMemo(
    () => parseIntervalToMs(jobIntervalText, DEFAULT_POLL_MS),
    [jobIntervalText]
  );

  const loadJobConfiguration = useCallback(async () => {
    try {
      const [jobsRes, globalRes] = await Promise.all([
        fetch(configurationJobsURL),
        fetch(configurationGlobalIntervalsURL),
      ]);
      if (jobsRes.ok) {
        const jobs = await jobsRes.json();
        const names = (Array.isArray(jobs) ? jobs : [])
          .map((j) => (j.job_name || '').trim())
          .filter(Boolean);
        setConfiguredJobNames(names);
      }
      if (globalRes.ok) {
        const g = await globalRes.json();
        setJobIntervalText(g.job_interval_time ?? '');
      }
    } catch {
      /* keep defaults */
    } finally {
      setConfigLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadJobConfiguration();
  }, [loadJobConfiguration]);

  const fetchData = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      setError(null);
      const response = await axios.get(backgroundJobMonitorFeedURL);
      let list = response.data;
      if (Array.isArray(list)) {
        setData(list);
      } else if (list?.d?.results) {
        setData(list.d.results);
      } else if (list?.results) {
        setData(list.results);
      } else if (list && typeof list === 'object' && !list.error) {
        setData(Array.isArray(list.value) ? list.value : [list]);
      } else {
        setData([]);
      }
      const now = new Date();
      setLastRefreshed(now);
      setNextRefresh(new Date(now.getTime() + pollIntervalMs));
    } catch (err) {
      const res = err.response;
      const message = res?.data?.error?.message?.value
        ? res.data.error.message.value
        : res
          ? `Request failed: ${res.status} ${res.statusText}`
          : err.message;
      setError(message);
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [pollIntervalMs]);

  useEffect(() => {
    fetchData(true);
    const interval = setInterval(() => fetchData(false), pollIntervalMs);
    return () => clearInterval(interval);
  }, [fetchData, pollIntervalMs]);

  const runtimes = useMemo(
    () => data.map((row) => getRuntimeSeconds(row)).filter((n) => n > 0),
    [data]
  );

  const dailyAvg = useMemo(() => {
    if (!runtimes.length) return null;
    const now = Date.now();
    const oneDayMs = 24 * 60 * 60 * 1000;
    const lastDay = data
      .filter((r) => {
        const ms = getRowExecutionOrScheduleMs(r);
        if (ms == null) return true;
        return now - ms <= oneDayMs;
      })
      .map(getRuntimeSeconds)
      .filter((n) => n > 0);
    return lastDay.length ? mean(lastDay) : mean(runtimes);
  }, [data, runtimes]);

  const fifteenDayAvg = useMemo(() => {
    if (!runtimes.length) return null;
    return mean(runtimes);
  }, [runtimes]);

  const standardDeviation = useMemo(() => {
    if (runtimes.length < 2) return null;
    return stdDev(runtimes);
  }, [runtimes]);

  const toleranceSeconds = useMemo(() => {
    if (standardDeviation == null || standardDeviation <= 0) return null;
    return Math.max(0.1, standardDeviation * 2);
  }, [standardDeviation]);

  const uniqueJobNamesFromApi = useMemo(() => {
    const set = new Set();
    data.forEach((row) => {
      const name = row.JobName ?? row.jobName ?? '';
      if (name !== '' && name != null) set.add(String(name));
    });
    return Array.from(set).sort();
  }, [data]);

  /** Dropdown: nothing until config API finishes; then configured names or names from feed */
  const jobNameOptions = useMemo(() => {
    if (!configLoaded) return [];
    if (configuredJobNames.length > 0) return [...configuredJobNames].sort();
    return uniqueJobNamesFromApi;
  }, [configLoaded, configuredJobNames, uniqueJobNamesFromApi]);

  useEffect(() => {
    if (
      jobNameFilter &&
      configuredJobNames.length > 0 &&
      !configuredJobNames.includes(jobNameFilter)
    ) {
      setJobNameFilter('');
    }
  }, [configuredJobNames, jobNameFilter]);

  const filteredData = useMemo(() => {
    const getName = (row) => String(row.JobName ?? row.jobName ?? '').trim();
    let rows = data;
    if (configLoaded && configuredJobNames.length > 0) {
      const allow = new Set(configuredJobNames);
      rows = rows.filter((row) => allow.has(getName(row)));
    }
    if (jobNameFilter) {
      rows = rows.filter((row) => getName(row) === jobNameFilter);
    }
    return rows;
  }, [data, configLoaded, configuredJobNames, jobNameFilter]);

  const rowsWithStats = useMemo(() => {
    return filteredData.map((row) => {
      const runtime = getRuntimeSeconds(row);
      const exceedsTolerance =
        fifteenDayAvg != null &&
        toleranceSeconds != null &&
        runtime > fifteenDayAvg + toleranceSeconds;
      return {
        ...row,
        _runtime: runtime,
        _avgRunTime: fifteenDayAvg,
        _avgRuntimeDaily: dailyAvg,
        _avgRuntime15Day: fifteenDayAvg,
        _standardDeviation: standardDeviation,
        _tolerance: toleranceSeconds,
        _exceedsTolerance: exceedsTolerance,
      };
    });
  }, [filteredData, dailyAvg, fifteenDayAvg, standardDeviation, toleranceSeconds]);

  const formatDateTime = (d) => (d && !isNaN(d.getTime()) ? d.toLocaleString() : '—');

  const pageFailedJobKeys = useMemo(
    () =>
      rowsWithStats
        .filter(isJobFailed)
        .map(getJobRowKey)
        .filter(Boolean),
    [rowsWithStats]
  );

  const allPageSelected =
    pageFailedJobKeys.length > 0 &&
    pageFailedJobKeys.every((key) => selectedJobKeys.includes(key));
  const somePageSelected =
    !allPageSelected && pageFailedJobKeys.some((key) => selectedJobKeys.includes(key));

  const handleJobRowSelect = (key) => {
    if (!key) return;
    setSelectedJobKeys((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleSelectAllJobs = () => {
    if (allPageSelected) {
      setSelectedJobKeys((prev) => prev.filter((key) => !pageFailedJobKeys.includes(key)));
    } else {
      setSelectedJobKeys((prev) => {
        const next = [...prev];
        pageFailedJobKeys.forEach((key) => {
          if (!next.includes(key)) next.push(key);
        });
        return next;
      });
    }
  };

  const selectedFailedJobsForRerun = useMemo(() => {
    const map = new Map();
    rowsWithStats.forEach((row) => {
      if (!isJobFailed(row)) return;
      const key = getJobRowKey(row);
      if (key && selectedJobKeys.includes(key)) {
        map.set(key, { jobName: getJobName(row), jobCount: getJobCount(row) });
      }
    });
    return Array.from(map.values());
  }, [rowsWithStats, selectedJobKeys]);

  const handleRerunSelected = () => {
    if (selectedFailedJobsForRerun.length === 0) return;
    setIsRegenerateModalOpen(true);
  };

  const handleAiSearchClick = (row) => {
    setSearchRow(row);
    setIsSearchModalOpen(true);
  };

  const handleToggleJobExpand = (key) => {
    if (!key) return;
    setExpandedJobKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const totalColumns = DISPLAY_COLUMNS.length + 3;

  const childStatusClass = (status) => {
    const value = String(status).toLowerCase();
    if (value === 'success') return 'job-child-status--success';
    if (value === 'failed' || value === 'failure') return 'job-child-status--failure';
    if (value === 'start') return 'job-child-status--start';
    if (value === 'running') return 'job-child-status--running';
    return '';
  };

  return (
    <div className="batch-monitor-page">
      <header className="batch-monitor-header">
        <h1 className="batch-monitor-title">Background Job Monitoring</h1>
        <div className="filter-section">
          <label className="filter-label">
            Filter by job name
            <select
              className="filter-select"
              value={jobNameFilter}
              onChange={(e) => setJobNameFilter(e.target.value)}
              disabled={!configLoaded}
            >
              <option value="">
                {!configLoaded
                  ? 'Loading configuration…'
                  : configuredJobNames.length > 0
                    ? 'All configured jobs'
                    : 'All job names'}
              </option>
              {jobNameOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="filter-btn" onClick={() => fetchData(true)}>
            Refresh
          </button>
        </div>
      </header>

      {lastRefreshed != null && (
        <div className="job-monitor-status">
          <span className="job-monitor-status-item">Last refreshed: {formatDateTime(lastRefreshed)}</span>
          <span className="job-monitor-status-item">Next refresh: {formatDateTime(nextRefresh)}</span>
        </div>
      )}

      <div className="failed-idoc-table-toolbar">
        <div className="failed-idoc-toolbar-actions" style={{ marginLeft: 'auto' }}>
          {selectedFailedJobsForRerun.length > 0 && (
            <span className="failed-idoc-selection-pill">
              {selectedFailedJobsForRerun.length} failed job
              {selectedFailedJobsForRerun.length === 1 ? '' : 's'} selected
            </span>
          )}
          <button
            type="button"
            className="failed-idoc-retrigger-btn"
            onClick={handleRerunSelected}
            disabled={loading || selectedFailedJobsForRerun.length === 0}
            title={
              selectedJobKeys.length > 0 && selectedFailedJobsForRerun.length === 0
                ? 'Only failed jobs can be re-run'
                : undefined
            }
          >
            Re run background job
          </button>
        </div>
      </div>

      <div className="chart-container table-container">
        {loading ? (
          <div className="loading-container">
            <div className="spinner"></div>
            <p>Loading job data…</p>
          </div>
        ) : error ? (
          <div className="error-container">
            <p className="error-message">{error}</p>
            <button type="button" className="filter-btn" onClick={() => fetchData(true)}>
              Retry
            </button>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="job-monitor-table">
              <thead>
                <tr>
                  <th className="failed-idoc-select-th" scope="col">
                    <div className="failed-idoc-select-cell-inner">
                      <label className="failed-idoc-checkbox-label">
                        <input
                          type="checkbox"
                          className="failed-idoc-row-checkbox"
                          checked={allPageSelected}
                          ref={(el) => {
                            if (el) el.indeterminate = somePageSelected;
                          }}
                          onChange={handleSelectAllJobs}
                          disabled={loading || pageFailedJobKeys.length === 0}
                          aria-label="Select all failed jobs on this page"
                        />
                        <span
                          className="failed-idoc-checkbox-custom failed-idoc-checkbox-custom--header"
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 12 10" fill="none" className="failed-idoc-checkbox-icon">
                            <path
                              d="M1 5.5L4.5 9L11 1"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                      </label>
                    </div>
                  </th>
                  <th className="job-expand-th" scope="col" aria-label="Expand process chain" />
                  {DISPLAY_COLUMNS.map((col) => (
                    <th key={col.key}>{col.label}</th>
                  ))}
                  <th className="failed-idoc-action-th">AI Search</th>
                </tr>
              </thead>
              <tbody>
                {rowsWithStats.length === 0 ? (
                  <tr>
                    <td colSpan={totalColumns} className="empty-cell">
                      No data
                    </td>
                  </tr>
                ) : (
                  rowsWithStats.map((row, idx) => {
                    const rowKey = getJobRowKey(row) || `row-${idx}`;
                    const failed = isJobFailed(row);
                    const isSelected = rowKey && selectedJobKeys.includes(rowKey);
                    const isExpanded = expandedJobKeys.includes(rowKey);
                    const childRows = isExpanded ? buildProcessChainChildRows(row) : [];
                    return (
                      <React.Fragment key={rowKey}>
                        <tr
                          className={[
                            row._exceedsTolerance ? 'row-exceeds' : '',
                            isJobFailed(row) ? 'row-failed' : '',
                            isSelected ? 'failed-idoc-row-selected' : '',
                            isExpanded ? 'job-row-expanded' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          <td className="failed-idoc-select-cell">
                            {getJobRowKey(row) ? (
                              <div className="failed-idoc-select-cell-inner">
                                <label
                                  className={`failed-idoc-checkbox-label${!failed ? ' failed-idoc-checkbox-label--disabled' : ''}`}
                                  title={!failed ? 'Only failed jobs can be selected for re-run' : undefined}
                                >
                                  <input
                                    type="checkbox"
                                    className="failed-idoc-row-checkbox"
                                    checked={isSelected}
                                    onChange={() => failed && handleJobRowSelect(rowKey)}
                                    disabled={!failed}
                                    aria-label={`Select failed job ${getJobName(row)}`}
                                  />
                                  <span className="failed-idoc-checkbox-custom" aria-hidden="true">
                                    <svg viewBox="0 0 12 10" fill="none" className="failed-idoc-checkbox-icon">
                                      <path
                                        d="M1 5.5L4.5 9L11 1"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      />
                                    </svg>
                                  </span>
                                </label>
                              </div>
                            ) : (
                              <span className="failed-idoc-select-empty">—</span>
                            )}
                          </td>
                          <td className="job-expand-cell">
                            <button
                              type="button"
                              className={`job-expand-btn${isExpanded ? ' job-expand-btn--open' : ''}`}
                              onClick={() => handleToggleJobExpand(rowKey)}
                              aria-expanded={isExpanded}
                              aria-label={`${isExpanded ? 'Collapse' : 'Expand'} process chain for ${getJobName(row)}`}
                            >
                              <svg viewBox="0 0 16 16" className="job-expand-icon" aria-hidden="true">
                                <path
                                  d="M6 3.5 11 8 6 12.5"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.8"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </button>
                          </td>
                          {DISPLAY_COLUMNS.map((col) => (
                            <td key={col.key}>
                              {col.key === 'JobName' && getJobName(row) ? (
                                <button
                                  type="button"
                                  className="job-name-chain-link"
                                  onClick={() => handleToggleJobExpand(rowKey)}
                                  title="Show process chain"
                                >
                                  {formatDisplayCell(row, col)}
                                </button>
                              ) : (
                                formatDisplayCell(row, col)
                              )}
                            </td>
                          ))}
                          <td className="failed-idoc-action-cell">
                            <AiSearchLink onClick={() => handleAiSearchClick(row)} />
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="job-child-row">
                            <td colSpan={totalColumns}>
                              <div className="job-child-table-wrap">
                                <div className="job-child-table-heading">
                                  <span className="job-child-table-kicker">Process chain</span>
                                  <span className="job-child-table-title">{getJobName(row)}</span>
                                </div>
                                <table className="process-chain-table job-child-table">
                                  <thead>
                                    <tr>
                                      <th scope="col" className="process-chain-sno-th">Sno</th>
                                      <th scope="col">Program name</th>
                                      <th scope="col">Frequency</th>
                                      <th scope="col">Status</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {childRows.map((child, childIndex) => (
                                      <tr
                                        key={`${child.programName}-${child.status}-${childIndex}`}
                                        className={child.status === 'Failed' ? 'job-child-row--failed' : ''}
                                      >
                                        <td className="process-chain-sno-cell">{childIndex + 1}</td>
                                        <td className="process-chain-job-cell">{child.programName}</td>
                                        <td className="process-chain-frequency-cell">{child.frequency || 'Daily'}</td>
                                        <td className="process-chain-status-cell">
                                          <span className={`job-child-status ${childStatusClass(child.status)}`}>
                                            {child.status}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {searchRow && (
        <SearchModal
          isOpen={isSearchModalOpen}
          onClose={() => {
            setIsSearchModalOpen(false);
            setSearchRow(null);
          }}
          description={buildBackgroundJobAiQuery(searchRow)}
          ticketId={getJobName(searchRow)}
          identifierLabel="Background name"
          modalTitle="AI Search"
        />
      )}

      {isRegenerateModalOpen && selectedFailedJobsForRerun.length > 0 && (
        <RegenerateBackgroundJobModal
          isOpen={isRegenerateModalOpen}
          onClose={() => setIsRegenerateModalOpen(false)}
          jobs={selectedFailedJobsForRerun}
        />
      )}

    </div>
  );
};

export default BackgroundJobMonitoring;
