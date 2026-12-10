import React from 'react';
import { Scale, Receipt, KeyRound, ShieldAlert, Building2 } from 'lucide-react';

export interface ReceiptTermsProps {
  timbreFiscal?: number;
  className?: string;
}

export const ReceiptTerms: React.FC<ReceiptTermsProps> = ({
  timbreFiscal = 1.0,
  className = '',
}) => {
  const formattedTimbre = Number(timbreFiscal).toFixed(3);

  return (
    <section
      aria-label="Mentions legales et conditions de livraison"
      className={`bg-[#FFFFFF] border border-[#E8E3DB] rounded-[24px] p-5 text-[#141413] space-y-4 ${className}`}
    >
      <div className="flex items-center justify-between border-b border-[#E8E3DB] pb-3">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#C59648]" />
          <h3 className="text-[13px] font-black uppercase tracking-wider text-[#141413]">
            Cadre Juridique &amp; Conditions de Livraison
          </h3>
        </div>
        <span className="text-[11px] font-bold text-[#A37836] bg-[#FAF8F5] border border-[#E8E3DB] px-2.5 py-0.5 rounded-full">
          The-Eagletn
        </span>
      </div>

      <div className="space-y-3.5 text-[12px] leading-relaxed">
        <div className="flex items-start gap-3 bg-[#FAF8F5] border border-[#E8E3DB] rounded-2xl p-3.5">
          <Building2 className="w-4 h-4 text-[#A37836] shrink-0 mt-0.5" />
          <div>
            <p className="font-black text-[#141413]">
              Statut d&apos;intermediation technologique
            </p>
            <p className="text-[#6E6A63] font-medium mt-0.5">
              The-Eagletn agit exclusivement en qualite de plateforme numerique
              d&apos;intermediation technologique reliant les commerces et etablissements
              immatricules (Partenaires RNE) aux livreurs independants patentes ou
              auto-entrepreneurs, conformement a la legislation tunisienne en vigueur
              (notamment la Loi n° 2004-33 et le cadre Startup Act). The-Eagletn ne produit pas
              les articles proposes par les Partenaires RNE et n&apos;emploie pas les livreurs
              independants sous lien de subordination salariale.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 bg-[#FAF8F5] border border-[#E8E3DB] rounded-2xl p-3.5">
          <Receipt className="w-4 h-4 text-[#A37836] shrink-0 mt-0.5" />
          <div>
            <p className="font-black text-[#141413]">
              Transparence tarifaire et timbre fiscal ({formattedTimbre} DT)
            </p>
            <p className="text-[#6E6A63] font-medium mt-0.5">
              Le montant total affiche avant confirmation inclut le prix des articles choisis,
              les frais de livraison applicables le cas echeant, ainsi que le timbre fiscal
              obligatoire de {formattedTimbre} DT (1.000 DT) applique conformement aux
              dispositions fiscales tunisiennes en vigueur. Tout reglement en especes a la
              livraison (COD) est libelle en Dinars Tunisiens (DT) avec trois decimales.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 bg-[#FAF8F5] border border-[#E8E3DB] rounded-2xl p-3.5">
          <KeyRound className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
          <div>
            <p className="font-black text-[#141413]">
              Verification obligatoire par code PIN a 4 chiffres
            </p>
            <p className="text-[#6E6A63] font-medium mt-0.5">
              A la remise de la commande, le client ou son mandataire doit communiquer au
              livreur le code PIN de securite a 4 chiffres genere lors de la validation. La
              validation de ce code PIN atteste de la remise effective de la commande et du
              reglement correspondant.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 bg-[#FAF8F5] border border-[#E8E3DB] rounded-2xl p-3.5">
          <ShieldAlert className="w-4 h-4 text-[#C59648] shrink-0 mt-0.5" />
          <div>
            <p className="font-black text-[#141413]">
              Securite routiere et responsabilite des livreurs independants
            </p>
            <p className="text-[#6E6A63] font-medium mt-0.5">
              Les prestations de transport sur deux-roues sont executees par des livreurs
              independants titulaires des autorisations, assurances et equipements requis par le
              Code de la route tunisien. Chaque livreur demeure seul responsable de la conduite
              securisee de son motocycle et du respect des regles de circulation ;
              The-Eagletn ne saurait etre tenue responsable des retards lies a la circulation,
              aux conditions meteorologiques, a un cas de force majeure ou a une adresse /
              coordonnee GPS incomplete fournie lors de la commande.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ReceiptTerms;
