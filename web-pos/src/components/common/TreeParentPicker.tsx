import { useState } from 'react';
import { ChevronDown, ChevronRight, FolderTree } from 'lucide-react';

export interface TreeNodeItem {
  id: string | number;
  parentId: string | number | null;
  label: string;
  code?: string;
}

interface TreeParentPickerProps {
  label?: string;
  nodes: TreeNodeItem[];
  value: string | number | null;
  onChange: (id: string | number | null) => void;
  rootLabel?: string;
}

/**
 * Hierarchical tree selector per README §7 for menus, org hierarchies, and account groups.
 */
export function TreeParentPicker({
  label,
  nodes,
  value,
  onChange,
  rootLabel = '- Root / Semua -',
}: TreeParentPickerProps) {
  const [collapsed, setCollapsed] = useState<Set<string | number>>(new Set());

  const toggle = (id: string | number) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderBranch = (parentId: string | number | null, depth: number): React.ReactNode => {
    const children = nodes.filter((n) => n.parentId === parentId);
    if (children.length === 0) return null;

    return children.map((node) => {
      const hasKids = nodes.some((n) => n.parentId === node.id);
      const isClosed = collapsed.has(node.id);
      const isSelected = value === node.id;

      return (
        <div key={String(node.id)}>
          <div
            style={{ paddingLeft: `${8 + depth * 16}px` }}
            className={`flex items-center gap-1.5 rounded-lg py-1.5 pr-2 text-xs cursor-pointer transition ${
              isSelected
                ? 'bg-indigo-600 text-white font-bold'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            onClick={() => onChange(node.id)}
          >
            {hasKids ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(node.id);
                }}
                className="p-0.5 rounded hover:bg-black/10"
              >
                {isClosed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            ) : (
              <span className="w-4" />
            )}
            {node.code && <span className="font-mono opacity-75">{node.code}</span>}
            <span className="truncate">{node.label}</span>
          </div>
          {hasKids && !isClosed && renderBranch(node.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <FolderTree className="h-3.5 w-3.5 text-indigo-500" />
          {label}
        </label>
      )}
      <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 space-y-0.5">
        <div
          onClick={() => onChange(null)}
          className={`px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
            value === null
              ? 'bg-indigo-600 text-white font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {rootLabel}
        </div>
        {renderBranch(null, 0)}
      </div>
    </div>
  );
}
