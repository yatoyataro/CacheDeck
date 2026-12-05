import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNavigation } from "@/components/mobile/BottomNavigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeckCardSkeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ShareButton } from "@/components/ShareButton";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { queryKeys, readSessionCache, writeSessionCache } from "@/lib/queryCache";
import {
  deleteDeck,
  duplicateDeck,
  exportDeck,
  getDeck,
  getDeckCards,
  getUserDecks,
  importDeck,
  type DeckWithCardCount,
} from "@/services/deckService";
import { getSharedDecks, type SharedDeck } from "@/services/sharingService";
import { getDeckStats } from "@/services/statsService";
import {
  Upload,
  BookOpen,
  Search,
  Users,
  Copy,
  Download,
  Trash2,
  FileUp,
  UserCircle,
  Loader2,
  ArrowRight,
} from "lucide-react";

const Decks = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("my-decks");

  // Import dialog state
  const [importOpen, setImportOpen] = useState(false);
  const [importName, setImportName] = useState("");
  const [importFormat, setImportFormat] = useState<"json" | "csv" | "tsv">("csv");
  const [importContent, setImportContent] = useState("");
  const [importing, setImporting] = useState(false);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
    cardCount: number;
  } | null>(null);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const uid = user?.id;
  const decksCacheKey = `decks:${uid || "anon"}`;
  const sharedCacheKey = `shared_decks:${uid || "anon"}`;

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/");
    }
  }, [isAuthenticated, authLoading, navigate]);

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

  useEffect(() => {
    if (decksQuery.error) {
      toast({
        title: "Error loading decks",
        description:
          decksQuery.error instanceof Error ? decksQuery.error.message : "Failed to load decks",
        variant: "destructive",
      });
    }
  }, [decksQuery.error, toast]);

  const decks = decksQuery.data ?? [];
  const sharedDecks = sharedQuery.data ?? [];
  const loading = authLoading || (decksQuery.isLoading && !decksQuery.data);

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
    const q = search.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.description || "").toLowerCase().includes(q)
    );
  }, [decks, search]);

  const invalidateDeckLists = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.decks(uid) });
    queryClient.invalidateQueries({ queryKey: queryKeys.userStats(uid) });
  };

  const handleDuplicate = async (deckId: string) => {
    try {
      await duplicateDeck(deckId);
      toast({ title: "Deck duplicated" });
      invalidateDeckLists();
    } catch (err) {
      toast({
        title: "Duplicate failed",
        description: err instanceof Error ? err.message : "Could not duplicate deck",
        variant: "destructive",
      });
    }
  };

  const handleExport = async (deckId: string, deckName: string, format: "json" | "csv") => {
    try {
      const blob = await exportDeck(deckId, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${deckName.replace(/[^a-zA-Z0-9_-]/g, "_")}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast({
        title: "Export failed",
        description: err instanceof Error ? err.message : "Could not export deck",
        variant: "destructive",
      });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || !deleteConfirmed || deleting) return;
    setDeleting(true);
    try {
      await deleteDeck(deleteTarget.id);
      const next = decks.filter((d) => d.id !== deleteTarget.id);
      queryClient.setQueryData(queryKeys.decks(uid), next);
      writeSessionCache(decksCacheKey, next);
      queryClient.invalidateQueries({ queryKey: queryKeys.userStats(uid) });
      toast({ title: "Deck deleted" });
      setDeleteTarget(null);
      setDeleteConfirmed(false);
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete deck",
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importName.trim() || !importContent.trim()) return;
    try {
      setImporting(true);
      const res = await importDeck({
        name: importName.trim(),
        format: importFormat,
        content: importContent,
      });
      toast({
        title: "Deck imported!",
        description: `Imported ${res.cardsImported} cards into "${res.deck.name}".`,
      });
      setImportOpen(false);
      setImportName("");
      setImportContent("");
      invalidateDeckLists();
    } catch (err) {
      toast({
        title: "Import failed",
        description: err instanceof Error ? err.message : "Check your file format",
        variant: "destructive",
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="container mx-auto px-4 md:px-6 py-6 md:py-8 flex-1 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-enter-up">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">My Decks</h1>
            <p className="text-sm text-muted-foreground">
              Search, study, share, export, or import flashcard collections.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Dialog open={importOpen} onOpenChange={setImportOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="rounded-xl">
                  <FileUp className="w-4 h-4 mr-2" />
                  Import Deck
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[520px]">
                <DialogHeader>
                  <DialogTitle>Import Deck (JSON / CSV / Anki TSV)</DialogTitle>
                  <DialogDescription>
                    Paste exported JSON, CSV (`question,answer,explanation`), or Anki tab-separated text.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleImportSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="import-name">Deck Name</Label>
                    <Input
                      id="import-name"
                      value={importName}
                      onChange={(e) => setImportName(e.target.value)}
                      placeholder="e.g., Pharmacology Week 3"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Format</Label>
                    <div className="flex gap-2">
                      {(["csv", "tsv", "json"] as const).map((fmt) => (
                        <Button
                          key={fmt}
                          type="button"
                          size="sm"
                          variant={importFormat === fmt ? "default" : "outline"}
                          onClick={() => setImportFormat(fmt)}
                        >
                          {fmt.toUpperCase()}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="import-content">Content</Label>
                    <Textarea
                      id="import-content"
                      rows={7}
                      value={importContent}
                      onChange={(e) => setImportContent(e.target.value)}
                      placeholder={
                        importFormat === "json"
                          ? '{"cards":[{"question":"...","answer":"..."}]}'
                          : "What is ATP?,Cellular energy currency,Used in metabolic reactions"
                      }
                      required
                    />
                  </div>
                  <DialogFooter>
                    <Button type="submit" variant="gradient" disabled={importing}>
                      {importing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Importing...</> : "Import Deck"}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            <Button variant="gradient" onClick={() => navigate("/upload")} className="rounded-xl">
              <Upload className="w-4 h-4 mr-2" />
              New Deck
            </Button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="my-decks" className="gap-2">
                <BookOpen className="w-4 h-4" /> My Decks ({decks.length})
              </TabsTrigger>
              <TabsTrigger value="shared" className="gap-2">
                <Users className="w-4 h-4" /> Shared ({sharedDecks.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter decks..."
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
                  style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}
                  className="group p-5 gradient-card shadow-card hover:shadow-card-hover hover:border-primary/40 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 cursor-pointer flex flex-col justify-between gap-4 animate-enter-up"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-bold text-lg line-clamp-1">{deck.name}</h2>
                      {(deck.due_count || 0) > 0 && (
                        <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                          {deck.due_count} due
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2">
                      {deck.description || "No description"}
                    </p>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                        <span>{deck.card_count} cards</span>
                        <span>{pct}% mastered</span>
                      </div>
                      <Progress value={pct} className="h-1.5" />
                    </div>
                  </div>

                  <div
                    className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1">
                      <ShareButton deckId={deck.id} deckName={deck.name} />
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Duplicate deck"
                        aria-label="Duplicate deck"
                        onClick={() => handleDuplicate(deck.id)}
                      >
                        <Copy className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Export CSV"
                        aria-label="Export CSV"
                        onClick={() => handleExport(deck.id, deck.name, "csv")}
                      >
                        <Download className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Delete deck"
                        aria-label="Delete deck"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          setDeleteConfirmed(false);
                          setDeleteTarget({
                            id: deck.id,
                            name: deck.name,
                            cardCount: deck.card_count,
                          });
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-primary font-semibold"
                      onClick={() => navigate(`/study/${deck.id}`)}
                    >
                      Study
                      <ArrowRight className="w-3.5 h-3.5 ml-1 transition-transform duration-200 group-hover:translate-x-1" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {sharedDecks.map((deck, i) => (
              <Card
                key={deck.deck_id}
                onMouseEnter={() => prefetchDeck(deck.deck_id)}
                onFocus={() => prefetchDeck(deck.deck_id)}
                onClick={() => navigate(`/study/${deck.deck_id}`)}
                style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}
                className="group p-5 gradient-card shadow-card hover:shadow-card-hover hover:border-primary/40 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 cursor-pointer flex flex-col justify-between gap-4 animate-enter-up"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline">Shared</Badge>
                    <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                      <UserCircle className="w-3.5 h-3.5" />
                      {deck.owner_name}
                    </span>
                  </div>
                  <h2 className="font-bold text-lg line-clamp-1">{deck.deck_name}</h2>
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
      </main>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteTarget(null);
            setDeleteConfirmed(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `Permanently delete "${deleteTarget.name}" and all ${deleteTarget.cardCount} cards? This cannot be undone.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-start gap-2.5 rounded-lg border border-border/80 bg-muted/40 p-3">
            <input
              id="confirm-delete-deck-list"
              type="checkbox"
              checked={deleteConfirmed}
              onChange={(e) => setDeleteConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-input accent-destructive cursor-pointer shrink-0"
            />
            <Label htmlFor="confirm-delete-deck-list" className="text-sm font-normal leading-snug cursor-pointer">
              {deleteTarget
                ? `I understand this will permanently delete "${deleteTarget.name}" and all ${deleteTarget.cardCount} cards.`
                : ""}
            </Label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!deleteConfirmed || deleting}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 disabled:pointer-events-none"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Footer />
      <BottomNavigation />
    </div>
  );
};

export default Decks;
