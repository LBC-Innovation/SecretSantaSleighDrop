import { QUESTIONS, formatAnswer } from "@/lib/questions";

export default function AnswerList({ answers }: { answers: Record<string, string> }) {
  return (
    <dl>
      {QUESTIONS.map((q) => (
        <div key={q.id}>
          <dt>{q.label.toUpperCase()}</dt>
          <dd>{formatAnswer(q, answers[q.id])}</dd>
        </div>
      ))}
    </dl>
  );
}
