import React, { useState, useEffect, useRef } from 'react';
import type { TutorialStep } from '../../../tutorials/types';

interface TutorialRunnerProps {
  activeStep: TutorialStep | null;
  stepNumber?: number;
  totalSteps?: number;
  onCompleteStep: (stepId: string) => void;
  onCloseTooltip: () => void;
  onSkipStep?: () => void;
}

export const TutorialRunner: React.FC<TutorialRunnerProps> = ({
  activeStep,
  stepNumber = 1,
  totalSteps = 1,
  onCompleteStep,
  onCloseTooltip,
  onSkipStep
}) => {
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [fallbackFloating, setFallbackFloating] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!activeStep) {
      setTargetRect(null);
      setFallbackFloating(false);
      return;
    }

    if (!activeStep.target) {
      setTargetRect(null);
      setFallbackFloating(true);
      return;
    }

    setFallbackFloating(false);
    let attempts = 0;
    const maxAttempts = 10; // 10 * 200ms = 2.0 seconds

    const pollElement = () => {
      const element = document.querySelector(`[data-tour="${activeStep.target}"]`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setTargetRect(rect);
          setFallbackFloating(false);
          return;
        }
      }
      if (attempts < maxAttempts) {
        attempts++;
        timeoutRef.current = setTimeout(pollElement, 200);
      } else {
        // Fallback to floating guided card instead of closing silently
        setTargetRect(null);
        setFallbackFloating(true);
      }
    };

    pollElement();

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [activeStep]);

  useEffect(() => {
    const handleResize = () => {
      if (!activeStep?.target) return;
      const element = document.querySelector(`[data-tour="${activeStep.target}"]`);
      if (element) {
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setTargetRect(rect);
        }
      }
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleResize, true);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize, true);
    };
  }, [activeStep]);

  if (!activeStep || (!targetRect && !fallbackFloating)) return null;

  const isMobile = window.innerWidth <= 768;
  const isLastStep = stepNumber >= totalSteps;

  const tooltipStyle: React.CSSProperties =
    isMobile || !targetRect
      ? {
          position: 'fixed',
          bottom: 22,
          right: isMobile ? 16 : 24,
          left: isMobile ? 16 : 'auto',
          width: isMobile ? 'auto' : 390,
          zIndex: 99999
        }
      : {
          position: 'fixed',
          top: Math.min(window.innerHeight - 280, Math.max(12, targetRect.bottom + 12)),
          left: Math.max(20, Math.min(window.innerWidth - 400, targetRect.left)),
          width: 380,
          zIndex: 99999
        };

  return (
    <>
      {/* Target Focus Ring / Highlight Box (only when DOM target is visible) */}
      {targetRect && (
        <div
          style={{
            position: 'fixed',
            top: targetRect.top - 4,
            left: targetRect.left - 4,
            width: targetRect.width + 8,
            height: targetRect.height + 8,
            borderRadius: 8,
            border: '3px solid #2563eb',
            boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.45)',
            pointerEvents: 'none',
            zIndex: 99998,
            transition: 'all 0.2s ease-out'
          }}
        />
      )}

      {/* Interactive Tooltip / Floating Guide Card */}
      <div
        style={{
          ...tooltipStyle,
          background: '#ffffff',
          borderRadius: 14,
          padding: '18px 20px',
          border: '2px solid #2563eb',
          boxShadow: '0 20px 40px -8px rgba(15, 23, 42, 0.35)',
          color: '#1e293b'
        }}
        role="dialog"
        aria-labelledby="tour-tooltip-title"
        aria-describedby="tour-tooltip-desc"
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '0.72rem', background: '#dbeafe', color: '#1e40af', padding: '3px 9px', borderRadius: 6, fontWeight: 800 }}>
              Tour Step {stepNumber} of {totalSteps}
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseTooltip}
            style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '1.2rem', lineHeight: 1 }}
            aria-label="Close tutorial"
          >
            &times;
          </button>
        </div>

        <h4 id="tour-tooltip-title" style={{ margin: '0 0 6px 0', fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
          {activeStep.title}
        </h4>

        {activeStep.description && (
          <p id="tour-tooltip-desc" style={{ margin: '0 0 10px', fontSize: '0.84rem', color: '#475569', lineHeight: 1.45 }}>
            {activeStep.description}
          </p>
        )}

        {activeStep.whatToDo && activeStep.whatToDo.length > 0 && (
          <ul style={{ margin: '0 0 12px', paddingLeft: 18, fontSize: '0.8rem', color: '#1e293b', lineHeight: 1.45, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {activeStep.whatToDo.map((tip, idx) => (
              <li key={idx}>{tip}</li>
            ))}
          </ul>
        )}

        {activeStep.tabsHint && activeStep.tabsHint.length > 0 && (
          <div style={{ marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Tabs here:</span>
            {activeStep.tabsHint.map((tabName, idx) => (
              <span key={idx} style={{ fontSize: '0.7rem', fontWeight: 700, background: '#f1f5f9', color: '#1d4ed8', padding: '2px 7px', borderRadius: 6 }}>
                {tabName}
              </span>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid #f1f5f9' }}>
          <button
            type="button"
            onClick={onSkipStep || onCloseTooltip}
            style={{
              background: 'none',
              border: 'none',
              color: '#64748b',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              padding: '4px 6px'
            }}
          >
            Close tour
          </button>

          <button
            type="button"
            onClick={() => onCompleteStep(activeStep.id)}
            style={{
              padding: '7px 16px',
              borderRadius: 8,
              border: 'none',
              background: isLastStep ? '#16a34a' : 'linear-gradient(135deg, #2563eb, #1d4ed8)',
              color: '#ffffff',
              fontSize: '0.82rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: isLastStep ? '0 2px 8px rgba(22, 163, 74, 0.3)' : '0 2px 8px rgba(37, 99, 235, 0.3)'
            }}
          >
            {isLastStep ? (
              <><i className="fas fa-check-circle" /> Finish Tour</>
            ) : (
              <><i className="fas fa-arrow-right" /> Next Stop</>
            )}
          </button>
        </div>
      </div>
    </>
  );
};

export default TutorialRunner;
