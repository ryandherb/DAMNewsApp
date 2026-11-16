import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, LogOut, Mic, Plus, Star, Trash2 } from "lucide-react";
import { useClasses } from "@/features/classes/useClasses";
import { SUBJECTS, type ClassInfo } from "@/features/classes/classes";
import { AddClassForm } from "@/features/classes/components/AddClassForm";
import { removeClassVisuals } from "@/features/visuals/visualsStorage";
import { useData } from "@/features/saved/dataContext";
import { Button, buttonVariants } from "@/components/ui/button";

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

interface ClassCardProps {
  info: ClassInfo;
  figures: number;
  favorites: number;
  lastOpened: boolean;
  canDelete: boolean;
  onOpen: () => void;
  onDelete: () => void;
}

/** One class, drawn as a small chalkboard over a paper label. The whole card opens the class. */
function ClassCard({ info, figures, favorites, lastOpened, canDelete, onOpen, onDelete }: ClassCardProps) {
  // Deleting takes two presses: the first turns the bin into an explicit confirm.
  const [confirming, setConfirming] = useState(false);
  const meta = [SUBJECTS[info.subject], info.term].filter(Boolean).join(" · ");

  return (
    <li className="group relative flex">
      <Link
        to={`/class/${encodeURIComponent(info.id)}`}
        onClick={onOpen}
        className="flex w-full flex-col overflow-hidden rounded-xl border bg-card shadow-paper transition-transform motion-safe:hover:-translate-y-0.5"
      >
        <div className="chalkboard flex min-h-28 flex-col justify-end rounded-none border-x-0 border-t-0 px-5 pt-4 pb-4">
          <span className="font-chalk text-[1.5rem] leading-tight font-semibold tracking-[-0.01em] text-balance text-chalk">
            {info.name}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-3 px-5 pt-3 pb-4">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-sm text-muted-foreground">{meta}</span>
            {lastOpened && (
              <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap">
                Last opened
              </span>
            )}
          </div>
          <p className="m-0 flex items-center gap-3 text-sm">
            <span>{plural(figures, "figure")}</span>
            <span className="inline-flex items-center gap-1">
              <Star className="size-3.5 fill-current text-muted-foreground" aria-hidden="true" />
              {plural(favorites, "favorite")}
            </span>
          </p>
          <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-bold text-primary">
            Open class
            <ArrowRight className="size-4 transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
      </Link>
      {canDelete && (
        <div className="absolute top-2 right-2">
          {confirming ? (
            <Button variant="destructive" size="sm" onClick={onDelete} onBlur={() => setConfirming(false)} autoFocus>
              Delete class and its figures
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              className="text-chalk-dim hover:bg-white/10 hover:text-chalk"
              aria-label={`Delete ${info.name}`}
              title={`Delete ${info.name}`}
              onClick={() => setConfirming(true)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

type Counts = Record<string, { figures: number; favorites: number }>;

export default function Dashboard() {
  const data = useData();
  const classes = useClasses(data.classes);
  const [adding, setAdding] = useState(false);
  const ids = classes.classes.map((c) => c.id);
  const idsKey = ids.join(",");

  // Counts of each class's saved figures (Visual data only, never transcripts).
  const [counts, setCounts] = useState<Counts>(() => data.visuals.countsNow?.(ids) ?? {});
  useEffect(() => {
    let cancelled = false;
    const list = idsKey ? idsKey.split(",") : [];
    void data.visuals.counts(list).then((result) => {
      if (!cancelled && result.ok) setCounts(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [data.visuals, idsKey]);

  return (
    <div className="modern min-h-svh">
      <header className="flex min-h-16 flex-wrap items-center justify-between gap-2 border-b bg-card/70 px-4 py-2 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm">
            <Mic className="size-4" aria-hidden="true" />
          </span>
          <p className="m-0 text-[1.5625rem] leading-none font-bold tracking-[-0.025em]">Lecture Transcription</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Link to="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <LogOut aria-hidden="true" />
            Sign out
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="m-0 text-[2.5rem] leading-[1.05] font-bold tracking-[-0.03em]">Your classes</h1>
          {!adding && (
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" />
              Add class
            </Button>
          )}
        </div>

        {classes.error && (
          <p role="alert" className="m-0 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
            {classes.error}
          </p>
        )}

        {adding && (
          <section aria-label="Add a class" className="rounded-xl border bg-card p-5 shadow-paper sm:max-w-xl">
            <AddClassForm
              onAdd={async (name, subject, term) => {
                if (await classes.add({ name, subject, term })) setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          </section>
        )}

        {classes.status === "loading" ? (
          <p role="status" className="m-0 text-muted-foreground">
            Loading your classes…
          </p>
        ) : classes.status === "ready" && classes.classes.length === 0 ? (
          <p className="m-0 text-muted-foreground">No classes yet.</p>
        ) : (
          <ul className="m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {classes.classes.map((info) => (
              <ClassCard
                key={info.id}
                info={info}
                figures={counts[info.id]?.figures ?? 0}
                favorites={counts[info.id]?.favorites ?? 0}
                lastOpened={info.id === classes.lastOpenedId && classes.classes.length > 1}
                canDelete={classes.canDelete}
                onOpen={() => classes.markOpened(info.id)}
                onDelete={async () => {
                  if ((await classes.remove(info.id)) && data.classes.kind === "device") {
                    removeClassVisuals(info.id);
                  }
                }}
              />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
