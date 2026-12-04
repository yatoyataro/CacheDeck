import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { authService } from "@/services/authService";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";

const AuthCallback = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("Completing sign-in...");

  useEffect(() => {
    let timer: number | undefined;
    async function finish() {
      try {
        const state = await authService.refreshSession();
        if (state.user) {
          setStatus("success");
          setMessage("Signed in! Redirecting to your dashboard...");
          timer = window.setTimeout(() => navigate("/"), 900);
        } else {
          setStatus("error");
          setMessage("Could not verify your session. Please try signing in again.");
        }
      } catch (err) {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Authentication failed.");
      }
    }
    finish();
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="max-w-md w-full p-8 text-center space-y-4 gradient-card shadow-card">
        {status === "loading" && <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto" />}
        {status === "success" && <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />}
        {status === "error" && <XCircle className="w-10 h-10 text-destructive mx-auto" />}
        <h1 className="text-xl font-bold">
          {status === "loading" ? "Signing you in" : status === "success" ? "Welcome to LarahCacheDeck" : "Sign-in issue"}
        </h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        {status === "error" && (
          <Button variant="gradient" onClick={() => navigate("/")}>
            Return Home
          </Button>
        )}
      </Card>
    </div>
  );
};

export default AuthCallback;
