import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { queryClient } from "@/lib/queryCache";
import { AmbientBackground } from "@/components/AmbientBackground";
import { CookieConsent } from "@/components/CookieConsent";
import { RouteFallback } from "@/components/ui/skeleton";
import Dashboard from "./views/Dashboard";

const Decks = lazy(() => import("./views/Decks"));
const Upload = lazy(() => import("./views/Upload"));
const Study = lazy(() => import("./views/Study"));
const SharedDeck = lazy(() => import("./views/SharedDeck"));
const UserProfile = lazy(() => import("./views/UserProfile"));
const AuthCallback = lazy(() => import("./views/AuthCallback"));
const LegalPage = lazy(() => import("./views/LegalPage"));
const NotFound = lazy(() => import("./views/NotFound"));

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <BrowserRouter>
        <AmbientBackground />
        <div className="relative z-10 min-h-screen">
          <Suspense fallback={<RouteFallback />}>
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
          </Suspense>
        </div>
        <CookieConsent />
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
