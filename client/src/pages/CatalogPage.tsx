import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { BookDrawer } from '../components/BookDrawer';
import { BookForm } from '../components/BookForm';
import { Icon } from '../components/Icon';
import { CategoryPicker } from '../components/pickers';
import { Empty, ErrorNotice, ExportMenu, Pager } from '../components/ui';
import { money, num, pubDate } from '../format';
import { useDebounced, useDismiss, useLoader } from '../hooks';
import type { CatalogRow } from '../types';

interface Suggestions {
  titles: { book_id: number; title: string; publication_year: number | null }[];
  authors: { author_id: number; name: string; books: number }[];
}

const SORTS = [
  ['relevance', 'Best match'],
  ['title', 'Title A–Z'],
  ['year_desc', 'Newest published'],
  ['year_asc', 'Oldest published'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
  ['newest', 'Recently added'],
] as const;

export function CatalogPage() {
  const { user } = useAuth();
  const staff = user?.role === 'librarian';
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? '';

  // URL holds the filters, so a search can be bookmarked or shared.
  const setParam = useCallback(
    (patch: Record<string, string | number | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === '') next.delete(k);
            else next.set(k, String(v));
          }
          if (!('page' in patch)) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const [text, setText] = useState(get('q'));
  const debouncedText = useDebounced(text, 300);
  useEffect(() => {
    if (debouncedText !== get('q')) setParam({ q: debouncedText });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedText]);

  const filters = {
    q: get('q'),
    author: get('author'),
    categoryId: get('categoryId'),
    yearFrom: get('yearFrom'),
    yearTo: get('yearTo'),
    availableOnly: get('availableOnly'),
    sort: get('sort') || 'relevance',
    page: Number(get('page') || 1),
  };
  const key = params.toString();
  const { data, error, loading, reload } = useLoader(
    () => api<{ rows: CatalogRow[]; total: number; page: number; pageSize: number }>('/catalog/books', { query: { ...filters, pageSize: 20 } }),
    [key],
  );

  // Suggestions dropdown
  const [suggest, setSuggest] = useState<Suggestions | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const closeSuggest = useCallback(() => setSuggestOpen(false), []);
  const suggestRef = useDismiss(suggestOpen, closeSuggest);
  const suggestText = useDebounced(text, 150);
  useEffect(() => {
    if (suggestText.trim().length < 3) return setSuggest(null);
    let stale = false;
    api<Suggestions>('/catalog/suggest', { query: { q: suggestText } })
      .then((s) => !stale && setSuggest(s))
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [suggestText]);

  const [openBook, setOpenBook] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const activeFilters = ['author', 'categoryId', 'yearFrom', 'yearTo', 'availableOnly'].filter((k) => get(k)).length;

  return (
    <>
      <div className="hero-search" ref={suggestRef}>
        <div className="row">
          <div>
            <h1>Find a book</h1>
            <p>Search {staff ? 'the catalog' : 'over 100,000 titles'} by title, subject words or description. Results update as you type.</p>
          </div>
          <span className="spacer" />
          {staff && (
            <button className="btn" onClick={() => setAdding(true)}>
              <Icon name="plus" /> Add title
            </button>
          )}
        </div>
        <div className="search-input lg">
          <input
            className="input lg"
            placeholder="Try “civil war letters”, “vegetarian cooking” or “mystery cat”"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSuggestOpen(true);
            }}
            onFocus={() => setSuggestOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setParam({ q: text });
                setSuggestOpen(false);
              }
            }}
            aria-label="Search the catalog"
          />
          <Icon name="search" />
        </div>
        {suggestOpen && suggest && (suggest.titles.length > 0 || suggest.authors.length > 0) && (
          <div className="suggest">
            {suggest.titles.length > 0 && <div className="menu-section">Titles</div>}
            {suggest.titles.map((t) => (
              <button
                key={t.book_id}
                className="menu-item"
                onClick={() => {
                  setOpenBook(t.book_id);
                  setSuggestOpen(false);
                }}
              >
                <Icon name="book" size={16} /> <span style={{ flex: 1 }}>{t.title}</span>
                <span className="small muted">{t.publication_year}</span>
              </button>
            ))}
            {suggest.authors.length > 0 && <div className="menu-section">Authors</div>}
            {suggest.authors.map((a) => (
              <button
                key={a.author_id}
                className="menu-item"
                onClick={() => {
                  setText('');
                  setParam({ author: a.name, q: null });
                  setSuggestOpen(false);
                }}
              >
                <Icon name="account" size={16} /> <span style={{ flex: 1 }}>{a.name}</span>
                <span className="small muted">{a.books} title{a.books === 1 ? '' : 's'}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="catalog-layout">
        <aside className="card filters" aria-label="Filters">
          <div className="row">
            <h2>Refine</h2>
            <span className="spacer" />
            {activeFilters > 0 && (
              <button
                className="btn sm ghost"
                onClick={() => setParam({ author: null, categoryId: null, yearFrom: null, yearTo: null, availableOnly: null })}
              >
                Clear ({activeFilters})
              </button>
            )}
          </div>
          <div className="field" role="group" aria-labelledby="filter-subject">
            <span className="label" id="filter-subject">Subject</span>
            <CategoryPicker
              key={get('categoryId') ? 'set' : 'none'}
              value={get('categoryId') ? Number(get('categoryId')) : null}
              onChange={(id) => setParam({ categoryId: id })}
            />
          </div>
          <div className="field">
            <label htmlFor="author">Author</label>
            <input id="author" className="input" placeholder="e.g. Grisham" defaultValue={get('author')} key={get('author')} onBlur={(e) => setParam({ author: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && setParam({ author: e.currentTarget.value.trim() })} />
          </div>
          <div className="field" role="group" aria-labelledby="filter-years">
            <span className="label" id="filter-years">Published between</span>
            <div className="row">
              <input className="input" type="number" placeholder="From" aria-label="Published from (year)" defaultValue={get('yearFrom')} key={`f${get('yearFrom')}`} onBlur={(e) => setParam({ yearFrom: e.target.value })} />
              <input className="input" type="number" placeholder="To" aria-label="Published to (year)" defaultValue={get('yearTo')} key={`t${get('yearTo')}`} onBlur={(e) => setParam({ yearTo: e.target.value })} />
            </div>
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={get('availableOnly') === 'true'} onChange={(e) => setParam({ availableOnly: e.target.checked ? 'true' : null })} />
            Available to borrow now
          </label>
        </aside>

        <section className="card">
          <div className="toolbar">
            <span className="result-count">
              {loading && !data ? 'Searching…' : data ? `${num(data.total)} title${data.total === 1 ? '' : 's'}` : ''}
              {filters.author && (
                <span className="pill teal" style={{ marginLeft: 10 }}>
                  Author: {filters.author}
                  <button className="link-btn" style={{ margin: 0, color: 'inherit' }} onClick={() => setParam({ author: null })} aria-label="Remove author filter">
                    ×
                  </button>
                </span>
              )}
            </span>
            <span className="spacer" />
            <select className="select" style={{ width: 190 }} value={filters.sort} onChange={(e) => setParam({ sort: e.target.value })} aria-label="Sort">
              {SORTS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            {staff && <ExportMenu path="/staff/export/catalog" query={{ ...filters, page: undefined }} />}
          </div>

          {error && <ErrorNotice message={error} onRetry={reload} />}
          {loading && !data && (
            <div style={{ padding: 18 }} className="stack">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="row">
                  <div className="stack" style={{ flex: 1, gap: 8 }}>
                    <div className="skeleton" style={{ width: '60%' }} />
                    <div className="skeleton" style={{ width: '35%' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
          {data && data.rows.length === 0 && (
            <Empty icon="search" title="No titles match">
              Try fewer words, a broader subject, or clear the filters.
            </Empty>
          )}
          <div style={{ opacity: loading && data ? 0.55 : 1, transition: 'opacity .15s' }}>
            {data?.rows.map((b) => (
              <div key={b.book_id} className="result" onClick={() => setOpenBook(b.book_id)} role="button" tabIndex={0} onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setOpenBook(b.book_id);
                }
              }}>
                <div style={{ minWidth: 0 }}>
                  <div className="result-title">{b.title}</div>
                  <div className="result-meta">
                    {b.authors ?? 'Unknown author'} · {pubDate(b.publication_year, b.publication_month)}
                    {b.publisher_name && ` · ${b.publisher_name}`}
                  </div>
                  {b.category_path && (
                    <div className="breadcrumb" style={{ marginTop: 4 }}>
                      {b.category_path.split(' > ').map((p) => (
                        <span key={p}>{p}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="result-side">
                  {b.total_copies === 0 ? (
                    <span className="pill">No copies</span>
                  ) : b.available_copies > 0 ? (
                    <span className="pill green">
                      <span className="dot" />
                      {b.available_copies} of {b.total_copies} available
                    </span>
                  ) : (
                    <span className="pill amber">
                      <span className="dot" />
                      All {b.total_copies} on loan
                    </span>
                  )}
                  <span className="small muted">{money(b.list_price)}</span>
                </div>
              </div>
            ))}
          </div>
          {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => setParam({ page: p })} />}
        </section>
      </div>

      {openBook !== null && <BookDrawer key={openBook} bookId={openBook} onClose={() => setOpenBook(null)} onChanged={reload} />}
      {adding && (
        <BookForm
          onClose={() => setAdding(false)}
          onSaved={(id) => {
            setAdding(false);
            setOpenBook(id);
            reload();
          }}
        />
      )}
    </>
  );
}
