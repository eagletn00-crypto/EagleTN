export interface PartnerAvailabilityInput {
  status?: string | null;
  isOpenFlag?: boolean | null;
  openingTime?: string | null;
  closingTime?: string | null;
  now?: Date;
}

export interface PartnerAvailabilityResult {
  isOpen: boolean;
  label: string;
  reason: 'flag_closed' | 'status_closed' | 'always_open' | 'open_window' | 'closed_window';
}

const CLOSED_STATUSES = new Set([
  'closed',
  'inactive',
  'suspended',
  'ferme',
  'fermé',
]);

function formatTunisHHMM(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Tunis',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function resolvePartnerAvailability(
  input: PartnerAvailabilityInput
): PartnerAvailabilityResult {
  if (input.isOpenFlag === false) {
    return { isOpen: false, label: 'Fermé actuellement', reason: 'flag_closed' };
  }

  const normalizedStatus = String(input.status ?? 'open').trim().toLowerCase();
  if (CLOSED_STATUSES.has(normalizedStatus)) {
    return { isOpen: false, label: 'Fermé actuellement', reason: 'status_closed' };
  }

  if (!input.openingTime || !input.closingTime) {
    return { isOpen: true, label: 'Ouvert', reason: 'always_open' };
  }

  const nowTunis = formatTunisHHMM(input.now ?? new Date());
  const openHHMM = input.openingTime.slice(0, 5);
  const closeHHMM = input.closingTime.slice(0, 5);

  const isOpen =
    openHHMM <= closeHHMM
      ? nowTunis >= openHHMM && nowTunis <= closeHHMM
      : nowTunis >= openHHMM || nowTunis <= closeHHMM;

  return isOpen
    ? { isOpen: true, label: `Ouvert jusqu'à ${closeHHMM}`, reason: 'open_window' }
    : { isOpen: false, label: `Fermé (Ouvre à ${openHHMM})`, reason: 'closed_window' };
}

export function isPartnerOpenNow(
  status?: string | null,
  openingTime?: string | null,
  closingTime?: string | null,
  isOpenFlag?: boolean | null
): { isOpen: boolean; label: string } {
  const { isOpen, label } = resolvePartnerAvailability({
    status,
    openingTime,
    closingTime,
    isOpenFlag,
  });
  return { isOpen, label };
}
