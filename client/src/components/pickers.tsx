import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { money } from '../format';
import { useDebounced, useDismiss } from '../hooks';
import type { Category, PatronSummary } from '../types';
import { Icon } from './Icon';

/**
 * Cascading category selector. Each level's options are fetched from the
 * server only when its parent is chosen (dynamic, AJAX-style selection).
 */
export function CategoryPicker({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const [levels, setLevels] = useState<{ options: Category[]; selected: number | null }[]>([]);

  // Initialise: top level, plus the path down to an existing value.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const top = await api<{ categories: Category[] }>('/catalog/categories');
      const next: { options: Category[]; selected: number | null }[] = [{ options: top.categories, selected: null }];
      if (value) {
        const { path } = await api<{ path: { category_id: number }[] }>(`/catalog/categories/${value}/path`);
        for (let i = 0; i < path.length; i++) {
          next[i].selected = path[i].category_id;
          const chosen = next[i].options.find((c) => c.category_id === path[i].category_id);
          if (chosen?.has_children) {
            const kids = await api<{ categories: Category[] }>('/catalog/categories', { query: { parentId: chosen.category_id } });
            next.push({ options: kids.categories, selected: null });
          }
        }
      }
      if (!cancelled) setLevels(next);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Only on mount; later changes come from the user through choose().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (value === null && levels.some((l) => l.selected !== null)) {
      setLevels((ls) => (ls.length ? [{ options: ls[0].options, selected: null }] : ls));
    }
  }, [value, levels]);

  async function choose(depth: number, id: number | null) {
    const kept = levels.slice(0, depth + 1).map((l, i) => (i === depth ? { ...l, selected: id } : l));
    const chosen = id ? kept[depth].options.find((c) => c.category_id === id) : null;
    setLevels(kept);
    onChange(id ?? (depth > 0 ? kept[depth - 1].selected : null));
    if (chosen?.has_children) {
      const kids = await api<{ categories: Category[] }>('/catalog/categories', { query: { parentId: chosen.category_id } });
      setLevels([...kept, { options: kids.categories, selected: null }]);
    }
  }

  return (
    <div className="cat-picker">
      {levels.length === 0 && <div className="skeleton" style={{ height: 36 }} />}
      {levels.map((level, depth) => (
        <select
          key={depth}
          className="select"
          value={level.selected ?? ''}
          onChange={(e) => choose(depth, e.target.value ? Number(e.target.value) : null)}
          aria-label={depth === 0 ? 'Subject' : `Subject level ${depth + 1}`}
          style={{ marginLeft: depth * 10, width: `calc(100% - ${depth * 10}px)` }}
        >
          <option value="">{depth === 0 ? 'All subjects' : 'Any'}</option>
          {level.options.map((c) => (
            <option key={c.category_id} value={c.category_id}>
              {c.category_name}
              {c.has_children ? ' ›' : ''}
            </option>
          ))}
        </select>
      ))}
    </div>
  );
}

type PatronHit = Pick<PatronSummary, 'patron_id' | 'library_card' | 'first_name' | 'last_name' | 'email' | 'type_name' | 'is_active' | 'open_loans' | 'overdue_loans' | 'outstanding_balance'>;

/** Typeahead search over patrons by name, card number or e-mail. */
export function PatronPicker({ onPick, autoFocus }: { onPick: (p: PatronHit) => void; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [hits, setHits] = useState<PatronHit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDebounced(text, 200);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);

  useEffect(() => {
    if (!q.trim()) {
      setHits([]);
      return;
    }
    let stale = false;
    api<{ patrons: PatronHit[] }>('/staff/patrons/search', { query: { q } })
      .then((r) => {
        if (!stale) {
          setHits(r.patrons);
          setActive(0);
          setOpen(true);
        }
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [q]);

  const pick = (p: PatronHit) => {
    onPick(p);
    setText('');
    setHits([]);
    setOpen(false);
  };

  return (
    <div className="dropdown" ref={ref}>
      <div className="search-input">
        <input
          className="input"
          placeholder="Name, card number (P…) or e-mail"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => hits.length && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1));
            if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
            if (e.key === 'Enter' && hits[active]) {
              e.preventDefault();
              pick(hits[active]);
            }
          }}
        />
        <Icon name="search" />
      </div>
      {open && q && (
        <div className="menu left" style={{ right: 0 }}>
          {hits.length === 0 && <div className="menu-item muted">No patrons match “{q}”</div>}
          {hits.map((p, i) => (
            <button key={p.patron_id} className={`menu-item ${i === active ? 'active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => pick(p)}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>
                  {p.first_name} {p.last_name}
                </b>{' '}
                <span className="mono muted">{p.library_card}</span>
                <div className="small muted">
                  {p.type_name} · {p.email}
                </div>
              </span>
              {!p.is_active ? (
                <span className="pill">Inactive</span>
              ) : Number(p.outstanding_balance) > 0 ? (
                <span className="pill red">{money(p.outstanding_balance)}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export type { PatronHit };
