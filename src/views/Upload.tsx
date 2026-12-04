import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNavigation } from "@/components/mobile/BottomNavigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProgressBar } from "@/components/ui/progress-bar";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import {
  createDeckWithCards,
  processNotesWithAI,
  processUploadWithAI,
  uploadFile,
  type CardInput,
  type CardStyle,
  type DifficultyLevel,
  type NimModelPreset,
} from "@/services/uploadService";
import {
  Upload as UploadIcon,
  FileText,
  ArrowLeft,
  Plus,
  Trash2,
  ClipboardPaste,
  Sparkles,
} from "lucide-react";

interface ManualCard {
  id: string;
  question: string;
  answer: string;
  explanation: string;
  options: string[];
}

const VALID_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"];

const Upload = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { isAuthenticated } = useAuth();

  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState("");

  const [deckTitle, setDeckTitle] = useState("");
  const [deckDescription, setDeckDescription] = useState("");

  // AI options
  const [preset, setPreset] = useState<NimModelPreset>("balanced");
  const [cardCount, setCardCount] = useState<number>(20);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("mixed");
  const [cardStyle, setCardStyle] = useState<CardStyle>("multiple_choice");

  const [pastedNotes, setPastedNotes] = useState("");
  const [manualCards, setManualCards] = useState<ManualCard[]>([
    { id: "1", question: "", answer: "", explanation: "", options: ["", "", "", ""] },
  ]);

  const validateSelectedFile = (file: File) => {
    const lower = file.name.toLowerCase();
    const okExt = VALID_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!okExt) {
      toast({
        title: "Unsupported file type",
        description: "Please upload a PDF, DOCX, TXT, or Markdown (.md) file.",
        variant: "destructive",
      });
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Maximum file size is 20 MB.",
        variant: "destructive",
      });
      return;
    }
    setFileName(file.name);
    setSelectedFile(file);
    if (!deckTitle.trim()) {
      setDeckTitle(file.name.replace(/\.[^.]+$/, ""));
    }
    toast({ title: "File ready", description: `"${file.name}" selected.` });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files?.[0]) {
      validateSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      toast({ title: "Sign in required", description: "Please sign in first.", variant: "destructive" });
      return;
    }
    if (!selectedFile || !deckTitle.trim()) {
      toast({ title: "Missing details", description: "Select a file and enter a deck title.", variant: "destructive" });
      return;
    }

    try {
      setLoading(true);
      setProgress(20);
      setProgressMessage("Uploading document to Neon Object Storage...");

      const { deck, upload } = await uploadFile(selectedFile, deckTitle, deckDescription);

      setProgress(55);
      setProgressMessage("Extracting text & generating cards with NVIDIA NIM...");

      const res = await processUploadWithAI(upload.id, {
        preset,
        count: cardCount,
        difficulty,
        cardStyle,
      });

      setProgress(100);
      setProgressMessage("Done!");
      toast({
        title: "Deck created!",
        description: `Generated ${res.cards_created} cards using ${res.model_used}.`,
      });
      navigate(`/study/${deck.id}`);
    } catch (err) {
      toast({
        title: "Generation failed",
        description: err instanceof Error ? err.message : "Could not process file.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setProgress(0);
    }
  };

  const handleNotesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      toast({ title: "Sign in required", description: "Please sign in first.", variant: "destructive" });
      return;
    }
    if (!deckTitle.trim() || pastedNotes.trim().length < 50) {
      toast({
        title: "More content needed",
        description: "Enter a deck title and at least 50 characters of notes.",
        variant: "destructive",
      });
      return;
    }

    try {
      setLoading(true);
      setProgress(45);
      setProgressMessage("Analyzing notes with NVIDIA NIM...");

      const res = await processNotesWithAI(pastedNotes, deckTitle, deckDescription, {
        preset,
        count: cardCount,
        difficulty,
        cardStyle,
      });

      setProgress(100);
      toast({
        title: "Deck created!",
        description: `Generated ${res.cards_created} cards using ${res.model_used}.`,
      });
      navigate(`/study/${res.deck_id}`);
    } catch (err) {
      toast({
        title: "Generation failed",
        description: err instanceof Error ? err.message : "Could not process notes.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setProgress(0);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      toast({ title: "Sign in required", description: "Please sign in first.", variant: "destructive" });
      return;
    }
    const valid = manualCards.filter((c) => c.question.trim() && c.answer.trim());
    if (!deckTitle.trim() || valid.length === 0) {
      toast({
        title: "Missing cards",
        description: "Enter a deck title and at least one complete card.",
        variant: "destructive",
      });
      return;
    }

    try {
      setLoading(true);
      const cards: CardInput[] = valid.map((c) => {
        const nonEmptyOpts = c.options.map((o) => o.trim()).filter(Boolean);
        const isMc = nonEmptyOpts.length >= 2;
        return {
          question: c.question.trim(),
          answer: c.answer.trim(),
          explanation: c.explanation.trim() || undefined,
          card_type: isMc ? "multiple_choice" : "flashcard",
          options: isMc ? [c.answer.trim(), ...nonEmptyOpts.filter((o) => o !== c.answer.trim())].slice(0, 4) : undefined,
          correct_option_index: isMc ? 0 : undefined,
        };
      });

      const res = await createDeckWithCards({
        name: deckTitle.trim(),
        description: deckDescription.trim() || undefined,
        cards,
      });
      toast({ title: "Deck created!", description: `Saved ${res.cardCount} cards.` });
      navigate(`/study/${res.deck.id}`);
    } catch (err) {
      toast({
        title: "Could not save deck",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const AiConfigPanel = () => (
    <div className="p-4 rounded-2xl bg-muted/50 border border-border space-y-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Sparkles className="w-4 h-4 text-primary" />
        NVIDIA NIM Generation Settings
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Model Preset</Label>
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as NimModelPreset)}
            className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
            disabled={loading}
          >
            <option value="balanced">Balanced · GLM-5.3 Flash</option>
            <option value="fast">Fast · Nemotron 3.5 Lightning</option>
            <option value="deep">Deep · Nemotron 3 Ultra</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Card Count</Label>
          <select
            value={cardCount}
            onChange={(e) => setCardCount(Number(e.target.value))}
            className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
            disabled={loading}
          >
            <option value={10}>10 cards</option>
            <option value={20}>20 cards</option>
            <option value={35}>35 cards</option>
            <option value={50}>50 cards</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Difficulty</Label>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
            className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
            disabled={loading}
          >
            <option value="mixed">Mixed (Bloom&apos;s)</option>
            <option value="foundational">Foundational</option>
            <option value="exam">Exam / Challenging</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Card Format</Label>
          <select
            value={cardStyle}
            onChange={(e) => setCardStyle(e.target.value as CardStyle)}
            className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs"
            disabled={loading}
          >
            <option value="multiple_choice">Multiple Choice</option>
            <option value="flashcard">Flip Flashcards</option>
            <option value="mixed">Mixed (65% MCQ / 35% Flip)</option>
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />

      <main className="container mx-auto px-4 md:px-6 py-6 md:py-8 flex-1 max-w-4xl">
        <Button variant="ghost" onClick={() => navigate("/")} className="mb-4 -ml-2">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>

        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold">Create a Study Deck</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Upload a document, paste lecture notes for NVIDIA NIM AI generation, or craft cards manually.
          </p>
        </div>

        <Card className="p-5 sm:p-7 gradient-card shadow-card space-y-6">
          {/* Shared Deck Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="deck-title">Deck Title *</Label>
              <Input
                id="deck-title"
                value={deckTitle}
                onChange={(e) => setDeckTitle(e.target.value)}
                placeholder="e.g., Operating Systems Midterm"
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="deck-desc">Description (Optional)</Label>
              <Input
                id="deck-desc"
                value={deckDescription}
                onChange={(e) => setDeckDescription(e.target.value)}
                placeholder="Chapters 1–4 summary"
                disabled={loading}
              />
            </div>
          </div>

          <Tabs defaultValue="file" className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="file" className="gap-1.5 text-xs sm:text-sm">
                <UploadIcon className="w-4 h-4" /> Document
              </TabsTrigger>
              <TabsTrigger value="notes" className="gap-1.5 text-xs sm:text-sm">
                <ClipboardPaste className="w-4 h-4" /> Paste Notes
              </TabsTrigger>
              <TabsTrigger value="manual" className="gap-1.5 text-xs sm:text-sm">
                <FileText className="w-4 h-4" /> Manual
              </TabsTrigger>
            </TabsList>

            <TabsContent value="file" className="mt-5">
              <form onSubmit={handleFileUploadSubmit} className="space-y-5">
                <div
                  onDragEnter={(e) => { e.preventDefault(); setDragActive(true); }}
                  onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                  onDragLeave={(e) => { e.preventDefault(); setDragActive(false); }}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-2xl p-8 text-center transition-smooth ${
                    dragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
                  }`}
                >
                  <UploadIcon className="w-10 h-10 text-primary mx-auto mb-3" />
                  <p className="font-semibold text-sm sm:text-base">
                    {fileName ? fileName : "Drag & drop your study document here"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 mb-4">
                    Supports PDF, DOCX, TXT, and Markdown (.md) up to 20 MB
                  </p>
                  <label className="inline-flex">
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt,.md"
                      className="sr-only"
                      disabled={loading}
                      onChange={(e) => e.target.files?.[0] && validateSelectedFile(e.target.files[0])}
                    />
                    <span className="px-4 py-2 rounded-xl border border-input bg-background hover:bg-muted text-sm font-medium cursor-pointer">
                      Browse Files
                    </span>
                  </label>
                </div>

                <AiConfigPanel />

                {loading && (
                  <div className="space-y-2">
                    <ProgressBar isProcessing={loading} progress={progress} message={progressMessage} />
                  </div>
                )}

                <Button type="submit" variant="gradient" size="lg" className="w-full rounded-xl" disabled={loading}>
                  {loading ? "Generating Deck..." : "Upload & Generate with NVIDIA NIM"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="notes" className="mt-5">
              <form onSubmit={handleNotesSubmit} className="space-y-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="pasted-notes">Lecture Notes or Study Guide</Label>
                    <span className="text-xs font-mono text-muted-foreground">
                      {pastedNotes.trim().length} / 50+ chars
                    </span>
                  </div>
                  <Textarea
                    id="pasted-notes"
                    rows={10}
                    value={pastedNotes}
                    onChange={(e) => setPastedNotes(e.target.value)}
                    placeholder="Paste your lecture notes, definitions, or textbook excerpts here..."
                    disabled={loading}
                  />
                </div>

                <AiConfigPanel />

                {loading && (
                  <div className="space-y-2">
                    <ProgressBar isProcessing={loading} progress={progress} message={progressMessage} />
                  </div>
                )}

                <Button type="submit" variant="gradient" size="lg" className="w-full rounded-xl" disabled={loading}>
                  {loading ? "Generating Deck..." : "Generate Deck from Notes"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="manual" className="mt-5">
              <form onSubmit={handleManualSubmit} className="space-y-4">
                {manualCards.map((card, idx) => (
                  <div key={card.id} className="p-4 rounded-xl border border-border bg-background/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-semibold text-muted-foreground">
                        CARD {idx + 1}
                      </span>
                      {manualCards.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setManualCards((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        placeholder="Question *"
                        value={card.question}
                        onChange={(e) => {
                          const next = [...manualCards];
                          next[idx] = { ...next[idx], question: e.target.value };
                          setManualCards(next);
                        }}
                      />
                      <Input
                        placeholder="Answer *"
                        value={card.answer}
                        onChange={(e) => {
                          const next = [...manualCards];
                          next[idx] = { ...next[idx], answer: e.target.value };
                          setManualCards(next);
                        }}
                      />
                    </div>
                    <Input
                      placeholder="Explanation (optional)"
                      value={card.explanation}
                      onChange={(e) => {
                        const next = [...manualCards];
                        next[idx] = { ...next[idx], explanation: e.target.value };
                        setManualCards(next);
                      }}
                    />
                  </div>
                ))}

                <div className="flex flex-col sm:flex-row gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl"
                    onClick={() =>
                      setManualCards((prev) => [
                        ...prev,
                        { id: String(Date.now()), question: "", answer: "", explanation: "", options: ["", "", "", ""] },
                      ])
                    }
                  >
                    <Plus className="w-4 h-4 mr-2" /> Add Card
                  </Button>
                  <Button type="submit" variant="gradient" className="flex-1 rounded-xl" disabled={loading}>
                    {loading ? "Saving..." : "Create Deck"}
                  </Button>
                </div>
              </form>
            </TabsContent>
          </Tabs>
        </Card>
      </main>

      <Footer />
      <BottomNavigation />
    </div>
  );
};

export default Upload;
