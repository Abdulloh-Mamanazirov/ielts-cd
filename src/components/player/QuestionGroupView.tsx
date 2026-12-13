"use client";

import { useCallback, useState } from "react";

import { choiceRubric } from "@/lib/tests/rubric";
import type { QuestionGroup } from "@/lib/tests/schema";
import { cn } from "@/lib/utils";
import { AnswerInput } from "./AnswerInput";
import { AnswerOption, type OptionMark } from "./AnswerOption";
import { Explanation } from "./Explanation";
import { MatchingBoard } from "./MatchingBoard";
import { HeadingsList, isMatchingHeadings } from "./MatchingHeadings";
import { RichHtml, SlotHtml } from "./SlotHtml";

export { Explanation };

const FIXED_CHOICES: Record<string, string[]> = {
  tfng: ["TRUE", "FALSE", "NOT GIVEN"],
  ynng: ["YES", "NO", "NOT GIVEN"],
};

export type ReviewInfo = {
  correct: boolean;
  expected: string;
  allAccepted: string[];
  submitted: string;
  explanation?: string;
  evidence?: { anchor?: string; snippet?: string };
  overWordLimit?: boolean;
};

export type GroupViewProps = {
  group: QuestionGroup;
  answers: Record<string, string>;
  flags: number[];
  activeQuestion: number;
  reviewMode: boolean;
  reviewFor: (questionNumber: number) => ReviewInfo | undefined;
  onAnswer: (questionNumber: number, value: string) => void;
  onFocusQuestion: (questionNumber: number) => void;
  onToggleFlag: (questionNumber: number) => void;
  onShowEvidence?: (evidence: { anchor?: string; snippet?: string; qnum?: number }) => void;
};

/**
 * A matching group is a drag-and-drop board — but only in the shape the board
 * knows how to draw: numbered items, one letter each, chosen from a shared box.
 * A matching group written as a summary with slots, or one asking for two
 * letters per item, falls back to the list rendering rather than being forced
 * into a layout that cannot express it.
 */
function isDragBoard(group: QuestionGroup): boolean {
  return (
    group.type === "matching" &&
    group.selectCount === 1 &&
    !group.bodyHtml &&
    (group.wordBank?.length ?? 0) > 0 &&
    (group.questions?.length ?? 0) > 0
  );
}

export function QuestionGroupView(props: GroupViewProps) {
  const { group } = props;
  // A word bank used to be a printed list, so the only way to answer was to
  // type the letter. Arming a chip here and dropping it into the next gap the
  // student touches gives the same result with a tap, which is what the exam's
  // own drag-and-drop feels like and what works on a phone.
  const [armed, setArmed] = useState<string | null>(null);

  return (
    <section className="mb-9 scroll-mt-6" data-group={group.id}>
      {/* The rubric is set as plain exam prose — no rule, no tint, no shrunken
          grey. In the real test the instructions read at the same weight as the
          questions, and students are told to read them that carefully. */}
      <Rubric group={group} />

      {group.type === "map_labeling" ? (
        <MapLabelling {...props} />
      ) : isMatchingHeadings(group) && props.onShowEvidence ? (
        // Reading passage present: the numbered boxes render in the passage, so
        // this side shows only the list of headings to drag from.
        <HeadingsList group={group} />
      ) : isDragBoard(group) ? (
        // The board draws its own answer box, so no separate word bank above it.
        <MatchingBoard {...props} />
      ) : group.bodyHtml && group.wordBank && group.wordBank.length > 0 ? (
        // Gaps answered from a lettered list (a flow-chart, a summary): where
        // there is room — a listening test, which has the full width — the list
        // sits beside the gaps and stays put while they scroll, so a student
        // reads across rather than up and down. Narrower, it goes on top.
        <div className="@container">
          <div className="grid @4xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @4xl:items-start @4xl:gap-8">
            <div className="@4xl:sticky @4xl:top-0 @4xl:order-2">
              <WordBank group={group} armed={armed} onArm={setArmed} disabled={props.reviewMode} />
            </div>
            <div className="@4xl:order-1">
              <CompletionBody {...props} armed={armed} onPlaced={() => setArmed(null)} />
            </div>
          </div>
        </div>
      ) : (
        <>
          {group.wordBank && group.wordBank.length > 0 && (
            <WordBank group={group} armed={armed} onArm={setArmed} disabled={props.reviewMode} />
          )}
          {group.bodyHtml ? (
            <CompletionBody {...props} armed={armed} onPlaced={() => setArmed(null)} />
          ) : (
            <ItemList {...props} />
          )}
        </>
      )}
    </section>
  );
}

