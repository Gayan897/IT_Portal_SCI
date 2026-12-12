import React, { useEffect, useState } from 'react';
import { BookOpen, Search, ThumbsUp, ThumbsDown, Eye } from 'lucide-react';
import { Card, CardContent } from '../../components/ui/card';
import { api } from '../../lib/api';
import { KbArticle } from '../../types';

interface KnowledgeBasePageProps {
  articleId?: string;
}

export function KnowledgeBasePage({ articleId }: KnowledgeBasePageProps = {}) {
  const [articles, setArticles] = useState<KbArticle[]>([]);
  const [search, setSearch] = useState('');
  const [selectedArticle, setSelectedArticle] = useState<KbArticle | null>(null);

  const fetchArticles = async (query = '') => {
    try {
      const res = await api.get(`/knowledge-base?search=${encodeURIComponent(query)}`);
      if (res.data) {
        setArticles(res.data);
        if (articleId && !selectedArticle) {
          const match = res.data.find((a: any) => a.id === articleId);
          if (match) setSelectedArticle(match);
        } else if (!selectedArticle && res.data.length > 0) {
          setSelectedArticle(res.data[0]);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchArticles(search);
  }, [search, articleId]);

  const handleVote = async (id: string, isHelpful: boolean) => {
    try {
      await api.post(`/knowledge-base/${id}/vote`, { isHelpful });
      const res = await api.get(`/knowledge-base/${id}`);
      setSelectedArticle(res.data);
    } catch {
      // ignore
    }
  };

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      {/* Top Header */}
      <div className="h-14 px-6 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
        <div>
          <h1 className="text-sm font-bold text-slate-900 tracking-tight">
            Knowledge Base & SOPs
          </h1>
        </div>

        <div className="relative w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search KB articles & runbooks..."
            className="w-full bg-slate-50 border border-slate-200 rounded-md pl-8 pr-3 py-1 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* 2-Column Reader */}
      <div className="flex-1 flex overflow-hidden">
        {/* Article list (left) */}
        <div className="w-80 border-r border-slate-200 overflow-y-auto divide-y divide-slate-100 flex-shrink-0 bg-slate-50/50">
          {articles.map((art) => (
            <div
              key={art.id}
              onClick={async () => {
                const res = await api.get(`/knowledge-base/${art.id}`);
                setSelectedArticle(res.data);
              }}
              className={`p-3.5 cursor-pointer transition-colors ${
                selectedArticle?.id === art.id
                  ? 'bg-blue-50/80 border-l-4 border-l-blue-600'
                  : 'hover:bg-slate-100/70 border-l-4 border-l-transparent'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="font-bold text-blue-600">{art.articleNumber}</span>
                <span className="flex items-center gap-1">
                  <Eye className="w-3 h-3" /> {art.viewCount}
                </span>
              </div>
              <h3 className="text-xs font-semibold text-slate-800 mt-1 line-clamp-1">
                {art.title}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">{art.category}</p>
            </div>
          ))}
        </div>

        {/* Article content (right) */}
        <div className="flex-1 overflow-y-auto p-8">
          {selectedArticle ? (
            <div className="max-w-3xl mx-auto space-y-6">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-bold text-blue-600">
                    {selectedArticle.articleNumber}
                  </span>
                  <span>•</span>
                  <span>{selectedArticle.category}</span>
                  <span>•</span>
                  <span>Author: {selectedArticle.authorName}</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-1">
                  {selectedArticle.title}
                </h2>
              </div>

              <div className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed border-t border-slate-100 pt-5">
                {selectedArticle.content}
              </div>

              <div className="pt-6 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Was this article helpful to resolve your issue?</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleVote(selectedArticle.id, true)}
                    className="px-2.5 py-1.5 border border-slate-200 rounded-md hover:bg-slate-50 flex items-center gap-1.5 text-xs text-emerald-600 font-medium"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" /> Yes ({selectedArticle.helpfulCount})
                  </button>
                  <button
                    onClick={() => handleVote(selectedArticle.id, false)}
                    className="px-2.5 py-1.5 border border-slate-200 rounded-md hover:bg-slate-50 flex items-center gap-1.5 text-xs text-slate-600"
                  >
                    <ThumbsDown className="w-3.5 h-3.5" /> No
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              Select an article on the left to read.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
