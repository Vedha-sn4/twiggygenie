"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

const SAMPLE_PROMPTS = [
  "Spicy veg dinner under ₹300, no peanuts",
  "Light Jain lunch, gluten free",
  "Protein-rich eggetarian bowl in Bengaluru",
];

export function HeroPromptPreview({ isAuthenticated }: { isAuthenticated: boolean }) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = prompt.trim();
    const target = isAuthenticated ? "/genie" : "/signup";
    router.push(trimmed ? `${target}?prompt=${encodeURIComponent(trimmed)}` : target);
  }

  return (
    <div className="mt-8 w-full max-w-2xl">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-2 rounded-2xl border border-brand-border bg-brand-surface p-2 shadow-card sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-2.5 px-3 py-1.5">
          <Sparkles className="h-5 w-5 shrink-0 text-brand-accent" />
          <input
            type="text"
            value={prompt}
            maxLength={2000}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask Genie: 'Spicy veg meal under ₹300, no peanuts'"
            className="w-full bg-transparent text-sm text-brand-text placeholder:text-brand-muted/80 focus:outline-none"
            aria-label="Describe what you want to order"
          />
        </div>
        <Button type="submit" size="default" className="shrink-0">
          {isAuthenticated ? "Chat with Genie" : "Start with Genie"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-brand-muted">Try asking:</span>
        {SAMPLE_PROMPTS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setPrompt(item)}
            className="rounded-full border border-brand-border bg-brand-surface px-3 py-1 text-xs font-medium text-brand-text transition-colors hover:border-brand-primary/40 hover:bg-brand-soft"
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}
