import React, { useMemo } from 'react';
import { buildProcessChainRows, displayProcessChainJobName } from '../../utils/processChain';
import '../RetriggerIdocModal/index.css';
import './index.css';

const statusClass = (status) => {
  const s = String(status).toLowerCase();
  if (s === 'success') return 'process-chain-status--success';
  if (s === 'failure' || s === 'failed') return 'process-chain-status--failure';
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
        <p id="process-chain-modal-title" className="process-chain-page-title">
          Process chain
        </p>

        <div className="retrigger-modal-body process-chain-modal-body">
          <table className="process-chain-table process-chain-table--sketch">
            <thead>
              <tr>
                <th scope="col" className="process-chain-sno-th">
                  Sno
                </th>
                <th scope="col">Program name</th>
                <th scope="col">Frequency</th>
                <th scope="col">status</th>
              </tr>
            </thead>
            <tbody>
              {chain.tableRows.map((r, index) => (
                <tr key={`${r.jobName}-${index}`} className={r.isClicked ? 'process-chain-row--current' : ''}>
                  <td className="process-chain-sno-cell">{index + 1}</td>
                  <td className="process-chain-job-cell">{displayProcessChainJobName(r.jobName)}</td>
                  <td className="process-chain-frequency-cell">{r.frequency || '—'}</td>
                  <td className="process-chain-status-cell">
                    <span className={`process-chain-status ${statusClass(r.status)}`}>{r.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button type="button" className="retrigger-modal-close process-chain-close-inline" onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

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