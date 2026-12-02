"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AdvisorAnswer } from "@/lib/api";
import { askAdvisor } from "@/lib/api";

const EXAMPLES = [
  "Why did cost increase this month?",
  "What caused the cost spike?",
  "Where can I save money?",
  "Which resource should I optimize first?",
];

export function AdvisorContent() {
  const [question, setQuestion] = useState(EXAMPLES[1]);
  const [answer, setAnswer] = useState<AdvisorAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(nextQuestion: string) {
    const trimmed = nextQuestion.trim();
    if (trimmed.length < 5) {
      setError("Ask a question of at least 5 characters.");
      return;
    }
    try {
      setPending(true);
      setError(null);
      setAnswer(await askAdvisor(trimmed));
    } catch {
      setAnswer(null);
      setError("The advisor could not answer. Check that the API is running.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Question</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <label htmlFor="advisor-question" className="text-sm text-muted-foreground">
            Ask about cost, savings, anomalies, or priority
          </label>
          <textarea
            id="advisor-question"
            value={question}
            maxLength={1000}
            rows={3}
            onChange={(event) => setQuestion(event.target.value)}
            className="w-full text-sm border rounded px-3 py-2 bg-background"
          />
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                className="text-xs border rounded px-2 py-1 min-h-11"
                onClick={() => {
                  setQuestion(example);
                  void submit(example);
                }}
              >
                {example}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={() => void submit(question)}
            className="text-sm px-3 py-1.5 border rounded bg-foreground text-background disabled:opacity-50 min-h-11"
          >
            {pending ? "Asking…" : "Ask"}
          </button>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </CardContent>
      </Card>

      {answer ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Answer</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>{answer.summary}</p>
            {answer.evidence ? <p>Evidence: {answer.evidence}</p> : null}
            {answer.likely_cause ? <p>Likely cause: {answer.likely_cause}</p> : null}
            {answer.recommendation ? <p>Recommendation: {answer.recommendation}</p> : null}
            <p>
              Risk: {answer.risk ?? "not stated"}. Confidence: {answer.confidence ?? "not stated"}.
              {answer.potential_savings !== null ? ` Potential savings: $${answer.potential_savings.toFixed(2)}.` : ""}
            </p>
            {answer.safety_note ? <p className="text-muted-foreground">{answer.safety_note}</p> : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
