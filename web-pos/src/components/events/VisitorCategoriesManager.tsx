import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Pencil, Save, Tag, Users } from 'lucide-react';
import {
  eventCalendarApi,
  type VisitorCategoryGroup,
  type VisitorGroupCategory,
} from '../../lib/backoffice/eventCalendarApi';
import { APIError } from '../../lib/api';
import {
  EditModeBanner,
  SystemAutoCodeField,
  editModeFormCardClass,
  editModeRowHighlightClass,
  editModeSubmitButtonClass,
} from '../common/EditModeBanner';

const GROUP_OPTIONS: { id: VisitorCategoryGroup; label: string }[] = [
  { id: 'PENDIDIKAN', label: 'Pendidikan Formal (PAUD–Kampus)' },
  { id: 'KEAGAMAAN', label: 'Keagamaan (Pesantren, TPQ, Majelis Taklim)' },
  { id: 'KOMUNITAS_INSTANSI', label: 'Komunitas, Instansi, Korporasi & Umum' },
];

const GROUP_BADGE: Record<string, string> = {
  PENDIDIKAN: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  KEAGAMAAN: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  KOMUNITAS_INSTANSI: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
};

interface Props {
  onFeedback?: (err: string | null, ok: string | null) => void;
}

export function VisitorCategoriesManager({ onFeedback }: Props) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    category_id: 0,
    category_code: '',
    category_name: '',
    category_group: 'PENDIDIKAN' as VisitorCategoryGroup,
    description: '',
    sort_order: 1,
    is_active: true,
  });

  const catQ = useQuery({
    queryKey: ['bo-visitor-categories'],
    queryFn: eventCalendarApi.listVisitorCategories,
    staleTime: 30_000,
  });

  const categories = catQ.data?.items ?? [];

  const resetForm = () =>
    setForm({
      category_id: 0,
      category_code: '',
      category_name: '',
      category_group: 'PENDIDIKAN',
      description: '',
      sort_order: categories.length + 1,
      is_active: true,
    });

  const saveMut = useMutation({
    mutationFn: () =>
      eventCalendarApi.upsertVisitorCategory({
        category_id: form.category_id || undefined,
        category_code: form.category_code.trim().toUpperCase().replace(/\s+/g, '_'),
        category_name: form.category_name.trim(),
        category_group: form.category_group,
        description: form.description.trim(),
        sort_order: Number(form.sort_order) || 1,
        is_active: form.is_active,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bo-visitor-categories'] });
      onFeedback?.(null, 'Master Kategori Rombongan berhasil disimpan & langsung aktif pada dropdown reservasi!');
      resetForm();
    },
    onError: (err) => {
      onFeedback?.(err instanceof APIError ? err.message : 'Gagal menyimpan kategori rombongan.', null);
    },
  });

  const toggleActive = async (c: VisitorGroupCategory) => {
    try {
      await eventCalendarApi.upsertVisitorCategory({
        category_id: c.category_id,
        category_code: c.category_code,
        category_name: c.category_name,
        category_group: c.category_group,
        description: c.description,
        sort_order: c.sort_order,
        is_active: !c.is_active,
      });
      await queryClient.invalidateQueries({ queryKey: ['bo-visitor-categories'] });
      onFeedback?.(null, `Kategori "${c.category_name}" kini ${!c.is_active ? 'AKTIF' : 'NONAKTIF'}.`);
    } catch (err) {
      onFeedback?.(err instanceof APIError ? err.message : 'Gagal mengubah status kategori.', null);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.category_name.trim()) return;
    saveMut.mutate();
  };

  const isEditing = form.category_id > 0;

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" /> Master Kategori Rombongan / Komunitas ({categories.length})
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Digunakan sebagai dropdown pilihan saat reservasi publik &amp; backoffice serta chips interaktif pada Landing Page.
            Kode kategori di-generate otomatis oleh sistem agar terstandar.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className={editModeFormCardClass(isEditing, 'p-4')}
      >
        <EditModeBanner
          isEditing={isEditing}
          itemLabel={isEditing ? `${form.category_code} — ${form.category_name}` : undefined}
          createTitle="Tambah Kategori Rombongan Baru"
          onCancelEdit={resetForm}
        />
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <SystemAutoCodeField
            label="Kode Kategori"
            code={form.category_code}
            isEditing={isEditing}
            formatExample="KAT-001"
            className="md:col-span-2"
          />
          <div className="md:col-span-3">
            <label className="font-bold text-slate-600 dark:text-slate-300">Nama Kategori *</label>
            <input
              required
              value={form.category_name}
              onChange={(e) => setForm({ ...form, category_name: e.target.value })}
              placeholder="PAUD / TK / RA"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-semibold"
            />
          </div>
          <div className="md:col-span-3">
            <label className="font-bold text-slate-600 dark:text-slate-300">Kelompok</label>
            <select
              value={form.category_group}
              onChange={(e) => setForm({ ...form, category_group: e.target.value as VisitorCategoryGroup })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-semibold"
            >
              {GROUP_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="font-bold text-slate-600 dark:text-slate-300">Keterangan</label>
            <input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Opsional..."
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
            />
          </div>
          <div className="md:col-span-1">
            <label className="font-bold text-slate-600 dark:text-slate-300">Urut</label>
            <input
              type="number"
              min={1}
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) || 1 })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-center font-bold"
            />
          </div>
          <div className="md:col-span-1 flex items-end">
            <button
              type="submit"
              disabled={saveMut.isPending}
              className={`w-full inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2 font-extrabold disabled:opacity-50 transition ${editModeSubmitButtonClass(
                isEditing,
                'bg-emerald-600 hover:bg-emerald-700 text-white',
              )}`}
            >
              <Save className="w-3.5 h-3.5" />
              {isEditing ? 'Update' : 'Simpan'}
            </button>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {categories.map((cat) => {
          const isBeingEdited = form.category_id === cat.category_id;
          return (
          <div
            key={cat.category_id}
            className={editModeRowHighlightClass(
              isBeingEdited,
              `rounded-xl border p-3 flex items-start justify-between gap-2 transition ${
                cat.is_active
                  ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  : 'border-slate-200/60 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 opacity-65'
              }`,
            )}
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[10px] font-bold text-slate-400">{cat.category_code}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                    GROUP_BADGE[cat.category_group] ?? GROUP_BADGE.PENDIDIKAN
                  }`}
                >
                  {cat.category_group}
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[9.5px] font-bold">
                  <Tag className="w-2.5 h-2.5" /> {cat.visit_count} kunjungan
                </span>
              </div>
              <div className="font-extrabold text-slate-900 dark:text-white truncate">{cat.category_name}</div>
              {cat.description && <div className="text-[10.5px] text-slate-500 line-clamp-2">{cat.description}</div>}
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setForm({
                    category_id: cat.category_id,
                    category_code: cat.category_code,
                    category_name: cat.category_name,
                    category_group: (cat.category_group as VisitorCategoryGroup) || 'PENDIDIKAN',
                    description: cat.description || '',
                    sort_order: cat.sort_order || 1,
                    is_active: cat.is_active,
                  })
                }
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-bold transition ${
                  isBeingEdited
                    ? 'border-amber-500 bg-amber-500 text-slate-950'
                    : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Pencil className="w-3 h-3" /> {isBeingEdited ? 'Diedit' : 'Edit'}
              </button>
              <button
                type="button"
                onClick={() => void toggleActive(cat)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                  cat.is_active
                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                    : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" /> {cat.is_active ? 'Aktif' : 'Off'}
              </button>
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}
