import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { choiceRubric } from "./rubric";
import type { QuestionGroup } from "./schema";

function group(type: QuestionGroup["type"], rubricHtml: string): QuestionGroup {
  return {
    id: "g",
    type,
    rubricHtml,
    selectCount: 1,
    questions: [
      { number: 27, textHtml: "a" },
      { number: 32, textHtml: "b" },
    ],
  };
}

describe("TRUE/FALSE and YES/NO instructions", () => {
  it("puts definitions that ran together in one sentence on their own lines", () => {
    const rubric = choiceRubric(
      group(
        "ynng",
        "<h3>Questions 27–32</h3><p>Do the following statements agree with the views of the writer in Reading Passage 3?</p><p>Write <strong>YES</strong> if the statement agrees with the views of the writer, <strong>NO</strong> if the statement contradicts the views of the writer, or <strong>NOT GIVEN</strong> if it is impossible to say what the writer thinks about this.</p>",
      ),
    );
    assert.deepEqual(rubric, {
      heading: "Questions 27–32",
      question:
        "Do the following statements agree with the views of the writer in Reading Passage 3?",
      rows: [
        { choice: "YES", meaning: "if the statement agrees with the views of the writer" },
        { choice: "NO", meaning: "if the statement contradicts the views of the writer" },
        {
          choice: "NOT GIVEN",
          meaning: "if it is impossible to say what the writer thinks about this",
        },
      ],
    });
  });

  it("keeps the source's 'claims' wording", () => {
    const rubric = choiceRubric(
      group(
        "ynng",
        "<h3>Questions 36–40</h3>Do the following statements agree with the views of the writer in Reading Passage 3? In boxes 36–40, write<strong>YES</strong>&nbsp; if the statement agrees with the claims of the writer<br><strong>NO</strong>&nbsp; if the statement contradicts the claims of the writer",
      ),
    );
    assert.equal(rubric?.rows[0].meaning, "if the statement agrees with the claims of the writer");
    assert.equal(
      rubric?.question,
      "Do the following statements agree with the views of the writer in Reading Passage 3?",
    );
  });

  it("supplies the definitions a source left out", () => {
    const cut = choiceRubric(
      group(
        "tfng",
        "<h3>Questions 1–7</h3><p>Do the following statements agree with the information given in Reading Passage 1?</p><p>In boxes 1–7 on your answer sheet, write</p>",
      ),
    );
    assert.deepEqual(
      cut?.rows.map((row) => row.choice),
      ["TRUE", "FALSE", "NOT GIVEN"],
    );
    assert.equal(cut?.rows[2].meaning, "if there is no information on this");
  });

  it("has no question line when the source has none", () => {
    const rubric = choiceRubric(group("tfng", "<h3>Questions 1–4</h3>Choose TRUE, FALSE or NOT GIVEN."));
    assert.equal(rubric?.question, null);
    assert.equal(rubric?.heading, "Questions 1–4");
  });

  it("leaves every other question type alone", () => {
    assert.equal(choiceRubric(group("mcq", "<h3>Questions 1–4</h3>")), null);
  });
});
