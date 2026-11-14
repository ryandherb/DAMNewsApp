import { Link } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
    return (
        <main className="modern grid min-h-svh place-items-center p-4">
            <div className="chalkboard relative flex w-full max-w-lg flex-col items-center gap-3 px-8 py-10 text-center">
                <h1 className="m-0 font-hand text-[2.6rem] leading-none font-bold">Page not found</h1>
                <p className="m-0 text-chalk-dim">
                    This address doesn't match any page in Lecture Transcription.
                </p>
                <Link
                    to="/"
                    className={buttonVariants({
                        variant: "outline",
                        className: "mt-2 border-white/25 bg-transparent text-chalk shadow-none hover:bg-white/10 hover:text-chalk",
                    })}
                >
                    Go to sign in
                </Link>
                <span className="chalk-ledge" aria-hidden="true" />
            </div>
        </main>
    );
}
