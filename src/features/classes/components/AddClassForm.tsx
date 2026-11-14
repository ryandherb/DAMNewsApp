import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SUBJECTS, type Subject } from "../classes";

const fieldClass = "h-10 w-full rounded-md border border-input bg-card px-3 text-sm";

interface AddClassFormProps {
  onAdd: (name: string, subject: Subject, term: string) => void;
  onCancel?: () => void;
}

export function AddClassForm({ onAdd, onCancel }: AddClassFormProps) {
  const id = useId();
  const [name, setName] = useState("");
  const [subject, setSubject] = useState<Subject>("other");
  const [term, setTerm] = useState("");

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd(name, subject, term);
        setName("");
        setTerm("");
        setSubject("other");
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">
          Class name
        </label>
        <input
          id={`${id}-name`}
          className={fieldClass}
          required
          maxLength={200}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="flex gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={`${id}-subject`} className="text-sm font-medium">
            Subject
          </label>
          <select
            id={`${id}-subject`}
            className={fieldClass}
            value={subject}
            onChange={(e) => setSubject(e.target.value as Subject)}
          >
            {(Object.keys(SUBJECTS) as Subject[]).map((s) => (
              <option key={s} value={s}>
                {SUBJECTS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={`${id}-term`} className="text-sm font-medium">
            Term <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <input
            id={`${id}-term`}
            className={fieldClass}
            maxLength={50}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit">
          <Plus aria-hidden="true" />
          Add class
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
