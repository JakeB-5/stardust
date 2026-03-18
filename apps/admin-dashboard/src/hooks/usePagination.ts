// Reusable pagination logic hook

import { useState, useCallback } from 'react';
import type { PaginationState } from '../types.js';

export interface UsePaginationOptions {
  initialPage?: number;
  initialPageSize?: number;
  total?: number;
}

export interface UsePaginationReturn {
  pagination: PaginationState;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
  setTotal: (total: number) => void;
  nextPage: () => void;
  prevPage: () => void;
  firstPage: () => void;
  lastPage: () => void;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
  pageNumbers: number[];
  startIndex: number;
  endIndex: number;
}

export function usePagination(options: UsePaginationOptions = {}): UsePaginationReturn {
  const { initialPage = 1, initialPageSize = 20, total: initialTotal = 0 } = options;

  const [pagination, setPagination] = useState<PaginationState>({
    page: initialPage,
    pageSize: initialPageSize,
    total: initialTotal,
  });

  const totalPages = Math.max(1, Math.ceil(pagination.total / pagination.pageSize));

  const setPage = useCallback((page: number) => {
    setPagination(prev => ({
      ...prev,
      page: Math.max(1, Math.min(page, Math.max(1, Math.ceil(prev.total / prev.pageSize)))),
    }));
  }, []);

  const setPageSize = useCallback((size: number) => {
    setPagination(prev => ({
      ...prev,
      pageSize: Math.max(1, size),
      page: 1,
    }));
  }, []);

  const setTotal = useCallback((total: number) => {
    setPagination(prev => ({
      ...prev,
      total,
      page: Math.min(prev.page, Math.max(1, Math.ceil(total / prev.pageSize))),
    }));
  }, []);

  const nextPage = useCallback(() => {
    setPagination(prev => {
      const tp = Math.max(1, Math.ceil(prev.total / prev.pageSize));
      return { ...prev, page: Math.min(prev.page + 1, tp) };
    });
  }, []);

  const prevPage = useCallback(() => {
    setPagination(prev => ({ ...prev, page: Math.max(prev.page - 1, 1) }));
  }, []);

  const firstPage = useCallback(() => {
    setPagination(prev => ({ ...prev, page: 1 }));
  }, []);

  const lastPage = useCallback(() => {
    setPagination(prev => {
      const tp = Math.max(1, Math.ceil(prev.total / prev.pageSize));
      return { ...prev, page: tp };
    });
  }, []);

  // Generate a sliding window of page numbers around the current page
  const pageNumbers = (() => {
    const delta = 2;
    const range: number[] = [];
    const left = Math.max(1, pagination.page - delta);
    const right = Math.min(totalPages, pagination.page + delta);
    for (let i = left; i <= right; i++) range.push(i);
    return range;
  })();

  const startIndex = (pagination.page - 1) * pagination.pageSize + 1;
  const endIndex = Math.min(pagination.page * pagination.pageSize, pagination.total);

  return {
    pagination,
    setPage,
    setPageSize,
    setTotal,
    nextPage,
    prevPage,
    firstPage,
    lastPage,
    totalPages,
    hasNext: pagination.page < totalPages,
    hasPrev: pagination.page > 1,
    pageNumbers,
    startIndex: pagination.total > 0 ? startIndex : 0,
    endIndex: pagination.total > 0 ? endIndex : 0,
  };
}
