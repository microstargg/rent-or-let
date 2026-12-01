"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { platformPost, PUBLIC_API } from "@/lib/platform-client";
import { DEFAULT_APPLY_FORM, type ApplyFormSettings, type ApplyQuestion } from "@repo/site-core";

interface TenantApplicationFormProps {
  properties: { id: string; label: string }[];
  initialPropertyId?: string;
  /** Optional parts the agency switched on or off in the platform. */
  sections?: ApplyFormSettings["sections"];
  /** The agency's own questions, asked on the last step. */
  questions?: ApplyQuestion[];
  thankYou?: string;
}

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

function QuestionField({
  question,
  value,
  onChange,
}: {
  question: ApplyQuestion;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = `q_${question.id}`;
  const label = `${question.label}${question.required ? " *" : ""}`;
  if (question.type === "long") {
    return (
      <div>
        <Label htmlFor={id}>{label}</Label>
        <Textarea
          id={id}
          value={value}
          required={question.required}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    );
  }
  if (question.type === "yesno" || question.type === "choice") {
    const options = question.type === "yesno" ? ["Yes", "No"] : (question.options ?? []);
    return (
      <div>
        <Label htmlFor={id}>{label}</Label>
        <select
          id={id}
          value={value}
          required={question.required}
          onChange={(e) => onChange(e.target.value)}
          className={selectClass}
        >
          <option value="">Select…</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        required={question.required}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function TenantApplicationForm({
  properties,
  initialPropertyId,
  sections = DEFAULT_APPLY_FORM.sections,
  questions = [],
  thankYou,
}: TenantApplicationFormProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const questionsComplete = questions.every((q) => !q.required || Boolean(answers[q.id]?.trim()));
  const [step, setStep] = useState(1);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [formData, setFormData] = useState<Record<string, string>>(
    initialPropertyId ? { property_id: initialPropertyId } : {},
  );

  // Mirror the platform's required fields so applicants can't reach submit with a payload it rejects.
  const filled = (name: string) => Boolean(formData[name]?.trim());
  const step1Complete =
    filled("first_name") &&
    filled("last_name") &&
    filled("phone") &&
    EMAIL_PATTERN.test(formData.email?.trim() ?? "");
  const step2Complete = filled("employment_status") && filled("current_address");

  function updateField(name: string, value: string) {
    setFormData((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit() {
    setStatus("loading");
    try {
      const res = await platformPost(PUBLIC_API.applications, {
        property_id: formData.property_id || null,
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        employment_status: formData.employment_status,
        annual_income:
          sections.income && formData.annual_income ? Number(formData.annual_income) : null,
        current_address: formData.current_address,
        move_in_date: sections.moveIn ? formData.move_in_date || null : null,
        occupants: sections.occupants ? Number(formData.occupants) || 1 : 1,
        pets: sections.pets && formData.pets === "yes",
        pets_details: sections.pets ? formData.pets_details || null : null,
        additional_info: sections.additionalInfo ? formData.additional_info || null : null,
        custom_answers: questions
          .map((q) => ({ id: q.id, answer: answers[q.id]?.trim() ?? "" }))
          .filter((a) => a.answer),
      });
      if (!res.ok) throw new Error("Failed");
      setStatus("success");
    } catch {
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <div className="mt-8 rounded-xl border bg-green-50 p-6">
        <h2 className="font-semibold text-green-900">Application submitted</h2>
        <p className="mt-2 text-sm text-green-800">
          {thankYou ||
            "Thank you. We will review your application and contact you within 2 working days."}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-8 space-y-6">
      <div className="flex gap-2">
        {[1, 2, 3].map((s) => (
          <div
            key={s}
            className={`h-2 flex-1 rounded-full ${step >= s ? "bg-primary" : "bg-muted"}`}
          />
        ))}
      </div>

      {step === 1 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Personal details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="first_name">First name *</Label>
              <Input
                id="first_name"
                value={formData.first_name ?? ""}
                onChange={(e) => updateField("first_name", e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="last_name">Last name *</Label>
              <Input
                id="last_name"
                value={formData.last_name ?? ""}
                onChange={(e) => updateField("last_name", e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <Label htmlFor="email">Email *</Label>
            <Input
              id="email"
              type="email"
              value={formData.email ?? ""}
              onChange={(e) => updateField("email", e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="phone">Phone *</Label>
            <Input
              id="phone"
              type="tel"
              value={formData.phone ?? ""}
              onChange={(e) => updateField("phone", e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="property_id">Property applying for</Label>
            <select
              id="property_id"
              value={formData.property_id ?? ""}
              onChange={(e) => updateField("property_id", e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">General application</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <Button onClick={() => setStep(2)} disabled={!step1Complete}>
            Continue
          </Button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Employment &amp; accommodation</h2>
          <div>
            <Label htmlFor="employment_status">Employment status *</Label>
            <select
              id="employment_status"
              value={formData.employment_status ?? ""}
              onChange={(e) => updateField("employment_status", e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              required
            >
              <option value="">Select…</option>
              <option value="employed">Employed</option>
              <option value="self_employed">Self-employed</option>
              <option value="student">Student</option>
              <option value="retired">Retired</option>
              <option value="other">Other</option>
            </select>
          </div>
          {sections.income && (
            <div>
              <Label htmlFor="annual_income">Annual income (£)</Label>
              <Input
                id="annual_income"
                type="number"
                value={formData.annual_income ?? ""}
                onChange={(e) => updateField("annual_income", e.target.value)}
              />
            </div>
          )}
          <div>
            <Label htmlFor="current_address">Current address *</Label>
            <Textarea
              id="current_address"
              value={formData.current_address ?? ""}
              onChange={(e) => updateField("current_address", e.target.value)}
              required
            />
          </div>
          {(sections.moveIn || sections.occupants) && (
            <div className="grid gap-4 sm:grid-cols-2">
              {sections.moveIn && (
                <div>
                  <Label htmlFor="move_in_date">Preferred move-in date</Label>
                  <Input
                    id="move_in_date"
                    type="date"
                    value={formData.move_in_date ?? ""}
                    onChange={(e) => updateField("move_in_date", e.target.value)}
                  />
                </div>
              )}
              {sections.occupants && (
                <div>
                  <Label htmlFor="occupants">Number of occupants</Label>
                  <Input
                    id="occupants"
                    type="number"
                    min={1}
                    value={formData.occupants ?? "1"}
                    onChange={(e) => updateField("occupants", e.target.value)}
                  />
                </div>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button onClick={() => setStep(3)} disabled={!step2Complete}>
              Continue
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Additional information</h2>
          {sections.pets && (
            <div>
              <Label htmlFor="pets">Do you have pets?</Label>
              <select
                id="pets"
                value={formData.pets ?? "no"}
                onChange={(e) => updateField("pets", e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </div>
          )}
          {sections.pets && formData.pets === "yes" && (
            <div>
              <Label htmlFor="pets_details">Pet details</Label>
              <Textarea
                id="pets_details"
                value={formData.pets_details ?? ""}
                onChange={(e) => updateField("pets_details", e.target.value)}
              />
            </div>
          )}
          {questions.map((question) => (
            <QuestionField
              key={question.id}
              question={question}
              value={answers[question.id] ?? ""}
              onChange={(value) => setAnswers((prev) => ({ ...prev, [question.id]: value }))}
            />
          ))}
          {sections.additionalInfo && (
            <div>
              <Label htmlFor="additional_info">Anything else we should know?</Label>
              <Textarea
                id="additional_info"
                value={formData.additional_info ?? ""}
                onChange={(e) => updateField("additional_info", e.target.value)}
              />
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            We use these details to assess your application, carry out referencing and Right to Rent
            checks, and share them with the landlord. See our{" "}
            <Link href="/legal/privacy" className="underline hover:text-primary">
              Privacy Notice
            </Link>
            .
          </p>
          {status === "error" && (
            <p className="text-sm text-red-600">
              Submission failed. Please check your details and try again.
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(2)}>
              Back
            </Button>
            <Button onClick={handleSubmit} disabled={status === "loading" || !questionsComplete}>
              {status === "loading" ? "Submitting…" : "Submit application"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
