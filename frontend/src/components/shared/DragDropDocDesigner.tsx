import React, { useState } from 'react';
import type { DocLayoutConfig } from './docLayoutConfig';

interface DraggableDocCanvasProps {
  layout: DocLayoutConfig;
  accentColor: string;
  blocks: Record<string, React.ReactNode>;
  onReorder: (fromIndex: number, toIndex: number) => void;
  editable?: boolean;
  maxWidth?: number;
}

export const DraggableDocCanvas: React.FC<DraggableDocCanvasProps> = ({
  layout,
  accentColor,
  blocks,
  onReorder,
  editable = true,
  maxWidth = 640,
}) => {
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const frameBorder: React.CSSProperties =
    layout.frameStyle === 'framed'
      ? { border: `3px double ${accentColor}`, borderRadius: 12 }
      : layout.frameStyle === 'accent-top'
        ? { border: '1px solid #e2e8f0', borderTop: `6px solid ${accentColor}`, borderRadius: 12 }
        : { border: '1px solid #e2e8f0', borderRadius: 12 };

  return (
    <div
      style={{
        width: '100%',
        maxWidth,
        margin: '0 auto',
        background: '#ffffff',
        color: '#0f172a',
        boxShadow: '0 20px 50px -15px rgba(15, 23, 42, 0.35)',
        overflow: 'hidden',
        padding: '22px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        ...frameBorder,
      }}
    >
      {layout.sections.map((sec, idx) => {
        if (!sec.visible) return null;
        const content = blocks[sec.id];
        if (!content) return null;

        const isDragging = draggedIdx === idx;
        const isDropTarget = overIdx === idx && draggedIdx !== null && draggedIdx !== idx;

        return (
          <div
            key={sec.id}
            draggable={editable}
            onDragStart={e => {
              if (!editable) return;
              setDraggedIdx(idx);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={e => {
              if (!editable) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (overIdx !== idx) setOverIdx(idx);
            }}
            onDragLeave={() => {
              if (overIdx === idx) setOverIdx(null);
            }}
            onDrop={e => {
              if (!editable) return;
              e.preventDefault();
              if (draggedIdx !== null && draggedIdx !== idx) {
                onReorder(draggedIdx, idx);
              }
              setDraggedIdx(null);
              setOverIdx(null);
            }}
            onDragEnd={() => {
              setDraggedIdx(null);
              setOverIdx(null);
            }}
            style={{
              position: 'relative',
              borderRadius: 8,
              padding: editable ? '8px 10px' : '2px 0',
              cursor: editable ? 'grab' : 'default',
              opacity: isDragging ? 0.45 : 1,
              border: isDropTarget
                ? `2px dashed ${accentColor}`
                : editable
                  ? '1px dashed rgba(148, 163, 184, 0.45)'
                  : '1px solid transparent',
              background: isDropTarget ? 'rgba(56, 189, 248, 0.08)' : 'transparent',
              transition: 'border-color 0.15s, background 0.15s, opacity 0.15s',
            }}
            title={editable ? `Drag to reorder "${sec.label}"` : undefined}
          >
            {editable && (
              <div
                style={{
                  position: 'absolute',
                  top: -9,
                  right: 8,
                  background: '#0f172a',
                  color: '#e2e8f0',
                  fontSize: '0.6rem',
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: 999,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  pointerEvents: 'none',
                  opacity: 0.82,
                }}
              >
                <i className="fas fa-grip-vertical" style={{ fontSize: 8, color: '#38bdf8' }} />
                {sec.label}
              </div>
            )}
            {content}
          </div>
        );
      })}
    </div>
  );
};

interface DocLayoutSidebarProps {
  layout: DocLayoutConfig;
  accentColor: string;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onToggleSection: (sectionId: string) => void;
  onChangeLayoutProp: <K extends 'headerAlign' | 'frameStyle'>(key: K, value: DocLayoutConfig[K]) => void;
  onReset: () => void;
}

export const DocLayoutSidebar: React.FC<DocLayoutSidebarProps> = ({
  layout,
  accentColor,
  onReorder,
  onToggleSection,
  onChangeLayoutProp,
  onReset,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  return (
    <div className="portal-card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#1e293b' }}>
          <i className="fas fa-arrows-alt" style={{ color: accentColor, marginRight: 6 }} />
          Drag &amp; Drop Layout
        </div>
        <button
          type="button"
          onClick={onReset}
          style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            color: '#2563eb',
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: 6,
            padding: '3px 8px',
            cursor: 'pointer',
          }}
        >
          ↺ Reset
        </button>
      </div>

      <p style={{ fontSize: '0.72rem', color: '#64748b', margin: '0 0 12px' }}>
        Drag sections below or directly on the live document preview to reorder them.
      </p>

      {/* Header Alignment & Frame Style */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.66rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>
            Header Alignment
          </label>
          <select
            value={layout.headerAlign}
            onChange={e => onChangeLayoutProp('headerAlign', e.target.value as DocLayoutConfig['headerAlign'])}
            style={{ width: '100%', padding: '6px 8px', borderRadius: 7, border: '1px solid #cbd5e1', fontSize: '0.76rem', fontWeight: 600 }}
          >
            <option value="split">Split (Logo Left)</option>
            <option value="center">Centered</option>
            <option value="left">Left Aligned</option>
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.66rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>
            Page Frame
          </label>
          <select
            value={layout.frameStyle}
            onChange={e => onChangeLayoutProp('frameStyle', e.target.value as DocLayoutConfig['frameStyle'])}
            style={{ width: '100%', padding: '6px 8px', borderRadius: 7, border: '1px solid #cbd5e1', fontSize: '0.76rem', fontWeight: 600 }}
          >
            <option value="accent-top">Accent Top Bar</option>
            <option value="framed">Double Border Frame</option>
            <option value="clean">Clean Minimal</option>
          </select>
        </div>
      </div>

      {/* Draggable Section List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {layout.sections.map((sec, idx) => {
          const isOver = overIdx === idx && dragIdx !== null && dragIdx !== idx;
          return (
            <div
              key={sec.id}
              draggable
              onDragStart={e => {
                setDragIdx(idx);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={e => {
                e.preventDefault();
                if (overIdx !== idx) setOverIdx(idx);
              }}
              onDragLeave={() => {
                if (overIdx === idx) setOverIdx(null);
              }}
              onDrop={e => {
                e.preventDefault();
                if (dragIdx !== null && dragIdx !== idx) {
                  onReorder(dragIdx, idx);
                }
                setDragIdx(null);
                setOverIdx(null);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 8,
                border: isOver ? `2px dashed ${accentColor}` : '1px solid #e2e8f0',
                background: dragIdx === idx ? '#f1f5f9' : '#fff',
                cursor: 'grab',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <i className="fas fa-grip-vertical" style={{ color: '#94a3b8', fontSize: 11 }} />
                <i className={`fas ${sec.icon}`} style={{ color: accentColor, fontSize: 11, width: 13 }} />
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: sec.visible ? '#1e293b' : '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {sec.label}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => idx > 0 && onReorder(idx, idx - 1)}
                  style={{ border: '1px solid #e2e8f0', background: '#f8fafc', borderRadius: 4, width: 20, height: 20, fontSize: 10, cursor: idx === 0 ? 'not-allowed' : 'pointer', opacity: idx === 0 ? 0.35 : 1 }}
                  title="Move up"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={idx === layout.sections.length - 1}
                  onClick={() => idx < layout.sections.length - 1 && onReorder(idx, idx + 1)}
                  style={{ border: '1px solid #e2e8f0', background: '#f8fafc', borderRadius: 4, width: 20, height: 20, fontSize: 10, cursor: idx === layout.sections.length - 1 ? 'not-allowed' : 'pointer', opacity: idx === layout.sections.length - 1 ? 0.35 : 1 }}
                  title="Move down"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSection(sec.id)}
                  style={{
                    border: 'none',
                    borderRadius: 5,
                    padding: '2px 7px',
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: sec.visible ? '#dcfce7' : '#f1f5f9',
                    color: sec.visible ? '#166534' : '#64748b',
                  }}
                >
                  {sec.visible ? 'Shown' : 'Hidden'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

