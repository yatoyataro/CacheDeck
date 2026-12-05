import { Target, Github, ExternalLink, Cookie } from "lucide-react";
import { Link } from "react-router-dom";
import { BrandLogo } from "./BrandLogo";
import { openCookieSettings } from "./CookieConsent";

export const Footer = () => {
  return (
    <footer className="border-t border-border bg-card/40 backdrop-blur-sm mt-auto pb-20 md:pb-0">
      <div className="container mx-auto px-4 md:px-6 py-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
          {/* Creator Info */}
          <div>
            <h3 className="text-base font-semibold mb-3">Created By</h3>
            <div className="space-y-2">
              <p className="text-sm font-medium">YatoYataro</p>
              <a
                href="https://github.com/yatoyataro/CacheDeck"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-smooth w-fit"
              >
                <Github className="h-4 w-4" />
                <span>github.com/yatoyataro/CacheDeck</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <p className="text-xs text-muted-foreground pt-1">
                Full-stack developer building fast, thoughtful tools for focused learning.
              </p>
            </div>
          </div>

          {/* About CacheDeck */}
          <div>
            <h3 className="text-base font-semibold mb-3 flex items-center gap-2">
              <BrandLogo className="w-5 h-5 shrink-0" />
              About CacheDeck
            </h3>
            <div className="space-y-2 text-xs sm:text-sm text-muted-foreground">
              <p>
                A modern flashcard and quiz studio designed to turn dense notes and documents into effortless recall.
              </p>
              <p>
                Powered by React, Vite, Neon (Postgres, Auth &amp; Object Storage), and NVIDIA NIM AI.
              </p>
            </div>
          </div>

          {/* Our Mission */}
          <div>
            <h3 className="text-base font-semibold mb-3 flex items-center gap-2">
              <Target className="h-4 w-4 text-primary" />
              Our Mission
            </h3>
            <div className="space-y-2">
              <p className="text-sm font-medium">Faster, Smarter Active Recall</p>
              <p className="text-xs sm:text-sm text-muted-foreground">
                To improve how students and lifelong learners retain knowledge through instant active recall, SM-2 spaced repetition, and distraction-free AI study tools.
              </p>
            </div>
          </div>
        </div>

        {/* Legal & Copyright Bar */}
        <div className="border-t border-border pt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-muted-foreground text-center sm:text-left">
            © {new Date().getFullYear()} CacheDeck · MIT Licensed · v2.0.0
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-muted-foreground">
            <Link to="/privacy" className="hover:text-primary transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-primary transition-colors">
              Terms of Use
            </Link>
            <Link to="/cookies" className="hover:text-primary transition-colors">
              Cookie Policy
            </Link>
            <Link to="/license" className="hover:text-primary transition-colors">
              MIT License
            </Link>
            <button
              type="button"
              onClick={openCookieSettings}
              className="hover:text-primary transition-colors inline-flex items-center gap-1"
            >
              <Cookie className="h-3.5 w-3.5" />
              Cookie Settings
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
