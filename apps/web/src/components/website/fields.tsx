"use client";

import { useId } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Plain text box (or multi-line) with a label and optional hint. */
export function TextField({
  label,
  value,
  onChange,
  multiline,
  rows,
  hint,
  maxLength,
  placeholder,
  type,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  multiline?: boolean;
  rows?: number;
  hint?: string;
  maxLength?: number;
  placeholder?: string;
  type?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {multiline ? (
        <Textarea
          id={id}
          value={value ?? ""}
          rows={rows ?? 4}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          type={type}
          value={value ?? ""}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export const FORMAT_HINT = "Leave a blank line between paragraphs. Start lines with - for bullets. **bold** and [link text](https://…) work.";

function move<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

function RowTools({
  index,
  count,
  onMove,
  onRemove,
  removeLabel,
  canRemove = true,
}: {
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
  removeLabel: string;
  canRemove?: boolean;
}) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Move up" disabled={index === 0} onClick={() => onMove(index - 1)}>
        <ArrowUp className="size-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(index + 1)}>
        <ArrowDown className="size-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-8 text-red-700 hover:text-red-800" aria-label={removeLabel} disabled={!canRemove} onClick={onRemove}>
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

/** A list of short lines (services, bullet points, memberships…). */
export function StringListField({
  label,
  items,
  onChange,
  multiline,
  addLabel = "Add line",
  hint,
  minItems = 0,
  maxItems = 30,
}: {
  label: string;
  items: string[] | undefined;
  onChange: (items: string[]) => void;
  multiline?: boolean;
  addLabel?: string;
  hint?: string;
  minItems?: number;
  maxItems?: number;
}) {
  const list = items ?? [];
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {list.map((item, i) => (
        <div key={i} className="flex items-start gap-2">
          {multiline ? (
            <Textarea aria-label={`${label} ${i + 1}`} value={item} rows={3} onChange={(e) => onChange(list.map((v, j) => (j === i ? e.target.value : v)))} />
          ) : (
            <Input aria-label={`${label} ${i + 1}`} value={item} onChange={(e) => onChange(list.map((v, j) => (j === i ? e.target.value : v)))} />
          )}
          <RowTools
            index={i}
            count={list.length}
            onMove={(to) => onChange(move(list, i, to))}
            onRemove={() => onChange(list.filter((_, j) => j !== i))}
            removeLabel={`Remove ${label.toLowerCase()} ${i + 1}`}
            canRemove={list.length > minItems}
          />
        </div>
      ))}
      {list.length < maxItems && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...list, ""])}>
          <Plus className="size-4" /> {addLabel}
        </Button>
      )}
    </fieldset>
  );
}

export interface ItemFieldDef<T> {
  key: keyof T & string;
  label: string;
  multiline?: boolean;
  placeholder?: string;
}

/** A list of small cards, each with a few text fields (trust points, steps, FAQs…). */
export function ItemListField<T extends Record<string, unknown>>({
  label,
  items,
  onChange,
  fields,
  newItem,
  addLabel = "Add",
  hint,
  minItems = 0,
  maxItems = 12,
  itemName = "item",
}: {
  label: string;
  items: T[] | undefined;
  onChange: (items: T[]) => void;
  fields: ItemFieldDef<T>[];
  newItem: () => T;
  addLabel?: string;
  hint?: string;
  minItems?: number;
  maxItems?: number;
  itemName?: string;
}) {
  const list = items ?? [];
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">{label}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {list.map((item, i) => (
        <div key={i} className="rounded-lg border bg-muted/20 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {itemName} {i + 1}
            </span>
            <RowTools
              index={i}
              count={list.length}
              onMove={(to) => onChange(move(list, i, to))}
              onRemove={() => onChange(list.filter((_, j) => j !== i))}
              removeLabel={`Remove ${itemName} ${i + 1}`}
              canRemove={list.length > minItems}
            />
          </div>
          <div className="grid gap-3">
            {fields.map((field) => (
              <TextField
                key={field.key}
                label={field.label}
                multiline={field.multiline}
                rows={field.multiline ? 3 : undefined}
                placeholder={field.placeholder}
                value={(item[field.key] as string | undefined) ?? ""}
                onChange={(value) =>
                  onChange(list.map((v, j) => (j === i ? { ...v, [field.key]: value } : v)))
                }
              />
            ))}
          </div>
        </div>
      ))}
      {list.length < maxItems && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...list, newItem()])}>
          <Plus className="size-4" /> {addLabel}
        </Button>
      )}
    </fieldset>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-start gap-2 text-sm", disabled && "opacity-60")}>
      <input type="checkbox" className="mt-1" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

export function EditorCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border p-4 md:p-5">
      <h3 className="font-semibold">{title}</h3>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}
