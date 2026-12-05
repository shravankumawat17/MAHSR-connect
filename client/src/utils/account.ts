export interface AccountIdentity {
  email?: string | null;
}

const ACTIVE_BOOKING_KEY = 'mahsr_booking_id';

export function activeBookingKey(user?: AccountIdentity | null): string {
  const email = user?.email?.trim().toLowerCase();
  return email ? `${ACTIVE_BOOKING_KEY}:${email}` : ACTIVE_BOOKING_KEY;
}

export function readActiveBookingId(user?: AccountIdentity | null): string | null {
  try {
    return (
      localStorage.getItem(activeBookingKey(user)) ||
      sessionStorage.getItem(activeBookingKey(user))
    );
  } catch {
    return null;
  }
}

export function writeActiveBookingId(user: AccountIdentity | null | undefined, id: string | null): void {
  try {
    const key = activeBookingKey(user);
    if (id) {
      localStorage.setItem(key, id);
      sessionStorage.removeItem(key);
    } else {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearActiveBookingId(user?: AccountIdentity | null): void {
  writeActiveBookingId(user, null);
}

const BOOKING_OWNER_PREFIX = 'mahsr_booking_owner:';

function ownerTag(user?: AccountIdentity | null): string {
  return (user?.email || '').trim().toLowerCase() || 'guest';
}

export function setBookingOwner(bookingId: string, user?: AccountIdentity | null): void {
  try {
    localStorage.setItem(BOOKING_OWNER_PREFIX + bookingId, ownerTag(user));
  } catch {
    // ignore storage errors
  }
}

export function getBookingOwner(bookingId: string): string | null {
  try {
    return localStorage.getItem(BOOKING_OWNER_PREFIX + bookingId);
  } catch {
    return null;
  }
}

export function bookingBelongsTo(bookingId: string, user?: AccountIdentity | null): boolean {
  const owner = getBookingOwner(bookingId);
  return !owner || owner === ownerTag(user);
}
