import { useId, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Mic, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth, type AuthClient, type AuthFailure } from "@/features/auth";

// Matches the minimum password length set for Supabase Auth (supabase/config.toml).
const MIN_PASSWORD_LENGTH = 8;

type Mode = "sign-in" | "sign-up";

/** Which inputs an error is about, so only those are marked invalid. */
type ErrorField = "email" | "both" | "none";

function errorField(kind: AuthFailure["kind"]): ErrorField {
    switch (kind) {
        case "invalid-credentials":
            return "both";
        case "email-taken":
        case "email-not-confirmed":
            return "email";
        default:
            return "none";
    }
}

const copy = {
    "sign-in": {
        title: "Back to class",
        submit: "Sign in",
        switchPrompt: "New here?",
        switchAction: "Create an account",
    },
    "sign-up": {
        title: "Find your seat",
        submit: "Create account",
        switchPrompt: "Already have an account?",
        switchAction: "Sign in",
    },
} as const;

const inputClass =
    "h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground shadow-xs transition-colors aria-invalid:border-destructive";

export default function Auth() {
    const [mode, setMode] = useState<Mode>("sign-in");
    const navigate = useNavigate();
    const { state, client } = useAuth();
    const text = copy[mode];

    if (state.status === "signed-in") return <Navigate to="/dashboard" replace />;

    return (
        <main className="modern grid min-h-svh place-items-center p-4">
            <section
                className="w-full max-w-md overflow-hidden rounded-xl border bg-card shadow-paper"
                aria-labelledby="auth-title"
            >
                {/* A strip of chalkboard carrying the app's name. */}
                <div className="chalkboard rounded-none border-x-0 border-t-0 px-6 py-5">
                    <p className="m-0 flex items-center gap-2.5 text-xl font-bold tracking-[-0.02em] text-chalk">
                        <span className="grid size-8 place-items-center rounded-full bg-chalk text-slate">
                            <Mic className="size-4" aria-hidden="true" />
                        </span>
                        Lecture Transcription
                    </p>
                </div>

                <div className="flex flex-col gap-6 px-6 pt-7 pb-6">
                    <h1 id="auth-title" className="m-0 text-[2.25rem] leading-[1.05] font-bold tracking-[-0.025em]">
                        {text.title}
                    </h1>

                    {client ? (
                        // key resets fields and errors when switching modes
                        <AuthForm key={mode} mode={mode} client={client} onSuccess={() => navigate("/dashboard")} />
                    ) : (
                        <AuthUnavailable />
                    )}

                    <p className="m-0 border-t pt-4 text-sm text-muted-foreground">
                        {text.switchPrompt}{" "}
                        <Button
                            variant="link"
                            className="h-auto p-0 align-baseline font-semibold"
                            onClick={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
                        >
                            {text.switchAction}
                        </Button>
                    </p>
                </div>
            </section>
        </main>
    );
}

/** Shown when Supabase isn't configured (no VITE_SUPABASE_* values). */
function AuthUnavailable() {
    return (
        <div className="flex flex-col gap-3">
            <p
                role="alert"
                className="m-0 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm"
            >
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                Sign-in isn't set up on this copy of the app.
            </p>
            {import.meta.env.DEV && (
                <p className="m-0 text-sm text-muted-foreground">
                    Set <code className="font-mono text-foreground">VITE_SUPABASE_URL</code> and{" "}
                    <code className="font-mono text-foreground">VITE_SUPABASE_ANON_KEY</code> in .env, or{" "}
                    <Link to="/dashboard" className="font-semibold text-primary underline underline-offset-4">
                        continue without signing in
                    </Link>{" "}
                    (development only).
                </p>
            )}
        </div>
    );
}

interface AuthFormProps {
    mode: Mode;
    client: AuthClient;
    onSuccess: () => void;
}

function AuthForm({ mode, client, onSuccess }: AuthFormProps) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState<{ message: string; field: ErrorField } | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const id = useId();
    const isSignUp = mode === "sign-up";
    const errorId = `${id}-error`;

    const submit = async () => {
        const normalizedEmail = email.trim().toLowerCase();
        setError(null);
        setNotice(null);
        setSubmitting(true);

        if (isSignUp) {
            const result = await client.signUp(normalizedEmail, password);
            setSubmitting(false);
            if (!result.ok) {
                setError({ message: result.error.message, field: errorField(result.error.kind) });
            } else if (result.value.kind === "confirm-email") {
                setNotice("Check your email for a confirmation link, then sign in.");
            } else {
                onSuccess();
            }
            return;
        }

        const result = await client.signIn(normalizedEmail, password);
        setSubmitting(false);
        if (result.ok) onSuccess();
        else setError({ message: result.error.message, field: errorField(result.error.kind) });
    };

    const emailInvalid = error?.field === "email" || error?.field === "both";
    const passwordInvalid = error?.field === "both";
    const passwordHintId = isSignUp ? `${id}-password-hint` : undefined;

    return (
        <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
                e.preventDefault();
                void submit();
            }}
        >
            {error && (
                <p
                    id={errorId}
                    role="alert"
                    className="m-0 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm"
                >
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                    {error.message}
                </p>
            )}
            {notice && (
                <p role="status" className="m-0 rounded-lg border bg-secondary px-3.5 py-2.5 text-sm">
                    {notice}
                </p>
            )}

            <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-email`} className="text-sm font-medium">
                    Email
                </label>
                <input
                    id={`${id}-email`}
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    required
                    aria-invalid={emailInvalid || undefined}
                    aria-describedby={emailInvalid ? errorId : undefined}
                    className={inputClass}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                />
            </div>

            <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-password`} className="text-sm font-medium">
                    Password
                </label>
                <div className="relative">
                    <input
                        id={`${id}-password`}
                        type={showPassword ? "text" : "password"}
                        autoComplete={isSignUp ? "new-password" : "current-password"}
                        required
                        minLength={isSignUp ? MIN_PASSWORD_LENGTH : undefined}
                        aria-invalid={passwordInvalid || undefined}
                        aria-describedby={
                            [passwordInvalid ? errorId : undefined, passwordHintId].filter(Boolean).join(" ") ||
                            undefined
                        }
                        className={`${inputClass} pr-20`}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    <Button
                        variant="ghost"
                        size="sm"
                        className="absolute top-1.5 right-1.5"
                        aria-pressed={showPassword}
                        aria-controls={`${id}-password`}
                        onClick={() => setShowPassword((shown) => !shown)}
                    >
                        {showPassword ? "Hide" : "Show"}
                    </Button>
                </div>
                {isSignUp && (
                    <p id={passwordHintId} className="m-0 text-sm text-muted-foreground">
                        At least {MIN_PASSWORD_LENGTH} characters.
                    </p>
                )}
            </div>

            <Button type="submit" size="lg" className="mt-1 h-11 text-base" disabled={submitting}>
                {submitting ? (isSignUp ? "Creating account…" : "Signing in…") : copy[mode].submit}
            </Button>
        </form>
    );
}
