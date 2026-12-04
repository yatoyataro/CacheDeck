import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNavigation } from "@/components/mobile/BottomNavigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import * as deckService from "@/services/deckService";
import * as statsService from "@/services/statsService";
import * as sharingService from "@/services/sharingService";

const Study = () => {
  const navigate = useNavigate();
  const { deckId } = useParams();
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();

  const [deck, setDeck] = useState<(deckService.Deck & { isOwner?: boolean }) | null>(null);
  const [deckCards, setDeckCards] = useState<deckService.Card[]>([]);
  const [filteredCards, setFilteredCards] = useState<deckService.Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [studyMode, setStudyMode] = useState<"flip" | "multiple">("flip");
  const [isStudying, setIsStudying] = useState(false);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [flaggedCards, setFlaggedCards] = useState<Set<string>>(new Set());
  const [showFlaggedOnly, setShowFlaggedOnly] = useState(false);
  const [showDueOnly, setShowDueOnly] = useState(false);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [cardStartTime, setCardStartTime] = useState<number>(Date.now());
  const [isProcessingAnswer, setIsProcessingAnswer] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    async function load() {
      if (authLoading) return;
      if (!deckId) {
        setError("No deck ID provided");
        setLoading(false);
        return;
      }
      if (!user) {
        setError("Please sign in to view this deck");
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const [deckData, cards] = await Promise.all([
          deckService.getDeck(deckId),
          deckService.getDeckCards(deckId),
        ]);

        if (!deckData) {
          setError("Deck not found");
          setLoading(false);
          return;
        }

        setDeck(deckData);
        setDeckCards(cards);
        setFilteredCards(cards);

        const flaggedSet = new Set<string>();
        cards.forEach((c) => {
          if (c.user_flagged) flaggedSet.add(c.id);
        });
        setFlaggedCards(flaggedSet);

        // Default to multiple choice if majority are MCQs
        const mcCount = cards.filter((c) => c.card_type === "multiple_choice" && c.options?.length).length;
        if (mcCount > 0 && mcCount >= cards.length / 2) {
          setStudyMode("multiple");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load deck");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [deckId, user, authLoading]);

  useEffect(() => {
    let next = deckCards;
    if (studyMode === "multiple") {
      next = next.filter((c) => c.card_type === "multiple_choice" && c.options && c.options.length >= 2);
    }
    if (showFlaggedOnly) {
      next = next.filter((c) => flaggedCards.has(c.id));
    }
    if (showDueOnly) {
      const now = Date.now();
      next = next.filter((c) => !c.next_review_at || new Date(c.next_review_at).getTime() <= now);
    }
    setFilteredCards(next);
  }, [deckCards, studyMode, showFlaggedOnly, showDueOnly, flaggedCards]);

  useEffect(() => {
    setCurrentCardIndex(0);
    setCardStartTime(Date.now());
  }, [deckId, studyMode, showFlaggedOnly, showDueOnly]);

  const isSharedDeck = deck ? deck.isOwner === false : false;
  const currentCard = filteredCards[currentCardIndex];
  const progress = filteredCards.length > 0 ? ((currentCardIndex + 1) / filteredCards.length) * 100 : 0;

  const handleStartStudying = async () => {
    if (!deckId) return;
    setSessionFinished(false);
    setScore({ correct: 0, total: 0 });
    setCurrentCardIndex(0);
    setCardStartTime(Date.now());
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

  const handleFinishSession = async (finalScore: { correct: number; total: number }) => {
    setSessionFinished(true);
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
  };

  const handleAnswer = async (correct: boolean, qualityOrOption?: number) => {
    if (!currentCard || isProcessingAnswer) return;
    setIsProcessingAnswer(true);

    const nextScore = {
      correct: score.correct + (correct ? 1 : 0),
      total: score.total + 1,
    };
    setScore(nextScore);

    const responseTime = Number(((Date.now() - cardStartTime) / 1000).toFixed(2));

    try {
      const stats = await statsService.updateCardStats(currentCard.id, {
        correct,
        quality: studyMode === "flip" ? qualityOrOption : undefined,
        selectedOptionIndex: studyMode === "multiple" ? qualityOrOption : undefined,
        sessionId: sessionId || undefined,
        responseTime,
        interactionType: studyMode === "multiple" ? "multiple_choice" : "flip",
      });

      if (stats.auto_flagged) {
        setFlaggedCards((prev) => new Set(prev).add(currentCard.id));
        toast({
          title: "Card auto-flagged",
          description: "Accuracy dropped below 50%. Added to Flagged for focused review.",
        });
      }
    } catch (err) {
      console.warn("Failed to record card stats:", err);
    }

    setTimeout(() => {
      if (currentCardIndex < filteredCards.length - 1) {
        setCurrentCardIndex((i) => i + 1);
        setCardStartTime(Date.now());
      } else {
        handleFinishSession(nextScore);
      }
      setIsProcessingAnswer(false);
    }, 220);
  };

  const handleToggleFlag = async () => {
    if (!currentCard) return;
    const nextFlagged = !flaggedCards.has(currentCard.id);
    setFlaggedCards((prev) => {
      const next = new Set(prev);
      if (nextFlagged) next.add(currentCard.id);
      else next.delete(currentCard.id);
      return next;
    });
    try {
      await statsService.toggleCardFlag(currentCard.id, nextFlagged);
    } catch {
      toast({ title: "Could not update flag", variant: "destructive" });
    }
  };

  const handleShuffle = () => {
    const copy = [...filteredCards];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setFilteredCards(copy);
    setCurrentCardIndex(0);
    toast({ title: "Deck shuffled" });
  };

  const handleDeleteOrRemove = async () => {
    if (!deckId) return;
    try {
      setDeleting(true);
      if (isSharedDeck) {
        await sharingService.removeSharedDeck(deckId);
        toast({ title: "Removed from shared decks" });
      } else {
        await deckService.deleteDeck(deckId);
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

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1 flex items-center justify-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
        </main>
        <Footer />
      </div>
    );
  }

  if (error || !deck) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1 flex items-center justify-center p-4">
          <Card className="p-8 max-w-md w-full text-center space-y-4">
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

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />

      <main className="container mx-auto px-4 md:px-6 py-6 flex-1 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => navigate("/")} className="w-fit -ml-2">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>

          <AlertDialog>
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
                    : `Permanently delete "${deck.name}" and all ${deckCards.length} cards?`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDeleteOrRemove}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {isSharedDeck ? "Remove" : "Delete"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        {!isStudying ? (
          <div className="space-y-6">
            <DeckStatsCard deckId={deckId!} />
            <CardEditor
              deckId={deckId!}
              cards={deckCards}
              onCardsUpdate={setDeckCards}
              onStartStudying={handleStartStudying}
              isSharedDeck={isSharedDeck}
            />
          </div>
        ) : sessionFinished ? (
          <Card className="max-w-xl mx-auto p-8 text-center gradient-card shadow-card-hover space-y-6">
            <div className="w-16 h-16 rounded-2xl gradient-primary flex items-center justify-center text-white mx-auto">
              <Trophy className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-2xl font-bold">Session Complete!</h2>
              <p className="text-sm text-muted-foreground mt-1">{deck.name}</p>
            </div>
            <div className="grid grid-cols-3 gap-3 py-4 border-y border-border">
              <div>
                <p className="text-2xl font-bold">{score.total}</p>
                <p className="text-xs text-muted-foreground">Studied</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-emerald-500">{score.correct}</p>
                <p className="text-xs text-muted-foreground">Correct</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-primary">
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
                <span>
                  Card {filteredCards.length > 0 ? currentCardIndex + 1 : 0} of {filteredCards.length}
                </span>
                <span className="font-mono">
                  Score: {score.correct}/{score.total}
                </span>
              </div>
              <Progress value={progress} className="h-2" />
            </div>

            {filteredCards.length === 0 ? (
              <Card className="p-10 text-center space-y-3">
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
                    card={currentCard}
                    onAnswer={handleAnswer}
                    showAnswerButtons
                    isProcessing={isProcessingAnswer}
                  />
                ) : (
                  <MultipleChoice
                    card={currentCard}
                    onAnswer={handleAnswer}
                    isProcessing={isProcessingAnswer}
                  />
                )}

                <div className="flex items-center justify-between pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentCardIndex === 0}
                    onClick={() => {
                      setCurrentCardIndex((i) => Math.max(0, i - 1));
                      setCardStartTime(Date.now());
                    }}
                  >
                    <ArrowLeft className="w-4 h-4 mr-1.5" /> Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (currentCardIndex < filteredCards.length - 1) {
                        setCurrentCardIndex((i) => i + 1);
                        setCardStartTime(Date.now());
                      } else {
                        handleFinishSession(score);
                      }
                    }}
                  >
                    {currentCardIndex < filteredCards.length - 1 ? "Skip" : "Finish"}{" "}
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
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
