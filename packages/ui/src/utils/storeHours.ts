export function isPartnerOpenNow(
  status?: string | null,
  openingTime?: string | null,
  closingTime?: string | null
): { isOpen: boolean; label: string } {
  const normalizedStatus = String(status ?? 'open').trim().toLowerCase();
  if (['closed', 'inactive', 'suspended', 'ferme', 'fermé'].includes(normalizedStatus)) {
    return { isOpen: false, label: 'Fermé actuellement' };
  }
  if (!openingTime || !closingTime) {
    return { isOpen: true, label: 'Ouvert' };
  }
  const nowTunis = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Tunis',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
  const openHHMM = openingTime.slice(0, 5);
  const closeHHMM = closingTime.slice(0, 5);
  const isOpen =
    openHHMM <= closeHHMM
      ? nowTunis >= openHHMM && nowTunis <= closeHHMM
      : nowTunis >= openHHMM || nowTunis <= closeHHMM;
  return isOpen
    ? { isOpen: true, label: `Ouvert jusqu'à ${closeHHMM}` }
    : { isOpen: false, label: `Fermé (Ouvre à ${openHHMM})` };
}
