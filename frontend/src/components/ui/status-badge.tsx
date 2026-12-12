import React from 'react';
import { TicketStatus } from '../../types';
import { Badge } from './badge';

export function StatusBadge({ status }: { status: TicketStatus }) {
  switch (status) {
    case 'NEW':
      return <Badge variant="info">New</Badge>;
    case 'ASSIGNED':
      return <Badge variant="purple">Assigned</Badge>;
    case 'IN_PROGRESS':
      return <Badge variant="warning">In Progress</Badge>;
    case 'PENDING':
      return <Badge variant="default">Pending</Badge>;
    case 'RESOLVED':
      return <Badge variant="success">Resolved</Badge>;
    case 'CLOSED':
      return <Badge variant="default">Closed</Badge>;
    case 'ESCALATED':
      return <Badge variant="danger">Escalated</Badge>;
    case 'REOPENED':
      return <Badge variant="warning">Reopened</Badge>;
    case 'CANCELLED':
      return <Badge variant="default">Cancelled</Badge>;
    default:
      return <Badge>{status}</Badge>;
  }
}

