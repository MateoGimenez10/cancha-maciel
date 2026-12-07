export type CourtId = 5|7;
export interface Court { id: CourtId; name: string; enabled: boolean }
export interface Settings { name: string; timezone: string; total_cents: number; deposit_cents: number; court_id: CourtId }
export interface Slot { hour: number; start_at: string; end_at: string; elapsed: boolean; blocked: boolean; reserved: boolean }
export interface Availability { server_now: string; settings: Settings; slots: Slot[]; rain_closed: boolean; court: Court; courts: Court[] }
export type ReservationStatus = 'pending' | 'confirmed' | 'cancelled' | 'expired' | 'needs_attention';
export interface Charge { id: string; amount_cents: number; kind: 'deposit'|'balance'|'extra'; method: string; provider_id: string|null; created_at: string }
export interface Refund { id: string; amount_cents: number; status: 'pending'|'processing'|'completed'|'error'|'manual_pending'; method: string|null; provider_refund_id: string|null; updated_at: string }
export interface Incident { id: string; reservation_id: string|null; kind: string; message: string; created_at: string; resolved_at: string|null; court_id?: CourtId|null; court_name?: string }
export interface Audit { id: number; action: string; actor_id: string|null; detail: Record<string,unknown>; created_at: string }
export interface Reservation {
  id: string; code: string; day: string; hour: number; start_at: string; end_at: string; court_id: CourtId; court_name: string;
  full_name: string; phone: string; status: ReservationStatus; source: 'public'|'manual';
  total_cents: number; deposit_cents: number; paid_cents: number; deposit_paid_cents: number;
  balance_cents: number; payment_status: 'approved'|'processing'|'rejected'|'unpaid';
  expires_at: string|null; no_expiry: boolean; affected_by_rain: boolean; created_at: string;
  charges: Charge[]; refunds: Refund[]; incidents: Incident[]; history: Audit[];
  attempts: { provider_id: string; status: string; provider_updated_at: string }[];
}
export interface Block { id: string; day: string; hour: number|null; reason: string }
export interface Agenda { server_now: string; settings: Settings; reservations: Reservation[]; blocks: Block[]; incidents: Incident[]; court: Court; courts: Court[] }
export interface CancellationQuote { eligible: boolean; refund_cents: number; server_now: string; has_other_charges: boolean }
export interface Health { database: boolean; payments: boolean; auth: boolean; environment: string }

