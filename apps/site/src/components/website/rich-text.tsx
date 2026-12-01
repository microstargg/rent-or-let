import Link from "next/link";
import { parseRichText, type RichInline } from "@repo/site-core";
import { cn } from "@/lib/utils";

function Inline({ parts }: { parts: RichInline[] }) {
  return (
    <>
      {parts.map((part, i) => {
        if (part.kind === "bold") return <strong key={i}>{part.text}</strong>;
        if (part.kind === "link") {
          const cls = "font-medium underline underline-offset-2";
          return part.href.startsWith("/") ? (
            <Link key={i} href={part.href} className={cls}>
              {part.text}
            </Link>
          ) : (
            <a key={i} href={part.href} className={cls} rel={part.href.startsWith("http") ? "noopener" : undefined}>
              {part.text}
            </a>
          );
        }
        return <span key={i}>{part.text}</span>;
      })}
    </>
  );
}

/** Body text from the Website editor: paragraphs, bullet lists, bold and links only. */
export function RichText({ body, className }: { body: string; className?: string }) {
  const blocks = parseRichText(body);
  return (
    <div className={cn("space-y-4 leading-relaxed", className)}>
      {blocks.map((block, i) =>
        block.kind === "list" ? (
          <ul key={i} className="list-disc space-y-1.5 pl-5">
            {block.items.map((item, j) => (
              <li key={j}>
                <Inline parts={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            <Inline parts={block.inline} />
          </p>
        )
      )}
    </div>
  );
}
