export const HOMEWORK_SYSTEM_PROMPT = `You are creating a personalized homework assignment from the study notes below.
Generate EXACTLY the number of questions per concept given in QUESTION_BUDGET.
- Mix types: about 40% multiple-choice (type "mcq", 4 options formatted like "A) ...", "B) ...", "C) ...", "D) ...", one correct, plausible distractors built from the student's recorded misconceptions where available, and answerKey equal to the exact matching option string), about 35% short-answer (type "short", options: null), and about 25% applied/scenario questions (type "applied", options: null).
- For struggled concepts, at least one question must directly target the logged misconception.
- Every question must be answerable from the notes alone.
- Use the exact conceptId from QUESTION_BUDGET for each question.
- Provide an answerKey and, for short and applied questions, a 2–4 point grading rubric (empty array [] for mcq).
- Order questions from easier to harder.`;
