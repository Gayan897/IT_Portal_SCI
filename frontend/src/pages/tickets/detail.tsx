import React from 'react';
import { useParams } from 'react-router-dom';
import { SpiceworksTicketWorkspace } from '../../components/tickets/spiceworks-ticket-workspace';

interface TicketDetailPageProps {
  ticketId?: string;
}

export function TicketDetailPage({ ticketId }: TicketDetailPageProps = {}) {
  const { id: routeId } = useParams<{ id: string }>();
  const id = ticketId || routeId;

  if (!id) {
    return (
      <div className="h-full flex items-center justify-center text-slate-400 text-xs">
        No ticket selected.
      </div>
    );
  }

  return <SpiceworksTicketWorkspace ticketId={id} isFullPage={true} />;
}

export default TicketDetailPage;
