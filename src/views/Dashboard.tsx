import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNavigation } from "@/components/mobile/BottomNavigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeckCardSkeleton, RouteFallback } from "@/components/ui/skeleton";
import { UserStatsOverview } from "@/components/stats/UserStatsOverview";
import { ShareButton } from "@/components/ShareButton";
import { AuthDialog } from "@/components/AuthDialog";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { queryKeys, readSessionCache, writeSessionCache } from "@/lib/queryCache";
import { getDeck, getDeckCards, getUserDecks, type DeckWithCardCount } from "@/services/deckService";
import { getSharedDecks, type SharedDeck } from "@/services/sharingService";
import { getProfile, type UserProfile } from "@/services/profileService";
import { getDeckStats } from "@/services/statsService";
import {
  Brain,
  Lightning,
  ShareNetwork,
  Sparkle,
  Cards,
  ClockCountdown,
} from "@phosphor-icons/react";
import {
  Upload,
  BookOpen,
  Calendar,
  PackageOpen,
  Users,
  UserCircle,
  Search,
  RotateCw,
  ArrowRight,
} from "lucide-react";

const SAMPLE_CARDS = [
  {
    tag: "Spaced Repetition",
    question: "Why does SM-2 increase intervals exponentially after consecutive recalls?",
    answer: "Each successful recall strengthens memory consolidation, lengthening the forgetting curve.",
    explanation: "Reviewing right before you forget maximizes retention per minute spent studying.",
  },
  {
    tag: "NVIDIA NIM AI",
    question: "How does CacheDeck keep multiple-choice distractors challenging?",
    answer: "It enforces length parity, plausible misconceptions, and server-side option shuffling.",
    explanation: "No 'all of the above' giveaways or longest-answer bias.",
  },
  {
    tag: "Active Recall",
    question: "What happens when a card drops below 50% accuracy after 3+ attempts?",
    answer: "CacheDeck automatically flags it so you can drill weak spots in Flagged-Only mode.",
    explanation: "Manual flagging is also available anytime with a single click.",
  },
];

