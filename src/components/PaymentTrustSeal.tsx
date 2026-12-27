import { BadgeCheck, Lock, ShieldCheck } from 'lucide-react'

interface PaymentTrustSealProps {
  compact?: boolean
}

export function PaymentTrustSeal({ compact = false }: PaymentTrustSealProps) {
  return (
    <div className={compact ? 'trust-seal trust-seal-compact' : 'trust-seal'} aria-label="Payment security seal">
      <div className="trust-seal-head">
        <span className="trust-seal-shield">
          <ShieldCheck size={compact ? 18 : 22} />
        </span>
        <div>
          <strong>RentHood Verified Payment Protection</strong>
          <span>Secure payment via Cashfree · 256-bit SSL encrypted · Refundable deposit guarantee</span>
        </div>
      </div>
      <div className="trust-seal-badges">
        <span><Lock size={12} /> Secured by Cashfree</span>
        <span><BadgeCheck size={12} /> Verified UPI</span>
        <span><ShieldCheck size={12} /> 100% Deposit Refund</span>
      </div>
    </div>
  )
}
