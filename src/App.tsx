import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Dashboard from "./views/Dashboard";
import Upload from "./views/Upload";
import Study from "./views/Study";
import SharedDeck from "./views/SharedDeck";
import UserProfile from "./views/UserProfile";
import Decks from "./views/Decks";
import NotFound from "./views/NotFound";
import AuthCallback from "./views/AuthCallback";
import LegalPage from "./views/LegalPage";
import { CookieConsent } from "./components/CookieConsent";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/decks" element={<Decks />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="/study/:deckId" element={<Study />} />
          <Route path="/shared/:shareToken" element={<SharedDeck />} />
          <Route path="/profile" element={<UserProfile />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/privacy" element={<LegalPage topic="privacy" />} />
          <Route path="/terms" element={<LegalPage topic="terms" />} />
          <Route path="/cookies" element={<LegalPage topic="cookies" />} />
          <Route path="/license" element={<LegalPage topic="license" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        <CookieConsent />
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
