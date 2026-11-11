import { Link } from "react-router-dom";

export default function NotFound() {
    return (
        <main className="notfound graph-paper">
            <div>
                <h1>Page not found</h1>
                <p>This address doesn't match any page in Lecture Transcription.</p>
                <Link to="/">Go to sign in</Link>
            </div>
        </main>
    );
}
