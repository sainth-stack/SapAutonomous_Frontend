import React from 'react';
import { useNavigate } from 'react-router-dom';
import './BrandLogo.css';

export function BrandLogo({ size = 'md', linkToHome = true, className = '' }) {
  const navigate = useNavigate();
  const sizeClass = size === 'sm' ? 'brand-logo-img--sm' : 'brand-logo-img--md';

  const img = (
    <img
      src={`${process.env.PUBLIC_URL}/brand-logo.png`}
      alt="SAP Autonomous"
      className={`brand-logo-img ${sizeClass} ${className}`.trim()}
    />
  );

  if (!linkToHome) {
    return <div className="brand-logo-wrap">{img}</div>;
  }

  return (
    <button
      type="button"
      className="brand-logo-btn"
      onClick={() => navigate('/')}
      aria-label="SAP Autonomous home"
    >
      {img}
    </button>
  );
}