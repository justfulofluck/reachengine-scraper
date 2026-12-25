import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import logoMark from "@/assets/reachengine_mark.png";
import GradientASCII from "@/components/GradientASCII";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/wails";

interface LoginViewProps {
  defaultServerUrl?: string;
  onSuccess: (auth: { serverUrl: string; email: string }) => void;
}

export function LoginView({ defaultServerUrl = "https://mailer.blueglobaltechnology.com", onSuccess }: LoginViewProps) {
  const [serverUrl] = useState(defaultServerUrl);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.connectReachEngine({
        serverUrl,
        email,
        password,
      });
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex h-full w-full items-center justify-end overflow-hidden bg-[var(--color-paper)] px-6 md:px-14 lg:px-20">
      <div className="pointer-events-none absolute inset-0">
        <GradientASCII
          colors={["#1e3fd8", "#f6f8ff", "#a5d8ff", "#38bdf8"]}
          shape="horizon"
          characters=" .:-=+*#%@"
          cellSize={13}
          density={0.7}
          glow={0}
          flicker={0.07}
          gradientOpacity={0.79}
          variation={3}
        />
      </div>
      <div className="relative z-10 w-full max-w-sm rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-paper-3)]/90 p-7 shadow-[var(--shadow-card)] backdrop-blur-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src={logoMark}
            alt="ReachEngine"
            className="mb-3 h-11 w-11 select-none object-contain"
          />
          <h1 className="text-xl font-bold tracking-tight text-white">
            Reach<span className="font-semibold text-[#CBD5E1]">Engine</span>
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Sign in with your ReachEngine account to continue
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-email" className="text-xs">
              Email
            </Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="login-email"
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="login-password" className="text-xs">
              Password
            </Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="pl-9 pr-9"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-2.5 cursor-pointer text-muted-foreground hover:text-foreground"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-[var(--radius-control)] border border-[var(--color-error)]/40 bg-[var(--tint-error)] px-3 py-2 text-xs text-[var(--text-error)]">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={loading || !email || !password}>
            {loading ? (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" />
            ) : (
              <>
                Sign In
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
