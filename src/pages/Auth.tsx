import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";

// TODO: Replace with real auth against the backend. Until then these are the
// only credentials that sign in, and the only email sign-up treats as taken.
const DEMO_EMAIL = "user@example.com";
const DEMO_PASSWORD = "password";
const MIN_PASSWORD_LENGTH = 8;

type Mode = "sign-in" | "sign-up";

const copy = {
    "sign-in": {
        title: "Sign in to your account",
        subtitle: "Welcome back. Enter your details to continue.",
        submit: "Sign in",
        switchPrompt: "Don't have an account?",
        switchAction: "Create one",
    },
    "sign-up": {
        title: "Create your account",
        subtitle: "Get live visuals and notes for every lecture.",
        submit: "Create account",
        switchPrompt: "Already have an account?",
        switchAction: "Sign in",
    },
} as const;

export default function Auth() {
    const [mode, setMode] = useState<Mode>("sign-in");
    const navigate = useNavigate();
    const text = copy[mode];

    return (
        <main className="auth graph-paper">
            <section className="auth-card" aria-labelledby="auth-title">
                <div className="auth-masthead">
                    <p className="auth-brand">Lecture Transcription</p>
                    <p className="auth-tagline">
                        Live captions and the <mark>graphs</mark>, <mark>equations</mark> and
                        timelines from every lecture, at your text size.
                    </p>
                </div>

                <div className="auth-body">
                    <header className="auth-header">
                        <h1 id="auth-title">{text.title}</h1>
                        <p className="auth-subtitle">{text.subtitle}</p>
                    </header>

                    {/* key resets fields and errors when switching modes */}
                    <AuthForm key={mode} mode={mode} onSuccess={() => navigate("/home")} />

                    <p className="auth-switch">
                        {text.switchPrompt}{" "}
                        <button
                            type="button"
                            className="link-button"
                            onClick={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
                        >
                            {text.switchAction}
                        </button>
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
    const [error, setError] = useState<string | null>(null);
    const id = useId();
    const isSignUp = mode === "sign-up";

    const submit = () => {
        const normalizedEmail = email.trim().toLowerCase();

        if (isSignUp) {
            if (normalizedEmail === DEMO_EMAIL) {
                setError("An account with that email already exists. Try signing in instead.");
                return;
            }
            onSuccess();
            return;
        }

        if (normalizedEmail === DEMO_EMAIL && password === DEMO_PASSWORD) {
            onSuccess();
        } else {
            setError("Incorrect email or password. Please try again.");
        }
    };

    return (
        <form
            className="auth-form"
            onSubmit={(e) => {
                e.preventDefault();
                submit();
            }}
        >
            {error && (
                <p role="alert" className="error auth-error">
                    {error}
                </p>
            )}

            <div className="field">
                <label htmlFor={`${id}-email`}>Email</label>
                <input
                    id={`${id}-email`}
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    placeholder="you@school.edu"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                />
            </div>

            <div className="field">
                <label htmlFor={`${id}-password`}>Password</label>
                <div className="password-input">
                    <input
                        id={`${id}-password`}
                        type={showPassword ? "text" : "password"}
                        autoComplete={isSignUp ? "new-password" : "current-password"}
                        required
                        minLength={isSignUp ? MIN_PASSWORD_LENGTH : undefined}
                        aria-describedby={isSignUp ? `${id}-password-hint` : undefined}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                        type="button"
                        className="password-toggle"
                        aria-pressed={showPassword}
                        aria-controls={`${id}-password`}
                        onClick={() => setShowPassword((shown) => !shown)}
                    >
                        {showPassword ? "Hide" : "Show"}
                    </button>
                </div>
                {isSignUp && (
                    <p id={`${id}-password-hint`} className="field-hint">
                        At least {MIN_PASSWORD_LENGTH} characters.
                    </p>
                )}
            </div>

            <button type="submit" className="primary auth-submit">
                {copy[mode].submit}
            </button>

            {!isSignUp && (
                <p className="auth-demo">
                    Demo account: <code>{DEMO_EMAIL}</code> / <code>{DEMO_PASSWORD}</code>
                </p>
            )}
        </form>
    );
}
