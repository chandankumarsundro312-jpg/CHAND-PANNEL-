import { X } from 'lucide-react';
import type { LegalDocKey } from '../types.ts';

interface LegalModalProps {
  docKey: LegalDocKey | null;
  onClose: () => void;
}

const LEGAL_CONTENT: Record<
  LegalDocKey,
  { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
> = {
  about: {
    title: 'About ALL PANNEL',
    subtitle: 'All App Panels in One Place',
    sections: [
      {
        heading: 'Our Marketplace Mission',
        body: 'ALL PANNEL is a centralized digital app panel directory designed to help authorized operators discover, inspect, and manage verified Android panel releases from a single unified dashboard.',
      },
      {
        heading: 'Simple ₹199 UPI Lifetime Access',
        body: 'Instead of recurring monthly fees, ALL PANNEL offers transparent one-time ₹199 lifetime membership via direct UPI transfer to razypy@ptyes. Submit your UTR number or payment screenshot for fast administrator verification and permanent access.',
      },
      {
        heading: 'Authorized Distribution Standard',
        body: 'Every APK listed on ALL PANNEL is uploaded and maintained exclusively by authorized platform administrators. Private storage and signed download URLs ensure packages are delivered securely only to verified account holders.',
      },
    ],
  },
  contact: {
    title: 'Contact Us',
    subtitle: 'Support & Verification Desk',
    sections: [
      {
        heading: 'UPI Payment Verification Support',
        body: 'For UPI verification inquiries regarding transfers to razypy@ptyes or authorized panel access questions, contact support@allpannel.in with your mobile number and 12-digit UTR reference.',
      },
      {
        heading: 'Authorized Panel Listing Requests',
        body: 'Software owners and authorized distributors who wish to list or update an official APK package on ALL PANNEL can contact partners@allpannel.in with ownership documentation.',
      },
      {
        heading: 'Verification Hours',
        body: 'Monday to Sunday, 9:00 AM – 10:00 PM IST. Submitted UTR and screenshot proofs are reviewed promptly inside the ALL PANNEL Admin Console.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How ALL PANNEL Protects Your Account Data',
    sections: [
      {
        heading: 'Information We Collect',
        body: 'We collect only the information required to operate your membership account: your name, account email, mobile number, submitted UPI UTR reference or payment proof screenshot, and authorized APK download history.',
      },
      {
        heading: 'Private Payment Proof Storage',
        body: 'Uploaded payment screenshots are stored in private server storage accessible strictly to authenticated ALL PANNEL administrators for verifying ₹199 transfers to razypy@ptyes.',
      },
      {
        heading: 'Data Usage & Control',
        body: 'Your account details are used strictly to verify UPI membership eligibility and generate time-limited APK download links. We never sell or rent user mobile numbers or records to third parties.',
      },
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    subtitle: 'Platform Usage & Membership Terms',
    sections: [
      {
        heading: 'Account Responsibility',
        body: 'Each ALL PANNEL membership is tied to an individual verified account. Sharing accounts, submitting falsified payment screenshots, or redistributing private signed download URLs is prohibited and will result in access revocation.',
      },
      {
        heading: '₹199 Lifetime Access',
        body: 'Lifetime access grants ongoing permission to download all published, owner-authorized APK entries hosted on ALL PANNEL for the operational life of the platform once your ₹199 UPI transfer to razypy@ptyes is approved by an administrator.',
      },
      {
        heading: 'Acceptable Use',
        body: 'Users agree to install and operate downloaded panels strictly in accordance with applicable Indian laws, financial compliance guidelines, and the respective software license terms.',
      },
    ],
  },
  refund: {
    title: 'Refund Policy',
    subtitle: 'Digital Membership & UPI Resolution',
    sections: [
      {
        heading: 'Digital Access Delivery',
        body: 'Because the ₹199 lifetime unlock immediately grants permanent access to protected APK downloads upon admin verification, approved and unlocked memberships are generally non-refundable.',
      },
      {
        heading: 'Duplicate Transfers',
        body: 'If you accidentally sent two ₹199 UPI transfers to razypy@ptyes for the same account, email support@allpannel.in with both 12-digit UTR numbers for verification and refund of the duplicate transfer.',
      },
    ],
  },
  disclaimer: {
    title: 'Disclaimer',
    subtitle: 'Authorized Software Distribution Notice',
    sections: [
      {
        heading: 'Authorized Distribution Only',
        body: 'ALL PANNEL only lists and distributes application panels and APK files that the website owner is legally authorized to publish and distribute. Sample panel entries are placeholders until updated with official authorized packages by the administrator.',
      },
      {
        heading: 'Independent Platform',
        body: 'ALL PANNEL is an independent digital app panel marketplace and is not affiliated with, endorsed by, or sponsored by any third-party trademark holder unless explicitly stated in an authorized distribution agreement.',
      },
    ],
  },
};

export function LegalModal({ docKey, onClose }: LegalModalProps) {
  if (!docKey) return null;
  const doc = LEGAL_CONTENT[docKey];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div
        className="glass-surface-elevated w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl p-6 sm:p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-white/10">
          <div>
            <p className="text-xs font-medium text-indigo-300">{doc.subtitle}</p>
            <h2 id="legal-modal-title" className="text-2xl font-semibold text-white mt-1">
              {doc.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-6 space-y-6">
          {doc.sections.map((section) => (
            <div key={section.heading}>
              <h3 className="text-base font-semibold text-slate-100">{section.heading}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{section.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 pt-5 border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 text-sm font-medium rounded-xl bg-white/10 hover:bg-white/15 text-white transition-colors whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
