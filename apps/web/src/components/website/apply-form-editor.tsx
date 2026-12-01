"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { MAX_APPLY_QUESTIONS, type ApplyFormSettings, type ApplyQuestion, type ApplyQuestionType } from "@repo/site-core";
import { Button } from "@/components/ui/button";
import { EditorCard, newId, StringListField, TextField, Toggle } from "./fields";

const TYPES: Array<{ value: ApplyQuestionType; label: string }> = [
  { value: "short", label: "Short answer" },
  { value: "long", label: "Long answer" },
  { value: "yesno", label: "Yes or no" },
  { value: "choice", label: "Pick one" },
];

const OPTIONAL_SECTIONS: Array<{ key: keyof ApplyFormSettings["sections"]; label: string }> = [
  { key: "income", label: "Annual income" },
  { key: "moveIn", label: "Preferred move-in date" },
  { key: "occupants", label: "Number of people moving in" },
  { key: "pets", label: "Pets" },
  { key: "additionalInfo", label: "“Anything else we should know?”" },
];

/** Website editor › Application form. Answers land in Applications as now. */
export function ApplyFormEditor({ form, onChange }: { form: ApplyFormSettings; onChange: (form: ApplyFormSettings) => void }) {
  const questions = form.questions;
  const setQuestions = (next: ApplyQuestion[]) => onChange({ ...form, questions: next });
  const setQuestion = (id: string, patch: Partial<ApplyQuestion>) =>
    setQuestions(questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= questions.length) return;
    const next = [...questions];
    const [q] = next.splice(from, 1);
    next.splice(to, 0, q as ApplyQuestion);
    setQuestions(next);
  };

  return (
    <div className="space-y-4">
      <EditorCard title="Wording" description="Leave blank to keep the standard wording.">
        <TextField label="Page title" placeholder="Tenant application" value={form.heading} onChange={(heading) => onChange({ ...form, heading: heading || undefined })} />
        <TextField
          label="Intro"
          multiline
          rows={3}
          placeholder="Complete this form to apply for a property. Reference checking normally takes five to ten working days."
          value={form.intro}
          onChange={(intro) => onChange({ ...form, intro: intro || undefined })}
        />
        <StringListField
          label="What applicants will need"
          hint="e.g. Photo ID, proof of address, a holding deposit of one week's rent."
          items={form.requirements}
          onChange={(requirements) => onChange({ ...form, requirements: requirements.length ? requirements : undefined })}
          addLabel="Add item"
          maxItems={10}
        />
        <TextField
          label="Thank-you message"
          multiline
          rows={2}
          placeholder="Thank you. We will review your application and contact you within 2 working days."
          value={form.thankYou}
          onChange={(thankYou) => onChange({ ...form, thankYou: thankYou || undefined })}
        />
      </EditorCard>

      <EditorCard
        title="Parts of the form"
        description="Name, email, phone, the property, employment status and current address are always asked, so every application can be referenced."
      >
        {OPTIONAL_SECTIONS.map((s) => (
          <Toggle
            key={s.key}
            label={s.label}
            checked={form.sections[s.key]}
            onChange={(on) => onChange({ ...form, sections: { ...form.sections, [s.key]: on } })}
          />
        ))}
      </EditorCard>

      <EditorCard
        title="Your own questions"
        description={`Up to ${MAX_APPLY_QUESTIONS}. Answers show on the application under “Extra questions”. Don't ask about things you can't lawfully take into account, such as race, religion or benefits status.`}
      >
        {questions.map((q, i) => (
          <div key={q.id} className="space-y-3 rounded-lg border bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Question {i + 1}</span>
              <div className="flex items-center gap-0.5">
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowUp className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Move down" disabled={i === questions.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowDown className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 text-red-700 hover:text-red-800"
                  aria-label={`Remove question ${i + 1}`}
                  onClick={() => setQuestions(questions.filter((x) => x.id !== q.id))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
            <TextField label="Question" value={q.label} onChange={(label) => setQuestion(q.id, { label })} />
            <div className="flex flex-wrap items-end gap-4">
              <label className="space-y-1.5 text-sm">
                <span className="block font-medium">Answer type</span>
                <select
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                  value={q.type}
                  onChange={(e) => {
                    const type = e.target.value as ApplyQuestionType;
                    setQuestion(q.id, { type, options: type === "choice" ? (q.options?.length ? q.options : ["", ""]) : undefined });
                  }}
                >
                  {TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <Toggle label="Must be answered" checked={q.required} onChange={(required) => setQuestion(q.id, { required })} />
            </div>
            {q.type === "choice" && (
              <StringListField label="Choices" items={q.options} onChange={(options) => setQuestion(q.id, { options })} addLabel="Add choice" minItems={2} maxItems={12} />
            )}
          </div>
        ))}
        {questions.length < MAX_APPLY_QUESTIONS && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setQuestions([...questions, { id: newId(), label: "", type: "short", required: false }])}
          >
            <Plus className="size-4" /> Add question
          </Button>
        )}
      </EditorCard>
    </div>
  );
}
