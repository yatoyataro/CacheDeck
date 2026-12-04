import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ShareButton } from "@/components/ShareButton";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import {
  deleteDeck,
  duplicateDeck,
  exportDeck,
  getUserDecks,
  importDeck,
  type DeckWithCardCount,
} from "@/services/deckService";
import { getSharedDecks, type SharedDeck } from "@/services/sharingService";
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
} from "lucide-react";

const Decks = () => {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [decks, setDecks] = useState<DeckWithCardCount[]>([]);
  const [sharedDecks, setSharedDecks] = useState<SharedDeck[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("my-decks");

  // Import dialog state
  const [importOpen, setImportOpen] = useState(false);
  const [importName, setImportName] = useState("");
  const [importFormat, setImportFormat] = useState<"json" | "csv" | "tsv">("csv");
  const [importContent, setImportContent] = useState("");
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      loadData();
    } else if (!authLoading && !isAuthenticated) {
      navigate("/");
    }
  }, [isAuthenticated, authLoading]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [mine, shared] = await Promise.all([
        getUserDecks(),
        getSharedDecks().catch(() => []),
      ]);
      setDecks(mine);
      setSharedDecks(shared);
    } catch (err) {
      toast({
        title: "Error loading decks",
        description: err instanceof Error ? err.message : "Failed to load decks",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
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

  const handleDuplicate = async (deckId: string) => {
    try {
      await duplicateDeck(deckId);
      toast({ title: "Deck duplicated" });
      loadData();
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

  const handleDelete = async (deckId: string, deckName: string) => {
    if (!confirm(`Delete "${deckName}" permanently? This cannot be undone.`)) return;
    try {
      await deleteDeck(deckId);
      setDecks((prev) => prev.filter((d) => d.id !== deckId));
      toast({ title: "Deck deleted" });
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete deck",
        variant: "destructive",
      });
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
      loadData();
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
    <div className="min-h-screen bg-background flex flex-col">
      <Header />

      <main className="container mx-auto px-4 md:px-6 py-6 md:py-8 flex-1 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => (
              <Card key={i} className="p-6 h-48 animate-pulse bg-muted/40" />
            ))}
          </div>
        ) : activeTab === "my-decks" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredDecks.map((deck) => {
              const pct =
                deck.card_count > 0
                  ? Math.round(((deck.mastered_count || 0) / deck.card_count) * 100)
                  : 0;
              return (
                <Card
                  key={deck.id}
                  onClick={() => navigate(`/study/${deck.id}`)}
                  className="p-5 gradient-card shadow-card hover:shadow-card-hover transition-smooth cursor-pointer flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-bold text-lg line-clamp-1">{deck.name}</h2>
                      {(deck.due_count || 0) > 0 && (
                        <Badge variant="secondary" className="text-[11px] font-mono">
                          {deck.due_count} due
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2">
                      {deck.description || "No description"}
                    </p>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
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
                        onClick={() => handleDelete(deck.id, deck.name)}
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
                      Study →
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {sharedDecks.map((deck) => (
              <Card
                key={deck.deck_id}
                onClick={() => navigate(`/study/${deck.deck_id}`)}
                className="p-5 gradient-card shadow-card hover:shadow-card-hover transition-smooth cursor-pointer flex flex-col justify-between gap-4"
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
                  <span className="text-muted-foreground">{deck.card_count} cards</span>
                  <span className="text-primary font-semibold">Study →</span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>

      <Footer />
      <BottomNavigation />
    </div>
  );
};

export default Decks;
