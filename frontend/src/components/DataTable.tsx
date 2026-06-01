import React, { useState, useMemo } from 'react';

interface Column<T> {
  header: string;
  accessor: keyof T | ((row: T) => React.ReactNode);
  sortable?: boolean;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  searchPlaceholder?: string;
  searchField?: keyof T;
  bulkActions?: { label: string; action: (selectedItems: T[]) => void }[];
}

export function DataTable<T extends { id: string; [key: string]: any }>({
  columns,
  data,
  searchPlaceholder = 'Filter records...',
  searchField,
  bulkActions,
}: DataTableProps<T>) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<keyof T | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 10;

  // 1. Filter data based on search input
  const filteredData = useMemo(() => {
    if (!searchQuery || !searchField) return data;
    return data.filter((item) => {
      const value = item[searchField];
      return String(value).toLowerCase().includes(searchQuery.toLowerCase());
    });
  }, [data, searchQuery, searchField]);

  // 2. Sort data dynamically
  const sortedData = useMemo(() => {
    if (!sortField) return filteredData;
    const sorted = [...filteredData].sort((a, b) => {
      const aValue = a[sortField];
      const bValue = b[sortField];

      if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [filteredData, sortField, sortDirection]);

  // 3. Paginate sorted data
  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * rowsPerPage;
    return sortedData.slice(startIndex, startIndex + rowsPerPage);
  }, [sortedData, currentPage]);

  const totalPages = Math.ceil(sortedData.length / rowsPerPage);

  const handleSort = (field: keyof T) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
    setCurrentPage(1);
  };

  const handleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === paginatedData.length) {
      setSelectedIds(new Set());
    } else {
      const allIds = paginatedData.map((row) => row.id);
      setSelectedIds(new Set(allIds));
    }
  };

  const selectedRows = useMemo(() => {
    return data.filter((row) => selectedIds.has(row.id));
  }, [data, selectedIds]);

  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      
      {/* Control Panel: Search & Bulk Action Triggers */}
      <div className="flex flex-col sm:flex-row items-center justify-between p-4 gap-4 bg-slate-900/60 border-b border-slate-800">
        
        {searchField && (
          <div className="relative w-full sm:w-80">
            <svg className="absolute left-3 top-2.5 h-5 w-5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
        )}

        {/* Selected Items Bulk Actions */}
        {bulkActions && selectedIds.size > 0 && (
          <div className="flex items-center gap-3 w-full sm:w-auto animate-fade-in">
            <span className="text-xs font-semibold text-indigo-400 bg-indigo-950/40 border border-indigo-900/50 px-2.5 py-1 rounded">
              {selectedIds.size} Selected
            </span>
            <div className="flex gap-2">
              {bulkActions.map((actionObj) => (
                <button
                  key={actionObj.label}
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs rounded transition-colors duration-150 shadow"
                  onClick={() => actionObj.action(selectedRows)}
                >
                  {actionObj.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main High-Density Grid */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-slate-950/50 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              <th className="px-4 py-3.5 w-12 text-center">
                <input
                  type="checkbox"
                  className="rounded border-slate-800 text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 bg-slate-950 h-4 w-4 cursor-pointer"
                  checked={paginatedData.length > 0 && selectedIds.size === paginatedData.length}
                  onChange={handleSelectAll}
                />
              </th>
              {columns.map((col, index) => (
                <th
                  key={index}
                  className={`px-4 py-3.5 ${col.sortable ? 'cursor-pointer select-none hover:text-slate-200' : ''}`}
                  onClick={() => col.sortable && typeof col.accessor === 'string' && handleSort(col.accessor as keyof T)}
                >
                  <div className="flex items-center gap-1">
                    <span>{col.header}</span>
                    {col.sortable && sortField === col.accessor && (
                      <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-xs text-slate-300">
            {paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="text-center py-10 text-slate-500 font-medium">
                  No records matching the active query criteria were found.
                </td>
              </tr>
            ) : (
              paginatedData.map((row) => {
                const isSelected = selectedIds.has(row.id);
                return (
                  <tr
                    key={row.id}
                    className={`transition-colors duration-100 hover:bg-slate-800/30 ${
                      isSelected ? 'bg-indigo-950/10' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5 text-center">
                      <input
                        type="checkbox"
                        className="rounded border-slate-800 text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 bg-slate-950 h-4 w-4 cursor-pointer"
                        checked={isSelected}
                        onChange={() => handleSelectRow(row.id)}
                      />
                    </td>
                    {columns.map((col, idx) => {
                      let cellContent: React.ReactNode;
                      if (typeof col.accessor === 'function') {
                        cellContent = col.accessor(row);
                      } else {
                        cellContent = String(row[col.accessor as string] ?? '');
                      }
                      return (
                        <td key={idx} className="px-4 py-2.5 font-medium max-w-[200px] truncate">
                          {cellContent}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between p-4 gap-4 border-t border-slate-800 bg-slate-950/20 text-xs text-slate-400">
        <div>
          Showing <span className="font-semibold text-slate-200">{(currentPage - 1) * rowsPerPage + 1}</span> to{' '}
          <span className="font-semibold text-slate-200">
            {Math.min(currentPage * rowsPerPage, sortedData.length)}
          </span>{' '}
          of <span className="font-semibold text-slate-200">{sortedData.length}</span> records
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              className="px-3 py-1.5 border border-slate-800 bg-slate-900 rounded text-slate-400 hover:bg-slate-800 disabled:opacity-50 transition-colors"
              onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
            >
              Previous
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <button
                key={page}
                className={`px-3 py-1.5 rounded font-medium border transition-colors ${
                  page === currentPage
                    ? 'bg-indigo-600 border-indigo-500 text-white'
                    : 'bg-slate-900 border-slate-800 hover:bg-slate-800 text-slate-400'
                }`}
                onClick={() => setCurrentPage(page)}
              >
                {page}
              </button>
            ))}
            <button
              className="px-3 py-1.5 border border-slate-800 bg-slate-900 rounded text-slate-400 hover:bg-slate-800 disabled:opacity-50 transition-colors"
              onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages}
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
