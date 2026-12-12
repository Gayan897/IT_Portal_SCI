import {
  TicketPriority,
  Impact,
  Urgency,
  PRIORITY_MATRIX,
  VALID_TICKET_TRANSITIONS,
  TicketStatus,
} from '../../common/interfaces/types';

describe('ITSM Business Logic & State Machines', () => {
  describe('Priority Calculation Matrix', () => {
    it('calculates High Impact + High Urgency as P1 Critical', () => {
      expect(PRIORITY_MATRIX[Impact.HIGH][Urgency.HIGH]).toBe(TicketPriority.P1);
    });

    it('calculates Medium Impact + High Urgency as P2 High', () => {
      expect(PRIORITY_MATRIX[Impact.MEDIUM][Urgency.HIGH]).toBe(TicketPriority.P2);
    });

    it('calculates Low Impact + Low Urgency as P4 Low', () => {
      expect(PRIORITY_MATRIX[Impact.LOW][Urgency.LOW]).toBe(TicketPriority.P4);
    });
  });

  describe('Ticket State Machine Transitions', () => {
    it('allows NEW tickets to transition to ASSIGNED or CANCELLED', () => {
      expect(VALID_TICKET_TRANSITIONS[TicketStatus.NEW]).toContain(TicketStatus.ASSIGNED);
      expect(VALID_TICKET_TRANSITIONS[TicketStatus.NEW]).toContain(TicketStatus.CANCELLED);
      expect(VALID_TICKET_TRANSITIONS[TicketStatus.NEW]).not.toContain(TicketStatus.RESOLVED);
    });

    it('allows IN_PROGRESS tickets to be paused into PENDING', () => {
      expect(VALID_TICKET_TRANSITIONS[TicketStatus.IN_PROGRESS]).toContain(TicketStatus.PENDING);
    });

    it('allows RESOLVED tickets to be REOPENED or CLOSED', () => {
      expect(VALID_TICKET_TRANSITIONS[TicketStatus.RESOLVED]).toContain(TicketStatus.CLOSED);
      expect(VALID_TICKET_TRANSITIONS[TicketStatus.RESOLVED]).toContain(TicketStatus.REOPENED);
    });

    it('does not allow CANCELLED tickets to transition to any state', () => {
      expect(VALID_TICKET_TRANSITIONS[TicketStatus.CANCELLED]).toHaveLength(0);
    });
  });
});

