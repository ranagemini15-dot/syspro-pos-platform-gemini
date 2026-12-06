import { useEffect, useState } from 'react';
import { Headphones, MessageCircle, ShieldCheck } from 'lucide-react';
import { detectBrowserOSLabel } from '../../lib/deviceIdentity';
import {
  buildGeneralSupportMessage,
  fetchPublicSupportContacts,
  openWhatsAppChat,
  type PublicSupportContacts,
} from '../../lib/whatsappSupport';
import { useAuthStore } from '../../store/authStore';

interface WhatsAppSupportCardProps {
  /** Opsional judul topik halaman saat ini (mis. judul panduan di /help/:slug) */
  topicHint?: string;
}

/**
 * Kartu "Butuh Bantuan Langsung?" dengan 2 jalur eskalasi WhatsApp kontekstual:
 * 1. Chat Supervisor Outlet (nomor PIC outlet -> fallback default)
 * 2. Chat Helpdesk IT (nomor global Backoffice)
 */
export function WhatsAppSupportCard({ topicHint }: WhatsAppSupportCardProps) {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const activeOutlet = useAuthStore((s) => s.activeOutlet);
  const terminalId = useAuthStore((s) => s.terminalId);

  const [contacts, setContacts] = useState<PublicSupportContacts | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchPublicSupportContacts(activeOutlet?.outlet_id).then((res) => {
      if (alive) setContacts(res);
    });
    return () => {
      alive = false;
    };
  }, [activeOutlet?.outlet_id]);

  if (!contacts || !contacts.enabled) return null;

  const hasSupervisor = Boolean(contacts.supervisor_number);
  const hasHelpdesk = Boolean(contacts.helpdesk_number);
  if (!hasSupervisor && !hasHelpdesk) return null;

  const outletLabel = activeOutlet
    ? `${activeOutlet.outlet_code} — ${activeOutlet.outlet_name}`
    : contacts.outlet_name || '';

  const handleOpen = (target: 'supervisor' | 'helpdesk') => {
    const phone = target === 'supervisor' ? contacts.supervisor_number : contacts.helpdesk_number;
    if (!phone) return;
    const msg = buildGeneralSupportMessage({
      targetLabel: target === 'supervisor' ? 'Supervisor Outlet' : 'Helpdesk IT',
      userName: user?.user_name,
      roleName: role?.role_name,
      outletLabel,
      terminalId,
      computerName: detectBrowserOSLabel(),
      pagePath: typeof window !== 'undefined' ? window.location.pathname : '/help',
      issueHint: topicHint ? `Terkait panduan "${topicHint}": [Tuliskan kendala singkat...]` : undefined,
    });
    openWhatsAppChat(phone, msg);
  };

  return (
    <section className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 dark:from-emerald-950/40 dark:via-slate-900 dark:to-teal-950/30 p-5 sm:p-6 shadow-xs print:hidden">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
            <MessageCircle className="h-3 w-3" />
            Eskalasi Cepat WhatsApp
          </div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Butuh Bantuan Langsung?
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
            Pesan WhatsApp akan terisi otomatis dengan identitas pengguna, outlet, terminal, dan versi aplikasi — tanpa
            menyertakan password maupun PIN.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasSupervisor && (
            <button
              type="button"
              onClick={() => handleOpen('supervisor')}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-xs font-extrabold shadow-xs transition"
            >
              <ShieldCheck className="h-4 w-4" />
              Chat Supervisor Outlet
            </button>
          )}
          {hasHelpdesk && (
            <button
              type="button"
              onClick={() => handleOpen('helpdesk')}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 px-4 py-2.5 text-xs font-extrabold transition"
            >
              <Headphones className="h-4 w-4" />
              Chat Helpdesk IT
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
