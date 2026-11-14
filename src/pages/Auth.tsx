import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Mic, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

// TODO: Replace with real auth against the backend. Until then these are the
// only credentials that sign in, and the only email sign-up treats as taken.
const DEMO_EMAIL = "user@example.com";
const DEMO_PASSWORD = "password";
const MIN_PASSWORD_LENGTH = 8;

type Mode = "sign-in" | "sign-up";

const copy = {
    "sign-in": {
        title: "Back to class",
        subtitle: "Sign in to pick up your lectures, visuals and notes.",
        submit: "Sign in",
        switchPrompt: "New here?",
        switchAction: "Create an account",
    },
    "sign-up": {
        title: "Find your seat",
        subtitle: "Create an account to save the visuals and notes from every lecture.",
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
    const text = copy[mode];

    return (
        <main className="modern grid min-h-svh place-items-center p-4">
            <section
                className="w-full max-w-md overflow-hidden rounded-xl border bg-card shadow-paper"
                aria-labelledby="auth-title"
            >
                {/* A strip of chalkboard: what the app does, in the professor's hand. */}
                <div className="chalkboard rounded-none border-x-0 border-t-0 px-6 pt-5 pb-6">
                    <p className="m-0 flex items-center gap-2.5 font-serif text-xl font-[620] tracking-[-0.02em] text-chalk">
                        <span className="grid size-8 place-items-center rounded-full bg-chalk text-slate">
                            <Mic className="size-4" aria-hidden="true" />
                        </span>
                        Lecture Transcription
                    </p>
                    <p className="mt-3 mb-0 font-hand text-[1.75rem] leading-tight font-bold">
                        Live captions, plus the{" "}
                        <span className="text-chalk-yellow">graphs</span>,{" "}
                        <span className="text-chalk-yellow">equations</span> and timelines from every
                        lecture.
                    </p>
                </div>

                <div className="flex flex-col gap-6 px-6 pt-7 pb-6">
                    <header>
                        <h1 id="auth-title" className="m-0 font-serif text-[2.25rem] leading-[1.05] font-[600] tracking-[-0.025em]">
                            {text.title}
                        </h1>
                        <p className="mt-1.5 mb-0 text-sm text-muted-foreground">{text.subtitle}</p>
                    </header>

                    {/* key resets fields and errors when switching modes */}
                    <AuthForm key={mode} mode={mode} onSuccess={() => navigate("/home")} />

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

interface AuthFormProps {
    mode: Mode;
    onSuccess: () => void;
}

function AuthForm({ mode, onSuccess }: AuthFormProps) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState<{ message: string; field: "email" | "both" } | null>(null);
    const id = useId();
    const isSignUp = mode === "sign-up";
    const errorId = `${id}-error`;

    const submit = () => {
        const normalizedEmail = email.trim().toLowerCase();

        if (isSignUp) {
            if (normalizedEmail === DEMO_EMAIL) {
                setError({
                    message: "An account with that email already exists. Try signing in instead.",
                    field: "email",
                });
                return;
            }
            onSuccess();
            return;
        }

        if (normalizedEmail === DEMO_EMAIL && password === DEMO_PASSWORD) {
            onSuccess();
        } else {
            setError({ message: "Incorrect email or password. Please try again.", field: "both" });
        }
    };

    const emailInvalid = error !== null;
    const passwordInvalid = error?.field === "both";
    const passwordHintId = isSignUp ? `${id}-password-hint` : undefined;

    return (
        <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
                e.preventDefault();
                submit();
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

            <Button type="submit" size="lg" className="mt-1 h-11 text-base">
                {copy[mode].submit}
            </Button>

            {!isSignUp && (
                <p className="m-0 text-center text-sm text-muted-foreground">
                    Demo account: <code className="font-mono text-foreground">{DEMO_EMAIL}</code> /{" "}
                    <code className="font-mono text-foreground">{DEMO_PASSWORD}</code>
                </p>
            )}
        </form>
    );
}
