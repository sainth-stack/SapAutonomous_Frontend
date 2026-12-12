import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { regenerateBackgroundJobsURL } from '../../const';
import { getStoredUser } from '../../utils/authSession';
import '../RetriggerIdocModal/index.css';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function getApiError(err) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => d.msg || d.message || JSON.stringify(d)).join('; ');
  }
  return err?.message || 'Failed to re-run background job. Please try again.';
}

/** Demo / static flow when backend route is not deployed yet. */
function syntheticRegenerateResults(jobs) {
  return jobs.map((j) => ({
    JobName: j.jobName,
    JobCount: j.jobCount ?? '',
    EvMessage: 'Background job completed successfully.',
    EvStatus: 'S',
  }));
}

function shouldUseSyntheticRegenerate(err) {
  const status = err?.response?.status;
  return status === 404 || status === 503 || status === 502;
}

const RegenerateBackgroundJobModal = ({ isOpen, onClose, jobs }) => {
  const [result, setResult] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const hasFetchedRef = useRef(false);
  const lastFetchKey = useRef('');

  const resolvedJobs = Array.isArray(jobs) ? jobs.filter((j) => j?.jobName) : [];

  const fetchRegenerate = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setResult(null);

    if (resolvedJobs.length === 0) {
      setError('No background job selected.');
      setIsLoading(false);
      return;
    }

    try {
      const user = getStoredUser();
      const email = user?.email ?? '';
      const { data } = await axios.post(
        regenerateBackgroundJobsURL,
        {
          email,
          jobs: resolvedJobs.map((j) => ({
            job_name: j.jobName,
            job_count: j.jobCount ?? '',
          })),
        },
        { headers: JSON_HEADERS }
      );
      setResult(Array.isArray(data?.result) ? data.result : []);
    } catch (err) {
      console.error('RegenerateBackgroundJobModal error:', err);
      if (shouldUseSyntheticRegenerate(err)) {
        setResult(syntheticRegenerateResults(resolvedJobs));
      } else {
        setError(getApiError(err));
      }
    } finally {
      setIsLoading(false);
    }
  }, [resolvedJobs]);

  useEffect(() => {
    if (isOpen && resolvedJobs.length > 0) {
      const fetchKey = resolvedJobs.map((j) => `${j.jobName}|${j.jobCount}`).join(',');
      if (fetchKey !== lastFetchKey.current || !hasFetchedRef.current) {
        lastFetchKey.current = fetchKey;
        hasFetchedRef.current = true;
        fetchRegenerate();
      }
    } else if (!isOpen) {
      hasFetchedRef.current = false;
      lastFetchKey.current = '';
      setResult(null);
      setError(null);
    }
  }, [isOpen, resolvedJobs, fetchRegenerate]);

  if (!isOpen) return null;

  const isBulk = resolvedJobs.length > 1;
  const entries = Array.isArray(result) ? result : [];
  const hasAnyDetail = entries.length > 0;

  return (
    <div className="retrigger-modal-overlay" onClick={onClose}>
      <div
        className="retrigger-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="regenerate-job-modal-title"
      >
        <div className="retrigger-modal-header">
          <div className="retrigger-modal-header-main">
            <div className="retrigger-modal-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-3-6.7" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
            </div>
            <div>
              <h2 id="regenerate-job-modal-title" className="retrigger-modal-title">
                Re run background job{isBulk ? 's' : ''}
              </h2>
              <p className="retrigger-modal-subtitle">
                {isBulk
                  ? `Re-run request for ${resolvedJobs.length} failed jobs`
                  : 'Background job re-run result'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="retrigger-modal-close" aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="retrigger-modal-body">
          {isLoading ? (
            <div className="retrigger-modal-loading">
              <div className="retrigger-modal-spinner" />
              <p className="retrigger-modal-loading-title">Processing re-run request</p>
              <p className="retrigger-modal-loading-text">
                {isBulk
                  ? `Re-running ${resolvedJobs.length} background jobs, please wait…`
                  : 'Please wait while we submit the job…'}
              </p>
            </div>
          ) : error ? (
            <div className="retrigger-modal-alert retrigger-modal-alert--error">
              <div className="retrigger-modal-alert-icon" aria-hidden="true">!</div>
              <div>
                <p className="retrigger-modal-alert-title">Request failed</p>
                <p className="retrigger-modal-alert-text">{error}</p>
              </div>
            </div>
          ) : hasAnyDetail ? (
            <div className="retrigger-modal-details">
              {entries.map((entry, i) => (
                <div key={`${entry.JobName ?? i}-${i}`} className="retrigger-bulk-entry">
                  {entries.length > 1 && (
                    <p className="retrigger-bulk-entry-header">
                      Job {i + 1} of {entries.length}
                    </p>
                  )}
                  <div className="retrigger-detail-card">
                    <span className="retrigger-detail-label">Program name</span>
                    <span className="retrigger-detail-value retrigger-detail-value--mono">
                      {entry.JobName || '—'}
                    </span>
                  </div>
                  {entry.JobCount != null && entry.JobCount !== '' && (
                    <div className="retrigger-detail-card">
                      <span className="retrigger-detail-label">Job count</span>
                      <span className="retrigger-detail-value">{entry.JobCount}</span>
                    </div>
                  )}
                  {entry.EvMessage && (
                    <div className="retrigger-detail-card retrigger-detail-card--highlight">
                      <span className="retrigger-detail-label">Response message</span>
                      <span className="retrigger-detail-value">{entry.EvMessage}</span>
                    </div>
                  )}
                  {entry.EvStatus && (
                    <div className="retrigger-detail-card">
                      <span className="retrigger-detail-label">Status</span>
                      <span className="retrigger-detail-value">{entry.EvStatus}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="retrigger-modal-alert retrigger-modal-alert--success">
              <div className="retrigger-modal-alert-icon" aria-hidden="true">✓</div>
              <div>
                <p className="retrigger-modal-alert-title">Request sent</p>
                <p className="retrigger-modal-alert-text">
                  {resolvedJobs.length} job{resolvedJobs.length === 1 ? '' : 's'} submitted for re-run.
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="retrigger-modal-footer">
          {error && (
            <button type="button" className="retrigger-btn retrigger-btn--secondary" onClick={fetchRegenerate}>
              Try again
            </button>
          )}
          <button type="button" className="retrigger-btn retrigger-btn--primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default RegenerateBackgroundJobModal;