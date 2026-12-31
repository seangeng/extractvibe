import { useState } from "react";
import { Link, useLoaderData, useNavigate, useSearchParams } from "react-router";
import { Loader2, Github } from "lucide-react";
import { signIn } from "~/lib/auth-client";
import { getSafeNextPath } from "~/lib/billing";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { ErrorAlert } from "~/components/error-alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { signUp } from "~/lib/auth-client";
import type { Env } from "../../server/env";
import type { Route } from "./+types/sign-up";

export function loader({ context }: Route.LoaderArgs) {
  const { env } = context.cloudflare as { env: Env };
  return { checksDevice: Boolean(env.FINGERPRINTIQ_SECRET_KEY) };
}

export function meta() {
  return [
    { title: "Sign Up — ExtractVibe" },
    {
      name: "description",
      content: "Create your ExtractVibe account and start extracting brand kits.",
    },
  ];
}

export default function SignUpPage() {
  const { checksDevice } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get("next"), "/dashboard");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);

    try {
      const result = await signUp.email({
        name,
        email,
        password,
      });

      if (result.error) {
        setError(result.error.message || "Could not create account. Please try again.");
        setLoading(false);
        return;
      }

      navigate(nextPath);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong. Please try again."
      );
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[hsl(var(--background))] px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <img src="/extract-vibe-logo.svg" className="h-8 w-8" alt="ExtractVibe logo" />
            <span className="text-xl font-bold tracking-tight">ExtractVibe</span>
          </Link>
        </div>

        <Card className="rounded-2xl">
          <CardHeader className="text-center">
            <CardTitle className="text-xl">Create your account</CardTitle>
            <CardDescription>
              Start extracting brand kits in seconds
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3">
              <Button
                variant="outline"
                className="w-full"
                type="button"
                onClick={() =>
                  signIn.social({ provider: "github", callbackURL: nextPath })
                }
              >
                <Github className="h-4 w-4" />
                GitHub
              </Button>
              <Button
                variant="outline"
                className="w-full"
                type="button"
                onClick={() =>
                  signIn.social({ provider: "google", callbackURL: nextPath })
                }
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24">
                  <path
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    fill="#EA4335"
                  />
                </svg>
                Google
              </Button>
            </div>

            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-[hsl(var(--card))] px-2 text-[hsl(var(--muted-foreground))]">
                  or continue with email
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <ErrorAlert message={error} id="sign-up-error" role="alert" />
              )}
              <div className="space-y-2">
                <label
                  htmlFor="name"
                  className="text-sm font-medium leading-none"
                >
                  Name
                </label>
                <Input
                  id="name"
                  type="text"
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoComplete="name"
                  aria-invalid={!!error}
                  aria-describedby={error ? "sign-up-error" : undefined}
                />
              </div>
              <div className="space-y-2">
                <label
                  htmlFor="email"
                  className="text-sm font-medium leading-none"
                >
                  Email
                </label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  aria-invalid={!!error}
                  aria-describedby={error ? "sign-up-error" : undefined}
                />
              </div>
              <div className="space-y-2">
                <label
                  htmlFor="password"
                  className="text-sm font-medium leading-none"
                >
                  Password
                </label>
                <Input
                  id="password"
                  type="password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  aria-invalid={!!error}
                  aria-describedby={error ? "sign-up-error" : undefined}
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating account...
                  </>
                ) : (
                  "Create account"
                )}
              </Button>
            </form>
            {checksDevice && (
              <p className="mt-4 text-center text-xs leading-relaxed text-[hsl(var(--muted-foreground))]">
                The 500 free credits a month go to each device once. We check this with{" "}
                <a
                  href="https://fingerprintiq.com"
                  className="underline underline-offset-2 hover:text-[hsl(var(--foreground))]"
                >
                  FingerprintIQ
                </a>{" "}
                and keep an ID of your device with your account.
              </p>
            )}
          </CardContent>
          <CardFooter className="justify-center">
            <p className="text-sm text-[hsl(var(--muted-foreground))]">
              Already have an account?{" "}
              <Link
                to={
                  nextPath !== "/dashboard"
                    ? `/sign-in?next=${encodeURIComponent(nextPath)}`
                    : "/sign-in"
                }
                className="nav-link font-medium text-[hsl(var(--foreground))]"
              >
                Sign in
              </Link>
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
