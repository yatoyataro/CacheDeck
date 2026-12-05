import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNavigation } from "@/components/mobile/BottomNavigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { StudyOverviewSkeleton } from "@/components/ui/skeleton";
import { FlipCard } from "@/components/FlipCard";
import { MultipleChoice } from "@/components/MultipleChoice";
import { CardEditor } from "@/components/CardEditor";
import { DeckStatsCard } from "@/components/stats/DeckStatsCard";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  ListChecks,
  Flag,
  Star,
  Shuffle,
  Trash2,
  UserX,
  Trophy,
  Clock,
  Loader2,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { queryKeys } from "@/lib/queryCache";
import * as deckService from "@/services/deckService";
import * as statsService from "@/services/statsService";
import * as sharingService from "@/services/sharingService";

const Study = () => {
  const navigate = useNavigate();
  const { deckId } = useParams();
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [studyMode, setStudyMode] = useState<"flip" | "multiple">("flip");
  const [modeInitialized, setModeInitialized] = useState(false);
  const [isStudying, setIsStudying] = useState(false);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [flaggedCards, setFlaggedCards] = useState<Set<string>>(new Set());
  const [showFlaggedOnly, setShowFlaggedOnly] = useState(false);
  const [showDueOnly, setShowDueOnly] = useState(false);
  const [shuffledOrderIds, setShuffledOrderIds] = useState<string[] | null>(null);
  const [mcShowingResult, setMcShowingResult] = useState(false);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [cardStartTime, setCardStartTime] = useState<number>(Date.now());
  const [pendingSaveCount, setPendingSaveCount] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const pendingSavesRef = useRef<Set<Promise<unknown>>>(new Set());

  const canQuery = Boolean(!authLoading && user && deckId);

  const deckQuery = useQuery({
    queryKey: queryKeys.deck(deckId || "missing"),
    queryFn: () => deckService.getDeck(deckId!),
    enabled: canQuery,
  });

  const cardsQuery = useQuery({
    queryKey: queryKeys.deckCards(deckId || "missing"),
    queryFn: () => deckService.getDeckCards(deckId!),
    enabled: canQuery,
  });

  // Prefetch deck stats in parallel so DeckStatsCard renders immediately without waterfall
  useEffect(() => {
    if (canQuery && deckId) {
      queryClient.prefetchQuery({
        queryKey: queryKeys.deckStats(deckId),
        queryFn: () => statsService.getDeckStats(deckId),
      });
    }
  }, [canQuery, deckId, queryClient]);

  const deck = deckQuery.data ?? null;
  const deckCards = cardsQuery.data ?? [];

  useEffect(() => {
    setModeInitialized(false);
    setShuffledOrderIds(null);
  }, [deckId]);

  useEffect(() => {
    if (!cardsQuery.data) return;
    const nextFlagged = new Set<string>();
    for (const c of cardsQuery.data) {
      if (c.user_flagged) nextFlagged.add(c.id);
    }
    setFlaggedCards(nextFlagged);

    if (!modeInitialized && cardsQuery.data.length > 0) {
      const mcCount = cardsQuery.data.filter(
        (c) => c.card_type === "multiple_choice" && c.options?.length
      ).length;
      if (mcCount > 0 && mcCount >= cardsQuery.data.length / 2) {
        setStudyMode("multiple");
      }
      setModeInitialized(true);
    }
  }, [cardsQuery.data, modeInitialized]);

  const filteredCards = useMemo(() => {
    let next = deckCards;
    if (studyMode === "multiple") {
      next = next.filter(
        (c) => c.card_type === "multiple_choice" && c.options && c.options.length >= 2
      );
    }
    if (showFlaggedOnly) {
      next = next.filter((c) => flaggedCards.has(c.id));
    }
    if (showDueOnly) {
      const now = Date.now();
      next = next.filter(
        (c) => !c.next_review_at || new Date(c.next_review_at).getTime() <= now
      );
    }
    if (shuffledOrderIds && shuffledOrderIds.length > 0) {
      const orderMap = new Map(shuffledOrderIds.map((id, idx) => [id, idx]));
      return [...next].sort(
        (a, b) => (orderMap.get(a.id) ?? 9999) - (orderMap.get(b.id) ?? 9999)
      );
    }
    return next;
  }, [
    deckCards,
    studyMode,
    showFlaggedOnly,
    showDueOnly,
    showFlaggedOnly ? flaggedCards : null,
    shuffledOrderIds,
  ]);

  useEffect(() => {
    setCurrentCardIndex(0);
    setCardStartTime(Date.now());
    setMcShowingResult(false);
  }, [deckId, studyMode, showFlaggedOnly, showDueOnly]);

  useEffect(() => {
    setMcShowingResult(false);
  }, [currentCardIndex]);

  const isSharedDeck = deck ? deck.isOwner === false : false;
  const currentCard = filteredCards[currentCardIndex];
  const progress =
    filteredCards.length > 0 ? ((currentCardIndex + 1) / filteredCards.length) * 100 : 0;

  const setDeckCardsCache = (nextCards: deckService.Card[]) => {
    if (!deckId) return;
    queryClient.setQueryData(queryKeys.deckCards(deckId), nextCards);
  };

  const handleStartStudying = async () => {
    if (!deckId) return;
    setSessionFinished(false);
    setScore({ correct: 0, total: 0 });
    setCurrentCardIndex(0);
    setCardStartTime(Date.now());
    setMcShowingResult(false);
    setIsStudying(true);

    try {
      const mode = showFlaggedOnly
        ? "flagged_only"
        : showDueOnly
          ? "due_only"
          : studyMode === "multiple"
            ? "multiple_choice"
            : "flip";
      const session = await statsService.startStudySession(deckId, mode);
      setSessionId(session.session_id);
    } catch (err) {
      console.warn("Could not start session:", err);
    }
  };

  const handleFinishSession = useCallback(
    async (finalScore: { correct: number; total: number }) => {
      setSessionFinished(true);
      setMcShowingResult(false);

      if (pendingSavesRef.current.size > 0) {
        await Promise.allSettled([...pendingSavesRef.current]);
      }

      if (sessionId) {
        try {
          await statsService.completeStudySession(sessionId, {
            cardsStudied: finalScore.total,
            cardsCorrect: finalScore.correct,
          });
        } catch (err) {
          console.warn("Could not complete session:", err);
        }
      }

      if (deckId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.deckStats(deckId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.deckCards(deckId) });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats(user?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.decks(user?.id) });
    },
    [sessionId, deckId, queryClient, user?.id]
  );

  const handleAnswer = useCallback(
    (correct: boolean, qualityOrOption?: number) => {
      if (!currentCard) return;

      const answeredCardId = currentCard.id;
      const nextScore = {
        correct: score.correct + (correct ? 1 : 0),
        total: score.total + 1,
      };
      setScore(nextScore);

      const responseTime = Number(((Date.now() - cardStartTime) / 1000).toFixed(2));
      const isLast = currentCardIndex >= filteredCards.length - 1;

      // Persist stats in the background (register before finishing so final card is flushed)
      setPendingSaveCount((c) => c + 1);
      const savePromise = statsService
        .updateCardStats(answeredCardId, {
          correct,
          quality: studyMode === "flip" ? qualityOrOption : undefined,
          selectedOptionIndex: studyMode === "multiple" ? qualityOrOption : undefined,
          sessionId: sessionId || undefined,
          responseTime,
          interactionType: studyMode === "multiple" ? "multiple_choice" : "flip",
        })
        .then((stats) => {
          if (stats.auto_flagged) {
            setFlaggedCards((prev) => new Set(prev).add(answeredCardId));
            toast({
              title: "Card auto-flagged",
              description: "Accuracy dropped below 50%. Added to Flagged for focused review.",
            });
          }
        })
        .catch((err) => {
          console.warn("Failed to record card stats:", err);
          toast({
            title: "Sync warning",
            description: "Could not save your last card response.",
            variant: "destructive",
          });
        })
        .finally(() => {
          pendingSavesRef.current.delete(savePromise);
          setPendingSaveCount((c) => Math.max(0, c - 1));
        });

      pendingSavesRef.current.add(savePromise);

      // Optimistically advance immediately for zero-lag card transitions
      setMcShowingResult(false);
      if (!isLast) {
        setCurrentCardIndex((i) => i + 1);
        setCardStartTime(Date.now());
      } else {
        void handleFinishSession(nextScore);
      }
    },
    [
      currentCard,
      score,
      cardStartTime,
      currentCardIndex,
      filteredCards.length,
      studyMode,
      sessionId,
      handleFinishSession,
      toast,
    ]
  );

  const handleToggleFlag = async () => {
    if (!currentCard) return;
    const cardId = currentCard.id;
    const nextFlagged = !flaggedCards.has(cardId);
    setFlaggedCards((prev) => {
      const next = new Set(prev);
      if (nextFlagged) next.add(cardId);
      else next.delete(cardId);
      return next;
    });
    try {
      await statsService.toggleCardFlag(cardId, nextFlagged);
      if (deckId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.deckStats(deckId) });
      }
    } catch {
      // Revert optimistic toggle on failure
      setFlaggedCards((prev) => {
        const next = new Set(prev);
        if (nextFlagged) next.delete(cardId);
        else next.add(cardId);
        return next;
      });
      toast({ title: "Could not update flag", variant: "destructive" });
    }
  };

  const handleShuffle = () => {
    const ids = filteredCards.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrderIds(ids);
    setCurrentCardIndex(0);
    setMcShowingResult(false);
    toast({ title: "Deck shuffled" });
  };

  const handleDeleteOrRemove = async () => {
    if (!deckId) return;
    try {
      setDeleting(true);
      if (isSharedDeck) {
        await sharingService.removeSharedDeck(deckId);
        queryClient.invalidateQueries({ queryKey: queryKeys.sharedDecks(user?.id) });
        toast({ title: "Removed from shared decks" });
      } else {
        await deckService.deleteDeck(deckId);
        queryClient.invalidateQueries({ queryKey: queryKeys.decks(user?.id) });
        queryClient.invalidateQueries({ queryKey: queryKeys.userStats(user?.id) });
        toast({ title: "Deck deleted" });
      }
      navigate("/");
    } catch (err) {
      toast({
        title: "Action failed",
        description: err instanceof Error ? err.message : "Could not complete request",
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  const loading = authLoading || (canQuery && (deckQuery.isLoading || cardsQuery.isLoading));
  const error = !deckId
    ? "No deck ID provided"
    : !authLoading && !user
      ? "Please sign in to view this deck"
      : deckQuery.error instanceof Error
        ? deckQuery.error.message
        : cardsQuery.error instanceof Error
          ? cardsQuery.error.message
          : null;

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <StudyOverviewSkeleton />
        <Footer />
      </div>
    );
  }

  if (error || !deck) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 flex items-center justify-center p-4">
          <Card className="p-8 max-w-md w-full text-center space-y-4 gradient-card shadow-card">
            <h2 className="text-xl font-bold">{error || "Deck not found"}</h2>
            <Button variant="gradient" onClick={() => navigate("/")}>
              Back to Dashboard
            </Button>
          </Card>
        </main>
        <Footer />
      </div>
    );
  }

  const isLastCard = currentCardIndex >= filteredCards.length - 1;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="container mx-auto px-4 md:px-6 py-6 flex-1 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => navigate("/")} className="w-fit -ml-2">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>

          <AlertDialog
            open={deleteDialogOpen}
            onOpenChange={(open) => {
              setDeleteDialogOpen(open);
              if (!open) setDeleteConfirmed(false);
            }}
          >
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                disabled={deleting}
                className="text-destructive hover:text-destructive hover:bg-destructive/10 w-fit"
              >
                {isSharedDeck ? <UserX className="h-4 w-4 mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
                {isSharedDeck ? "Remove from Shared" : "Delete Deck"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                <AlertDialogDescription>
                  {isSharedDeck
                    ? `Remove "${deck.name}" from your shared decks?`
                    : `Permanently delete "${deck.name}" and all ${deckCards.length} cards? This cannot be undone.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="flex items-start gap-2.5 rounded-lg border border-border/80 bg-muted/40 p-3">
                <input
                  id="confirm-delete-deck"
                  type="checkbox"
                  checked={deleteConfirmed}
                  onChange={(e) => setDeleteConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-input accent-destructive cursor-pointer shrink-0"
                />
                <Label htmlFor="confirm-delete-deck" className="text-sm font-normal leading-snug cursor-pointer">
                  {isSharedDeck
                    ? "I understand this deck will be removed from my shared list."
                    : `I understand this will permanently delete "${deck.name}" and all ${deckCards.length} cards.`}
                </Label>
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  disabled={!deleteConfirmed || deleting}
                  onClick={handleDeleteOrRemove}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 disabled:pointer-events-none"
                >
                  {isSharedDeck ? "Remove" : "Delete"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        {!isStudying ? (
          <div className="space-y-6 animate-enter-up">
            <DeckStatsCard
              deckId={deckId!}
              onStartStudying={handleStartStudying}
              canStudy={deckCards.length > 0}
            />
            <CardEditor
              deckId={deckId!}
              cards={deckCards}
              onCardsUpdate={setDeckCardsCache}
              isSharedDeck={isSharedDeck}
            />
          </div>
        ) : sessionFinished ? (
          <Card className="max-w-xl mx-auto p-8 text-center gradient-card shadow-card-hover space-y-6 animate-card-enter">
            <div className="w-16 h-16 rounded-2xl gradient-primary flex items-center justify-center text-primary-foreground mx-auto">
              <Trophy className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-2xl font-bold">Session Complete!</h2>
              <p className="text-sm text-muted-foreground mt-1">{deck.name}</p>
            </div>
            <div className="grid grid-cols-3 gap-3 py-4 border-y border-border">
              <div>
                <p className="text-2xl font-bold tabular-nums">{score.total}</p>
                <p className="text-xs text-muted-foreground">Studied</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-emerald-500 tabular-nums">{score.correct}</p>
                <p className="text-xs text-muted-foreground">Correct</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-primary tabular-nums">
                  {score.total > 0 ? Math.round((score.correct / score.total) * 100) : 0}%
                </p>
                <p className="text-xs text-muted-foreground">Accuracy</p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button variant="gradient" onClick={handleStartStudying} className="rounded-xl">
                Study Again
              </Button>
              <Button variant="outline" onClick={() => setIsStudying(false)} className="rounded-xl">
                Back to Deck Overview
              </Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-6 max-w-4xl mx-auto">
            {/* Study Controls */}
            <Card className="p-4 gradient-card shadow-card flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={studyMode === "flip" ? "gradient" : "outline"}
                  onClick={() => setStudyMode("flip")}
                >
                  <RotateCw className="w-4 h-4 mr-1.5" /> Flip (SM-2)
                </Button>
                <Button
                  size="sm"
                  variant={studyMode === "multiple" ? "gradient" : "outline"}
                  onClick={() => setStudyMode("multiple")}
                >
                  <ListChecks className="w-4 h-4 mr-1.5" /> Quiz
                </Button>
                <Button size="sm" variant="outline" onClick={handleShuffle}>
                  <Shuffle className="w-4 h-4 mr-1.5" /> Shuffle
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <Switch id="due-only" checked={showDueOnly} onCheckedChange={setShowDueOnly} />
                  <Label htmlFor="due-only" className="text-xs flex items-center gap-1 cursor-pointer">
                    <Clock className="w-3.5 h-3.5 text-primary" /> Due Only
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch id="flagged-only" checked={showFlaggedOnly} onCheckedChange={setShowFlaggedOnly} />
                  <Label htmlFor="flagged-only" className="text-xs flex items-center gap-1 cursor-pointer">
                    <Flag className="w-3.5 h-3.5 text-amber-500" /> Flagged ({flaggedCards.size})
                  </Label>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setIsStudying(false)}>
                  Overview
                </Button>
              </div>
            </Card>

            {/* Progress */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs sm:text-sm text-muted-foreground">
                <span className="tabular-nums">
                  Card {filteredCards.length > 0 ? currentCardIndex + 1 : 0} of {filteredCards.length}
                </span>
                <div className="flex items-center gap-3">
                  {pendingSaveCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-muted-foreground">
                      <Loader2 className="w-3 h-3 animate-spin text-primary" />
                      Syncing
                    </span>
                  )}
                  <span className="font-mono tabular-nums">
                    Score: {score.correct}/{score.total}
                  </span>
                </div>
              </div>
              <Progress value={progress} className="h-2" />
            </div>

            {filteredCards.length === 0 ? (
              <Card className="p-10 text-center space-y-3 gradient-card shadow-card">
                <p className="font-semibold">No cards match your current filters.</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowDueOnly(false);
                    setShowFlaggedOnly(false);
                    setStudyMode("flip");
                  }}
                >
                  Reset Filters
                </Button>
              </Card>
            ) : (
              <>
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant={flaggedCards.has(currentCard.id) ? "default" : "outline"}
                    onClick={handleToggleFlag}
                    className="rounded-xl"
                  >
                    <Star
                      className={`w-4 h-4 mr-1.5 ${
                        flaggedCards.has(currentCard.id) ? "fill-current" : ""
                      }`}
                    />
                    {flaggedCards.has(currentCard.id) ? "Flagged" : "Flag Card"}
                  </Button>
                </div>

                {studyMode === "flip" ? (
                  <FlipCard
                    key={currentCard.id}
                    card={currentCard}
                    onAnswer={handleAnswer}
                    showAnswerButtons
                  />
                ) : (
                  <MultipleChoice
                    key={currentCard.id}
                    card={currentCard}
                    onAnswer={handleAnswer}
                    isLastCard={isLastCard}
                    onResultStateChange={setMcShowingResult}
                  />
                )}

                <div className="flex items-center justify-between pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentCardIndex === 0}
                    onClick={() => {
                      setMcShowingResult(false);
                      setCurrentCardIndex((i) => Math.max(0, i - 1));
                      setCardStartTime(Date.now());
                    }}
                  >
                    <ArrowLeft className="w-4 h-4 mr-1.5" /> Previous
                  </Button>

                  {!(studyMode === "multiple" && mcShowingResult) && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setMcShowingResult(false);
                        if (!isLastCard) {
                          setCurrentCardIndex((i) => i + 1);
                          setCardStartTime(Date.now());
                        } else {
                          void handleFinishSession(score);
                        }
                      }}
                    >
                      {!isLastCard ? "Skip" : "Finish"}{" "}
                      <ArrowRight className="w-4 h-4 ml-1.5" />
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </main>

      <Footer />
      <BottomNavigation />
    </div>
  );
};

export default Study;
