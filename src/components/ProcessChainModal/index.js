import React, { useMemo } from 'react';
import { buildProcessChainRows } from '../../utils/processChain';
import '../RetriggerIdocModal/index.css';
import './index.css';

const statusClass = (status) => {
  const s = String(status).toLowerCase();
  if (s === 'success') return 'process-chain-status--success';
  if (s === 'failure') return 'process-chain-status--failure';
  if (s === 'running') return 'process-chain-status--running';
  return '';
};

const ProcessChainModal = ({ isOpen, onClose, jobRow, allRows }) => {
  const chain = useMemo(() => {
    if (!jobRow) return null;
    return buildProcessChainRows(jobRow, allRows);
  }, [jobRow, allRows]);

  if (!isOpen || !chain) return null;

  return (
    <div className="retrigger-modal-overlay" onClick={onClose}>
      <div
        className="retrigger-modal process-chain-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="process-chain-modal-title"
      >
        <div className="retrigger-modal-header">
          <div className="retrigger-modal-header-main">
            <div className="retrigger-modal-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="6" cy="6" r="2" />
                <circle cx="18" cy="12" r="2" />
                <circle cx="6" cy="18" r="2" />
                <path d="M8 6h8M8 18h8M7.5 7.5l3 9" />
              </svg>
            </div>
            <div>
              <h2 id="process-chain-modal-title" className="retrigger-modal-title">
                Process Chain
              </h2>
              <p className="retrigger-modal-subtitle">Background job and predecessor status</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="retrigger-modal-close" aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="retrigger-modal-body process-chain-modal-body">
          <div className="process-chain-summary">
            <div className="process-chain-summary-row">
              <span className="process-chain-summary-label">Background job name</span>
              <span className="process-chain-summary-value process-chain-mono">{chain.backgroundJobName}</span>
            </div>
            <div className="process-chain-summary-row">
              <span className="process-chain-summary-label">Predecessor name</span>
              <span className="process-chain-summary-value process-chain-mono">{chain.predecessorName}</span>
            </div>
            {chain.predecessorName !== 'None' && (
              <div className="process-chain-summary-row">
                <span className="process-chain-summary-label">Predecessor status</span>
                <span className={`process-chain-summary-value ${statusClass(chain.predecessorStatus)}`}>
                  {chain.predecessorStatus}
                </span>
              </div>
            )}
          </div>

          <div className="process-chain-table-wrap">
            <table className="process-chain-table">
              <thead>
                <tr>
                  <th scope="col">Job name</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {chain.tableRows.map((r) => (
                  <tr key={r.jobName}>
                    <td className="process-chain-mono">{r.jobName}</td>
                    <td>
                      <span className={`process-chain-status ${statusClass(r.status)}`}>{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="retrigger-modal-footer">
          <button type="button" className="retrigger-btn retrigger-btn--primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProcessChainModal;