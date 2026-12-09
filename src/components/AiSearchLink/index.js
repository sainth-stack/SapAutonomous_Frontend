import React from 'react';
import './index.css';

/** Table cell link to open AI Search modal. */
export default function AiSearchLink({ onClick, disabled = false, label = 'Click here' }) {
  if (disabled) return <span>—</span>;
  return (
    <button type="button" onClick={onClick} className="ai-search-link">
      {label}
    </button>
  );
}