const RUBRIC_TEXT = "mb-4 text-[0.95em] leading-relaxed text-ink";

/**
 * The group's instructions. TRUE/FALSE and YES/NO groups are set the way the
 * exam sets them — each choice on its own line with what it means — whatever
 * shape the source stored them in (see lib/tests/rubric). Everything else is
 * the stored HTML as it is.
 */
function Rubric({ group }: { group: QuestionGroup }) {
  const choices = choiceRubric(group);

  if (!choices) {
    return (
      <RichHtml
        html={group.rubricHtml}
        className={cn(
          RUBRIC_TEXT,
          "[&_h3]:mb-1.5 [&_h3]:text-[1.08em] [&_h3]:font-bold [&_h3]:text-ink [&_p]:mt-1.5 [&_strong]:font-bold [&_strong]:text-ink",
        )}
      />
    );
  }

  return (
    <div className={RUBRIC_TEXT}>
      <h3 className="mb-1.5 text-[1.08em] font-bold">{choices.heading}</h3>
      {choices.question && <p className="mt-1.5">{choices.question}</p>}
      <p className="mt-1.5">Choose</p>
      <table className="mt-1">
        <tbody>
          {choices.rows.map((row) => (
            <tr key={row.choice}>
              <th scope="row" className="whitespace-nowrap py-0.5 pr-6 text-left align-top font-bold">
                {row.choice}
              </th>
              <td className="py-0.5">{row.meaning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The bookmark that flags a question to come back to; filled once flagged. */
export function FlagToggle({
  number,
  on,
  onToggle,
  className,
}: {
  number: number;
  on: boolean;
  onToggle: (questionNumber: number) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onToggle(number)}
      aria-pressed={on}
      aria-label={`Flag question ${number} for review`}
      title={on ? "Flagged — click to remove" : "Flag for review"}
      className={cn(
        "flex h-7 w-7 flex-none items-center justify-center rounded transition",
        on ? "bg-brand-red text-white" : "text-ink-faint hover:bg-surface-alt hover:text-ink-muted",
        className,
      )}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
        <path d="M6 3v18l6-4.5 6 4.5V3z" />
      </svg>
    </button>
  );
}

/**
 * The question number, in the exam's own idiom: bold, plain, in the margin.
 * It only becomes a coloured chip in review, where the screen is no longer
 * pretending to be the test and a verdict is the point.
 */
function QuestionNumber({
  label,
  verdict,
}: {
  label: string;
  verdict?: "correct" | "incorrect";
}) {
  return (
    <span
      className={cn(
        "flex-none select-none font-bold tabular-nums",
        !verdict && "min-w-[1.6em] text-ink",
        verdict === "correct" && "rounded bg-ok px-1.5 py-0.5 text-[0.82em] text-white",
        verdict === "incorrect" &&
          "rounded bg-brand-red-cta px-1.5 py-0.5 text-[0.82em] text-white",
      )}
    >
      {label}
    </span>
  );
}

/**
 * Map and diagram labelling. The letters are positions on the image, not
 * choices with text, so they render as a compact row of chips per item — a full
 * option row each would mean fifty-odd rows for a six-label map.
 */
function MapLabelling({
  group,
  answers,
  flags,
  activeQuestion,
  reviewMode,
  reviewFor,
  onAnswer,
  onFocusQuestion,
  onToggleFlag,
}: GroupViewProps) {
  const letters = (group.wordBank ?? []).map((item) => item.letter);

  // On a laptop the map and its questions sit side by side, so a student can
  // look from a place name to the plan without scrolling between them; the
  // map stays put while the list scrolls. Narrower, the map goes on top.
  return (
    <div className="@container">
      <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @4xl:items-start @4xl:gap-8">
        {group.imageUrl && (
          /* eslint-disable-next-line @next/next/no-img-element -- maps and
             diagrams are arbitrary uploaded artwork with no known intrinsic
             size, which next/image requires. */
          <img
            src={group.imageUrl}
            alt="Map to label"
            className="w-full max-w-2xl rounded-[10px] bg-white @4xl:sticky @4xl:top-0 @4xl:max-w-none"
          />
        )}

        {/* Where there is room, one grid for the whole list, so every row's
            letters start at the same place however long the place name is.
            Narrower, each row wraps its letters under the name instead. */}
        <div className="@container/labels">
          <ol className="flex flex-col gap-y-1.5 @lg/labels:grid @lg/labels:grid-cols-[auto_minmax(0,max-content)_1fr_auto]">
            {group.questions?.map((question) => {
              const review = reviewFor(question.number);
              const value = (answers[String(question.number)] ?? "").toUpperCase();

              return (
                <li
                  key={question.number}
                  id={`q${question.number}`}
                  className={cn(
                    "relative flex flex-wrap items-center gap-3 rounded-md py-1.5 transition @lg/labels:col-span-4 @lg/labels:grid @lg/labels:grid-cols-subgrid @lg/labels:gap-y-1",
                    review?.correct && "bg-ok-soft px-2",
                    review && !review.correct && "bg-bad-soft px-2",
                  )}
                >
                  {activeQuestion === question.number && !reviewMode && <ActiveRule />}

                  <QuestionNumber
                    label={String(question.number)}
                    verdict={review ? (review.correct ? "correct" : "incorrect") : undefined}
                  />

                  {/* The label column is as wide as the longest place name and no
                      wider: growing it pushed the letters to the far right, leaving
                      a wide gap between each place name and its options. */}
                  <span className="min-w-0 text-ink">{question.textHtml}</span>

                  <span className="flex flex-wrap gap-1">
                    {letters.map((letter) => {
                      const chosen = value === letter;
                      const isRight =
                        review?.allAccepted.some((a) => a.trim().toUpperCase() === letter) ?? false;

                      return (
                        <button
                          key={letter}
                          type="button"
                          disabled={reviewMode}
                          aria-pressed={chosen}
                          aria-label={`Question ${question.number}, option ${letter}`}
                          onClick={() => {
                            onFocusQuestion(question.number);
                            onAnswer(question.number, chosen ? "" : letter);
                          }}
                          className={cn(
                            "h-8 w-8 rounded text-xs font-bold transition",
                            !review &&
                              (chosen
                                ? "bg-brand-blue text-white"
                                : "bg-white text-ink shadow-[inset_0_0_0_1.5px_rgba(11,17,32,.25)] hover:shadow-[inset_0_0_0_1.5px_rgba(11,17,32,.55)]"),
                            review && chosen && isRight && "bg-ok text-white",
                            review && chosen && !isRight && "bg-brand-red-cta text-white",
                            review && !chosen && isRight && "bg-ok/20 text-ok shadow-[inset_0_0_0_1.5px_#0b7a52]",
                            review && !chosen && !isRight && "bg-white text-ink-subtle",
                          )}
                        >
                          {letter}
                        </button>
                      );
                    })}
                  </span>

                  {!reviewMode && (
                    <FlagToggle
                      number={question.number}
                      on={flags.includes(question.number)}
                      onToggle={onToggleFlag}
                      className="ml-auto"
                    />
                  )}

                  {review && !review.correct && (
                    <span className="w-full text-xs font-bold text-ok @lg/labels:col-span-4">
                      Correct answer: {review.expected}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}

/**
 * Where the student is, marked in the margin rather than by repainting the
 * question. A block of colour behind the current question is a thing the real
 * test never does, and it fights the passage for attention.
 */
function ActiveRule() {
  return (
    <span
      aria-hidden
      className="absolute -left-3 top-0 h-full w-[3px] rounded-full bg-brand-blue"
    />
  );
}

function WordBank({
  group,
  armed,
  onArm,
  disabled,
}: {
  group: QuestionGroup;
  armed: string | null;
  onArm: (letter: string | null) => void;
  disabled: boolean;
}) {
  // Two columns only where the list itself has the room: beside the gaps it is
  // a narrow column, and two there would wrap every option onto two lines.
  return (
    <div className="@container/bank">
    <ul className="mb-5 grid gap-x-6 gap-y-1.5 rounded-md bg-surface-alt px-4 py-3.5 text-[0.95em] @lg/bank:grid-cols-2">
      {group.wordBank?.map((item) => {
        // Same guard as AnswerOption: never print the control letter twice when
        // a source stores it as the entry's whole text.
        const isBareLetter =
          item.textHtml.replace(/<[^>]*>/g, "").trim().toUpperCase() ===
          item.letter.trim().toUpperCase();

        const isArmed = armed === item.letter;

        return (
          <li key={item.letter}>
            <button
              type="button"
              disabled={disabled}
              aria-pressed={isArmed}
              onClick={() => onArm(isArmed ? null : item.letter)}
              className={cn(
                "flex w-full gap-2.5 rounded-md px-2 py-1 text-left transition",
                // The hover for an unpicked option is a white lift. It must not
                // apply to the picked one, or hovering it painted white over
                // white text and the choice vanished under the pointer.
                !disabled && !isArmed && "cursor-pointer hover:bg-white",
                !disabled && isArmed && "cursor-pointer hover:bg-brand-blue-dark",
                isArmed && "bg-brand-blue text-white shadow-[0_0_0_2px_rgba(1,84,248,.35)]",
              )}
            >
              {!isBareLetter && (
                <span
                  className={cn(
                    "w-[0.9em] flex-none font-bold",
                    isArmed ? "text-white" : "text-ink",
                  )}
                >
                  {item.letter}
                </span>
              )}
              <RichHtml html={item.textHtml} className={isArmed ? "text-white" : "text-ink"} />
            </button>
          </li>
        );
      })}
    </ul>
    </div>
  );
}

function CompletionBody({
  group,
  answers,
  activeQuestion,
  reviewMode,
  reviewFor,
  onAnswer,
  onFocusQuestion,
  onShowEvidence,
  armed,
  onPlaced,
}: GroupViewProps & { armed?: string | null; onPlaced?: () => void }) {
  const letterOnly = Boolean(group.wordBank && group.wordBank.length > 0);

  // The completion slots are inline in the body HTML, so there is no per-question
  // panel to hang the evidence off. In a listening test (no passage to jump to,
  // hence no onShowEvidence) we instead list the recording lines for the answers
  // the student missed, below the notes -- the spoken-word proof they would get
  // from a highlighted passage in reading.
  const recordingLines =
    reviewMode && !onShowEvidence
      ? [...new Set([...(group.bodyHtml ?? "").matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])))]
          .map((n) => ({ n, review: reviewFor(n) }))
          .filter((x) => x.review && !x.review.correct && x.review.evidence?.snippet)
      : [];

  const renderSlot = useCallback(
    (questionNumber: number) => {
      const review = reviewFor(questionNumber);
      return (
        <AnswerInput
          questionNumber={questionNumber}
          value={answers[String(questionNumber)] ?? ""}
          onChange={(value) => onAnswer(questionNumber, value)}
          onFocus={() => {
            onFocusQuestion(questionNumber);
            // A chip is waiting: the gap the student touches next is where it goes.
            if (armed) {
              onAnswer(questionNumber, armed);
              onPlaced?.();
            }
          }}
          isActive={activeQuestion === questionNumber}
          verdict={review ? (review.correct ? "correct" : "incorrect") : undefined}
          expected={review && !review.correct ? review.expected : undefined}
          letterOnly={letterOnly}
          disabled={reviewMode}
        />
      );
    },
    [
      answers,
      activeQuestion,
      reviewMode,
      letterOnly,
      onAnswer,
      onFocusQuestion,
      reviewFor,
      armed,
      onPlaced,
    ],
  );

  return (
    <div className="question-body leading-8 text-ink [&_ul]:list-disc [&_ul]:pl-5 [&_li]:py-1 [&_.notes-title]:mb-3 [&_.notes-title]:text-center [&_.notes-title]:text-[1.05em] [&_.notes-title]:font-bold [&_.sub-head]:mb-1 [&_.sub-head]:mt-5 [&_.sub-head]:font-bold [&_.sub-head]:text-ink [&_.flow-arrow]:my-1 [&_.flow-arrow]:text-center [&_.flow-arrow]:text-brand-blue [&_.flow-box]:rounded-md [&_.flow-box]:bg-surface-alt [&_.flow-box]:px-4 [&_.flow-box]:py-3 [&_.form-label]:font-semibold [&_.form-row]:flex [&_.form-row]:flex-wrap [&_.form-row]:gap-x-3 [&_.form-row]:border-b [&_.form-row]:border-rule [&_.form-row]:py-2 [&_.notes-list]:list-disc [&_.notes-list]:pl-5 [&_.q-table]:w-full [&_.q-table_td]:border [&_.q-table_td]:border-rule [&_.q-table_td]:p-2.5 [&_.q-table_th]:border [&_.q-table_th]:border-rule [&_.q-table_th]:bg-surface-alt [&_.q-table_th]:p-2.5 [&_.q-table_th]:text-left [&_.summary-title]:mb-2 [&_.summary-title]:font-bold [&_.word-box]:mb-4 [&_.word-box]:flex [&_.word-box]:flex-wrap [&_.word-box]:gap-2 [&_.word-box]:rounded-lg [&_.word-box]:bg-surface-alt [&_.word-box]:p-3 [&_.word-box>span]:rounded-md [&_.word-box>span]:bg-white [&_.word-box>span]:px-3 [&_.word-box>span]:py-1.5 [&_.word-box>span]:text-[0.95em] [&_.word-box>span]:shadow-[inset_0_0_0_1px_rgba(11,17,32,.12)]">
      <SlotHtml html={group.bodyHtml ?? ""} renderSlot={renderSlot} />

      {recordingLines.length > 0 && (
        <figure className="mt-4 rounded-[10px] border-l-[3px] border-brand-blue/40 bg-surface-alt px-4 py-3 leading-relaxed">
          <figcaption className="text-[10px] font-bold tracking-[0.16em] text-ink-subtle">
            IN THE RECORDING
          </figcaption>
          <ul className="mt-1.5 space-y-1.5">
            {recordingLines.map(({ n, review }) => (
              <li key={n} className="flex gap-2 text-sm text-ink">
                <span className="flex-none font-bold text-brand-blue">{n}</span>
                <span className="italic">“{review!.evidence!.snippet}”</span>
              </li>
            ))}
          </ul>
        </figure>
      )}
    </div>
  );
}

function ItemList(props: GroupViewProps) {
  const { group } = props;
  const fixed = FIXED_CHOICES[group.type];

  return (
    <ol className="space-y-6">
      {group.questions?.map((question) => {
        const options =
          fixed?.map((value) => ({ letter: value, textHtml: value })) ??
          question.options ??
          group.wordBank ??
          [];

        return (
          <li key={question.number} id={`q${question.number}`} className="scroll-mt-6">
            <QuestionItem
              {...props}
              number={question.number}
              textHtml={question.textHtml}
              options={options}
              // TRUE/FALSE/NOT GIVEN and YES/NO/NOT GIVEN are the answer, so
              // printing a letter beside them would be printing it twice.
              useLetterBadge={!fixed}
            />
          </li>
        );
      })}
    </ol>
  );
}

function QuestionItem({
  number,
  textHtml,
  options,
  useLetterBadge,
  group,
  answers,
  flags,
  activeQuestion,
  reviewMode,
  reviewFor,
  onAnswer,
  onFocusQuestion,
  onToggleFlag,
  onShowEvidence,
}: GroupViewProps & {
  number: number;
  textHtml?: string;
  options: Array<{ letter: string; textHtml: string }>;
  useLetterBadge: boolean;
}) {
  const numbers = Array.from({ length: group.selectCount }, (_, offset) => number + offset);
  const selected = numbers.map((value) => answers[String(value)] ?? "").filter(Boolean);
  const isMulti = group.selectCount > 1;
  const review = reviewFor(number);
  const accepted = review?.allAccepted.map((value) => value.trim().toUpperCase()) ?? [];
  const isHere = activeQuestion >= number && activeQuestion <= number + group.selectCount - 1;

  const toggleMulti = (letter: string) => {
    const next = selected.includes(letter)
      ? selected.filter((value) => value !== letter)
      : [...selected, letter].slice(-group.selectCount);
    numbers.forEach((questionNumber, index) => onAnswer(questionNumber, next[index] ?? ""));
  };

  const markFor = (letter: string): OptionMark => {
    if (!review) return null;
    const chosen = isMulti
      ? selected.includes(letter)
      : (answers[String(number)] ?? "").trim().toUpperCase() === letter.toUpperCase();
    const isRight = accepted.includes(letter.trim().toUpperCase());

    if (chosen && isRight) return "correct";
    if (chosen && !isRight) return "chosen-wrong";
    if (!chosen && isRight) return "missed";
    return null;
  };

  return (
    <div className="relative" onFocus={() => onFocusQuestion(number)}>
      {isHere && !reviewMode && <ActiveRule />}

      <div className="mb-2 flex items-start gap-2.5">
        <QuestionNumber
          label={isMulti ? `${number}–${number + group.selectCount - 1}` : String(number)}
          verdict={review ? (review.correct ? "correct" : "incorrect") : undefined}
        />

        {textHtml && <RichHtml html={textHtml} className="flex-1 leading-relaxed text-ink" />}

        {!reviewMode && (
          <FlagToggle number={number} on={flags.includes(number)} onToggle={onToggleFlag} />
        )}
      </div>

      {/* Indented to sit under the question text, not under its number. */}
      <div className="pl-6">
        {options.map((option) => (
          <AnswerOption
            key={option.letter}
            letter={option.letter}
            textHtml={option.textHtml}
            showLetter={useLetterBadge}
            checked={
              isMulti
                ? selected.includes(option.letter)
                : answers[String(number)] === option.letter
            }
            multi={isMulti}
            name={`q${number}`}
            disabled={reviewMode}
            mark={markFor(option.letter)}
            onSelect={() =>
              isMulti ? toggleMulti(option.letter) : onAnswer(number, option.letter)
            }
          />
        ))}
      </div>

      {review && !review.correct && (
        <Explanation review={review} questionNumber={number} onShowEvidence={onShowEvidence} />
      )}
    </div>
  );
}
