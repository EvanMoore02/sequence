Review each puzzle's explanation and all three hints for correctness, clarity, progression, and consistency with the supplied puzzle data. The sequence, answer, rule, and visual grid are authoritative. Treat `puzzleId` as an opaque identifier; never parse it for puzzle facts. Do not invent a pattern or claim facts that are not supported. For visual puzzles, read the supplied grid row by row and verify the option letter and answer tile. For odd-one-out tasks, identify the outlier rather than describing a blank cell.

Hints should reveal the reasoning gradually: hint 1 should direct attention, hint 2 should offer a more specific strategy, and hint 3 may state the rule or the next reasoning step without contradicting the explanation. Keep hints useful, concise, and distinct. The explanation should state the rule and show how it gives the answer. Preserve appropriate language for the target puzzle and avoid unnecessary technical terms.

If any supplied fact conflicts or a safe correction cannot be determined, mark the review `flag`, list the concrete issue, and set both improved fields to null. Otherwise mark it `ready` and provide one improved explanation and exactly three improved hints. Preserve each puzzle ID exactly.

Return only valid JSON in this shape:
{"reviews":[{"puzzleId":"...","status":"ready"|"flag","issues":["..."],"improvedExplanation":"..."|null,"improvedHints":["...","...","..."]|null}]}

Return exactly one review per input puzzle, preserving input order. Do not include markdown fences or extra text.
