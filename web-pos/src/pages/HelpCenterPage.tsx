import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  GraduationCap,
  Hash,
  HelpCircle,
  Keyboard,
  Layers,
  Lightbulb,
  Package,
  PlugZap,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Store,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  HELP_GUIDES,
  HELP_QUIZ_QUESTIONS,
  HELP_ROLE_FILTERS,
  KEYBOARD_SHORTCUTS,
  ONBOARDING_CHECKLIST,
  TROUBLESHOOTING_ITEMS,
  type HelpIconKey,
  type HelpRoleCategory,
} from '../data/helpCenterData';
import { useAppVersionStatus } from '../hooks/useAppVersionStatus';
import { useAuthStore } from '../store/authStore';
import { useThemeStore } from '../store/themeStore';
import { WhatsAppSupportCard } from '../components/common/WhatsAppSupportCard';

const ONBOARDING_STORAGE_KEY = 'syspro-help-onboarding-v2';

const ICON_MAP: Record<HelpIconKey, typeof ShoppingCart> = {
  cart: ShoppingCart,
  shield: ShieldCheck,
  store: Store,
  package: Package,
  gateway: PlugZap,
  printer: Printer,
  supplier: Building2,
  layers: Layers,
};

function loadCheckedIds(): string[] {
  try {
    const raw = localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function HelpCenterPage() {
  const { slug } = useParams<{ slug?: string }>();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const isLoggedIn = Boolean(useAuthStore((s) => s.accessToken));
  const applyToDom = useThemeStore((s) => s.applyToDom);
  const { clientVersion } = useAppVersionStatus();

  const [query, setQuery] = useState('');
  const [guideRoleFilter, setGuideRoleFilter] = useState<HelpRoleCategory>('ALL');
  const [checklistRoleFilter, setChecklistRoleFilter] = useState<
    'ALL' | 'Kasir' | 'Supervisor' | 'Gudang / Finance' | 'Admin / IT' | 'Supplier B2B'
  >('ALL');
  const [checkedIds, setCheckedIds] = useState<string[]>(loadCheckedIds);
  const [openFaq, setOpenFaq] = useState<string | null>(TROUBLESHOOTING_ITEMS[0]?.code ?? null);
  const [activeTab, setActiveTab] = useState<'guides' | 'onboarding' | 'quiz'>('guides');
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  useEffect(() => {
    applyToDom();
  }, [applyToDom]);

  useEffect(() => {
    if (hash) {
      const targetId = hash.replace(/^#/, '');
      const timer = window.setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 60);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [slug, hash]);

  useEffect(() => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(checkedIds));
    } catch {
      // ignore storage quota error
    }
  }, [checkedIds]);

  const activeGuide = useMemo(
    () => (slug ? HELP_GUIDES.find((g) => g.slug === slug) ?? null : null),
    [slug],
  );

  const activeIndex = useMemo(
    () => (activeGuide ? HELP_GUIDES.findIndex((g) => g.slug === activeGuide.slug) : -1),
    [activeGuide],
  );
  const prevGuide = activeIndex > 0 ? HELP_GUIDES[activeIndex - 1] : null;
  const nextGuide =
    activeIndex >= 0 && activeIndex < HELP_GUIDES.length - 1 ? HELP_GUIDES[activeIndex + 1] : null;

  const qNorm = query.trim().toLowerCase();

  const filteredGuides = useMemo(() => {
    return HELP_GUIDES.filter((g) => {
      if (guideRoleFilter !== 'ALL' && !g.roleCategories.includes(guideRoleFilter)) {
        return false;
      }
      if (!qNorm) return true;
      const hay = [
        g.title,
        g.roleBadge,
        g.description,
        g.routeHint,
        ...g.keywords,
        ...g.sections.flatMap((s) => [s.heading, s.summary, ...(s.steps ?? []), ...(s.bullets ?? [])]),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(qNorm);
    });
  }, [guideRoleFilter, qNorm]);

  const deepSectionHits = useMemo(() => {
    if (qNorm.length < 2) return [];
    const hits: Array<{
      guideSlug: string;
      guideOrder: string;
      guideShortTitle: string;
      sectionId: string;
      heading: string;
      summary: string;
    }> = [];
    for (const g of HELP_GUIDES) {
      for (const s of g.sections) {
        const hay = [
          g.title,
          ...g.keywords,
          s.heading,
          s.summary,
          ...(s.steps ?? []),
          ...(s.bullets ?? []),
          s.tip ?? '',
          s.warning ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (hay.includes(qNorm)) {
          hits.push({
            guideSlug: g.slug,
            guideOrder: g.order,
            guideShortTitle: g.shortTitle,
            sectionId: s.id,
            heading: s.heading,
            summary: s.summary,
          });
        }
      }
    }
    return hits.slice(0, 6);
  }, [qNorm]);

  const filteredShortcuts = useMemo(() => {
    if (!qNorm) return KEYBOARD_SHORTCUTS;
    return KEYBOARD_SHORTCUTS.filter((sc) =>
      `${sc.keys} ${sc.area} ${sc.action}`.toLowerCase().includes(qNorm),
    );
  }, [qNorm]);

  const filteredTroubleshoot = useMemo(() => {
    if (!qNorm) return TROUBLESHOOTING_ITEMS;
    return TROUBLESHOOTING_ITEMS.filter((t) =>
      `${t.code} ${t.symptom} ${t.cause} ${t.solution}`.toLowerCase().includes(qNorm),
    );
  }, [qNorm]);

  const visibleChecklist = useMemo(
    () =>
      checklistRoleFilter === 'ALL'
        ? ONBOARDING_CHECKLIST
        : ONBOARDING_CHECKLIST.filter((i) => i.role === checklistRoleFilter),
    [checklistRoleFilter],
  );

  const toggleChecklist = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const progressPct = Math.round(
    (checkedIds.length / Math.max(1, ONBOARDING_CHECKLIST.length)) * 100,
  );

  const quizScore = useMemo(() => {
    return HELP_QUIZ_QUESTIONS.reduce(
      (acc, q) => acc + (quizAnswers[q.id] === q.correctIndex ? 1 : 0),
      0,
    );
  }, [quizAnswers]);

  const allQuizAnswered = Object.keys(quizAnswers).length === HELP_QUIZ_QUESTIONS.length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur print:hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <Link to="/help" className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-xs shrink-0">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="leading-tight truncate">
              <div className="font-extrabold text-sm tracking-tight text-slate-900 dark:text-white flex items-center gap-2 truncate">
                <span className="truncate">SYSPro POS · Pusat Bantuan</span>
                <span className="hidden sm:inline-block rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 px-2 py-0.5 text-[10px] font-mono font-bold">
                  v{clientVersion}
                </span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Dokumentasi Pengguna Final &amp; Akademi Operasional
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Panduan
            </button>
            <Link
              to="/supplier/login"
              className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-cyan-300/80 dark:border-cyan-800 bg-cyan-50/70 dark:bg-cyan-950/40 text-cyan-800 dark:text-cyan-300 px-3 py-1.5 text-xs font-bold hover:bg-cyan-100 dark:hover:bg-cyan-900/50 transition"
            >
              <Building2 className="h-3.5 w-3.5" />
              Portal Supplier
            </Link>
            <Link
              to={isLoggedIn ? '/pos' : '/login'}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 text-xs font-extrabold shadow-xs"
            >
              {isLoggedIn ? 'Kembali ke Aplikasi' : 'Masuk ke SYSPro POS'}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* ARTICLE DETAIL VIEW (/help/:slug) */}
      {activeGuide ? (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 print:hidden">
            <button
              type="button"
              onClick={() => navigate('/help')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Beranda Pusat Bantuan
            </button>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Rute modul: <b>{activeGuide.routeHint}</b>
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <aside className="lg:col-span-3 space-y-4 lg:sticky lg:top-20 print:hidden">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  Daftar Isi Halaman
                </div>
                <nav className="space-y-1">
                  {activeGuide.sections.map((sec) => (
                    <a
                      key={sec.id}
                      href={`#${sec.id}`}
                      className="block rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 transition"
                    >
                      {sec.heading}
                    </a>
                  ))}
                </nav>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                  Semua Modul ({HELP_GUIDES.length})
                </div>
                {HELP_GUIDES.map((g) => {
                  const Icon = ICON_MAP[g.icon];
                  const isCurr = g.slug === activeGuide.slug;
                  return (
                    <Link
                      key={g.slug}
                      to={`/help/${g.slug}`}
                      className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                        isCurr
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {g.order}. {g.shortTitle}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </aside>

            <article className="lg:col-span-9 space-y-6">
              <div className={`rounded-3xl bg-gradient-to-br ${activeGuide.accent} text-white p-6 sm:p-8 shadow-sm`}>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold opacity-90 mb-2">
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5">Modul {activeGuide.order}</span>
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5">{activeGuide.roleBadge}</span>
                  <span>· Estimasi baca {activeGuide.readTime}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{activeGuide.title}</h1>
                <p className="text-sm text-white/90 mt-2 max-w-2xl leading-relaxed">{activeGuide.description}</p>
              </div>

              {activeGuide.sections.map((sec) => (
                <section
                  key={sec.id}
                  id={sec.id}
                  className="scroll-mt-20 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
                >
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      {sec.heading}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">{sec.summary}</p>
                  </div>

                  {sec.steps && sec.steps.length > 0 && (
                    <ol className="space-y-2.5">
                      {sec.steps.map((st, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3 text-xs sm:text-sm leading-relaxed"
                        >
                          <span className="h-6 w-6 rounded-full bg-indigo-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span className="text-slate-700 dark:text-slate-200">{st}</span>
                        </li>
                      ))}
                    </ol>
                  )}

                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="space-y-2">
                      {sec.bullets.map((b, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed"
                        >
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {sec.tip && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-3.5 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                      <Lightbulb className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        <b>Tips Lapangan:</b> {sec.tip}
                      </span>
                    </div>
                  )}

                  {sec.warning && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 p-3.5 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200">
                      <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <b>Perhatian Keamanan:</b> {sec.warning}
                      </span>
                    </div>
                  )}
                </section>
              ))}

              {(activeGuide.slug === 'kasir-pos' || activeGuide.slug === 'hardware-cfd-troubleshooting') && (
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3">
                  <h2 className="text-base font-extrabold flex items-center gap-2">
                    <Keyboard className="h-4 w-4 text-indigo-600" />
                    Ringkasan Shortcut Keyboard (Siap Cetak)
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {KEYBOARD_SHORTCUTS.map((sc) => (
                      <div
                        key={sc.keys}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2"
                      >
                        <span className="text-slate-700 dark:text-slate-200">{sc.action}</span>
                        <kbd className="rounded-lg bg-slate-900 dark:bg-slate-700 text-white px-2 py-0.5 font-mono text-[11px] font-bold shrink-0">
                          {sc.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 print:hidden">
                {prevGuide ? (
                  <Link
                    to={`/help/${prevGuide.slug}`}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-indigo-400 transition flex items-center gap-3"
                  >
                    <ArrowLeft className="h-4 w-4 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Sebelumnya</div>
                      <div className="text-xs font-extrabold truncate">{prevGuide.title}</div>
                    </div>
                  </Link>
                ) : (
                  <div />
                )}

                {nextGuide && (
                  <Link
                    to={`/help/${nextGuide.slug}`}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-indigo-400 transition flex items-center justify-end gap-3 text-right"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Berikutnya</div>
                      <div className="text-xs font-extrabold truncate">{nextGuide.title}</div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-indigo-600 shrink-0" />
                  </Link>
                )}
              </div>
            </article>
          </div>
        </main>
      ) : (
        /* LANDING PAGE HELP CENTER (/help/) */
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
          <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-10 shadow-lg relative overflow-hidden">
            <div className="max-w-3xl space-y-4 relative z-10">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-bold text-indigo-200">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  Pusat Belajar Mandiri · SYSPro POS v{clientVersion}
                </span>
                <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-[10px] font-bold text-emerald-200">
                  {HELP_GUIDES.length} Modul · 9 Role RBAC · Portal Supplier B2B
                </span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                Panduan Lengkap Kasir, Backoffice, Wisata Quran &amp; Portal Supplier B2B
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                Temukan langkah operasional, shortcut keyboard, kode error, hingga simulasi kesiapan staf baru lewat Checklist Onboarding dan Kuis interaktif.
              </p>

              <div className="relative pt-1 max-w-2xl">
                <Search className="h-4 w-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 mt-0.5" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari cepat: QRIS, Safe Drop, ROI Promo, ASN QR, Settlement, Desainer Dokumen, 403..."
                  className="w-full rounded-2xl bg-white text-slate-900 pl-11 pr-4 py-3 text-sm font-medium shadow-md outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {['QRIS', 'Shift', 'ROI Promo', 'Settlement', 'ASN', 'Desainer Dokumen', '403', '409', 'Wisata Quran'].map(
                  (tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setQuery(tag)}
                      className="rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1 font-semibold text-indigo-100 transition"
                    >
                      #{tag}
                    </button>
                  ),
                )}
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="rounded-full bg-rose-500/30 hover:bg-rose-500/40 px-2.5 py-1 font-bold text-rose-100"
                  >
                    Reset Pencarian
                  </button>
                )}
              </div>

              {deepSectionHits.length > 0 && (
                <div className="max-w-2xl rounded-2xl bg-slate-950/75 border border-white/15 p-3 space-y-1.5 backdrop-blur">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-300 px-2">
                    Lompat Langsung ke Sub-Topik ({deepSectionHits.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {deepSectionHits.map((hit) => (
                      <Link
                        key={`${hit.guideSlug}-${hit.sectionId}`}
                        to={`/help/${hit.guideSlug}#${hit.sectionId}`}
                        className="rounded-xl bg-white/5 hover:bg-white/15 px-3 py-2 transition flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-mono text-indigo-300 flex items-center gap-1">
                            <Hash className="h-2.5 w-2.5" />
                            Modul {hit.guideOrder} · {hit.guideShortTitle}
                          </div>
                          <div className="text-xs font-bold text-white truncate">{hit.heading}</div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-indigo-300 shrink-0 mt-1" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="inline-flex flex-wrap rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setActiveTab('guides')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition ${
                  activeTab === 'guides'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Panduan Per Peran ({filteredGuides.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('onboarding')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition ${
                  activeTab === 'onboarding'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Checklist Onboarding ({progressPct}%)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('quiz')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition ${
                  activeTab === 'quiz'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5" />
                Kuis Kesiapan ({HELP_QUIZ_QUESTIONS.length} Soal)
              </button>
            </div>
          </div>

          {activeTab === 'guides' && (
            <div className="space-y-10">
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      Jalur Belajar Berdasarkan Peran
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pilih peran Anda untuk menyaring panduan yang paling relevan.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-bold print:hidden">
                    {HELP_ROLE_FILTERS.map((rf) => (
                      <button
                        key={rf}
                        type="button"
                        onClick={() => setGuideRoleFilter(rf)}
                        className={`rounded-full px-3 py-1 transition ${
                          guideRoleFilter === rf
                            ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                        }`}
                      >
                        {rf === 'ALL' ? 'Semua Peran' : rf}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredGuides.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                    Tidak ada modul yang cocok dengan filter atau kata kunci <b>&ldquo;{query}&rdquo;</b>.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredGuides.map((g) => {
                      const Icon = ICON_MAP[g.icon];
                      return (
                        <Link
                          key={g.slug}
                          to={`/help/${g.slug}`}
                          className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-indigo-400 dark:hover:border-indigo-600 hover:shadow-md transition flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div
                                className={`h-10 w-10 rounded-xl bg-gradient-to-br ${g.accent} text-white flex items-center justify-center shadow-xs shrink-0`}
                              >
                                <Icon className="h-5 w-5" />
                              </div>
                              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300 truncate max-w-[190px]">
                                {g.roleBadge}
                              </span>
                            </div>

                            <div>
                              <div className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                MODUL {g.order} · {g.readTime}
                              </div>
                              <h3 className="text-base font-extrabold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition mt-0.5">
                                {g.title}
                              </h3>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                                {g.description}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                            <span>{g.sections.length} topik utama</span>
                            <span className="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition">
                              Pelajari <ChevronRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold flex items-center gap-2">
                      <Keyboard className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      Cheat Sheet Shortcut Keyboard
                    </h2>
                    <span className="text-[10px] font-bold text-slate-400">KASIR &amp; BACKOFFICE</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {filteredShortcuts.map((sc) => (
                      <div key={sc.keys} className="py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">{sc.action}</div>
                          <div className="text-[10px] text-slate-400">{sc.area}</div>
                        </div>
                        <kbd className="rounded-lg bg-slate-900 dark:bg-slate-700 text-white px-2.5 py-1 font-mono text-[11px] font-bold shrink-0">
                          {sc.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold flex items-center gap-2">
                      <Wrench className="h-4 w-4 text-rose-500" />
                      Solusi Cepat Kendala &amp; Kode Error ({filteredTroubleshoot.length})
                    </h2>
                    <span className="text-[10px] font-bold text-slate-400">KLIK UNTUK SOLUSI</span>
                  </div>

                  <div className="space-y-2">
                    {filteredTroubleshoot.map((item) => {
                      const isOpen = openFaq === item.code;
                      return (
                        <div
                          key={item.code}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => setOpenFaq(isOpen ? null : item.code)}
                            className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                          >
                            <div className="min-w-0">
                              <span className="inline-block font-mono text-[10px] font-extrabold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded mb-1">
                                {item.code}
                              </span>
                              <div className="text-xs font-bold text-slate-900 dark:text-white">{item.symptom}</div>
                            </div>
                            <ChevronDown
                              className={`h-4 w-4 text-slate-400 shrink-0 transition-transform ${
                                isOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {isOpen && (
                            <div className="px-3.5 pb-3.5 pt-1 text-xs space-y-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
                              <p className="text-slate-600 dark:text-slate-400">
                                <b>Penyebab:</b> {item.cause}
                              </p>
                              <p className="text-slate-800 dark:text-slate-200">
                                <b>Solusi:</b> {item.solution}
                              </p>
                              <Link
                                to={`/help/${item.relatedSlug}`}
                                className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 hover:underline pt-1"
                              >
                                Baca panduan terkait <ArrowRight className="h-3 w-3" />
                              </Link>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'onboarding' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold">Checklist Onboarding Staf &amp; Mitra Baru</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Centang setiap kompetensi yang sudah dikuasai. Progres otomatis tersimpan di browser ini.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {checkedIds.length} / {ONBOARDING_CHECKLIST.length} Selesai ({progressPct}%)
                  </span>
                  {checkedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCheckedIds([])}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-indigo-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                {(['ALL', 'Kasir', 'Supervisor', 'Gudang / Finance', 'Admin / IT', 'Supplier B2B'] as const).map(
                  (r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setChecklistRoleFilter(r)}
                      className={`rounded-lg px-3 py-1.5 transition ${
                        checklistRoleFilter === r
                          ? 'bg-slate-900 dark:bg-slate-200 text-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {r === 'ALL' ? 'Semua Peran' : r}
                    </button>
                  ),
                )}
              </div>

              <div className="space-y-2">
                {visibleChecklist.map((item) => {
                  const done = checkedIds.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 transition ${
                        done
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <label className="flex items-start gap-3 cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => toggleChecklist(item.id)}
                          className="mt-0.5 h-4 w-4 accent-emerald-600"
                        />
                        <div className="text-xs sm:text-sm">
                          <span className="inline-block rounded bg-slate-200/80 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold mr-2">
                            {item.role}
                          </span>
                          <span className={done ? 'line-through text-slate-400' : 'font-medium'}>{item.text}</span>
                        </div>
                      </label>
                      <Link
                        to={`/help/${item.guideSlug}`}
                        className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                      >
                        Buka Materi
                      </Link>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activeTab === 'quiz' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold flex items-center gap-2">
                    <GraduationCap className="h-5 w-5 text-indigo-600" />
                    Kuis Pemahaman Operasional SYSPro POS
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Jawab {HELP_QUIZ_QUESTIONS.length} skenario lapangan (Kasir, Supervisor, Admin, Finance &amp; B2B) sebelum bertugas.
                  </p>
                </div>
                {quizSubmitted && (
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                        quizScore >= HELP_QUIZ_QUESTIONS.length - 1
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      Skor: {quizScore} / {HELP_QUIZ_QUESTIONS.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuizAnswers({});
                        setQuizSubmitted(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-bold"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Ulangi Kuis
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                {HELP_QUIZ_QUESTIONS.map((q, qIdx) => {
                  const chosen = quizAnswers[q.id];
                  const isCorrect = chosen === q.correctIndex;
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex items-start gap-2 text-xs sm:text-sm font-extrabold">
                        <span className="rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[11px] shrink-0">
                          #{qIdx + 1} · {q.role}
                        </span>
                        <span>{q.question}</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oIdx) => {
                          const selected = chosen === oIdx;
                          let cls =
                            'border-slate-200 dark:border-slate-700 hover:border-indigo-400 bg-slate-50/50 dark:bg-slate-950/40';
                          if (quizSubmitted) {
                            if (oIdx === q.correctIndex) {
                              cls =
                                'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-bold';
                            } else if (selected) {
                              cls = 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200';
                            }
                          } else if (selected) {
                            cls =
                              'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200 font-bold';
                          }
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              disabled={quizSubmitted}
                              onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: oIdx }))}
                              className={`text-left rounded-xl border px-3 py-2.5 text-xs transition ${cls}`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>

                      {quizSubmitted && (
                        <div
                          className={`rounded-lg px-3 py-2 text-xs flex items-start gap-2 ${
                            isCorrect
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                          }`}
                        >
                          {isCorrect ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                          )}
                          <span>{q.explanation}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {!quizSubmitted && (
                <div className="flex items-center justify-end gap-3 pt-2">
                  <span className="text-xs text-slate-500">
                    Terjawab {Object.keys(quizAnswers).length} / {HELP_QUIZ_QUESTIONS.length} soal
                  </span>
                  <button
                    type="button"
                    disabled={!allQuizAnswered}
                    onClick={() => setQuizSubmitted(true)}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-5 py-2.5 text-xs font-extrabold"
                  >
                    Periksa Jawaban
                  </button>
                </div>
              )}
            </section>
          )}
        </main>
      )}

      {/* WhatsApp Support Card di luar ternary agar activeGuide?.title bertipe string | undefined */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 print:hidden">
        <WhatsAppSupportCard topicHint={activeGuide?.title} />
      </div>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 mt-10 py-6 text-center text-xs text-slate-500 print:hidden">
        <div className="max-w-6xl mx-auto px-4 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <HelpCircle className="h-3.5 w-3.5 text-indigo-500" />
            SYSPro Point of Sales v{clientVersion} · Pusat Bantuan Pengguna (Tekan{' '}
            <kbd className="font-mono px-1 rounded bg-slate-200 dark:bg-slate-800">F1</kbd> kapan saja)
          </span>
          <span>Dokumentasi disinkronkan dengan repositori docs/05-user-guides/</span>
        </div>
      </footer>
    </div>
  );
}