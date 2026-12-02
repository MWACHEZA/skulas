import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Pagination } from '../shared/Pagination';
import { SkeletonTable } from '../shared/SkeletonLoader';
import { EmptyState, ErrorState } from './FeedbackAndLayout';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  sortable?: boolean;
  width?: string | number;
  render: (row: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  sortKey?: string;
  sortDirection?: 'asc' | 'desc';
  onSort?: (key: string) => void;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  renderRowActions?: (row: T) => React.ReactNode;
  pagination?: {
    currentPage: number;
    totalItems: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange?: (size: number) => void;
    itemLabel?: string;
  };
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'No records found',
  emptyDescription,
  emptyAction,
  sortKey,
  sortDirection,
  onSort,
  selectable = false,
  selectedIds,
  onSelectionChange,
  renderRowActions,
  pagination,
}: DataTableProps<T>) {
  if (loading) {
    return <SkeletonTable rows={6} cols={columns.length} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  if (data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  const allSelected =
    selectable && selectedIds && data.length > 0 && data.every((r) => selectedIds.has(rowKey(r)));

  const toggleAll = () => {
    if (!onSelectionChange) return;
    if (allSelected) {
      onSelectionChange(new Set());
    } else {
      onSelectionChange(new Set(data.map((r) => rowKey(r))));
    }
  };

  const toggleOne = (id: string) => {
    if (!onSelectionChange || !selectedIds) return;
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSelectionChange(next);
  };

  return (
    <div className="ax-table-wrap">
      <table className="ax-table">
        <thead>
          <tr>
            {selectable && (
              <th className="no-print" style={{ width: 40 }}>
                <input
                  type="checkbox"
                  aria-label="Select all visible rows"
                  checked={Boolean(allSelected)}
                  onChange={toggleAll}
                />
              </th>
            )}
            {columns.map((col) => (
              <th
                key={col.key}
                className={col.align === 'right' ? 'ax-align-right' : undefined}
                style={col.width ? { width: col.width } : undefined}
              >
                {col.sortable && onSort ? (
                  <button
                    type="button"
                    className="ax-sort-btn"
                    onClick={() => onSort(col.key)}
                    aria-label={`Sort by ${col.header}`}
                  >
                    {col.header}
                    {sortKey === col.key ? (
                      sortDirection === 'asc' ? (
                        <ArrowUp size={13} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ArrowDown size={13} strokeWidth={1.75} aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown size={13} strokeWidth={1.5} style={{ opacity: 0.45 }} aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  col.header
                )}
              </th>
            ))}
            {renderRowActions && (
              <th className="ax-align-right no-print" style={{ width: 120 }}>
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {data.map((row, idx) => {
            const id = rowKey(row);
            return (
              <tr key={id}>
                {selectable && (
                  <td className="no-print">
                    <input
                      type="checkbox"
                      aria-label={`Select row ${id}`}
                      checked={Boolean(selectedIds?.has(id))}
                      onChange={() => toggleOne(id)}
                    />
                  </td>
                )}
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={col.align === 'right' ? 'ax-align-right' : undefined}
                    data-numeric={col.align === 'right' ? 'true' : undefined}
                  >
                    {col.render(row, idx)}
                  </td>
                ))}
                {renderRowActions && (
                  <td className="ax-align-right no-print">
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {renderRowActions(row)}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {pagination && (
        <Pagination
          currentPage={pagination.currentPage}
          totalItems={pagination.totalItems}
          pageSize={pagination.pageSize}
          onPageChange={pagination.onPageChange}
          onPageSizeChange={pagination.onPageSizeChange}
          itemLabel={pagination.itemLabel}
        />
      )}
    </div>
  );
}

export default DataTable;