const Dashboard = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState("my-decks");
  const [searchQuery, setSearchQuery] = useState("");
  const [authOpen, setAuthOpen] = useState(false);

  // Interactive landing sample card state
  const [sampleIndex, setSampleIndex] = useState(0);
  const [sampleFlipped, setSampleFlipped] = useState(false);

  const uid = user?.id;
  const decksCacheKey = `decks:${uid || "anon"}`;
  const sharedCacheKey = `shared_decks:${uid || "anon"}`;
  const profileCacheKey = `profile:${uid || "anon"}`;

  const decksQuery = useQuery<DeckWithCardCount[]>({
    queryKey: queryKeys.decks(uid),
    queryFn: async () => {
      const fresh = await getUserDecks();
      writeSessionCache(decksCacheKey, fresh);
      return fresh;
    },
    enabled: Boolean(!authLoading && isAuthenticated && uid),
    initialData: () => readSessionCache<DeckWithCardCount[]>(decksCacheKey),
  });

  const sharedQuery = useQuery<SharedDeck[]>({
    queryKey: queryKeys.sharedDecks(uid),
    queryFn: async () => {
      const fresh = await getSharedDecks().catch(() => []);
      writeSessionCache(sharedCacheKey, fresh);
      return fresh;
    },
    enabled: Boolean(!authLoading && isAuthenticated && uid),
    initialData: () => readSessionCache<SharedDeck[]>(sharedCacheKey),
  });

  const profileQuery = useQuery<UserProfile>({
    queryKey: queryKeys.profile(uid),
    queryFn: async () => {
      const fresh = await getProfile();
      writeSessionCache(profileCacheKey, fresh);
      return fresh;
    },
    enabled: Boolean(!authLoading && isAuthenticated && uid),
    staleTime: 5 * 60_000,
    initialData: () => readSessionCache<UserProfile>(profileCacheKey),
  });

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      const pendingToken = localStorage.getItem("pending_share_token");
      if (pendingToken) {
        localStorage.removeItem("pending_share_token");
        navigate(`/shared/${pendingToken}`);
      }
    }
  }, [isAuthenticated, authLoading, navigate]);

  useEffect(() => {
    if (decksQuery.error) {
      toast({
        title: "Could not load decks",
        description:
          decksQuery.error instanceof Error
            ? decksQuery.error.message
            : "Please try refreshing.",
        variant: "destructive",
      });
    }
  }, [decksQuery.error, toast]);

  const decks = decksQuery.data ?? [];
  const sharedDecks = sharedQuery.data ?? [];
  const displayName = profileQuery.data?.display_name ?? null;
  const loading = decksQuery.isLoading && !decksQuery.data;

  const prefetchDeck = (deckId: string) => {
    queryClient.prefetchQuery({
      queryKey: queryKeys.deck(deckId),
      queryFn: () => getDeck(deckId),
    });
    queryClient.prefetchQuery({
      queryKey: queryKeys.deckCards(deckId),
      queryFn: () => getDeckCards(deckId),
    });
    queryClient.prefetchQuery({
      queryKey: queryKeys.deckStats(deckId),
      queryFn: () => getDeckStats(deckId),
    });
  };

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.description || "").toLowerCase().includes(q)
    );
  }, [decks, searchQuery]);

  const totalDue = useMemo(
    () => decks.reduce((acc, d) => acc + (d.due_count || 0), 0),
    [decks]
  );

  const sample = SAMPLE_CARDS[sampleIndex];

  if (authLoading) {
    return <RouteFallback />;
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />

        <main className="flex-1">
          {/* Hero Section */}
          <section className="container mx-auto px-4 md:px-6 py-12 md:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-6 space-y-6 animate-enter-up">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary text-secondary-foreground text-xs font-medium">
                  <Sparkle weight="duotone" className="w-4 h-4 text-primary" />
                  Powered by NVIDIA NIM &amp; Neon Serverless
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
                  Turn any notes into{" "}
                  <span className="text-primary">sticky flashcards</span> in seconds.
                </h1>

                <p className="text-base sm:text-lg text-muted-foreground max-w-xl leading-relaxed">
                  Upload a PDF, DOCX, or raw lecture notes. CacheDeck extracts clean concepts,
                  generates balanced quizzes and explanations, and schedules reviews with SM-2 spaced repetition.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Button
                    variant="gradient"
                    size="lg"
                    onClick={() => setAuthOpen(true)}
                    className="rounded-xl px-6 font-semibold group"
                  >
                    Start Studying Free
                    <ArrowRight className="w-4 h-4 ml-1 transition-transform duration-200 group-hover:translate-x-1" />
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => setSampleFlipped((v) => !v)}
                    className="rounded-xl"
                  >
                    <RotateCw className="w-4 h-4 mr-2" />
                    Flip Sample Card
                  </Button>
                </div>

                <div className="grid grid-cols-3 gap-4 pt-4 border-t border-border/70 max-w-md">
                  <div>
                    <p className="font-display font-bold text-xl">3 NIM</p>
                    <p className="text-xs text-muted-foreground">AI Model Presets</p>
                  </div>
                  <div>
                    <p className="font-display font-bold text-xl">SM-2</p>
                    <p className="text-xs text-muted-foreground">Spaced Repetition</p>
                  </div>
                  <div>
                    <p className="font-display font-bold text-xl">1-Click</p>
                    <p className="text-xs text-muted-foreground">Deck Sharing</p>
                  </div>
                </div>
              </div>

              {/* Interactive Live 3D Sample Flashcard */}
              <div className="lg:col-span-6 animate-enter-up" style={{ animationDelay: "100ms" }}>
                <div className="relative max-w-lg mx-auto">
                  <div
                    className="flip-card cursor-pointer select-none"
                    onClick={() => setSampleFlipped((v) => !v)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === " " || e.key === "Enter") {
                        e.preventDefault();
                        setSampleFlipped((v) => !v);
                      }
                    }}
                    aria-label="Interactive sample flashcard"
                  >
                    <div className={`flip-card-inner ${sampleFlipped ? "flipped" : ""}`}>
                      <Card className="flip-card-front gradient-card shadow-card-hover border border-border p-7 flex flex-col justify-between">
                        <div className="flex items-center justify-between">
                          <Badge variant="secondary" className="font-mono text-xs">
                            {sample.tag}
                          </Badge>
                          <span className="text-xs font-mono text-muted-foreground">
                            {sampleIndex + 1} / {SAMPLE_CARDS.length}
                          </span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold leading-snug text-center px-2">
                          {sample.question}
                        </h2>
                        <p className="text-xs text-muted-foreground text-center inline-flex items-center justify-center gap-1.5">
                          <RotateCw className="w-3.5 h-3.5" />
                          Click card to reveal answer
                        </p>
                      </Card>

                      <Card className="flip-card-back gradient-primary shadow-card-hover p-7 flex flex-col justify-between text-primary-foreground">
                        <div className="flex items-center justify-between">
                          <Badge className="bg-background/20 text-primary-foreground border-0 font-mono text-xs">
                            Answer
                          </Badge>
                          <span className="text-xs font-mono text-primary-foreground/85">SM-2 Ready</span>
                        </div>
                        <div className="space-y-3 text-center">
                          <p className="text-lg sm:text-xl font-semibold leading-snug">
                            {sample.answer}
                          </p>
                          <p className="text-xs sm:text-sm text-primary-foreground/95 bg-black/15 rounded-xl p-3">
                            {sample.explanation}
                          </p>
                        </div>
                        <p className="text-xs text-primary-foreground/85 text-center">Click to flip back</p>
                      </Card>
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-2 mt-4">
                    {SAMPLE_CARDS.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`Show sample card ${idx + 1}`}
                        onClick={() => {
                          setSampleFlipped(false);
                          setSampleIndex(idx);
                        }}
                        className={`h-2 rounded-full transition-all ${
                          idx === sampleIndex ? "w-7 bg-primary" : "w-2 bg-muted-foreground/30"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Feature Bento */}
          <section className="border-t border-border/70 bg-card/40 backdrop-blur-sm py-14">
            <div className="container mx-auto px-4 md:px-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card className="p-6 gradient-card shadow-card hover:shadow-card-hover transition-[transform,box-shadow] duration-200 hover:-translate-y-1">
                  <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-4">
                    <Brain weight="duotone" className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold mb-2">NVIDIA NIM Generation</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Choose Fast (Nemotron 3.5 Lightning), Balanced (GLM-5.3 Flash), or Deep (Nemotron 3 Ultra) for PDFs, DOCX, Markdown, and pasted notes.
                  </p>
                </Card>

                <Card className="p-6 gradient-card shadow-card hover:shadow-card-hover transition-[transform,box-shadow] duration-200 hover:-translate-y-1">
                  <div className="w-11 h-11 rounded-xl bg-accent/15 text-accent flex items-center justify-center mb-4">
                    <ClockCountdown weight="duotone" className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold mb-2">SM-2 Spaced Repetition</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Rate cards Again, Hard, Good, or Easy. Problem cards under 50% accuracy auto-flag so you focus right where it counts.
                  </p>
                </Card>

                <Card className="p-6 gradient-card shadow-card hover:shadow-card-hover transition-[transform,box-shadow] duration-200 hover:-translate-y-1">
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4">
                    <ShareNetwork weight="duotone" className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold mb-2">Share &amp; Export Anywhere</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Share read-only study links with classmates while keeping your own stats private, or import/export JSON, CSV, and Anki TSV decks.
                  </p>
                </Card>
              </div>
            </div>
          </section>
        </main>

        <Footer />
        <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="container mx-auto px-4 md:px-6 py-6 md:py-8 flex-1 space-y-8">
        {/* Top Greeting & Quick Actions */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 animate-enter-up">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">
              Welcome back, {displayName || user?.name || user?.email?.split("@")[0] || "Learner"}
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base mt-1">
              {totalDue > 0
                ? `You have ${totalDue} card${totalDue === 1 ? "" : "s"} due for spaced-repetition review.`
                : "Your study cache is warmed up. Pick a deck or generate a new one."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="gradient"
              onClick={() => navigate("/upload")}
              className="rounded-xl font-semibold"
            >
              <Upload className="h-4 w-4 mr-2" />
              Create / Upload Deck
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate("/decks")}
              className="rounded-xl"
            >
              <Cards className="h-4 w-4 mr-2" />
              Manage Decks
            </Button>
          </div>
        </div>

        {/* User Stats */}
        <UserStatsOverview />

        {/* Decks Section */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList>
                <TabsTrigger value="my-decks" className="gap-2">
                  <BookOpen className="h-4 w-4" />
                  My Decks ({decks.length})
                </TabsTrigger>
                <TabsTrigger value="shared" className="gap-2">
                  <Users className="h-4 w-4" />
                  Shared ({sharedDecks.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search decks..."
                className="pl-9 rounded-xl"
              />
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 3 }).map((_, i) => (
                <DeckCardSkeleton key={i} />
              ))}
            </div>
          ) : activeTab === "my-decks" ? (
            filteredDecks.length === 0 ? (
              <Card className="p-12 text-center gradient-card animate-enter-up">
                <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
                  <PackageOpen className="h-8 w-8" />
                </div>
                <h2 className="text-xl font-bold mb-2">
                  {searchQuery ? "No matching decks" : "No decks yet"}
                </h2>
                <p className="text-sm text-muted-foreground max-w-md mx-auto mb-6">
                  {searchQuery
                    ? "Try a different search term."
                    : "Upload a PDF, DOCX, Markdown file, or paste your notes to generate your first deck."}
                </p>
                {!searchQuery && (
                  <Button variant="gradient" onClick={() => navigate("/upload")} className="rounded-xl">
                    <Upload className="h-4 w-4 mr-2" />
                    Create Your First Deck
                  </Button>
                )}
              </Card>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredDecks.map((deck, i) => {
                  const pct =
                    deck.card_count > 0
                      ? Math.round(((deck.mastered_count || 0) / deck.card_count) * 100)
                      : 0;
                  return (
                    <Card
                      key={deck.id}
                      onMouseEnter={() => prefetchDeck(deck.id)}
                      onFocus={() => prefetchDeck(deck.id)}
                      onClick={() => navigate(`/study/${deck.id}`)}
                      style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}
                      className="group p-5 gradient-card shadow-card hover:shadow-card-hover hover:border-primary/40 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 cursor-pointer flex flex-col justify-between gap-4 animate-enter-up"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center text-primary-foreground shadow-sm transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3">
                            <Lightning weight="duotone" className="w-5 h-5" />
                          </div>
                          <div className="flex items-center gap-1.5">
                            {(deck.due_count || 0) > 0 && (
                              <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                                {deck.due_count} due
                              </Badge>
                            )}
                            <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              {new Date(deck.created_at).toLocaleDateString()}
                            </span>
                          </div>
                        </div>

                        <div>
                          <h3 className="font-bold text-lg line-clamp-1">{deck.name}</h3>
                          <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2 mt-1">
                            {deck.description || "No description"}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                            <span>{deck.card_count} cards</span>
                            <span>{pct}% mastered</span>
                          </div>
                          <Progress value={pct} className="h-1.5" />
                        </div>
                      </div>

                      <div
                        className="pt-3 border-t border-border flex items-center justify-between"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ShareButton deckId={deck.id} deckName={deck.name} />
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate(`/study/${deck.id}`)}
                          className="text-primary font-semibold group/btn"
                        >
                          Study
                          <ArrowRight className="w-3.5 h-3.5 ml-1 transition-transform duration-200 group-hover:translate-x-1" />
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )
          ) : sharedDecks.length === 0 ? (
            <Card className="p-12 text-center gradient-card animate-enter-up">
              <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <h2 className="text-lg font-bold mb-1">No shared decks yet</h2>
              <p className="text-sm text-muted-foreground">
                When someone shares a CacheDeck link with you, it will appear here.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {sharedDecks.map((deck, i) => (
                <Card
                  key={deck.deck_id}
                  onMouseEnter={() => prefetchDeck(deck.deck_id)}
                  onFocus={() => prefetchDeck(deck.deck_id)}
                  onClick={() => navigate(`/study/${deck.deck_id}`)}
                  style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}
                  className="group p-5 gradient-card shadow-card hover:shadow-card-hover hover:border-primary/40 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 cursor-pointer flex flex-col justify-between gap-4 animate-enter-up"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge variant="outline" className="text-xs">Shared Deck</Badge>
                      <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                        <UserCircle className="w-3.5 h-3.5" />
                        {deck.owner_name}
                      </span>
                    </div>
                    <h3 className="font-bold text-lg line-clamp-1">{deck.deck_name}</h3>
                    <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2">
                      {deck.deck_description || "No description"}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-border flex items-center justify-between text-sm">
                    <span className="text-muted-foreground tabular-nums">{deck.card_count} cards</span>
                    <span className="text-primary font-semibold inline-flex items-center gap-1">
                      Study
                      <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>

      <Footer />
      <BottomNavigation />
    </div>
  );
};

export default Dashboard;
