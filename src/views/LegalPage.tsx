import { Link, useNavigate } from "react-router-dom";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Shield, FileText, Cookie, Scale } from "lucide-react";
import { openCookieSettings } from "@/components/CookieConsent";

export type LegalTopic = "privacy" | "terms" | "cookies" | "license";

const LegalPage = ({ topic }: { topic: LegalTopic }) => {
  const navigate = useNavigate();

  const meta: Record<LegalTopic, { title: string; icon: any; updated: string }> = {
    privacy: { title: "Privacy Policy", icon: Shield, updated: "December 2026" },
    terms: { title: "Terms of Use", icon: FileText, updated: "December 2026" },
    cookies: { title: "Cookie & Storage Policy", icon: Cookie, updated: "December 2026" },
    license: { title: "MIT License & Open Source", icon: Scale, updated: "2025–2026" },
  };

  const { title, icon: Icon, updated } = meta[topic];

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="container mx-auto px-4 md:px-6 py-8 flex-1 max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <Button variant="ghost" onClick={() => navigate("/")} className="-ml-2">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Dashboard
          </Button>
          <div className="flex gap-2 text-xs">
            <Link to="/privacy" className={`px-2.5 py-1 rounded-lg border ${topic === "privacy" ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>Privacy</Link>
            <Link to="/terms" className={`px-2.5 py-1 rounded-lg border ${topic === "terms" ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>Terms</Link>
            <Link to="/cookies" className={`px-2.5 py-1 rounded-lg border ${topic === "cookies" ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>Cookies</Link>
            <Link to="/license" className={`px-2.5 py-1 rounded-lg border ${topic === "license" ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>License</Link>
          </div>
        </div>

        <Card className="p-6 sm:p-8 gradient-card shadow-card space-y-6">
          <div className="flex items-center gap-3 border-b border-border pb-4">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{title}</h1>
              <p className="text-xs text-muted-foreground">CacheDeck · Last updated {updated}</p>
            </div>
          </div>

          {topic === "privacy" && (
            <div className="space-y-4 text-sm text-muted-foreground leading-relaxed">
              <p>
                CacheDeck collects only the minimum data needed to run your flashcard studio: your account identifier and email (managed by Neon Auth), your decks, cards, study statistics, and documents you choose to upload.
              </p>
              <h2 className="text-base font-semibold text-foreground">Infrastructure &amp; AI Processing</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong>Neon Postgres &amp; Neon Auth:</strong> Stores your profile, decks, cards, and SM-2 study metrics securely.</li>
                <li><strong>Neon Object Storage:</strong> Temporarily stores uploaded PDF/DOCX/TXT/MD files in a private bucket; cleanup removes uploaded files older than 2 days while keeping your generated cards.</li>
                <li><strong>NVIDIA NIM API:</strong> Extracts study questions from text you submit. Only the document text or pasted notes needed for generation are sent.</li>
              </ul>
              <h2 className="text-base font-semibold text-foreground">Your Controls</h2>
              <p>
                You can export any deck as JSON/CSV or permanently delete all your decks, stats, and uploaded files anytime from <Link to="/profile" className="text-primary underline">Profile &amp; Preferences</Link>.
              </p>
            </div>
          )}

          {topic === "terms" && (
            <div className="space-y-4 text-sm text-muted-foreground leading-relaxed">
              <p>
                By using CacheDeck, you agree to upload only study materials you have the right to use and not to abuse or attempt to bypass authentication, rate limits, or storage quotas.
              </p>
              <h2 className="text-base font-semibold text-foreground">AI-Generated Content</h2>
              <p>
                Flashcards and explanations generated via NVIDIA NIM models are study aids and may contain inaccuracies. Always verify critical exam or medical/legal facts against your primary course materials.
              </p>
              <h2 className="text-base font-semibold text-foreground">Shared Decks</h2>
              <p>
                When you create a share link, anyone with the token can preview the deck metadata and add a read-only study copy to their dashboard until you deactivate the link.
              </p>
            </div>
          )}

          {topic === "cookies" && (
            <div className="space-y-4 text-sm text-muted-foreground leading-relaxed">
              <p>
                CacheDeck does not use third-party advertising cookies or behavioral tracking scripts.
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong>Essential Auth Cookies:</strong> HTTP-only session cookies managed by Neon Auth to keep you signed in securely.</li>
                <li><strong>Client-Side Performance Cache:</strong> Temporary in-memory TanStack Query cache and tab-scoped <code>sessionStorage</code> (<code>cachedeck_query_cache_v1</code>, 5-minute TTL) for deck lists, cards, and study statistics so page navigation and card transitions feel instant. Auth tokens are never written to browser storage, and all caches are cleared on sign-out or tab close.</li>
                <li><strong>Local Storage Preferences:</strong> Optional browser storage for your light/dark theme (<code>darkMode</code>), cookie consent choice (<code>cachedeck_cookie_consent_v1</code>), and temporary shared-link redirects (<code>pending_share_token</code>).</li>
              </ul>
              <Button variant="outline" size="sm" onClick={openCookieSettings}>
                Open Cookie Preferences
              </Button>
            </div>
          )}

          {topic === "license" && (
            <div className="space-y-4 text-sm text-muted-foreground leading-relaxed">
              <p>
                CacheDeck is open-source software licensed under the MIT License (<a href="https://github.com/yatoyataro/CacheDeck" target="_blank" rel="noopener noreferrer" className="text-primary underline">github.com/yatoyataro/CacheDeck</a>).
              </p>
              <pre className="p-4 rounded-xl bg-muted text-xs font-mono overflow-x-auto text-foreground">
{`MIT License

Copyright (c) 2025-2026 YatoYataro / CacheDeck

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.`}
              </pre>
              <p>
                Built with React, Vite, Tailwind CSS, shadcn/ui, Lucide Icons, Phosphor Icons, Hono, Neon Serverless Postgres/Auth/Object Storage, and NVIDIA NIM.
              </p>
            </div>
          )}
        </Card>
      </main>

      <Footer />
    </div>
  );
};

export default LegalPage;
