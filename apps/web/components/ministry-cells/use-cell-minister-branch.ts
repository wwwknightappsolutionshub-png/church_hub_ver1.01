'use client';

import { useApiQuery } from '@/lib/hooks/use-api-query';

export type CellMinisterDashboard = {
  branchId: string;
  branchName: string;
  canAssignLeaders: boolean;
  memberCount: number;
  lastAttendance: { presentCount: number; weekStart: string } | null;
  saturdayReport: 'waiting' | 'pending' | 'submitted';
  teaching: {
    id: string;
    title: string;
    description: string | null;
    fileUrl: string | null;
    content: string | null;
    branchId: string | null;
  }[];
};

export function useCellMinisterBranch() {
  return useApiQuery<CellMinisterDashboard>(['wsf-dashboard'], '/ministry-cells/wsf/dashboard');
}