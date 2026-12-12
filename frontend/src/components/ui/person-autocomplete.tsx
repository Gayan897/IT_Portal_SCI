import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Check } from 'lucide-react';

export interface PersonSuggestion {
  id: string;
  name: string;
  aliases?: string[];
  subtitle?: string;
  email?: string;
  company?: string;
  department?: string;
  isHod?: boolean;
}

interface PersonAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSelectSuggestion?: (suggestion: PersonSuggestion) => void;
  suggestions: PersonSuggestion[];
  placeholder?: string;
  className?: string;
  emptyText?: string;
}

export function PersonAutocomplete({
  value,
  onChange,
  onSelectSuggestion,
  suggestions,
  placeholder,
  className = '',
  emptyText = 'No matching staff found — you can keep typing a custom name.',
}: PersonAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Support multi-HOD entry separated by "/" by matching on the active trailing segment
  const activeQuery = useMemo(() => {
    const parts = (value || '').split('/');
    return (parts[parts.length - 1] || '').trim();
  }, [value]);

  const filteredSuggestions = useMemo(() => {
    const tokens = activeQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const deduped = new Map<string, PersonSuggestion>();

    for (const s of suggestions) {
      const key = `${s.name.toLowerCase()}::${(s.company || '').toLowerCase()}`;
      const existing = deduped.get(key);
      if (!existing || (s.isHod && !existing.isHod) || (s.email && !existing.email)) {
        deduped.set(key, s);
      }
    }

    const list = Array.from(deduped.values());
    const scored = list
      .map((s) => {
        const haystack = [s.name, ...(s.aliases || []), s.subtitle, s.email, s.company, s.department]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (tokens.length > 0 && !tokens.every((t) => haystack.includes(t))) {
          return null;
        }

        let score = s.isHod ? 100 : 0;
        if (tokens.length > 0) {
          const nameLow = s.name.toLowerCase();
          if (nameLow.startsWith(activeQuery.toLowerCase())) score += 80;
          else if (nameLow.includes(activeQuery.toLowerCase())) score += 40;
        }
        return { item: s, score };
      })
      .filter(Boolean) as { item: PersonSuggestion; score: number }[];

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.name.localeCompare(b.item.name);
    });

    return scored.slice(0, 12).map((x) => x.item);
  }, [suggestions, activeQuery]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [activeQuery, isOpen]);

  const handleSelect = (item: PersonSuggestion) => {
    const parts = (value || '').split('/');
    const nextValue =
      parts.length > 1
        ? [...parts.slice(0, -1).map((p) => p.trim()).filter(Boolean), item.name].join(' / ')
        : item.name;
    onChange(nextValue);
    onSelectSuggestion?.(item);
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }
    if (!isOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredSuggestions.length > 0 ? (prev + 1) % filteredSuggestions.length : 0,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredSuggestions.length > 0
          ? (prev - 1 + filteredSuggestions.length) % filteredSuggestions.length
          : 0,
      );
    } else if (e.key === 'Enter' && filteredSuggestions.length > 0) {
      e.preventDefault();
      handleSelect(filteredSuggestions[highlightedIndex] || filteredSuggestions[0]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={value}
        onFocus={() => setIsOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        className={
          className ||
          'w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30'
        }
      />

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1 z-[80] bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
          {filteredSuggestions.length === 0 ? (
            <div className="px-3 py-2.5 text-[11px] text-slate-400 italic">{emptyText}</div>
          ) : (
            filteredSuggestions.map((item, idx) => {
              const isHighlighted = idx === highlightedIndex;
              const isExactSelected =
                activeQuery.toLowerCase() === item.name.toLowerCase();
              return (
                <button
                  key={`${item.id}-${idx}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(item);
                  }}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  className={`w-full text-left px-3 py-2 flex items-start justify-between gap-2 transition-colors ${
                    isHighlighted ? 'bg-amber-50/90' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-slate-900 text-xs truncate">
                        {item.name}
                      </span>
                      {item.isHod && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                          <Award className="w-2.5 h-2.5 text-amber-700" />
                          HOD
                        </span>
                      )}
                    </div>
                    {(item.company || item.department || item.subtitle) && (
                      <div className="text-[10px] text-slate-500 truncate mt-0.5">
                        {[item.company, item.department, item.subtitle].filter(Boolean).join(' • ')}
                      </div>
                    )}
                    {item.email && (
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {item.email}
                      </div>
                    )}
                  </div>
                  {isExactSelected && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
