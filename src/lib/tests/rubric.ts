import { htmlToText } from "@/lib/player/highlights";
import type { QuestionGroup } from "./schema";

/**
 * The instructions of a TRUE/FALSE/NOT GIVEN or YES/NO/NOT GIVEN group, set the
 * way the exam sets them: the heading, the question the statements answer, and
 * the three choices each on its own line with what it means.
 *
 * The stored rubrics came from many sources and say this five different ways —
 * the three definitions run together in one sentence, split with line breaks,
 * reduced to "Choose TRUE, FALSE or NOT GIVEN.", or (in some Cambridge books)
 * cut off after "write" with the definitions lost. The definitions are fixed
 * by the question type, so they are written here once rather than trusted to
 * each source. Only the heading and the question line are taken from the test.
 */
export type ChoiceRubric = {
  /** "Questions 27–32". */
  heading: string;
  /** "Do the following statements agree with …?", or null when the source has none. */
  question: string | null;
  rows: Array<{ choice: string; meaning: string }>;
};

export function choiceRubric(group: QuestionGroup): ChoiceRubric | null {
  if (group.type !== "tfng" && group.type !== "ynng") return null;

  const heading = /<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(group.rubricHtml);
  const numbers = (group.questions ?? []).map((question) => question.number);
  const headingText = heading
    ? clean(htmlToText(heading[1]))
    : numbers.length > 0
      ? `Questions ${Math.min(...numbers)}–${Math.max(...numbers)}`
      : "";
  if (!headingText) return null;

  const rest = clean(htmlToText(group.rubricHtml.replace(/<h3[^>]*>[\s\S]*?<\/h3>/i, " ")));
  const asked = /^(.*?\?)/.exec(rest);
  const question = asked && asked[1].length <= 300 ? asked[1] : null;

  if (group.type === "tfng") {
    return {
      heading: headingText,
      question,
      rows: [
        { choice: "TRUE", meaning: "if the statement agrees with the information" },
        { choice: "FALSE", meaning: "if the statement contradicts the information" },
        { choice: "NOT GIVEN", meaning: "if there is no information on this" },
      ],
    };
  }

  // The writer's "views" or "claims", as the source words it.
  const of = /claims/i.test(rest) ? "claims" : "views";
  return {
    heading: headingText,
    question,
    rows: [
      { choice: "YES", meaning: `if the statement agrees with the ${of} of the writer` },
      { choice: "NO", meaning: `if the statement contradicts the ${of} of the writer` },
      { choice: "NOT GIVEN", meaning: "if it is impossible to say what the writer thinks about this" },
    ],
  };
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
