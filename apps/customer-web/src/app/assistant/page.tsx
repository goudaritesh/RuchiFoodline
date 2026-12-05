'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChefHat,
  Copy,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react';
import { apiFetch, getSessionValue, resolveImageUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { saveAiChatToFirestore } from '@/lib/firebase-db';

interface RecommendedProd {
  id?: string;
  sku?: string;
  name: string;
  slug: string;
  url: string;
  imageUrl?: string | null;
  basePrice?: number;
  mrp?: number;
  unitLabel?: string;
  categoryName?: string;
  availableStock?: number;
}

interface CatalogSidebarProd {
  id: string;
  name: string;
  slug: string;
  basePrice: number;
  unitLabel: string;
  availableStock?: number;
  category?: { name: string };
  images?: { url: string }[];
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  sources?: string[];
  products?: RecommendedProd[];
}

interface ChatThread {
  id: string;
  title: string;
  conversationId?: string;
  updatedAt: number;
  messages: ChatMsg[];
}

const THREADS_STORAGE_KEY = 'ruchi_ai_threads_v1';

function createEmptyThread(initial = false): ChatThread {
  return {
    id: initial ? 'thread-initial' : `thread-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New culinary chat',
    updatedAt: 0,
    messages: [],
  };
}

function renderFormattedText(content: string) {
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];

  const renderInline = (text: string, keyPrefix: string) => {
    const parts: React.ReactNode[] = [];
    const regex = /(\*\*\[[^\]]+\]\([^)]+\)\*\*|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    let i = 0;

    while ((m = regex.exec(text)) !== null) {
      if (m.index > last) {
        parts.push(text.slice(last, m.index));
      }
      const token = m[0];
      const linkMatch = token.match(/\[([^\]]+)\]\(([^)]+)\)/);
      if (linkMatch) {
        const label = linkMatch[1];
        const href = linkMatch[2];
        const isProductLink = href.startsWith('/products/');
        parts.push(
          <Link
            key={`${keyPrefix}-lnk-${i++}`}
            href={href}
            className={
              isProductLink
                ? 'mx-0.5 inline-flex items-center gap-1 rounded-md border border-[#E5CEC0] bg-[#FAF8F4] px-1.5 py-0.5 text-[12px] font-semibold text-[#8B0000] transition hover:border-[#8B0000] hover:bg-[#8B0000] hover:text-white'
                : 'font-semibold text-[#8B0000] underline decoration-[#8B0000]/40 underline-offset-2 hover:text-[#ED1C24]'
            }
          >
            {isProductLink && <ShoppingBag className="h-3 w-3 shrink-0" />}
            <span>{label}</span>
          </Link>,
        );
      } else if (token.startsWith('**') && token.endsWith('**')) {
        parts.push(
          <strong key={`${keyPrefix}-b-${i++}`} className="font-semibold text-stone-900">
            {token.slice(2, -2)}
          </strong>,
        );
      } else if (token.startsWith('`') && token.endsWith('`')) {
        parts.push(
          <code
            key={`${keyPrefix}-c-${i++}`}
            className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-700"
          >
            {token.slice(1, -1)}
          </code>,
        );
      }
      last = regex.lastIndex;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (!trimmed) {
      elements.push(<div key={`sp-${idx}`} className="h-2" />);
    } else if (trimmed.startsWith('### ')) {
      elements.push(
        <h3
          key={`h-${idx}`}
          className="mt-3 border-b border-stone-100 pb-1 font-serif text-[15px] font-bold text-[#8B0000]"
        >
          {renderInline(trimmed.slice(4), `h-${idx}`)}
        </h3>,
      );
    } else if (numMatch) {
      elements.push(
        <div key={`ol-${idx}`} className="flex items-start gap-2.5 pl-0.5 leading-relaxed">
          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#8B0000]/10 text-[11px] font-bold text-[#8B0000]">
            {numMatch[1]}
          </span>
          <span className="flex-1 text-[14px] text-stone-800">{renderInline(numMatch[2], `ol-${idx}`)}</span>
        </div>,
      );
    } else if (trimmed.startsWith('- ')) {
      elements.push(
        <div key={`li-${idx}`} className="flex items-start gap-2.5 pl-1 leading-relaxed">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ED1C24]" />
          <span className="flex-1 text-[14px] text-stone-800">{renderInline(trimmed.slice(2), `li-${idx}`)}</span>
        </div>,
      );
    } else {
      elements.push(
        <p key={`p-${idx}`} className="text-[14px] leading-relaxed text-stone-800">
          {renderInline(trimmed, `p-${idx}`)}
        </p>,
      );
    }
  });

  return <div className="space-y-1.5">{elements}</div>;
}

export default function AssistantPage() {
  const { user, firebaseUser } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();

  const [threads, setThreads] = useState<ChatThread[]>(() => [createEmptyThread(true)]);
  const [activeThreadId, setActiveThreadId] = useState<string>('thread-initial');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState<CatalogSidebarProd[]>([]);
  const [catalogFilter, setCatalogFilter] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [cartFeedback, setCartFeedback] = useState<Record<string, string>>({});
  const [hydrated, setHydrated] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Restore recent local threads cleanly on mount & auto-collapse sidebar on mobile
  useEffect(() => {
    if (window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    try {
      const raw = window.localStorage.getItem(THREADS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatThread[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setThreads(parsed);
          setActiveThreadId(parsed[0].id);
        }
      }
    } catch {
      // ignore invalid storage
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist thread history locally once restored
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(threads.slice(0, 15)));
    } catch {
      // ignore quota errors
    }
  }, [threads, hydrated]);

  // Load direct storefront product links for the sidebar quick-catalog
  useEffect(() => {
    let active = true;
    apiFetch<{ items?: CatalogSidebarProd[] }>('/products?limit=48')
      .then((res) => {
        if (active && Array.isArray(res?.items)) {
          setCatalogProducts(res.items);
        }
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || threads[0],
    [threads, activeThreadId],
  );

  // Smoothly scroll only inside the chat pane when messages arrive (never hijack outer window)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || activeThread.messages.length === 0) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [activeThread?.messages.length, loading]);

  // Auto-grow textarea like ChatGPT
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const filteredSidebarProducts = useMemo(() => {
    const q = catalogFilter.trim().toLowerCase();
    const list = q
      ? catalogProducts.filter((p) =>
          `${p.name} ${p.slug} ${p.category?.name || ''}`.toLowerCase().includes(q),
        )
      : catalogProducts;
    return list.slice(0, 14);
  }, [catalogProducts, catalogFilter]);

  const handleNewChat = () => {
    const fresh = createEmptyThread();
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
    setInput('');
  };

  const handleDeleteThread = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (next.length === 0) {
        const fresh = createEmptyThread();
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === id) {
        setActiveThreadId(next[0].id);
      }
      return next;
    });
  };

  const sendPrompt = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;

    const targetId = activeThread.id;
    const convId = activeThread.conversationId;

    setThreads((prev) =>
      prev.map((t) =>
        t.id === targetId
          ? {
              ...t,
              title: t.messages.length === 0 ? trimmed.slice(0, 44) : t.title,
              updatedAt: Date.now(),
              messages: [...t.messages, { role: 'user', content: trimmed }],
            }
          : t,
      ),
    );
    setInput('');
    setLoading(true);

    try {
      const endpoint = getSessionValue('ruchi_access_token') ? '/ai/chat' : '/ai/shopping-chat';
      const res = await apiFetch<any>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          question: trimmed,
          contextMode: 'CUSTOMER_SHOPPING',
          ...(convId ? { conversationId: convId } : {}),
        }),
      });
      const assistantMsg: ChatMsg = {
        role: 'assistant',
        content: res.answer,
        sources: res.data_sources,
        products: res.recommended_products || res.distinction?.observed_data || [],
      };
      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetId
            ? {
                ...t,
                conversationId: res.conversationId || t.conversationId,
                updatedAt: Date.now(),
                messages: [...t.messages, assistantMsg],
              }
            : t,
        ),
      );
      if (firebaseUser?.uid) {
        const nextCount = (activeThread.messages?.length || 0) + 2;
        saveAiChatToFirestore({
          uid: firebaseUser.uid,
          chatId: targetId,
          title: activeThread.messages.length === 0 ? trimmed.slice(0, 80) : activeThread.title,
          lastMessage: trimmed.slice(0, 1800),
          messageCount: nextCount,
        }).catch(() => {
          // Non-blocking Firestore persistence
        });
      }
    } catch (e: any) {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetId
            ? {
                ...t,
                updatedAt: Date.now(),
                messages: [
                  ...t.messages,
                  {
                    role: 'assistant',
                    content: `Sorry, I could not reach the Ruchi AI engine right now (${e.message}). You can still **[Browse All Ruchi Products](/products)** directly!`,
                  },
                ],
              }
            : t,
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleQuickAddCart = async (prod: RecommendedProd) => {
    if (!prod.id) {
      router.push(prod.url || `/products/${prod.slug}`);
      return;
    }
    if (!user) {
      router.push('/login');
      return;
    }
    setCartFeedback((prev) => ({ ...prev, [prod.slug]: 'adding' }));
    try {
      await apiFetch('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ productId: prod.id, quantity: 1 }),
      });
      qc.invalidateQueries({ queryKey: ['cart'] });
      setCartFeedback((prev) => ({ ...prev, [prod.slug]: 'added' }));
      setTimeout(() => {
        setCartFeedback((prev) => {
          const copy = { ...prev };
          delete copy[prod.slug];
          return copy;
        });
      }, 1800);
    } catch {
      setCartFeedback((prev) => ({ ...prev, [prod.slug]: 'error' }));
    }
  };

  const suggestionCards = [
    {
      icon: UtensilsCrossed,
      title: 'Dum Biryani Recipe & Spices',
      subtitle: 'Full ingredients list, cooking steps & Ruchi links',
      prompt: 'Give me the recipe and ingredient list for Dum Biryani with Ruchi product links',
    },
    {
      icon: ShoppingBag,
      title: 'Butter Paneer & Masala Links',
      subtitle: 'Direct links for Paneer mix, Haldi & Kasoori Methi',
      prompt: 'Butter Paneer Masala recipe and direct links to all required Ruchi products',
    },
    {
      icon: Wrench,
      title: 'Fix Kitchen & Spice Issues',
      subtitle: 'Tame extra-spicy curry, prevent spice clumping & FEFO tips',
      prompt: 'How do I fix a curry that became too spicy and keep spices fresh?',
    },
    {
      icon: Sparkles,
      title: 'Instant Links for Essentials',
      subtitle: 'Cardamom, Kashmiri Chilli, Tamarind Paste & Vermicelli',
      prompt: 'Give me direct product links for Green Cardamom, Tamarind Paste & Roasted Vermicelli',
    },
  ];

  const isEmptyChat = activeThread.messages.length === 0;

  return (
    <div className="relative mx-auto flex h-[calc(100vh-4.6rem)] max-w-[1440px] bg-white sm:border-x sm:border-stone-200/80">
      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-20 bg-black/25 md:hidden"
        />
      )}
      {/* Left ChatGPT-style Sidebar: New Chat + History + Instant Product Links */}
      <aside
        className={`${
          sidebarOpen ? 'w-72 translate-x-0' : 'w-0 -translate-x-full overflow-hidden border-r-0'
        } fixed inset-y-0 left-0 z-30 flex flex-col border-r border-stone-200 bg-[#F7F4EF] transition-all duration-200 md:static md:translate-x-0`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 p-3">
          <button
            type="button"
            onClick={handleNewChat}
            className="flex flex-1 items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-800 shadow-sm transition hover:border-[#8B0000] hover:text-[#8B0000]"
          >
            <Plus className="h-4 w-4 text-[#8B0000]" />
            <span>New Chat</span>
          </button>
          <button
            type="button"
            aria-label="Collapse sidebar"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-2 text-stone-500 transition hover:bg-stone-200/60 hover:text-stone-800"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>

        {/* Recent Conversations */}
        <div className="border-b border-stone-200/80 px-3 py-2.5">
          <div className="mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
            Recent Chats
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
            {threads.map((t) => {
              const active = t.id === activeThread.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setActiveThreadId(t.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setActiveThreadId(t.id);
                  }}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition ${
                    active
                      ? 'bg-[#8B0000]/10 font-semibold text-[#8B0000]'
                      : 'text-stone-700 hover:bg-stone-200/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{t.title}</span>
                  </div>
                  {threads.length > 1 && (
                    <button
                      type="button"
                      aria-label="Delete chat"
                      onClick={(e) => handleDeleteThread(t.id, e)}
                      className="rounded p-0.5 text-stone-400 opacity-0 transition hover:text-[#ED1C24] group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Direct Store Product Links (No manual search needed!) */}
        <div className="flex min-h-0 flex-1 flex-col px-3 py-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Quick Product Links
            </span>
            <Link
              href="/products"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B0000] hover:underline"
            >
              All <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-stone-400" />
            <input
              type="text"
              value={catalogFilter}
              onChange={(e) => setCatalogFilter(e.target.value)}
              placeholder="Filter spices & blends..."
              className="w-full rounded-lg border border-stone-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-stone-800 placeholder:text-stone-400 focus:border-[#8B0000] focus:outline-none"
            />
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
            {filteredSidebarProducts.map((p) => (
              <div
                key={p.id}
                className="group flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 transition hover:bg-white hover:shadow-xs"
              >
                <Link
                  href={`/products/${p.slug}`}
                  className="flex min-w-0 flex-1 items-center gap-2 text-xs text-stone-700 hover:text-[#8B0000]"
                >
                  <div className="h-6 w-6 shrink-0 overflow-hidden rounded bg-stone-100 border border-stone-200 flex items-center justify-center">
                    {p.images?.[0]?.url ? (
                      <img
                        src={resolveImageUrl(p.images[0].url)}
                        alt={p.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ShoppingBag className="h-3 w-3 text-[#8B0000]/60" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-medium leading-tight">{p.name}</div>
                    <div className="text-[10px] text-stone-400">
                      ₹{p.basePrice} • {p.unitLabel}
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  title={`Ask AI about ${p.name}`}
                  onClick={() => sendPrompt(`Tell me how to cook with ${p.name} and share its direct product link`)}
                  className="shrink-0 rounded-md border border-stone-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-stone-600 opacity-80 transition hover:border-[#8B0000] hover:text-[#8B0000] group-hover:opacity-100"
                >
                  Ask
                </button>
              </div>
            ))}
          </div>

          <Link
            href="/products"
            className="mt-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-[#8B0000] px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#6e0000]"
          >
            <Store className="h-3.5 w-3.5 text-[#FFCB05]" />
            Browse Full Ruchi Catalog
          </Link>
        </div>
      </aside>

      {/* Main ChatGPT-Style Chat Canvas */}
      <div className="flex min-w-0 flex-1 flex-col bg-white">
        {/* Clean Minimal Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-stone-200/80 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            {!sidebarOpen && (
              <button
                type="button"
                aria-label="Open sidebar"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg border border-stone-200 p-1.5 text-stone-600 transition hover:bg-stone-100"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#8B0000] to-[#C81017] text-white shadow-sm">
              <ChefHat className="h-4 w-4 text-[#FFCB05]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif text-sm font-bold text-stone-900 sm:text-base">
                  Ruchi Culinary AI
                </span>
                <span className="hidden rounded-full bg-[#00572B]/10 px-2 py-0.5 text-[10px] font-semibold text-[#00572B] sm:inline-block">
                  Live Store + Recipes
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/products"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5CEC0] bg-[#FAF8F4] px-3 py-1.5 text-xs font-semibold text-[#8B0000] transition hover:border-[#8B0000] hover:bg-[#8B0000] hover:text-white"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Products</span>
            </Link>
            {!user && (
              <Link
                href="/login"
                className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#8B0000]"
              >
                Sign in
              </Link>
            )}
          </div>
        </header>

        {/* Scrollable Conversation Area */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          {isEmptyChat ? (
            /* ChatGPT-inspired Centered Welcome Hero */
            <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center py-6">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B0000] to-[#C81017] text-white shadow-lg shadow-[#8B0000]/20">
                <ChefHat className="h-7 w-7 text-[#FFCB05]" />
              </div>
              <h1 className="text-center font-serif text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
                What are we cooking or shopping for today?
              </h1>
              <p className="mt-2 max-w-xl text-center text-sm text-stone-500">
                Ask for any recipe &amp; ingredient list, kitchen fix, or spice guide—every reply links directly to Ruchi
                Foodline products without needing to search separately.
              </p>

              <div className="mt-8 grid w-full gap-3 sm:grid-cols-2">
                {suggestionCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.title}
                      type="button"
                      onClick={() => sendPrompt(card.prompt)}
                      className="group flex items-start gap-3 rounded-2xl border border-stone-200 bg-[#FAF8F4]/70 p-4 text-left transition hover:-translate-y-0.5 hover:border-[#8B0000]/50 hover:bg-white hover:shadow-md"
                    >
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white border border-[#E5CEC0] text-[#8B0000] transition group-hover:bg-[#8B0000] group-hover:text-white">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-stone-900">{card.title}</div>
                        <div className="mt-0.5 text-xs text-stone-500">{card.subtitle}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* ChatGPT-style Clean Conversation Thread */
            <div className="mx-auto max-w-3xl space-y-7 pb-4">
              {activeThread.messages.map((m, idx) => (
                <div key={idx} className={m.role === 'user' ? 'flex justify-end' : 'flex items-start gap-3.5'}>
                  {m.role === 'user' ? (
                    <div className="max-w-[82%] rounded-3xl bg-stone-900 px-5 py-3 text-[14px] leading-relaxed text-white shadow-sm">
                      {m.content}
                    </div>
                  ) : (
                    <>
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8B0000] to-[#C81017] text-white shadow-sm">
                        <ChefHat className="h-4 w-4 text-[#FFCB05]" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="text-stone-800">{renderFormattedText(m.content)}</div>

                        {/* Interactive Shop-from-Chat Ruchi Product Cards */}
                        {m.products && m.products.length > 0 && (
                          <div className="rounded-2xl border border-[#E5CEC0] bg-[#FAF8F4]/80 p-3.5">
                            <div className="mb-2.5 flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#8B0000]">
                                <ShoppingBag className="h-3.5 w-3.5" />
                                Direct Ruchi Product Links
                              </span>
                              <Link
                                href="/products"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#00572B] hover:underline"
                              >
                                See all products <ArrowUpRight className="h-3.5 w-3.5" />
                              </Link>
                            </div>
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {m.products.slice(0, 6).map((prod) => {
                                const fb = cartFeedback[prod.slug];
                                return (
                                  <div
                                    key={prod.slug}
                                    className="flex items-center gap-2.5 rounded-xl border border-stone-200/90 bg-white p-2.5 shadow-2xs transition hover:border-[#8B0000]/50 hover:shadow-sm"
                                  >
                                    <Link
                                      href={prod.url || `/products/${prod.slug}`}
                                      className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-stone-100 bg-stone-50 flex items-center justify-center"
                                    >
                                      {prod.imageUrl ? (
                                        <img
                                          src={resolveImageUrl(prod.imageUrl)}
                                          alt={prod.name}
                                          className="h-full w-full object-cover"
                                        />
                                      ) : (
                                        <ShoppingBag className="h-5 w-5 text-[#8B0000]/50" />
                                      )}
                                    </Link>
                                    <div className="min-w-0 flex-1">
                                      <Link
                                        href={prod.url || `/products/${prod.slug}`}
                                        className="block truncate text-xs font-bold text-stone-900 hover:text-[#8B0000]"
                                      >
                                        {prod.name}
                                      </Link>
                                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-500">
                                        {prod.basePrice ? (
                                          <span className="font-bold text-[#8B0000]">₹{prod.basePrice}</span>
                                        ) : null}
                                        {prod.unitLabel ? <span>• {prod.unitLabel}</span> : null}
                                      </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1">
                                      {prod.id && (
                                        <button
                                          type="button"
                                          onClick={() => handleQuickAddCart(prod)}
                                          disabled={fb === 'adding'}
                                          className="rounded-lg bg-[#8B0000]/10 px-2 py-1 text-[11px] font-semibold text-[#8B0000] transition hover:bg-[#8B0000] hover:text-white"
                                        >
                                          {fb === 'added' ? 'Added' : fb === 'adding' ? '...' : '+ Cart'}
                                        </button>
                                      )}
                                      <Link
                                        href={prod.url || `/products/${prod.slug}`}
                                        aria-label={`Open ${prod.name}`}
                                        className="rounded-lg border border-stone-200 p-1 text-stone-600 transition hover:border-[#8B0000] hover:text-[#8B0000]"
                                      >
                                        <ArrowUpRight className="h-3.5 w-3.5" />
                                      </Link>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Message Actions & Sources */}
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-400">
                          <button
                            type="button"
                            onClick={() => handleCopy(m.content, idx)}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-stone-100 hover:text-stone-700"
                          >
                            {copiedIdx === idx ? (
                              <>
                                <Check className="h-3 w-3 text-[#00572B]" />
                                <span className="text-[#00572B]">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                          {m.sources?.map((src) => (
                            <span
                              key={src}
                              className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600"
                            >
                              <Sparkles className="h-2.5 w-2.5 text-[#00572B]" />
                              {src}
                            </span>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ))}

              {loading && (
                <div className="flex items-start gap-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#8B0000] to-[#C81017] text-white shadow-sm">
                    <ChefHat className="h-4 w-4 text-[#FFCB05]" />
                  </div>
                  <div className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-[#FAF8F4] px-4 py-3 text-xs text-stone-600">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-[#8B0000]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-[#8B0000] [animation-delay:150ms]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-[#8B0000] [animation-delay:300ms]" />
                    <span className="ml-1 font-medium">Finding recipes &amp; Ruchi product links...</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom ChatGPT-Style Floating Composer */}
        <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/80 px-4 pb-4 pt-2 sm:px-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
            className="mx-auto max-w-3xl rounded-[26px] border border-stone-200 bg-[#FAF8F4] px-4 py-3 shadow-md transition focus-within:border-stone-400 focus-within:bg-white focus-within:shadow-lg"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendPrompt(input);
                }
              }}
              placeholder="Ask for any recipe, ingredient list, kitchen fix, or Ruchi product..."
              className="max-h-40 w-full resize-none bg-transparent text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  href="/products"
                  className="inline-flex items-center gap-1 rounded-full border border-[#E5CEC0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#8B0000] transition hover:border-[#8B0000] hover:bg-[#8B0000] hover:text-white"
                >
                  <ShoppingBag className="h-3 w-3" />
                  All Products
                </Link>
                <button
                  type="button"
                  onClick={() => setInput('Give me the recipe and ingredient list for ')}
                  className="rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-900"
                >
                  + Recipe
                </button>
                <button
                  type="button"
                  onClick={() => setInput('Direct product links for ')}
                  className="rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-900"
                >
                  + Product Link
                </button>
                <button
                  type="button"
                  onClick={() => setInput('How do I fix ')}
                  className="rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-900"
                >
                  + Kitchen Fix
                </button>
              </div>

              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-stone-900 text-white transition hover:bg-[#8B0000] disabled:bg-stone-300"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </form>
          <p className="mt-1.5 text-center text-[11px] text-stone-400">
            Click any highlighted spice or product card to open it directly • Enter to send, Shift+Enter for new line
          </p>
        </div>
      </div>
    </div>
  );
}
