import React from 'react';
import { motion } from 'framer-motion';
import { X, Shield, FileText, Scale } from 'lucide-react';
import { createPortal } from 'react-dom';

export interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-end justify-center">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-[#1C1917]/60 backdrop-blur-sm"
      />
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
        className="relative w-full max-w-lg bg-[#FAF8F5] rounded-t-[2rem] z-[10000] flex flex-col max-h-[85vh] overflow-hidden shadow-2xl"
      >
        <div className="p-6 border-b border-[#1C1917]/10 flex items-center justify-between bg-[#FFFFFF]">
          <h3 className="text-[18px] font-black text-[#141413] flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#C59648]" />
            Conditions et Confidentialité
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#FAF8F5] flex items-center justify-center outline-none border border-[#1C1917]/10"
          >
            <X className="w-5 h-5 text-[#141413]" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-[13px] text-[#57534E] leading-relaxed bg-[#FFFFFF] flex-1">
          <section>
            <h4 className="text-[15px] font-bold text-[#141413] flex items-center gap-2 mb-2">
              <Shield className="w-4 h-4 text-[#C59648]" />
              Protection des Données (INPDP)
            </h4>
            <p>
              Conformément à la législation tunisienne relative à la protection des données
              personnelles (Loi organique n° 2004-63), vos données (localisation GPS, historique des
              commandes, numéro de téléphone) sont traitées de manière sécurisée et utilisées
              exclusivement pour exécuter la mise en relation. Elles sont partagées uniquement avec le
              partenaire commercial concerné et le prestataire de livraison indépendant afin
              d&apos;assurer la préparation et la remise de votre commande. Vous disposez d&apos;un
              droit d&apos;accès, de rectification et de suppression via nos canaux de contact.
            </p>
          </section>

          <section>
            <h4 className="text-[15px] font-bold text-[#141413] flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4 text-[#C59648]" />
              Conditions d&apos;Utilisation (CGU)
            </h4>
            <p>
              <strong className="text-[#141413]">Rôle de la plateforme :</strong> EAGLE TN est une
              plateforme numérique d&apos;intermédiation et de mise en relation entre les clients,
              les partenaires commerciaux et des prestataires de livraison indépendants opérant en
              Tunisie. EAGLE TN n&apos;est ni vendeur des produits proposés ni transporteur routier.
              Chaque partenaire commercial demeure seul responsable de la qualité, de la conformité
              et de la facturation de ses produits, et chaque prestataire indépendant assume la
              responsabilité du transport.
            </p>
            <p className="mt-2">
              <strong className="text-[#141413]">Paiement à la livraison (COD) :</strong> Le
              montant affiché à la validation comprend la valeur des produits (pour le compte du
              partenaire commercial), les frais de livraison éventuels et les taxes ou frais
              applicables selon la facturation en vigueur. Le client s&apos;engage à régler le
              montant exact lors de la remise validée par code PIN.
            </p>
            <p className="mt-2">
              <strong className="text-[#141413]">Délais et Force Majeure :</strong> Les délais
              affichés sont estimatifs. En cas de conditions climatiques extrêmes, d&apos;enjeux de
              sécurité routière ou de force majeure, le partenaire commercial ou le prestataire de
              livraison indépendant peut reporter ou annuler la livraison, et la plateforme en
              informera le client.
            </p>
          </section>
        </div>
      </motion.div>
    </div>,
    document.body
  );
};

export default LegalModal;
