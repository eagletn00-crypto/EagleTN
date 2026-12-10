import React from 'react';

export interface TunisiaLegalNoticeProps {
  readonly appRole?: 'client' | 'livreur' | 'partner';
}

export const TunisiaLegalNotice: React.FC<TunisiaLegalNoticeProps> = ({ appRole = 'client' }) => {
  return (
    <section
      aria-label="Mentions légales et protection des données"
      className="rounded-2xl border border-stone-200 bg-white p-4 text-xs leading-relaxed text-stone-700 shadow-xs"
    >
      <h2 className="mb-2 text-sm font-bold text-stone-900">
        Conditions Générales & Protection des Données (Tunisie)
      </h2>
      <ul className="list-disc space-y-1.5 pl-4">
        <li>
          <strong>Protection des données (Loi organique n° 2004-63 / INPDP) :</strong> Vos données personnelles
          (nom, numéro de téléphone, position GPS) sont collectées exclusivement pour l&apos;exécution et le suivi
          de la livraison et ne sont jamais revendues à des tiers.
        </li>
        <li>
          <strong>Paiement à la livraison (COD en Dinar Tunisien - DT) :</strong> Le règlement s&apos;effectue en
          espèces au moment de la remise de la commande contre communication du code PIN de sécurité.
        </li>
        {appRole === 'livreur' && (
          <li>
            <strong>Responsabilité d&apos;encaissement :</strong> Les sommes collectées en espèces demeurent sous la
            responsabilité du livreur jusqu&apos;au versement et à la régularisation auprès de l&apos;administration Eagle.
          </li>
        )}
        {appRole === 'partner' && (
          <li>
            <strong>Règlement Partenaire :</strong> Les reversements nets sont calculés automatiquement après
            déduction de la commission plateforme convenue contractuellement.
          </li>
        )}
      </ul>
    </section>
  );
};

export default TunisiaLegalNotice;
